import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  readonly audioEnabled: boolean;
  readonly onToggleAudio: () => void;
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
  { id: 'HERO', en: 'Studio Hero', vi: 'Toàn cảnh' },
  { id: 'IRIS', en: 'VAD Iris', vi: 'Lõi VAD' },
  { id: 'MEL', en: 'Mel Deck', vi: 'Phổ Mel' },
  { id: 'TOP', en: 'Top-Down', vi: 'Trên cao' },
];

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
  audioEnabled,
  onToggleAudio,
  isPaused,
  onTogglePause,
  resetSeq,
  onResetView,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fpsSpanRef = useRef<HTMLSpanElement | null>(null);
  const runtimeRef = useRef<StudioStageRuntime | null>(null);
  const studioRef = useRef<AcousticStudioController | null>(null);

  const [selectedNode, setSelectedNode] = useState<Exclude<StudioPickId, null>>('iris');
  const [zoomScale, setZoomScale] = useState<number>(1.0);
  const [webglFailed, setWebglFailed] = useState<boolean>(false);
  const [activePhase, setActivePhase] = useState<DuplexActivityPhaseId>('human_speaks');
  const [autoCycle, setAutoCycle] = useState<boolean>(true);

  const directorRef = useRef<DuplexDirectorState>(
    createInitialDirectorState('human_speaks', true),
  );
  const orbitRef = useRef({ yaw: 0, pitch: 0 });
  const zoomRef = useRef<number>(1.0);
  zoomRef.current = zoomScale;

  const camPosCurrentRef = useRef(new THREE.Vector3(...CAMERA_POSES.HERO.position));
  const camTargetCurrentRef = useRef(new THREE.Vector3(...CAMERA_POSES.HERO.target));
  const presetRef = useRef<StudioCameraPreset>(cameraPreset);
  const pausedRef = useRef<boolean>(isPaused);
  pausedRef.current = isPaused;

  const onFireBargeInRef = useRef(onFireBargeIn);
  onFireBargeInRef.current = onFireBargeIn;

  const packetStatuses = useMemo<readonly StudioPacketStatus[]>(
    () => jitterSim.timeline.map((f) => f.status as StudioPacketStatus),
    [jitterSim.timeline],
  );

  useEffect(() => {
    presetRef.current = cameraPreset;
    orbitRef.current = { yaw: 0, pitch: 0 };
    const pose = CAMERA_POSES[cameraPreset];
    const nextPos = new THREE.Vector3(...pose.position);
    const nextTarget = new THREE.Vector3(...pose.target);
    camPosCurrentRef.current.lerp(nextPos, 0.72);
    camTargetCurrentRef.current.lerp(nextTarget, 0.78);
    runtimeRef.current?.requestImmediateRender();
    runtimeRef.current?.publishTelemetrySnapshot();
  }, [cameraPreset]);

  useEffect(() => {
    if (resetSeq > 0) {
      orbitRef.current = { yaw: 0, pitch: 0 };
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

    runtime.start((dt, elapsedSec) => {
      const activeDt = pausedRef.current ? 0 : dt;
      const pose = CAMERA_POSES[presetRef.current];
      desiredTarget.set(pose.target[0], pose.target[1], pose.target[2]);
      offsetVec.set(
        pose.position[0] - pose.target[0],
        pose.position[1] - pose.target[1],
        pose.position[2] - pose.target[2],
      );

      if (presetRef.current !== 'TOP') {
        const horizRadius = Math.hypot(offsetVec.x, offsetVec.z);
        const baseAzimuth = Math.atan2(offsetVec.x, offsetVec.z);
        const nextAzimuth = baseAzimuth + orbitRef.current.yaw;
        offsetVec.x = Math.sin(nextAzimuth) * horizRadius;
        offsetVec.z = Math.cos(nextAzimuth) * horizRadius;
        offsetVec.y = Math.max(0.35, offsetVec.y + orbitRef.current.pitch * 2.4);
      }
      offsetVec.multiplyScalar(zoomRef.current);
      desiredPos.copy(desiredTarget).add(offsetVec);

      const camAlpha = dt > 0 ? 1 - Math.exp(-10.5 * dt) : 1.0;
      camPosCurrentRef.current.lerp(desiredPos, camAlpha);
      camTargetCurrentRef.current.lerp(desiredTarget, camAlpha);
      camera.position.copy(camPosCurrentRef.current);
      camera.lookAt(camTargetCurrentRef.current);

      const prevDirector = directorRef.current;
      const nextDirector = pausedRef.current
        ? prevDirector
        : advanceDirectorState(prevDirector, activeDt);
      directorRef.current = nextDirector;
      if (nextDirector.phase !== prevDirector.phase) {
        setActivePhase(nextDirector.phase);
      }
      studio.setActivityState(nextDirector.phase, nextDirector.phaseElapsedSec);

      studio.update(activeDt, elapsedSec);
    });

    const canvas = runtime.renderer.domElement;
    let dragging = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent): void => {
      if (e.button !== 0) return;
      dragging = true;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      orbitRef.current.yaw = Math.max(-1.05, Math.min(1.05, orbitRef.current.yaw - dx * 0.005));
      orbitRef.current.pitch = Math.max(-0.32, Math.min(0.45, orbitRef.current.pitch + dy * 0.004));
    };

    const onPointerUp = (e: PointerEvent): void => {
      if (!dragging) return;
      dragging = false;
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

    const onWheel = (e: WheelEvent): void => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) {
        return;
      }
      e.preventDefault();
      const step = e.deltaY > 0 ? 1.09 : 0.92;
      const next = Math.max(0.62, Math.min(1.55, Math.round(zoomRef.current * step * 100) / 100));
      zoomRef.current = next;
      setZoomScale(next);
      runtime.requestImmediateRender();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    runtime.requestImmediateRender();
    runtime.publishTelemetrySnapshot();

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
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
    const next = Math.max(0.62, Math.min(1.55, Math.round((zoomRef.current + delta) * 100) / 100));
    zoomRef.current = next;
    setZoomScale(next);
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

  const stateSummaryBadge = useMemo(() => {
    const lightTag =
      lighting === 'walnut'
        ? locale === 'vi'
          ? 'GỖ ÓC CHÓ'
          : 'WALNUT STUDIO'
        : locale === 'vi'
          ? 'ĐÊM OBSIDIAN'
          : 'OBSIDIAN NIGHT';
    const cutTag = cutaway ? (locale === 'vi' ? 'MẶT CẮT NETEQ' : 'NETEQ CUTAWAY') : cameraPreset;
    const modeTag = mode === 'native_s2s' ? 'S2S 255MS' : 'CASC 980MS';
    return `${lightTag} · ${cutTag} · ${modeTag}${bargeInNonce > 0 ? ` · #${bargeInNonce}` : ''}`;
  }, [lighting, cutaway, cameraPreset, mode, bargeInNonce, locale]);

  return (
    <section className="acoustic-stage-card" aria-label="3D Broadcast Acoustic Studio">
      <div className="stage-hud-top">
        <div className="stage-hud-brand">
          <span className="stage-kicker">
            {locale === 'vi' ? 'BUỒNG ÂM HỌC SONG CÔNG 3D' : 'ANECHOIC DUPLEX CHAMBER'}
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
            className={`stage-pill-btn ${lighting === 'obsidian' ? 'active-cyan' : ''}`}
            onClick={onToggleLighting}
            data-testid="btn-toggle-lighting"
          >
            {lighting === 'walnut'
              ? locale === 'vi'
                ? 'Đêm Obsidian'
                : 'Obsidian Night'
              : locale === 'vi'
                ? 'Phòng Walnut'
                : 'Walnut Day'}
          </button>

          {CAMERA_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              className={`stage-pill-btn ${cameraPreset === btn.id && !cutaway ? 'active-gold' : ''}`}
              onClick={() => onSelectCameraPreset(btn.id)}
            >
              {locale === 'vi' ? btn.vi : btn.en}
            </button>
          ))}

          <button
            type="button"
            className={`stage-pill-btn ${cutaway ? 'active-gold' : ''}`}
            onClick={onToggleCutaway}
            data-testid="btn-toggle-cutaway"
          >
            {cutaway
              ? locale === 'vi'
                ? 'Đóng mặt cắt'
                : 'Seal Cutaway'
              : locale === 'vi'
                ? 'Mặt cắt NetEQ'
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
              onClick={onResetView}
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
        <div
          ref={mountRef}
          className="acoustic-canvas-mount"
          title={
            locale === 'vi'
              ? 'Kéo để xoay 3D · Nhấp vật thể để kiểm tra · Ctrl+Cuộn để thu phóng'
              : 'Drag to orbit · Click mic/iris/buffer to inspect · Ctrl+Scroll to zoom'
          }
        />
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

          <button
            type="button"
            className={`stage-pill-btn ${audioEnabled ? 'active-gold' : ''}`}
            onClick={onToggleAudio}
          >
            {audioEnabled
              ? locale === 'vi'
                ? 'Âm thanh: BẬT'
                : 'Synth: LIVE'
              : locale === 'vi'
                ? 'Âm thanh: TẮT'
                : 'Synth: MUTE'}
          </button>
        </div>
      </div>
    </section>
  );
};

export default AcousticStudioStage;
