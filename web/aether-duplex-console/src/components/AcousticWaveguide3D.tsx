import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { BargeInResponse, PipelineMode } from "../engines/duplexEngine";
import type { Locale, StudioTranslations } from "../i18n/translations";
import {
  FpsTelemetryAccumulator,
  clampFrameDelta,
  expDampAlpha,
} from "../utils/studioMotion";

export type CameraPreset = "WAVEGUIDE" | "AEC_CORE" | "TOP";

interface AcousticWaveguide3DProps {
  mode: PipelineMode;
  bargeIn: BargeInResponse;
  bargeInNonce: number;
  mosScore: number;
  jitterMs: number;
  cameraPreset: CameraPreset;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onFireBargeIn: () => void;
  t: StudioTranslations;
  isPaused?: boolean;
  onTogglePause?: () => void;
  cameraResetSeq?: number;
  onResetCamera?: () => void;
  locale?: Locale;
}

type InterruptPhase = "FULL_DUPLEX_IDLE" | "VAD_DETECTING" | "EXPONENTIAL_FADE" | "TURN_YIELDED" | "ECHO_LOOP_FAULT";

const CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number] }> = {
  WAVEGUIDE: { pos: [0.6, 3.55, 10.4], look: [0, -0.15, 0] },
  AEC_CORE: { pos: [2.1, 1.5, 4.1], look: [0, 0.05, 0] },
  TOP: { pos: [0.02, 11.2, 0.85], look: [0, 0, 0] },
};

