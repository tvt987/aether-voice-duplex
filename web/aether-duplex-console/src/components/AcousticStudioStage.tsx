import React, { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { BargeInResponse, JitterSimResponse, PipelineMode } from '../engines/duplexEngine';
import {
  DUPLEX_ACTIVITY_PHASES,
  advanceDirectorState,
  createInitialDirectorState,
  getPhaseDescriptor,
  selectDirectorPhase,
  toggleDirectorAutoCycle,
  type DuplexActivityPhaseId,
  type DuplexDirectorState,
} from '../engines/duplexActivityDirector';
import {
  GUIDED_TOUR_STOPS,
  advanceGuidedTour,
  cancelGuidedTour,
  createIdleTourState,
  evaluateGuidedTourPose,
  getGuidedTourStop,
  jumpGuidedTourStop,
  startGuidedTour,
  type GuidedTourState,
} from '../engines/studioGuidedTour';
import { StudioVoiceAudioFoley } from '../engines/studioVoiceAudioFoley';
import type { Locale } from '../i18n/translations';
import { StudioStageRuntime, type RenderTier } from '../graphics/studioStageRuntime';
import {
  CAMERA_POSES,
  STUDIO_HERO_ANCHOR,
  STUDIO_HERO_RADIUS,
  populateAcousticStudio,
  type AcousticStudioController,
  type StudioCameraPreset,
  type StudioLighting,
  type StudioPacketStatus,
  type StudioPickId,
} from '../scene/buildAcousticStudio';

export interface AcousticStudioStageProps {
  readonly locale: Locale;
  readonly lighting: StudioLighting;
  readonly onToggleLighting: () => void;
  readonly cutaway: boolean;
  readonly onToggleCutaway: () => void;
  readonly cameraPreset: StudioCameraPreset;
  readonly onSelectCameraPreset: (preset: StudioCameraPreset) => void;
  readonly mode: PipelineMode;
  readonly onSelectMode: (mode: PipelineMode) => void;
  readonly opusFecEnabled: boolean;
  readonly onToggleOpusFec: () => void;
  readonly bargeIn: BargeInResponse;
  readonly jitterSim: JitterSimResponse;
  readonly p50Ms: number;
  readonly mosScore: number;
  readonly vadWindowMs: number;
  readonly fadeOutRampMs: number;
  readonly aecErleDb: number;
  readonly packetLossPct: number;
  readonly bargeInNonce: number;
  readonly onFireBargeIn: () => void;
  readonly isPaused: boolean;
  readonly onTogglePause: () => void;
  readonly resetSeq: number;
  readonly onResetView: () => void;
}

const CAMERA_BUTTONS: ReadonlyArray<{
  id: StudioCameraPreset;
  en: string;
  vi: string;
}> = [
  { id: 'HERO', en: 'Hero', vi: 'Chính' },
  { id: 'IRIS', en: 'Iris', vi: 'VAD' },
  { id: 'MEL', en: 'Mel', vi: 'Mel' },
  { id: 'TOP', en: 'Top', vi: 'Cao' },
];

const TourIconSvg: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className="stage-pill-svg"
  >
    <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.4" />
    <path
      d="M10.8 5.2L9.2 9.2L5.2 10.8L6.8 6.8L10.8 5.2Z"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  </svg>
);

const SoundIconSvg: React.FC<{ readonly enabled: boolean }> = ({ enabled }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className="stage-pill-svg"
  >
    <path
      d="M2.5 6.2H5.2L8.6 3.4V12.6L5.2 9.8H2.5V6.2Z"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    {enabled ? (
      <>
        <path d="M10.8 5.6C11.8 6.8 11.8 9.2 10.8 10.4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
        <path d="M12.8 4C14.3 6 14.3 10 12.8 12" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      </>
    ) : (
      <path d="M10.6 5.8L14.2 10.2M14.2 5.8L10.6 10.2" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    )}
  </svg>
);