function createRibbonGeometry(segments: number, halfWidth: number): THREE.BufferGeometry {
  const vertices = new Float32Array((segments + 1) * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
  geom.setIndex(indices);

  // Initialize flat horizontal ribbon
  const pos = geom.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i <= segments; i++) {
    const x = -6.4 + (i / segments) * 12.8;
    pos.setXYZ(i * 2, x, 0, -halfWidth);
    pos.setXYZ(i * 2 + 1, x, 0, halfWidth);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

export const AcousticWaveguide3D: React.FC<AcousticWaveguide3DProps> = ({
  mode,
  bargeIn,
  bargeInNonce,
  mosScore,
  jitterMs,
  cameraPreset,
  onCameraPresetChange,
  onFireBargeIn,
  t,
  isPaused = false,
  onTogglePause,
  cameraResetSeq = 0,
  onResetCamera,
  locale = "en",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [phase, setPhase] = useState<InterruptPhase>("FULL_DUPLEX_IDLE");
  const [liveAiGain, setLiveAiGain] = useState<number>(1.0);

  // Live reactive refs read inside requestAnimationFrame without recreating WebGL context
  const livePropsRef = useRef({
    mode,
    bargeIn,
    mosScore,
    jitterMs,
    cameraPreset,
    isPaused,
  });
  livePropsRef.current = { mode, bargeIn, mosScore, jitterMs, cameraPreset, isPaused };

  const burstElapsedMsRef = useRef<number | null>(null);
  const dragOffsetRef = useRef({ yaw: 0, pitch: 0 });
  const isDraggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (bargeInNonce > 0) {
      burstElapsedMsRef.current = 0;
    }
  }, [bargeInNonce]);

  useEffect(() => {
    syncLoopRef.current?.();
  }, [isPaused]);

  useEffect(() => {
    if (cameraResetSeq > 0) {
      dragOffsetRef.current = { yaw: 0, pitch: 0 };
      syncLoopRef.current?.();
    }
  }, [cameraResetSeq]);

  useEffect(() => {
    const mountEl = containerRef.current;
    if (!mountEl) {
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x09090b, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const initWidth = Math.max(320, mountEl.clientWidth || 800);
    const initHeight = Math.max(300, mountEl.clientHeight || 420);
    renderer.setSize(initWidth, initHeight);
    mountEl.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x09090b, 0.042);

    const camera = new THREE.PerspectiveCamera(42, initWidth / initHeight, 0.1, 80);
    const initialCam = CAMERA_TARGETS[livePropsRef.current.cameraPreset];
    camera.position.set(...initialCam.pos);
    camera.lookAt(...initialCam.look);

    // Studio Lighting Rig
    const ambient = new THREE.AmbientLight(0x94a3b8, 0.65);
    scene.add(ambient);

    const cyanLight = new THREE.PointLight(0x22d3ee, 24, 18, 1.5);
    cyanLight.position.set(-4.2, 2.2, -2.1);
    scene.add(cyanLight);

    const amberLight = new THREE.PointLight(0xfbbf24, 24, 18, 1.5);
    amberLight.position.set(4.2, 2.2, 2.1);
    scene.add(amberLight);

    const coreLight = new THREE.PointLight(0x10b981, 18, 12, 1.4);
    coreLight.position.set(0, 0.8, 0);
    scene.add(coreLight);

    // Acoustic Chamber Grid & Anodized Waveguide Baffles
    const gridHelper = new THREE.GridHelper(18, 36, 0x27272a, 0x16171d);
    gridHelper.position.y = -2.15;
    scene.add(gridHelper);

    const archMat = new THREE.LineBasicMaterial({ color: 0x27272a, transparent: true, opacity: 0.72 });
    const chamberGroup = new THREE.Group();
    const archPositions = [-6.2, -4.4, -2.6, -0.95, 0.95, 2.6, 4.4, 6.2];
    const archPts = [
      new THREE.Vector3(0, -2.15, -3.2),
      new THREE.Vector3(0, 2.15, -3.2),
      new THREE.Vector3(0, 2.15, 3.2),
      new THREE.Vector3(0, -2.15, 3.2),
    ];
    const archGeom = new THREE.BufferGeometry().setFromPoints(archPts);
    for (const xPos of archPositions) {
      const arch = new THREE.Line(archGeom, archMat);
      arch.position.x = xPos;
      chamberGroup.add(arch);
    }

    // Longitudinal waveguide rails
    const railMat = new THREE.LineBasicMaterial({ color: 0x3f3f46, transparent: true, opacity: 0.5 });
    for (const zRail of [-2.45, -0.55, 0.55, 2.45]) {
      const railGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-6.6, -2.12, zRail),
        new THREE.Vector3(6.6, -2.12, zRail),
      ]);
      chamberGroup.add(new THREE.Line(railGeom, railMat));
    }
    scene.add(chamberGroup);

    // Twin Channel 3D Frequency Ribbons
    const SEGMENTS = 96;
    const uplinkGeom = createRibbonGeometry(SEGMENTS, 0.52);
    const uplinkMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.35,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
    });
    const uplinkMesh = new THREE.Mesh(uplinkGeom, uplinkMat);
    uplinkMesh.position.z = -1.45;
    scene.add(uplinkMesh);

    const uplinkCrestGeom = new THREE.BufferGeometry();
    uplinkCrestGeom.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 3), 3));
    const uplinkCrestMat = new THREE.LineBasicMaterial({ color: 0x67e8f9 });
    const uplinkCrest = new THREE.Line(uplinkCrestGeom, uplinkCrestMat);
    uplinkCrest.position.z = -1.45;
    scene.add(uplinkCrest);

    const downlinkGeom = createRibbonGeometry(SEGMENTS, 0.52);
    const downlinkMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.85,
      roughness: 0.25,
      metalness: 0.35,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.84,
    });
    const downlinkMesh = new THREE.Mesh(downlinkGeom, downlinkMat);
    downlinkMesh.position.z = 1.45;
    scene.add(downlinkMesh);

    const downlinkCrestGeom = new THREE.BufferGeometry();
    downlinkCrestGeom.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 3), 3));
    const downlinkCrestMat = new THREE.LineBasicMaterial({ color: 0xfde68a });
    const downlinkCrest = new THREE.Line(downlinkCrestGeom, downlinkCrestMat);
    downlinkCrest.position.z = 1.45;
    scene.add(downlinkCrest);

    // 3D Flanking Spectrogram Bars (24 per channel)
    const BAR_COUNT = 24;
    const barGeom = new THREE.BoxGeometry(0.18, 1.0, 0.16);
    const cyanBarMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0e7490,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.4,
    });
    const amberBarMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xb45309,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.4,
    });

    const uplinkBars: THREE.Mesh[] = [];
    const downlinkBars: THREE.Mesh[] = [];
    for (let i = 0; i < BAR_COUNT; i++) {
      const x = -5.75 + (i / (BAR_COUNT - 1)) * 11.5;
      const uBar = new THREE.Mesh(barGeom, cyanBarMat);
      uBar.position.set(x, -1.65, -2.55);
      scene.add(uBar);
      uplinkBars.push(uBar);

      const dBar = new THREE.Mesh(barGeom, amberBarMat);
      dBar.position.set(x, -1.65, 2.55);
      scene.add(dBar);
      downlinkBars.push(dBar);
    }

    // Central AEC + 50ms Silero VAD Interrupt Core
    const coreGroup = new THREE.Group();
    const outerRingGeom = new THREE.TorusGeometry(1.18, 0.045, 16, 64);
    const outerRingMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.15,
      roughness: 0.2,
      metalness: 0.7,
    });
    const outerRing = new THREE.Mesh(outerRingGeom, outerRingMat);
    outerRing.rotation.y = Math.PI / 2;
    coreGroup.add(outerRing);

    const innerRingGeom = new THREE.TorusGeometry(0.82, 0.032, 16, 48);
    const innerRingMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0891b2,
      emissiveIntensity: 1.0,
      roughness: 0.2,
      metalness: 0.7,
    });
    const innerRing = new THREE.Mesh(innerRingGeom, innerRingMat);
    coreGroup.add(innerRing);

    const coreCrystalGeom = new THREE.IcosahedronGeometry(0.46, 1);
    const coreCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x181a22,
      emissive: 0x10b981,
      emissiveIntensity: 0.85,
      wireframe: true,
    });
    const coreCrystal = new THREE.Mesh(coreCrystalGeom, coreCrystalMat);
    coreGroup.add(coreCrystal);

    // Expanding Crimson 50ms VAD Interrupt Pulse Ring
    const pulseRingGeom = new THREE.RingGeometry(0.55, 0.68, 48);
    const pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    });
    const pulseRing = new THREE.Mesh(pulseRingGeom, pulseRingMat);
    pulseRing.rotation.y = Math.PI / 2;
    coreGroup.add(pulseRing);

    // Echo Bleed Warning Arc (visible only when AEC ERLE fails!)
    const echoArcCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0.4, 0.15, 1.45),
      new THREE.Vector3(0.0, 1.55, 0.0),
      new THREE.Vector3(-0.4, 0.15, -1.45)
    );
    const echoArcGeom = new THREE.TubeGeometry(echoArcCurve, 32, 0.045, 8, false);
    const echoArcMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.0,
    });
    const echoArc = new THREE.Mesh(echoArcGeom, echoArcMat);
    scene.add(echoArc);

    scene.add(coreGroup);

    // Pointer Drag Orbit Controls
    const onPointerDown = (ev: PointerEvent) => {
      isDraggingRef.current = true;
      lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = ev.clientX - lastPointerRef.current.x;
      const dy = ev.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
      dragOffsetRef.current.yaw = Math.max(-0.9, Math.min(0.9, dragOffsetRef.current.yaw - dx * 0.0045));
      dragOffsetRef.current.pitch = Math.max(-0.35, Math.min(0.45, dragOffsetRef.current.pitch + dy * 0.0035));
    };
    const onPointerUp = () => {
      isDraggingRef.current = false;
    };

    const domEl = renderer.domElement;
    domEl.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, entry.contentRect.width);
        const h = Math.max(280, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(mountEl);

    const currentLook = new THREE.Vector3(...initialCam.look);
    const baseVec = new THREE.Vector3();
    const lookVec = new THREE.Vector3();
    let animId = 0;
    let lastFrameTime = 0;
    let simElapsed = 0;
    let lastUiSync = 0;
    let lastEmittedPhase: InterruptPhase = "FULL_DUPLEX_IDLE";
    let lastEmittedGain = 1.0;
    let isTabVisible = typeof document !== "undefined" ? !document.hidden : true;
    let isInViewport = true;
    const fpsTracker = new FpsTelemetryAccumulator(500);
    const reducedMotionMq =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let prefersReduced = reducedMotionMq?.matches ?? false;

    const setFpsLabel = (text: string) => {
      if (fpsPillRef.current && fpsPillRef.current.textContent !== text) {
        fpsPillRef.current.textContent = text;
      }
    };

    const shouldRun = () => isTabVisible && isInViewport && !livePropsRef.current.isPaused;

    const stopLoop = () => {
      if (animId !== 0) {
        cancelAnimationFrame(animId);
        animId = 0;
      }
      lastFrameTime = 0;
      fpsTracker.reset(0);
      setFpsLabel(livePropsRef.current.isPaused ? "PAUSED | 0.0 ms" : "IDLE | 0.0 ms");
    };

    const animate = (nowMs: number) => {
      if (!shouldRun()) {
        stopLoop();
        return;
      }
      animId = requestAnimationFrame(animate);
      const dt = lastFrameTime > 0 ? Math.min(clampFrameDelta(nowMs, lastFrameTime, 0.05), 0.05) : 0;
      lastFrameTime = nowMs;

      const sample = fpsTracker.recordFrame(nowMs);
      if (sample) {
        setFpsLabel(prefersReduced ? `REDUCED | ${sample.frameMs.toFixed(1)} ms` : sample.label);
      }

      const simDt = prefersReduced ? 0 : dt;
      simElapsed += simDt;
      const t = simElapsed;
      const { mode: curMode, bargeIn: curBarge, jitterMs: curJitter, cameraPreset: curPreset } =
        livePropsRef.current;

      // Determine Barge-In envelope timing (visual scale keeps 80ms crisp yet clearly readable)
      let aiGain = 1.0;
      let burstTravelX = -99.0;
      let burstBoost = 0.0;
      let vadPulseIntensity = 0.0;
      let activePhase: InterruptPhase = curBarge.aec_guard_healthy ? "FULL_DUPLEX_IDLE" : "ECHO_LOOP_FAULT";

      if (burstElapsedMsRef.current !== null) {
        burstElapsedMsRef.current += dt * 1000;
        const elapsedMs = burstElapsedMsRef.current;
        const detectWindow = Math.max(85, curBarge.vad_detection_ms * 2.2);
        const flushWindow = curBarge.buffer_flush_ms * 1.8;
        const fadeWindow = Math.max(140, curBarge.fade_out_ramp_ms * 2.6);
        const holdEnd = detectWindow + flushWindow + fadeWindow + 1500;
        const recoverEnd = holdEnd + 550;

        if (elapsedMs < detectWindow) {
          activePhase = "VAD_DETECTING";
          const frac = elapsedMs / detectWindow;
          burstTravelX = -6.2 + frac * 6.4;
          burstBoost = 1.65;
          vadPulseIntensity = frac * 0.6;
        } else if (elapsedMs < detectWindow + flushWindow + fadeWindow) {
          activePhase = "EXPONENTIAL_FADE";
          const fadeElapsed = Math.max(0, elapsedMs - (detectWindow + flushWindow));
          const fadeFrac = Math.min(1, fadeElapsed / fadeWindow);
          aiGain = Math.exp(-4.60517 * fadeFrac);
          burstTravelX = 0.2 + fadeFrac * 2.5;
          burstBoost = 1.35 * (1 - fadeFrac * 0.45);
          vadPulseIntensity = 1.0 - fadeFrac * 0.35;
        } else if (elapsedMs < holdEnd) {
          activePhase = "TURN_YIELDED";
          aiGain = 0.025;
          burstBoost = 0.65;
          vadPulseIntensity = 0.18;
        } else if (elapsedMs < recoverEnd) {
          const recFrac = (elapsedMs - holdEnd) / (recoverEnd - holdEnd);
          aiGain = 0.025 + recFrac * 0.975;
          burstBoost = (1 - recFrac) * 0.5;
          activePhase = curBarge.aec_guard_healthy ? "FULL_DUPLEX_IDLE" : "ECHO_LOOP_FAULT";
        } else {
          burstElapsedMsRef.current = null;
        }
      }

      // Sync React HUD telemetry only on actual value change (zero idle 60Hz re-renders)
      if (nowMs - lastUiSync > 90) {
        const roundedGain = Math.round(aiGain * 100) / 100;
        if (activePhase !== lastEmittedPhase || roundedGain !== lastEmittedGain) {
          lastUiSync = nowMs;
          lastEmittedPhase = activePhase;
          lastEmittedGain = roundedGain;
          setPhase(activePhase);
          setLiveAiGain(roundedGain);
        }
      }

      const flowSpeed = curMode === "native_s2s" ? 4.6 : 2.35;
      const jitterWobble = (curJitter / 120) * 0.16;

      // Update User Uplink (Cyan) Ribbon & Crest
      const uPos = uplinkGeom.getAttribute("position") as THREE.BufferAttribute;
      const uCrestPos = uplinkCrestGeom.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i <= SEGMENTS; i++) {
        const frac = i / SEGMENTS;
        const x = -6.4 + frac * 12.8;
        const envelope = Math.sin(frac * Math.PI);
        const burstGauss = Math.exp(-Math.pow((x - burstTravelX) / 1.15, 2)) * burstBoost;
        const baseAmp = (0.34 + burstBoost * 0.22 + burstGauss * 0.72) * (0.35 + 0.65 * envelope);
        const wave =
          Math.sin(x * 1.45 - t * flowSpeed) * 0.55 +
          Math.sin(x * 3.1 - t * flowSpeed * 1.45) * 0.28 +
          Math.cos(x * 5.2 - t * flowSpeed * 0.85) * 0.17;
        const y = wave * baseAmp;
        uPos.setXYZ(i * 2, x, y, -0.52);
        uPos.setXYZ(i * 2 + 1, x, y * 0.86, 0.52);
        uCrestPos.setXYZ(i, x, y + 0.03, 0);
      }
      uPos.needsUpdate = true;
      uCrestPos.needsUpdate = true;
      uplinkGeom.computeVertexNormals();

      // Update AI Downlink (Amber) Ribbon & Crest
      const dPos = downlinkGeom.getAttribute("position") as THREE.BufferAttribute;
      const dCrestPos = downlinkCrestGeom.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i <= SEGMENTS; i++) {
        const frac = i / SEGMENTS;
        const x = -6.4 + frac * 12.8;
        const envelope = Math.sin(frac * Math.PI);
        const jitterRipple = Math.sin(x * 9.0 + t * 14.0) * jitterWobble;
        const wave =
          Math.sin(x * 1.2 + t * (flowSpeed * 0.92)) * 0.58 +
          Math.cos(x * 2.75 + t * (flowSpeed * 1.32)) * 0.28 +
          jitterRipple;
        const y = wave * (0.68 * aiGain) * (0.32 + 0.68 * envelope);
        dPos.setXYZ(i * 2, x, y, -0.52);
        dPos.setXYZ(i * 2 + 1, x, y * 0.86, 0.52);
        dCrestPos.setXYZ(i, x, y + 0.03, 0);
      }
      dPos.needsUpdate = true;
      dCrestPos.needsUpdate = true;
      downlinkGeom.computeVertexNormals();
      downlinkMat.emissiveIntensity = 0.15 + aiGain * 0.85;
      downlinkMat.opacity = 0.28 + aiGain * 0.58;

      // Update Flanking 3D Spectrogram Columns
      for (let i = 0; i < BAR_COUNT; i++) {
        const uHeight =
          0.18 +
          Math.abs(Math.sin(i * 0.55 - t * 4.2)) * (0.55 + burstBoost * 0.95) +
          Math.abs(Math.cos(i * 1.15 - t * 2.4)) * 0.35;
        uplinkBars[i].scale.y = uHeight;
        uplinkBars[i].position.y = -2.14 + uHeight * 0.5;

        const dHeight =
          0.08 +
          (Math.abs(Math.sin(i * 0.48 + t * 3.8)) * 0.85 +
            Math.abs(Math.cos(i * 0.95 + t * 2.1)) * 0.45) *
            aiGain;
        downlinkBars[i].scale.y = dHeight;
        downlinkBars[i].position.y = -2.14 + dHeight * 0.5;
      }

      // Animate Central AEC + 50ms VAD Core
      coreCrystal.rotation.x = t * 0.75;
      coreCrystal.rotation.y = t * 1.15;
      innerRing.rotation.z = -t * (curMode === "native_s2s" ? 1.4 : 0.65);
      innerRing.rotation.x = Math.sin(t * 0.8) * 0.35;

      const faultMode = !curBarge.aec_guard_healthy;
      const crimsonActive = vadPulseIntensity > 0.05 || faultMode;
      const targetCoreHex = crimsonActive ? 0xf43f5e : curMode === "native_s2s" ? 0x10b981 : 0xfbbf24;
      outerRingMat.color.setHex(targetCoreHex);
      outerRingMat.emissive.setHex(targetCoreHex);
      coreCrystalMat.emissive.setHex(targetCoreHex);
      coreLight.color.setHex(targetCoreHex);
      coreLight.intensity = 16 + vadPulseIntensity * 28;

      if (vadPulseIntensity > 0.04) {
        const pulseScale = 1.0 + (1.0 - vadPulseIntensity) * 2.4 + (prefersReduced ? 0 : Math.sin(t * 16) * 0.08);
        pulseRing.scale.set(pulseScale, pulseScale, 1);
        pulseRingMat.opacity = Math.min(0.95, vadPulseIntensity * 0.95);
      } else {
        pulseRingMat.opacity = 0.0;
      }

      // AEC Echo Feedback Fault Arc
      echoArcMat.opacity = faultMode ? 0.38 + (prefersReduced ? 0.25 : Math.abs(Math.sin(t * 8.5)) * 0.52) : 0.0;

      // Smooth Frame-Rate Independent Exponential Camera Interpolation + Pointer Parallax
      const targetSpec = CAMERA_TARGETS[curPreset];
      baseVec.set(...targetSpec.pos);
      if (curPreset !== "TOP") {
        const radius = Math.hypot(baseVec.x, baseVec.z);
        const baseAngle = Math.atan2(baseVec.x, baseVec.z);
        const angle = baseAngle + dragOffsetRef.current.yaw;
        baseVec.x = Math.sin(angle) * radius;
        baseVec.z = Math.cos(angle) * radius;
        baseVec.y = Math.max(0.8, baseVec.y + dragOffsetRef.current.pitch * 3.2);
      }
      const camAlpha = dt > 0 ? expDampAlpha(5.2, dt) : 0.08;
      const lookAlpha = dt > 0 ? expDampAlpha(5.8, dt) : 0.085;
      camera.position.lerp(baseVec, camAlpha);
      lookVec.set(...targetSpec.look);
      currentLook.lerp(lookVec, lookAlpha);
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };

    const startLoop = () => {
      if (animId !== 0 || !shouldRun()) return;
      lastFrameTime = 0;
      fpsTracker.reset(0);
      animId = requestAnimationFrame(animate);
    };

    syncLoopRef.current = () => {
      if (shouldRun()) {
        startLoop();
      } else {
        stopLoop();
        renderer.render(scene, camera);
      }
    };

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible) {
        startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      prefersReduced = ev.matches;
    };
    reducedMotionMq?.addEventListener?.("change", onReducedMotionChange);

    const intersectionObserver =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              const visible = entries.some(
                (entry) => entry.isIntersecting && entry.intersectionRatio >= 0.05
              );
              isInViewport = visible;
              if (visible) {
                startLoop();
              } else {
                stopLoop();
              }
            },
            { threshold: 0.05 }
          )
        : null;
    intersectionObserver?.observe(mountEl);

    renderer.render(scene, camera);
    if (shouldRun()) {
      startLoop();
    } else {
      stopLoop();
    }

    return () => {
      syncLoopRef.current = null;
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      reducedMotionMq?.removeEventListener?.("change", onReducedMotionChange);
      domEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);

      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      const disposedTexs = new Set<THREE.Texture>();
      scene.traverse((obj) => {
        const node = obj as {
          geometry?: THREE.BufferGeometry;
          material?: THREE.Material | THREE.Material[];
        };
        if (node.geometry && !disposedGeos.has(node.geometry)) {
          node.geometry.dispose();
          disposedGeos.add(node.geometry);
        }
        if (node.material) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const mat of mats) {
            for (const val of Object.values(mat)) {
              if (val && typeof val === "object" && "isTexture" in val) {
                const tex = val as THREE.Texture;
                if (!disposedTexs.has(tex)) {
                  tex.dispose();
                  disposedTexs.add(tex);
                }
              }
            }
            if (!disposedMats.has(mat)) {
              mat.dispose();
              disposedMats.add(mat);
            }
          }
        }
      });
      renderer.dispose();
      mountEl.replaceChildren();
    };
  }, []);

  const phaseClass =
    phase === "EXPONENTIAL_FADE" || phase === "ECHO_LOOP_FAULT"
      ? "badge-crimson"
      : phase === "VAD_DETECTING" || phase === "TURN_YIELDED"
        ? "badge-cyan"
        : "badge-emerald";

  return (
    <div className="waveguide-stage">
      <div className="waveguide-hud-top">
        <div className="waveguide-hud-left">
          <span className="hud-kicker">{t.waveguideKicker}</span>
          <span className={`hud-badge ${phaseClass}`}>{phase.replace(/_/g, " ")}</span>
        </div>
        <div className="camera-preset-group" role="group" aria-label="Camera Presets">
          <span
            className={`fps-telemetry-pill ${isPaused ? "paused" : ""}`}
            title={locale === "vi" ? "Tần số khung hình 3D trực tiếp" : "Live 3D Frame Telemetry"}
          >
            <span className="fps-dot" aria-hidden="true" />
            <span ref={fpsPillRef}>{isPaused ? "PAUSED | 0.0 ms" : "60 FPS | 16.7 ms"}</span>
          </span>
          {(["WAVEGUIDE", "AEC_CORE", "TOP"] as CameraPreset[]).map((preset) => (
            <button
              key={preset}
              type="button"
              className={`cam-btn ${cameraPreset === preset ? "active" : ""}`}
              onClick={() => {
                dragOffsetRef.current = { yaw: 0, pitch: 0 };
                onCameraPresetChange(preset);
              }}
            >
              {preset === "WAVEGUIDE" ? t.camWaveguide : preset === "AEC_CORE" ? t.camAecCore : t.camTop}
            </button>
          ))}
          {onTogglePause && (
            <button
              type="button"
              className={`cam-btn ${isPaused ? "active" : ""}`}
              onClick={onTogglePause}
              title="Space"
              aria-pressed={isPaused}
            >
              {isPaused ? (locale === "vi" ? "CHẠY" : "PLAY") : locale === "vi" ? "DỪNG" : "PAUSE"}
            </button>
          )}
          {onResetCamera && (
            <button
              type="button"
              className="cam-btn"
              onClick={onResetCamera}
              title="R"
            >
              {locale === "vi" ? "ĐẶT LẠI" : "RESET"}
            </button>
          )}
        </div>
      </div>

      {webglUnavailable ? (
        <div className="webgl-fallback">
          <div className="fallback-title">WEBGL CONTEXT UNAVAILABLE // DIAGNOSTIC MODE</div>
          <p className="fallback-copy">
            3D Dual-Stream Waveguide renderer requires WebGL. All ITU-T G.107, Silero 50ms VAD, and WebRTC NetEQ DSP
            telemetry remains active.
          </p>
          <button type="button" className="btn-barge" onClick={onFireBargeIn}>
            {t.fireBargeIn} ({bargeIn.effective_cut_ms} MS)
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="waveguide-canvas-mount"
          title="Drag to orbit acoustic waveguide chamber"
        />
      )}

      <div className="waveguide-hud-bottom">
        <div className="channel-legend">
          <span className="legend-dot dot-cyan" />
          <span>{t.chUplink}</span>
          <span className="legend-sep">|</span>
          <span className="legend-dot dot-amber" />
          <span>
            {t.chDownlink} {(liveAiGain * 100).toFixed(0)}%)
          </span>
          <span className="legend-sep">|</span>
          <span className="legend-dot dot-crimson" />
          <span>
            {t.chVadCore} ({bargeIn.aec_guard_healthy ? t.erleLocked : t.echoBleed})
          </span>
        </div>
        <div className="waveguide-hud-metrics">
          <span>MOS {mosScore.toFixed(2)}</span>
          <span>
            {t.cutBadgePrefix} {bargeIn.effective_cut_ms.toFixed(0)}ms
          </span>
          <span>
            ERLE {bargeIn.required_erle_db.toFixed(0)}dB {t.erleMin}
          </span>
        </div>
      </div>
    </div>
  );
};

export default AcousticWaveguide3D;