export const AcousticStudioStage: React.FC<AcousticStudioStageProps> = ({
  locale,
  lighting,
  onToggleLighting,
  cutaway,
  onToggleCutaway,
  cameraPreset,
  onSelectCameraPreset,
  mode,
  onSelectMode,
  opusFecEnabled,
  onToggleOpusFec,
  bargeIn,
  jitterSim,
  p50Ms,
  mosScore,
  vadWindowMs,
  fadeOutRampMs,
  aecErleDb,
  packetLossPct,
  bargeInNonce,
  onFireBargeIn,
  isPaused,
  onTogglePause,
  resetSeq,
  onResetView,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fpsSpanRef = useRef<HTMLSpanElement | null>(null);
  const runtimeRef = useRef<StudioStageRuntime | null>(null);
  const studioRef = useRef<AcousticStudioController | null>(null);
  const foleyRef = useRef<StudioVoiceAudioFoley | null>(null);

  const [selectedNode, setSelectedNode] = useState<Exclude<StudioPickId, null>>('iris');
  const [zoomScale, setZoomScale] = useState<number>(1.0);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);
  const [activePhase, setActivePhase] = useState<DuplexActivityPhaseId>('human_speaks');
  const [autoCycle, setAutoCycle] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [tourActive, setTourActive] = useState<boolean>(false);
  const [tourStopIndex, setTourStopIndex] = useState<number>(0);

  const directorRef = useRef<DuplexDirectorState>(
    createInitialDirectorState('human_speaks', true),
  );
  const tourRef = useRef<GuidedTourState>(createIdleTourState());
  const orbitRef = useRef({ thetaOffset: 0, phiOffset: 0 });
  const panRef = useRef(new THREE.Vector3(0, 0, 0));
  const zoomRef = useRef<number>(1.0);
  zoomRef.current = zoomScale;

  const camPosCurrentRef = useRef(new THREE.Vector3(...CAMERA_POSES.HERO.position));
  const camTargetCurrentRef = useRef(new THREE.Vector3(...CAMERA_POSES.HERO.target));
  const presetScratchPosRef = useRef(new THREE.Vector3());
  const presetScratchTargetRef = useRef(new THREE.Vector3());
  const presetRef = useRef<StudioCameraPreset>(cameraPreset);
  const pausedRef = useRef<boolean>(isPaused);
  pausedRef.current = isPaused;

  const onFireBargeInRef = useRef(onFireBargeIn);
  onFireBargeInRef.current = onFireBargeIn;
  const bargeInRef = useRef(bargeIn);
  bargeInRef.current = bargeIn;

  const packetStatuses = useMemo<readonly StudioPacketStatus[]>(
    () => jitterSim.timeline.map((f) => f.status as StudioPacketStatus),
    [jitterSim.timeline],
  );

  // Opt-in Procedural Web Audio Abbey-Road Duplex Foley (creates ZERO AudioContext until clicked)
  useEffect(() => {
    const foley = new StudioVoiceAudioFoley({ initialPhase: 'human_speaks' });
    foleyRef.current = foley;
    return () => {
      foley.dispose();
      foleyRef.current = null;
    };
  }, []);

  useEffect(() => {
    foleyRef.current?.setExternalPause(isPaused);
  }, [isPaused]);

  useEffect(() => {
    foleyRef.current?.setPhase(activePhase, true);
  }, [activePhase]);

  const stopTourGracefully = (): void => {
    if (!tourRef.current.active) return;
    tourRef.current = cancelGuidedTour(tourRef.current);
    setTourActive(false);
  };

  useEffect(() => {
    presetRef.current = cameraPreset;
    orbitRef.current = { thetaOffset: 0, phiOffset: 0 };
    panRef.current.set(0, 0, 0);
    if (tourRef.current.active) {
      tourRef.current = cancelGuidedTour(tourRef.current);
      setTourActive(false);
    }
    const pose = CAMERA_POSES[cameraPreset];
    presetScratchPosRef.current.set(...pose.position);
    presetScratchTargetRef.current.set(...pose.target);
    camPosCurrentRef.current.lerp(presetScratchPosRef.current, 0.72);
    camTargetCurrentRef.current.lerp(presetScratchTargetRef.current, 0.78);
    runtimeRef.current?.requestImmediateRender();
    runtimeRef.current?.publishTelemetrySnapshot();
  }, [cameraPreset]);

  useEffect(() => {
    if (resetSeq > 0) {
      stopTourGracefully();
      orbitRef.current = { thetaOffset: 0, phiOffset: 0 };
      panRef.current.set(0, 0, 0);
      setZoomScale(1.0);
      zoomRef.current = 1.0;
      const pose = CAMERA_POSES.HERO;
      camPosCurrentRef.current.set(...pose.position);
      camTargetCurrentRef.current.set(...pose.target);
      runtimeRef.current?.requestImmediateRender();
    }
  }, [resetSeq]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 16 / 10, 0.1, 60);
    camera.position.set(...CAMERA_POSES.HERO.position);
    camera.lookAt(...CAMERA_POSES.HERO.target);

    let runtime: StudioStageRuntime;
    try {
      runtime = new StudioStageRuntime({
        container,
        scene,
        camera,
        hasRaycast: true,
        heroAnchor: STUDIO_HERO_ANCHOR,
        heroRadius: STUDIO_HERO_RADIUS,
        swiftshaderMinFrameIntervalMs: 145,
        swiftshaderMaxDpr: 1.0,
        enableDiscreteBloom: true,
        onTelemetrySample: (fpsClamped: number, cpuMs: number, tier: RenderTier) => {
          if (!fpsSpanRef.current) return;
          if (pausedRef.current) {
            fpsSpanRef.current.textContent = `PAUSED · ${cpuMs.toFixed(1)}ms`;
            return;
          }
          const badge = tier === 'balanced-swiftshader' ? 'SW' : 'GPU';
          const label = `${Math.round(fpsClamped)} FPS · ${cpuMs.toFixed(1)}ms | ${badge}`;
          if (fpsSpanRef.current.textContent !== label) {
            fpsSpanRef.current.textContent = label;
          }
        },
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const studio = populateAcousticStudio(scene, runtime.renderer, runtime.registry);
    runtimeRef.current = runtime;
    studioRef.current = studio;

    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const offsetVec = new THREE.Vector3();
    const orbitSph = new THREE.Spherical();
    const panRight = new THREE.Vector3();
    const panForward = new THREE.Vector3();
    const camForward = new THREE.Vector3();
    const worldUp = new THREE.Vector3(0, 1, 0);
    let lastTourWallMs = performance.now();
    let dragMode: 'none' | 'orbit' | 'pan' = 'none';

    runtime.start((dt, elapsedSec) => {
      const nowWallMs = performance.now();
      const rawElapsedSec = (nowWallMs - lastTourWallMs) * 0.001;
      lastTourWallMs = nowWallMs;
      // Ignore long tab-hidden gaps (>1.5s); otherwise track accurate wall-clock on paced SwiftShader
      const rawWallDt = rawElapsedSec > 1.5 ? 0.016 : Math.max(0, Math.min(0.65, rawElapsedSec));

      const activeDt = pausedRef.current ? 0 : dt;

      if (tourRef.current.active) {
        if (!pausedRef.current) {
          // On paced SwiftShader (~145ms ticks), advance the pure C2 tour spline in clamped
          // <=0.05s sub-steps matching wall-clock time so tour glides stay real-time!
          let remaining = runtime.renderTier === 'balanced-swiftshader' ? Math.max(activeDt, rawWallDt) : activeDt;
          let currentTour = tourRef.current;
          while (remaining > 1e-4 && currentTour.active) {
            const step = remaining > 0.05 ? 0.05 : remaining;
            remaining -= step;
            const adv = advanceGuidedTour(currentTour, step);
            currentTour = adv.state;
            if (adv.stopChanged) {
              const linked = adv.activeStop.linkedPhase;
              const synced = selectDirectorPhase(directorRef.current, linked, true);
              directorRef.current = synced;
              studio.setActivityState(synced.phase, synced.phaseElapsedSec);
              if (linked === 'barge_in') {
                studio.triggerBargeIn();
              }
              foleyRef.current?.triggerTourStopCue(adv.activeStop.index);
              startTransition(() => {
                setTourStopIndex(adv.activeStop.index);
                setActivePhase(linked);
                setAutoCycle(false);
              });
            }
          }
          tourRef.current = currentTour;
        }

        evaluateGuidedTourPose(tourRef.current, desiredPos, desiredTarget);
        camPosCurrentRef.current.copy(desiredPos);
        camTargetCurrentRef.current.copy(desiredTarget);
        camera.position.copy(camPosCurrentRef.current);
        camera.lookAt(camTargetCurrentRef.current);
      } else {
        const pose = CAMERA_POSES[presetRef.current];
        desiredTarget.set(
          pose.target[0] + panRef.current.x,
          pose.target[1] + panRef.current.y,
          pose.target[2] + panRef.current.z,
        );
        offsetVec.set(
          pose.position[0] - pose.target[0],
          pose.position[1] - pose.target[1],
          pose.position[2] - pose.target[2],
        );

        // Unrestricted 360° spherical orbit across every preset (including TOP)
        orbitSph.setFromVector3(offsetVec);
        orbitSph.theta += orbitRef.current.thetaOffset;
        orbitSph.phi = Math.max(0.1, Math.min(1.48, orbitSph.phi + orbitRef.current.phiOffset));
        orbitSph.radius = Math.max(2.1, Math.min(14.5, orbitSph.radius * zoomRef.current));
        offsetVec.setFromSpherical(orbitSph);

        desiredPos.copy(desiredTarget).add(offsetVec);
        desiredPos.y = Math.max(0.42, desiredPos.y);

        const dampRate = dragMode !== 'none' ? 14.5 : 9.8;
        const camAlpha = dt > 0 ? 1 - Math.exp(-dampRate * dt) : 1.0;
        camPosCurrentRef.current.lerp(desiredPos, camAlpha);
        camTargetCurrentRef.current.lerp(desiredTarget, camAlpha);
        camera.position.copy(camPosCurrentRef.current);
        camera.lookAt(camTargetCurrentRef.current);
      }

      // Wave 22 Directional 360° Anechoic Studio Cutaway (zero wall or ceiling cloud occlusion!)
      studio.applyCameraCutaway(camera.position.x, camera.position.y, camera.position.z);

      const prevDirector = directorRef.current;
      const nextDirector = pausedRef.current
        ? prevDirector
        : advanceDirectorState(prevDirector, activeDt);
      directorRef.current = nextDirector;
      if (nextDirector.phase !== prevDirector.phase) {
        startTransition(() => {
          setActivePhase(nextDirector.phase);
        });
      }
      studio.setActivityState(nextDirector.phase, nextDirector.phaseElapsedSec);

      studio.update(activeDt, elapsedSec);
    });

    const canvas = runtime.renderer.domElement;
    canvas.style.touchAction = 'none';
    canvas.style.userSelect = 'none';
    canvas.style.cursor = 'grab';
    let activePointerId: number | null = null;
    const activeTouches = new Map<number, { x: number; y: number }>();
    let pinchStartDist = 0;
    let pinchStartZoom = 1.0;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size === 2) {
          const pts = Array.from(activeTouches.values());
          pinchStartDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          pinchStartZoom = zoomRef.current;
          dragMode = 'none';
          activePointerId = null;
          return;
        }
      }

      const isPan = e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey);
      if (!isPan && e.button !== 0) return;

      dragMode = isPan ? 'pan' : 'orbit';
      activePointerId = e.pointerId;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.style.cursor = 'grabbing';
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events
      }
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (e.pointerType === 'touch' && activeTouches.has(e.pointerId)) {
        activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (activeTouches.size === 2) {
          const pts = Array.from(activeTouches.values());
          const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
          if (tourRef.current.active) {
            tourRef.current = cancelGuidedTour(tourRef.current);
            setTourActive(false);
          }
          const next = Math.max(
            0.55,
            Math.min(1.65, Math.round(pinchStartZoom * (pinchStartDist / dist) * 100) / 100),
          );
          zoomRef.current = next;
          setZoomScale(next);
          return;
        }
      }

      if (dragMode === 'none' || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      // Cancel Guided Tour gracefully as soon as the user drags manually
      if (tourRef.current.active && Math.hypot(e.clientX - downX, e.clientY - downY) > 4) {
        tourRef.current = cancelGuidedTour(tourRef.current);
        setTourActive(false);
      }

      if (dragMode === 'orbit') {
        orbitRef.current.thetaOffset -= dx * 0.0068;
        orbitRef.current.phiOffset = Math.max(
          -1.15,
          Math.min(0.85, orbitRef.current.phiOffset - dy * 0.0052),
        );
      } else if (dragMode === 'pan') {
        const panScale = 0.0085 * zoomRef.current;
        camera.getWorldDirection(camForward);
        panRight.crossVectors(camForward, worldUp).normalize();
        panForward.crossVectors(worldUp, panRight).normalize();
        panRef.current.addScaledVector(panRight, -dx * panScale);
        panRef.current.addScaledVector(panForward, dy * panScale * 0.85);
        panRef.current.x = Math.max(-4.2, Math.min(4.2, panRef.current.x));
        panRef.current.y = Math.max(-0.55, Math.min(2.1, panRef.current.y + dy * panScale * 0.25));
        panRef.current.z = Math.max(-3.0, Math.min(3.6, panRef.current.z));
      }
    };

    const onPointerUp = (e: PointerEvent): void => {
      activeTouches.delete(e.pointerId);
      if (canvas.hasPointerCapture?.(e.pointerId)) {
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          // Ignore if already released
        }
      }
      const prevMode = dragMode;
      if (activePointerId === e.pointerId || activeTouches.size === 0) {
        dragMode = 'none';
        activePointerId = null;
        canvas.style.cursor = 'grab';
      }
      if (prevMode !== 'orbit') return;
      const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moved <= 6) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          runtime.scratch.vec2A.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          );
          runtime.scratch.raycaster.setFromCamera(runtime.scratch.vec2A, camera);
          const hit = studio.pick(runtime.scratch.raycaster);
          if (hit) {
            setSelectedNode(hit);
            if (hit === 'iris') {
              onFireBargeInRef.current();
            }
          }
        }
      }
    };

    const onPointerCancel = (e: PointerEvent): void => {
      activeTouches.delete(e.pointerId);
      dragMode = 'none';
      activePointerId = null;
      canvas.style.cursor = 'grab';
    };

    const onContextMenu = (e: MouseEvent): void => {
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent): void => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) {
        return;
      }
      e.preventDefault();
      if (tourRef.current.active) {
        tourRef.current = cancelGuidedTour(tourRef.current);
        setTourActive(false);
      }
      const step = e.deltaY > 0 ? 1.09 : 0.92;
      const next = Math.max(0.55, Math.min(1.65, Math.round(zoomRef.current * step * 100) / 100));
      zoomRef.current = next;
      setZoomScale(next);
      runtime.requestImmediateRender();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    runtime.requestImmediateRender();
    runtime.publishTelemetrySnapshot();

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('wheel', onWheel);
      studio.dispose();
      runtime.dispose();
      studioRef.current = null;
      runtimeRef.current = null;
    };
  }, []);

  useEffect(() => {
    const studio = studioRef.current;
    const runtime = runtimeRef.current;
    if (!studio || !runtime) return;

    studio.applyState({
      lighting,
      mode,
      fecEnabled: opusFecEnabled,
      aecHealthy: bargeIn.aec_guard_healthy,
      fadeMs: fadeOutRampMs,
      lossPct: packetLossPct,
      targetBufferMs: jitterSim.target_buffer_ms,
      packetStatuses,
      cutaway,
      activityPhase: activePhase,
    });
    runtime.requestImmediateRender();
    runtime.publishTelemetrySnapshot();
  }, [
    lighting,
    mode,
    opusFecEnabled,
    bargeIn.aec_guard_healthy,
    fadeOutRampMs,
    packetLossPct,
    jitterSim.target_buffer_ms,
    packetStatuses,
    cutaway,
    activePhase,
    zoomScale,
  ]);

  useEffect(() => {
    if (bargeInNonce <= 0) return;
    const studio = studioRef.current;
    const runtime = runtimeRef.current;
    if (!studio || !runtime) return;
    if (directorRef.current.phase !== 'barge_in') {
      const next = selectDirectorPhase(directorRef.current, 'barge_in', true);
      directorRef.current = next;
      setActivePhase(next.phase);
      setAutoCycle(next.autoCycle);
      studio.setActivityState(next.phase, next.phaseElapsedSec);
    }
    studio.triggerBargeIn();
    foleyRef.current?.triggerBargeIn(
      bargeInRef.current.vad_detection_ms,
      bargeInRef.current.buffer_flush_ms,
      bargeInRef.current.fade_out_ramp_ms,
    );
    runtime.requestImmediateRender();
  }, [bargeInNonce]);

  useEffect(() => {
    if (!fpsSpanRef.current) return;
    if (isPaused) {
      fpsSpanRef.current.textContent = 'PAUSED · 0.0ms';
    }
  }, [isPaused]);

  const nodeCallout = useMemo(() => {
    const isVi = locale === 'vi';
    switch (selectedNode) {
      case 'mic':
        return {
          tag: isVi ? 'MIC TỤ ĐIỆN UPLINK' : 'CONDENSER UPLINK MIC',
          detail: isVi
            ? `Cửa sổ VAD ${vadWindowMs}ms · Thu âm thực -18 dBFS · Chống vọng >70%`
            : `Silero ${vadWindowMs}ms VAD · Cardioid -18 dBFS · Jaccard Echo Guard`,
        };
      case 'speaker':
        return {
          tag: isVi ? 'LOA KIỂM ÂM AGENT-TTS' : 'AGENT-TTS STUDIO MONITOR',
          detail: isVi
            ? `${mode === 'native_s2s' ? 'S2S Gốc' : 'Chuỗi nối tiếp'} ${p50Ms.toFixed(0)}ms · MOS ${mosScore.toFixed(2)}`
            : `${mode === 'native_s2s' ? 'Native S2S' : 'Cascaded'} ${p50Ms.toFixed(0)}ms · G.107 MOS ${mosScore.toFixed(2)}`,
        };
      case 'buffer':
        return {
          tag: isVi ? 'BỘ ĐỆM NETEQ & OPUS FEC' : 'WEBRTC NETEQ & OPUS PLC',
          detail: isVi
            ? `Đích ${jitterSim.target_buffer_ms.toFixed(0)}ms · FEC ${opusFecEnabled ? 'BẬT' : 'TẮT'} · Tổn hao ${packetLossPct.toFixed(1)}%`
            : `Target ${jitterSim.target_buffer_ms.toFixed(0)}ms · LBRR FEC ${opusFecEnabled ? 'ON' : 'OFF'} · Loss ${packetLossPct.toFixed(1)}%`,
        };
      case 'iris':
      default:
        return {
          tag: isVi ? 'MẶT PHẲNG TRIỆT NGẮT LỜI' : 'BARGE-IN CANCELLATION IRIS',
          detail: isVi
            ? `Tắt hàm mũ ${fadeOutRampMs}ms (-40 dB) · AEC ERLE ${aecErleDb} dB (${bargeIn.aec_guard_healthy ? 'KHÓA' : 'RÒ RỈ'})`
            : `${fadeOutRampMs}ms Exp -40 dB Fade · AEC ERLE ${aecErleDb} dB (${bargeIn.aec_guard_healthy ? 'LOCKED' : 'BLEED'})`,
        };
    }
  }, [
    locale,
    selectedNode,
    vadWindowMs,
    mode,
    p50Ms,
    mosScore,
    jitterSim.target_buffer_ms,
    opusFecEnabled,
    packetLossPct,
    fadeOutRampMs,
    aecErleDb,
    bargeIn.aec_guard_healthy,
  ]);

  const adjustZoom = (delta: number): void => {
    stopTourGracefully();
    const next = Math.max(0.62, Math.min(1.55, Math.round((zoomRef.current + delta) * 100) / 100));
    zoomRef.current = next;
    setZoomScale(next);
    runtimeRef.current?.requestImmediateRender();
  };

  const handleToggleSound = (): void => {
    const foley = foleyRef.current;
    if (!foley) return;
    const next = foley.toggle();
    setSoundEnabled(next);
  };

  const handleToggleGuidedTour = (): void => {
    if (tourRef.current.active) {
      stopTourGracefully();
      runtimeRef.current?.requestImmediateRender();
      return;
    }
    const curPos = camPosCurrentRef.current;
    const curTarget = camTargetCurrentRef.current;
    const started = startGuidedTour(
      [curPos.x, curPos.y, curPos.z],
      [curTarget.x, curTarget.y, curTarget.z],
      0,
    );
    tourRef.current = started;
    const firstStop = getGuidedTourStop(0);
    const syncedDirector = selectDirectorPhase(directorRef.current, firstStop.linkedPhase, true);
    directorRef.current = syncedDirector;
    studioRef.current?.setActivityState(syncedDirector.phase, syncedDirector.phaseElapsedSec);
    foleyRef.current?.triggerTourStopCue(0);
    setTourActive(true);
    setTourStopIndex(0);
    setActivePhase(firstStop.linkedPhase);
    setAutoCycle(false);
    runtimeRef.current?.requestImmediateRender();
  };

  const handleJumpTourStop = (stopIndex: number): void => {
    const curPos = camPosCurrentRef.current;
    const curTarget = camTargetCurrentRef.current;
    const jumped = jumpGuidedTourStop(
      tourRef.current,
      [curPos.x, curPos.y, curPos.z],
      [curTarget.x, curTarget.y, curTarget.z],
      stopIndex,
    );
    tourRef.current = jumped;
    const stop = getGuidedTourStop(stopIndex);
    const syncedDirector = selectDirectorPhase(directorRef.current, stop.linkedPhase, true);
    directorRef.current = syncedDirector;
    studioRef.current?.setActivityState(syncedDirector.phase, syncedDirector.phaseElapsedSec);
    if (stop.linkedPhase === 'barge_in') {
      studioRef.current?.triggerBargeIn();
    }
    foleyRef.current?.triggerTourStopCue(stop.index);
    setTourActive(true);
    setTourStopIndex(stop.index);
    setActivePhase(stop.linkedPhase);
    setAutoCycle(false);
    runtimeRef.current?.requestImmediateRender();
  };

  const handleSelectActivityPhase = (phase: DuplexActivityPhaseId): void => {
    const next = selectDirectorPhase(directorRef.current, phase, true);
    directorRef.current = next;
    setActivePhase(next.phase);
    setAutoCycle(next.autoCycle);
    studioRef.current?.setActivityState(next.phase, next.phaseElapsedSec);
    if (phase === 'barge_in') {
      onFireBargeInRef.current();
    }
    runtimeRef.current?.requestImmediateRender();
  };

  const handleToggleAutoCycle = (): void => {
    const next = toggleDirectorAutoCycle(directorRef.current);
    directorRef.current = next;
    setAutoCycle(next.autoCycle);
  };

  const activePhaseDescriptor = getPhaseDescriptor(activePhase);
  const activeTourStop = getGuidedTourStop(tourStopIndex);

  const stateSummaryBadge = useMemo(() => {
    const lightTag =
      lighting === 'walnut'
        ? locale === 'vi'
          ? 'WALNUT'
          : 'WALNUT'
        : locale === 'vi'
          ? 'OBSIDIAN'
          : 'OBSIDIAN';
    const cutTag = tourActive
      ? `TOUR ${activeTourStop.stepCode}/04`
      : cutaway
        ? locale === 'vi'
          ? 'CẮT NETEQ'
          : 'CUTAWAY'
        : cameraPreset;
    const modeTag = mode === 'native_s2s' ? 'S2S 255MS' : 'CASC 980MS';
    return `${lightTag} · ${cutTag} · ${modeTag}${bargeInNonce > 0 ? ` · #${bargeInNonce}` : ''}`;
  }, [lighting, tourActive, activeTourStop.stepCode, cutaway, cameraPreset, mode, bargeInNonce, locale]);

  return (
    <section className="acoustic-stage-card" aria-label="3D Broadcast Acoustic Studio">
      <div className="stage-hud-top">
        <div className="stage-hud-brand">
          <span className="stage-kicker">
            {locale === 'vi' ? 'BUỒNG SONG CÔNG 3D' : 'ANECHOIC DUPLEX'}
          </span>
          <span
            className={`stage-status-pill ${bargeIn.aec_guard_healthy ? 'pill-nominal' : 'pill-fault'}`}
            data-testid="stage-status-pill"
          >
            {stateSummaryBadge}
          </span>
        </div>

        <div className="stage-hud-controls" role="toolbar" aria-label="3D Studio Controls">
          <span
            className={`fps-telemetry-pill ${isPaused ? 'paused' : ''}`}
            data-testid="unified-fps-pill"
            title={locale === 'vi' ? 'Đo đạc khung hình thống nhất' : 'Unified CPU/WebGL2 Frame Telemetry'}
          >
            <span className="fps-dot" aria-hidden="true" />
            <span ref={fpsSpanRef}>60 FPS · 1.8ms | SW</span>
          </span>

          <button
            type="button"
            className={`stage-pill-btn stage-pill-with-icon ${tourActive ? 'active-cyan' : ''}`}
            onClick={handleToggleGuidedTour}
            aria-pressed={tourActive}
            data-testid="btn-guided-tour"
            title={
              locale === 'vi'
                ? 'Tham quan 4 góc máy điện ảnh (kéo chuột để hủy)'
                : '4-Stop Guided Cinematic Camera Tour (drag to exit)'
            }
          >
            <TourIconSvg />
            <span>
              {tourActive
                ? `Tour ${tourStopIndex + 1}/4`
                : locale === 'vi'
                  ? 'Tour 3D'
                  : 'Tour'}
            </span>
          </button>

          <button
            type="button"
            className={`stage-pill-btn stage-pill-with-icon ${soundEnabled ? 'active-gold' : ''}`}
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
            data-testid="btn-studio-sound"
            title={
              locale === 'vi'
                ? 'Âm thanh phòng thu Web Audio thủ tục (mặc định tắt)'
                : 'Procedural Web Audio Duplex Studio Foley (muted by default)'
            }
          >
            <SoundIconSvg enabled={soundEnabled} />
            <span>
              {soundEnabled
                ? locale === 'vi'
                  ? 'Âm Thanh: BẬT'
                  : 'Sound: ON'
                : locale === 'vi'
                  ? 'Âm Thanh: TẮT'
                  : 'Sound: OFF'}
            </span>
          </button>

          <button
            type="button"
            className={`stage-pill-btn ${lighting === 'obsidian' ? 'active-cyan' : ''}`}
            onClick={onToggleLighting}
            data-testid="btn-toggle-lighting"
          >
            {lighting === 'walnut'
              ? locale === 'vi'
                ? 'Đêm'
                : 'Obsidian'
              : locale === 'vi'
                ? 'Walnut'
                : 'Walnut'}
          </button>

          {CAMERA_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              className={`stage-pill-btn ${!tourActive && cameraPreset === btn.id && !cutaway ? 'active-gold' : ''}`}
              onClick={() => {
                stopTourGracefully();
                onSelectCameraPreset(btn.id);
              }}
            >
              {locale === 'vi' ? btn.vi : btn.en}
            </button>
          ))}

          <button
            type="button"
            className={`stage-pill-btn ${!tourActive && cutaway ? 'active-gold' : ''}`}
            onClick={() => {
              stopTourGracefully();
              onToggleCutaway();
            }}
            data-testid="btn-toggle-cutaway"
          >
            {cutaway
              ? locale === 'vi'
                ? 'Đóng cắt'
                : 'Seal'
              : locale === 'vi'
                ? 'Mặt cắt'
                : 'Cutaway'}
          </button>

          <div className="stage-zoom-group" role="group" aria-label="3D Camera Zoom">
            <button
              type="button"
              className="stage-icon-btn"
              onClick={() => adjustZoom(-0.14)}
              aria-label="Zoom in 3D camera"
              title="Zoom In (Ctrl+Scroll)"
            >
              +
            </button>
            <button
              type="button"
              className="stage-icon-btn"
              onClick={() => adjustZoom(0.14)}
              aria-label="Zoom out 3D camera"
              title="Zoom Out (Ctrl+Scroll)"
            >
              -
            </button>
            <button
              type="button"
              className={`stage-icon-btn ${isPaused ? 'active-gold' : ''}`}
              onClick={onTogglePause}
              aria-pressed={isPaused}
              title={locale === 'vi' ? 'Tạm dừng / Chạy (Space)' : 'Pause / Play 3D (Space)'}
            >
              {isPaused ? (locale === 'vi' ? 'Chạy' : 'Play') : locale === 'vi' ? 'Dừng' : 'Pause'}
            </button>
            <button
              type="button"
              className="stage-icon-btn"
              onClick={() => {
                stopTourGracefully();
                onResetView();
              }}
              title={locale === 'vi' ? 'Đặt lại góc nhìn (R)' : 'Reset View (R)'}
            >
              {locale === 'vi' ? 'Gốc' : 'Reset'}
            </button>
          </div>
        </div>
      </div>

      <div
        className="stage-director-bar"
        role="toolbar"
        aria-label={
          locale === 'vi'
            ? 'Thanh điều khiển hội thoại song công trực tiếp'
            : 'Full-Duplex Live Conversation Bar'
        }
      >
        <div className="director-phase-group" role="group" aria-label="Full-Duplex Phases">
          <span className="director-kicker">
            {locale === 'vi' ? 'HỘI THOẠI SỐNG' : 'LIVE DUPLEX'}
          </span>
          {DUPLEX_ACTIVITY_PHASES.map((phase) => {
            const isActive = activePhase === phase.id;
            return (
              <button
                key={phase.id}
                type="button"
                className={`director-phase-btn accent-${phase.accent} ${isActive ? 'active' : ''}`}
                aria-pressed={isActive}
                data-testid={`btn-phase-${phase.id}`}
                onClick={() => handleSelectActivityPhase(phase.id)}
              >
                <span className="director-phase-dot" aria-hidden="true" />
                <span className="director-step-code">{phase.stepCode}</span>
                <span>{locale === 'vi' ? phase.labelVi : phase.labelEn}</span>
              </button>
            );
          })}
        </div>

        <div className="director-meta-group">
          <span
            className={`director-live-badge accent-${activePhaseDescriptor.accent}`}
            data-testid="director-live-badge"
          >
            {locale === 'vi' ? activePhaseDescriptor.badgeVi : activePhaseDescriptor.badgeEn}
          </span>
          <button
            type="button"
            className={`stage-pill-btn director-auto-btn ${autoCycle ? 'active-cyan' : ''}`}
            aria-pressed={autoCycle}
            data-testid="btn-director-autocycle"
            onClick={handleToggleAutoCycle}
          >
            {locale === 'vi'
              ? autoCycle
                ? 'Tự động: BẬT'
                : 'Tự động: TẮT'
              : autoCycle
                ? 'Auto-Cycle: ON'
                : 'Auto-Cycle: OFF'}
          </button>
        </div>
      </div>

      {webglFailed ? (
        <div className="webgl-fallback">
          <div className="fallback-title">WEBGL2 UNAVAILABLE // DETERMINISTIC DSP TWIN ACTIVE</div>
        </div>
      ) : (
        <div className="acoustic-viewport-wrap">
          <div
            ref={mountRef}
            className="acoustic-canvas-mount"
            title={
              locale === 'vi'
                ? 'Kéo để xoay 3D · Nhấp vật thể để kiểm tra · Ctrl+Cuộn để thu phóng'
                : 'Drag to orbit · Click mic/iris/buffer to inspect · Ctrl+Scroll to zoom'
            }
          />

          {tourActive && (
            <div
              className="guided-tour-caption"
              role="status"
              aria-live="polite"
              data-testid="guided-tour-caption"
            >
              <div className="guided-tour-head">
                <span className="guided-tour-step-pill">
                  TOUR {activeTourStop.stepCode}/04
                </span>
                <strong className="guided-tour-title">
                  {locale === 'vi' ? activeTourStop.titleVi : activeTourStop.titleEn}
                </strong>
                <div className="guided-tour-stops" role="group" aria-label="Tour Stops">
                  {GUIDED_TOUR_STOPS.map((stop) => (
                    <button
                      key={stop.id}
                      type="button"
                      className={`guided-tour-dot-btn ${stop.index === tourStopIndex ? 'active' : ''}`}
                      onClick={() => handleJumpTourStop(stop.index)}
                      aria-label={locale === 'vi' ? stop.titleVi : stop.titleEn}
                    >
                      {stop.stepCode}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="guided-tour-exit-btn"
                    onClick={stopTourGracefully}
                    aria-label={locale === 'vi' ? 'Thoát tham quan' : 'Exit guided tour'}
                  >
                    {locale === 'vi' ? 'Thoát' : 'Exit'}
                  </button>
                </div>
              </div>
              <p className="guided-tour-copy">
                {locale === 'vi' ? activeTourStop.captionVi : activeTourStop.captionEn}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="stage-hud-bottom">
        <div className="stage-node-callout" role="status" aria-live="polite">
          <div className="node-selector-pills">
            {(
              [
                ['mic', locale === 'vi' ? 'Mic STT' : 'Mic STT'],
                ['iris', locale === 'vi' ? 'Lõi VAD' : 'VAD Iris'],
                ['buffer', locale === 'vi' ? 'NetEQ' : 'NetEQ'],
                ['speaker', locale === 'vi' ? 'Loa TTS' : 'TTS Mon'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`node-chip ${selectedNode === id ? 'active' : ''}`}
                onClick={() => setSelectedNode(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="node-callout-copy">
            <strong className="node-callout-tag">{nodeCallout.tag}:</strong>{' '}
            <span>{nodeCallout.detail}</span>
          </div>
        </div>

        <div className="stage-action-bar">
          <button
            type="button"
            className="btn-barge-hero"
            onClick={onFireBargeIn}
            data-testid="btn-fire-barge-in"
          >
            {locale === 'vi' ? 'Ngắt lời Barge-In' : 'Fire Human Barge-In'}
            {bargeInNonce > 0 ? ` #${bargeInNonce}` : ` (${bargeIn.effective_cut_ms.toFixed(0)}ms)`}
          </button>

          <div className="stage-seg-group" role="group" aria-label="Pipeline Mode">
            <button
              type="button"
              className={`stage-seg-btn ${mode === 'native_s2s' ? 'active' : ''}`}
              onClick={() => onSelectMode('native_s2s')}
            >
              {locale === 'vi' ? 'S2S Gốc 255ms' : 'Native S2S 255ms'}
            </button>
            <button
              type="button"
              className={`stage-seg-btn ${mode === 'cascaded' ? 'active-warn' : ''}`}
              onClick={() => onSelectMode('cascaded')}
            >
              {locale === 'vi' ? 'Chuỗi 980ms' : 'Cascaded 980ms'}
            </button>
          </div>

          <button
            type="button"
            className={`stage-pill-btn ${opusFecEnabled ? 'active-cyan' : ''}`}
            onClick={onToggleOpusFec}
          >
            {opusFecEnabled ? 'Opus FEC: ON' : 'Opus FEC: OFF'}
          </button>
        </div>
      </div>
    </section>
  );
};

export default AcousticStudioStage;
