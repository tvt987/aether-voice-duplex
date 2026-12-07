import React, {
  Suspense,
  lazy,
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { DeepLabTab } from './components/DeepWorkbench';
import { StudioSkeleton } from './components/StudioSkeleton';
import {
  evaluateSlaGate,
  simulateBargeIn,
  simulateLatencyWaterfall,
  simulateWebRtcJitter,
  type EdgeRegionId,
  type GpuTierId,
  type IceTransportMode,
  type PipelineMode,
  type SipCodecMode,
} from './engines/duplexEngine';
import { TRANSLATIONS, type Locale } from './i18n/translations';
import type { StudioCameraPreset, StudioLighting } from './scene/buildAcousticStudio';
import { matchStudioShortcut } from './utils/studioMotion';

const AcousticStudioStage = lazy(() => import('./components/AcousticStudioStage'));
const DeepWorkbench = lazy(() => import('./components/DeepWorkbench'));
const ProjectDocsDrawer = lazy(() => import('./components/ProjectDocsDrawer'));

const DEEP_TABS: readonly DeepLabTab[] = ['WATERFALL', 'NETEQ', 'EOQ', 'EDGE', 'SLA'];

const STAGE_COLORS: Readonly<Record<string, string>> = {
  vad: '#22d3ee',
  asr: '#fb923c',
  llm: '#f59e0b',
  tts: '#eab308',
  s2s_model: '#eab308',
  webrtc: '#34d399',
};

export const App: React.FC = () => {
  const [locale, setLocale] = useState<Locale>('en');
  const [lighting, setLighting] = useState<StudioLighting>('walnut');
  const [cutaway, setCutaway] = useState<boolean>(false);
  const [cameraPreset, setCameraPreset] = useState<StudioCameraPreset>('HERO');
  const [activeDeepTab, setActiveDeepTab] = useState<DeepLabTab>('WATERFALL');
  const [deferWorkbenchReady, setDeferWorkbenchReady] = useState<boolean>(false);

  // Shared Full-Duplex S2S & WebRTC NetEQ DSP Parameters
  const [mode, setMode] = useState<PipelineMode>('native_s2s');
  const [jitterMs, setJitterMs] = useState<number>(20);
  const [networkRttMs, setNetworkRttMs] = useState<number>(30);
  const [packetLossPct, setPacketLossPct] = useState<number>(1.0);
  const [burstRatio, setBurstRatio] = useState<number>(1.3);
  const [opusFecEnabled, setOpusFecEnabled] = useState<boolean>(true);
  const [modelLoadFactor, setModelLoadFactor] = useState<number>(1.0);

  // 50ms Silero VAD & AEC ERLE Parameters
  const [vadWindowMs, setVadWindowMs] = useState<number>(50);
  const [fadeOutRampMs, setFadeOutRampMs] = useState<number>(80);
  const [aecErleDb, setAecErleDb] = useState<number>(26);
  const [speechEnergyDbfs, setSpeechEnergyDbfs] = useState<number>(-18);
  const [aiPlaybackDbfs] = useState<number>(-14);
  const [vadThresholdDbfs] = useState<number>(-34);

  // Global Edge SFU, TURN-TLS, SIP PSTN & Voice FinOps Parameters
  const [callerRegion, setCallerRegion] = useState<EdgeRegionId>('sg-asia');
  const [sfuRegion, setSfuRegion] = useState<EdgeRegionId>('sg-asia');
  const [iceTransport, setIceTransport] = useState<IceTransportMode>('direct_ice_udp');
  const [turnFallbackPct, setTurnFallbackPct] = useState<number>(18);
  const [pstnSipEnabled, setPstnSipEnabled] = useState<boolean>(false);
  const [sipCodec, setSipCodec] = useState<SipCodecMode>('g711_ulaw');
  const [concurrentCalls, setConcurrentCalls] = useState<number>(1000);
  const [gpuTier, setGpuTier] = useState<GpuTierId>('h100_80gb');
  const [utilizationTargetPct, setUtilizationTargetPct] = useState<number>(72);

  // Interactive 3D State
  const [isScenePaused, setIsScenePaused] = useState<boolean>(false);
  const [cameraResetSeq, setCameraResetSeq] = useState<number>(0);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [bargeInNonce, setBargeInNonce] = useState<number>(0);
  const [copyFeedback, setCopyFeedback] = useState<string>('');

  const t = TRANSLATIONS[locale];
  const isVi = locale === 'vi';

  // Strictly defer workbench-deep chunk +240ms after initial hero paint
  useEffect(() => {
    const timer = window.setTimeout(() => {
      startTransition(() => {
        setDeferWorkbenchReady(true);
      });
    }, 240);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent): void => {
      const action = matchStudioShortcut(ev, DEEP_TABS.length);
      if (!action) return;
      switch (action.type) {
        case 'tab':
          startTransition(() => setActiveDeepTab(DEEP_TABS[action.index]));
          break;
        case 'togglePlay':
          ev.preventDefault();
          setIsScenePaused((prev) => !prev);
          break;
        case 'resetCamera':
          setCutaway(false);
          setCameraPreset('HERO');
          setCameraResetSeq((n) => n + 1);
          break;
        case 'toggleLocale':
          startTransition(() => setLocale((prev) => (prev === 'en' ? 'vi' : 'en')));
          break;
        case 'toggleShortcuts':
          setShowShortcuts((prev) => !prev);
          break;
        case 'closeShortcuts':
          setShowShortcuts(false);
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Wave 19F INP Hardening: keep urgent slider thumbs immediate while deferring
  // coupled AEC / VAD / WebRTC NetEQ / ITU-T G.107 SLA matrix computations (<16ms INP)
  const rawDspParams = useMemo(
    () => ({
      mode,
      jitterMs,
      networkRttMs,
      packetLossPct,
      burstRatio,
      opusFecEnabled,
      modelLoadFactor,
      vadWindowMs,
      fadeOutRampMs,
      aecErleDb,
      speechEnergyDbfs,
      aiPlaybackDbfs,
      vadThresholdDbfs,
    }),
    [
      mode,
      jitterMs,
      networkRttMs,
      packetLossPct,
      burstRatio,
      opusFecEnabled,
      modelLoadFactor,
      vadWindowMs,
      fadeOutRampMs,
      aecErleDb,
      speechEnergyDbfs,
      aiPlaybackDbfs,
      vadThresholdDbfs,
    ],
  );
  const deferredDsp = useDeferredValue(rawDspParams);

  const waterfall = useMemo(
    () =>
      simulateLatencyWaterfall({
        mode: deferredDsp.mode,
        jitter_ms: deferredDsp.jitterMs,
        network_rtt_ms: deferredDsp.networkRttMs,
        packet_loss_pct: deferredDsp.packetLossPct,
        opus_fec_enabled: deferredDsp.opusFecEnabled,
        model_load_factor: deferredDsp.modelLoadFactor,
      }),
    [
      deferredDsp.mode,
      deferredDsp.jitterMs,
      deferredDsp.networkRttMs,
      deferredDsp.packetLossPct,
      deferredDsp.opusFecEnabled,
      deferredDsp.modelLoadFactor,
    ],
  );

  const bargeIn = useMemo(
    () =>
      simulateBargeIn({
        pipeline_mode: deferredDsp.mode,
        vad_window_ms: deferredDsp.vadWindowMs,
        fade_out_ramp_ms: deferredDsp.fadeOutRampMs,
        speech_energy_dbfs: deferredDsp.speechEnergyDbfs,
        ai_playback_dbfs: deferredDsp.aiPlaybackDbfs,
        aec_erle_db: deferredDsp.aecErleDb,
        vad_threshold_dbfs: deferredDsp.vadThresholdDbfs,
      }),
    [
      deferredDsp.mode,
      deferredDsp.vadWindowMs,
      deferredDsp.fadeOutRampMs,
      deferredDsp.speechEnergyDbfs,
      deferredDsp.aiPlaybackDbfs,
      deferredDsp.aecErleDb,
      deferredDsp.vadThresholdDbfs,
    ],
  );

  const jitterSim = useMemo(
    () =>
      simulateWebRtcJitter({
        jitter_ms: deferredDsp.jitterMs,
        packet_loss_pct: deferredDsp.packetLossPct,
        burst_ratio: deferredDsp.burstRatio,
        opus_fec_enabled: deferredDsp.opusFecEnabled,
        frame_duration_ms: 20,
        network_rtt_ms: deferredDsp.networkRttMs,
      }),
    [
      deferredDsp.jitterMs,
      deferredDsp.packetLossPct,
      deferredDsp.burstRatio,
      deferredDsp.opusFecEnabled,
      deferredDsp.networkRttMs,
    ],
  );

  const slaAudit = useMemo(
    () =>
      evaluateSlaGate({
        mode: deferredDsp.mode,
        jitter_ms: deferredDsp.jitterMs,
        network_rtt_ms: deferredDsp.networkRttMs,
        packet_loss_pct: deferredDsp.packetLossPct,
        burst_ratio: deferredDsp.burstRatio,
        opus_fec_enabled: deferredDsp.opusFecEnabled,
        model_load_factor: deferredDsp.modelLoadFactor,
        vad_window_ms: deferredDsp.vadWindowMs,
        fade_out_ramp_ms: deferredDsp.fadeOutRampMs,
        speech_energy_dbfs: deferredDsp.speechEnergyDbfs,
        ai_playback_dbfs: deferredDsp.aiPlaybackDbfs,
        aec_erle_db: deferredDsp.aecErleDb,
        vad_threshold_dbfs: deferredDsp.vadThresholdDbfs,
      }),
    [deferredDsp],
  );

  const handleFireBargeIn = (): void => {
    setBargeInNonce((n) => n + 1);
  };

  const handleToggleCutaway = (): void => {
    startTransition(() => {
      setCutaway((prev) => {
        const next = !prev;
        setCameraPreset(next ? 'CUTAWAY' : 'HERO');
        return next;
      });
    });
  };

  const handleSelectCameraPreset = (preset: StudioCameraPreset): void => {
    startTransition(() => {
      if (preset !== 'CUTAWAY') {
        setCutaway(false);
      }
      setCameraPreset(preset);
    });
  };

  const handleCopyText = async (label: string, content: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(content);
      setCopyFeedback(`${label} ${t.copiedSuffix}`);
    } catch {
      setCopyFeedback(`${label} ${t.copyManualSuffix}`);
    }
    window.setTimeout(() => setCopyFeedback(''), 2400);
  };

  const handleDownloadFile = (filename: string, content: string, mime: string): void => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const applySlaPassBaseline = (): void => {
    startTransition(() => {
      setMode('native_s2s');
      setJitterMs(20);
      setNetworkRttMs(30);
      setPacketLossPct(1.0);
      setBurstRatio(1.3);
      setOpusFecEnabled(true);
      setModelLoadFactor(1.0);
      setVadWindowMs(50);
      setFadeOutRampMs(80);
      setAecErleDb(26);
      setSpeechEnergyDbfs(-18);
      setCameraPreset('HERO');
      setCutaway(false);
    });
  };

  const injectCascadedEchoFault = (): void => {
    startTransition(() => {
      setMode('cascaded');
      setJitterMs(55);
      setNetworkRttMs(85);
      setPacketLossPct(6.5);
      setBurstRatio(1.9);
      setOpusFecEnabled(false);
      setModelLoadFactor(1.25);
      setVadWindowMs(90);
      setFadeOutRampMs(110);
      setAecErleDb(10);
      setCameraPreset('IRIS');
    });
  };

  // Instant anchor jump inside explicit button click handler (zero scroll-trap, zero unpainted void)
  const scrollToDeepWorkbench = (): void => {
    const el = document.getElementById('deep-dsp-workbench');
    if (el) {
      el.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  };

  const sessionMos = Math.min(waterfall.active.mos_score, jitterSim.mos_score);
  const slaColorClass =
    slaAudit.overall_status === 'PASS'
      ? 'tele-emerald'
      : slaAudit.overall_status === 'DEGRADED'
        ? 'tele-amber'
        : 'tele-crimson';

  return (
    <div className="studio-shell">
      {/* Compact 48px Abbey-Road Mastering Masthead (<= 52px, zero pre-canvas KPI bloat) */}
      <header className="studio-masthead">
        <div className="masthead-brand">
          <span className="masthead-emblem" aria-hidden="true" />
          <div className="masthead-titles">
            <h1 className="masthead-title">AETHER VOICE DUPLEX</h1>
            <span className="masthead-sub">
              {isVi ? 'BẢN SAO SỐ · S2S SONG CÔNG' : 'LIVE API | DETERMINISTIC TWIN'}
            </span>
          </div>
        </div>

        <div className="masthead-kpis" aria-label="Live Mouth-to-Ear Telemetry">
          <span className="masthead-kpi">
            <em>P50</em>
            <strong className={waterfall.active.p50_e2e_ms <= 350 ? 'tele-cyan' : 'tele-amber'}>
              {waterfall.active.p50_e2e_ms.toFixed(0)}ms
            </strong>
          </span>
          <span className="masthead-kpi">
            <em>MOS</em>
            <strong className={sessionMos >= 3.8 ? 'tele-emerald' : 'tele-amber'}>
              {sessionMos.toFixed(2)}
            </strong>
          </span>
          <span className="masthead-kpi">
            <em>{isVi ? 'NGẮT' : 'CUT'}</em>
            <strong className={bargeIn.effective_cut_ms <= 120 ? 'tele-emerald' : 'tele-crimson'}>
              {bargeIn.effective_cut_ms.toFixed(0)}ms
            </strong>
          </span>
          <span className="masthead-kpi">
            <em>ERLE</em>
            <strong className={bargeIn.aec_guard_healthy ? 'tele-cyan' : 'tele-crimson'}>
              {aecErleDb}dB
            </strong>
          </span>
          <span className="masthead-kpi">
            <em>SLA</em>
            <strong className={slaColorClass}>
              {slaAudit.passed_gates}/{slaAudit.total_gates}
            </strong>
          </span>
        </div>

        <div className="masthead-actions">
          <Suspense fallback={null}>
            <ProjectDocsDrawer locale={locale} />
          </Suspense>
          <div className="locale-toggle" role="group" aria-label="Language Switcher">
            <button
              type="button"
              className={`locale-btn ${locale === 'en' ? 'active' : ''}`}
              aria-pressed={locale === 'en'}
              onClick={() => startTransition(() => setLocale('en'))}
            >
              EN
            </button>
            <button
              type="button"
              className={`locale-btn ${locale === 'vi' ? 'active' : ''}`}
              aria-pressed={locale === 'vi'}
              onClick={() => startTransition(() => setLocale('vi'))}
            >
              VI
            </button>
          </div>
          <button
            type="button"
            className={`shortcut-trigger-btn ${showShortcuts ? 'active' : ''}`}
            aria-expanded={showShortcuts}
            aria-label={isVi ? 'Phím tắt Studio' : 'Studio Keyboard Shortcuts'}
            title={isVi ? 'Phím tắt (?)' : 'Keyboard Shortcuts (?)'}
            onClick={() => setShowShortcuts((prev) => !prev)}
          >
            ?
          </button>
        </div>
      </header>

      {/* Hero Row: Persistent >=72% 3D Broadcast Acoustic Studio + 324px Mastering Rack */}
      <main className="hero-studio-grid">
        <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={700} />}>
          <AcousticStudioStage
            locale={locale}
            lighting={lighting}
            onToggleLighting={() =>
              startTransition(() => setLighting((prev) => (prev === 'walnut' ? 'obsidian' : 'walnut')))
            }
            cutaway={cutaway}
            onToggleCutaway={handleToggleCutaway}
            cameraPreset={cameraPreset}
            onSelectCameraPreset={handleSelectCameraPreset}
            mode={mode}
            onSelectMode={(nextMode) => {
              startTransition(() => {
                setMode(nextMode);
                setCutaway(false);
                setCameraPreset(nextMode === 'cascaded' ? 'IRIS' : 'HERO');
              });
            }}
            opusFecEnabled={opusFecEnabled}
            onToggleOpusFec={() => startTransition(() => setOpusFecEnabled((v) => !v))}
            bargeIn={bargeIn}
            jitterSim={jitterSim}
            p50Ms={waterfall.active.p50_e2e_ms}
            mosScore={sessionMos}
            vadWindowMs={vadWindowMs}
            fadeOutRampMs={fadeOutRampMs}
            aecErleDb={aecErleDb}
            packetLossPct={packetLossPct}
            bargeInNonce={bargeInNonce}
            onFireBargeIn={handleFireBargeIn}
            isPaused={isScenePaused}
            onTogglePause={() => setIsScenePaused((prev) => !prev)}
            resetSeq={cameraResetSeq}
            onResetView={() => {
              setCutaway(false);
              setCameraPreset('HERO');
              setCameraResetSeq((n) => n + 1);
            }}
          />
        </Suspense>

        <aside className="hero-inspector-rack" aria-label="Mastering DSP Inspector">
          <div className="inspector-section">
            <div className="inspector-head">
              <span className="panel-eyebrow">
                {isVi ? 'NGÂN SÁCH ĐỘ TRỄ MIỆNG-ĐẾN-TAI' : 'MOUTH-TO-EAR E2E BUDGET'}
              </span>
              <span className={`hud-badge ${waterfall.active.p50_e2e_ms <= 300 ? 'badge-emerald' : 'badge-crimson'}`}>
                {waterfall.speedup_ratio.toFixed(2)}x
              </span>
            </div>

            <div className="stage-breakdown-bar" aria-label="Pipeline Stage Breakdown">
              {waterfall.active.stages.map((st) => {
                const pct = Math.max(6, (st.duration_ms / Math.max(1, waterfall.active.p50_e2e_ms)) * 100);
                return (
                  <span
                    key={st.key}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: STAGE_COLORS[st.category] ?? '#22d3ee',
                    }}
                    title={`${st.label}: ${st.duration_ms.toFixed(0)} ms`}
                  />
                );
              })}
            </div>

            <div className="stage-breakdown-legend">
              <span>
                {mode === 'native_s2s'
                  ? isVi
                    ? 'S2S Gốc'
                    : 'Native S2S'
                  : isVi
                    ? 'Chuỗi nối tiếp'
                    : 'Cascaded'}
                : <strong>{waterfall.active.p50_e2e_ms.toFixed(0)}ms</strong>
              </span>
              <span>
                P95: <strong>{waterfall.active.p95_e2e_ms.toFixed(0)}ms</strong>
              </span>
            </div>
          </div>

          <div className="param-list compact-params">
            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{isVi ? 'Cửa sổ Silero VAD' : 'Silero VAD Window'}</span>
                <span className="param-val">{vadWindowMs} ms</span>
              </div>
              <input
                type="range"
                className="studio-range"
                min={15}
                max={200}
                step={5}
                value={vadWindowMs}
                onChange={(e) => setVadWindowMs(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{isVi ? 'Tắt hàm mũ -40 dB' : 'Exp Fade-Out Ramp'}</span>
                <span className="param-val">{fadeOutRampMs} ms</span>
              </div>
              <input
                type="range"
                className="studio-range range-amber"
                min={20}
                max={180}
                step={5}
                value={fadeOutRampMs}
                onChange={(e) => setFadeOutRampMs(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{isVi ? 'Triệt vọng AEC ERLE' : 'AEC ERLE Guard'}</span>
                <span className="param-val">{aecErleDb} dB</span>
              </div>
              <input
                type="range"
                className="studio-range range-emerald"
                min={4}
                max={42}
                step={1}
                value={aecErleDb}
                onChange={(e) => setAecErleDb(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{isVi ? 'Độ rung RTP Jitter' : 'RTP Arrival Jitter'}</span>
                <span className="param-val">{jitterMs} ms</span>
              </div>
              <input
                type="range"
                className="studio-range"
                min={2}
                max={110}
                step={2}
                value={jitterMs}
                onChange={(e) => setJitterMs(Number(e.target.value))}
              />
            </label>

            <label className="param-item">
              <div className="param-top">
                <span className="param-label">{isVi ? 'Tỷ lệ mất gói RTP' : 'RTP Packet Loss'}</span>
                <span className="param-val">{packetLossPct.toFixed(1)}%</span>
              </div>
              <input
                type="range"
                className="studio-range range-amber"
                min={0}
                max={15}
                step={0.5}
                value={packetLossPct}
                onChange={(e) => setPacketLossPct(Number(e.target.value))}
              />
            </label>
          </div>

          <div className="aec-meter-grid">
            <div className="mini-stat">
              <span className="mini-stat-label">{isVi ? 'VỌNG ÂM DƯ' : 'RESIDUAL ECHO'}</span>
              <span className={`mini-stat-val ${bargeIn.aec_guard_healthy ? 'tele-emerald' : 'tele-crimson'}`}>
                {bargeIn.residual_echo_dbfs.toFixed(1)} dBFS
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{isVi ? 'TỰ NGẮT GIẢ' : 'SELF-TRIGGER'}</span>
              <span className={`mini-stat-val ${bargeIn.echo_false_trigger_pct === 0 ? 'tele-emerald' : 'tele-crimson'}`}>
                {bargeIn.echo_false_trigger_pct.toFixed(1)}%
              </span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{isVi ? 'ĐỆM NETEQ' : 'NETEQ TARGET'}</span>
              <span className="mini-stat-val tele-cyan">{jitterSim.target_buffer_ms.toFixed(0)} ms</span>
            </div>
            <div className="mini-stat">
              <span className="mini-stat-label">{isVi ? 'PHỤC HỒI FEC' : 'FEC RECOVERY'}</span>
              <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovery_efficiency_pct.toFixed(0)}%</span>
            </div>
          </div>

          <div className="inspector-action-stack">
            <div className="inspector-preset-row">
              <button
                type="button"
                className="btn-studio active-amber"
                onClick={injectCascadedEchoFault}
                data-testid="btn-inject-echo-fault"
              >
                {isVi ? 'Bơm lỗi Vọng âm' : 'Inject Echo Fault'}
              </button>
              <button
                type="button"
                className="btn-studio active-emerald"
                onClick={applySlaPassBaseline}
                data-testid="btn-sla-baseline"
              >
                {isVi ? 'Chuẩn S2S 4/4' : 'SLA Baseline'}
              </button>
            </div>

            <button
              type="button"
              className="btn-workbench-jump"
              onClick={scrollToDeepWorkbench}
            >
              {isVi ? 'Xem Phân hệ bên dưới' : 'Below-Fold Modules'}
            </button>
          </div>
        </aside>
      </main>

      {/* Deferred Below-the-Fold Coupled DSP Workbench (1 lazy chunk, +240ms) */}
      {deferWorkbenchReady ? (
        <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={620} />}>
          <DeepWorkbench
            locale={locale}
            t={t}
            activeTab={activeDeepTab}
            onSelectTab={(tab) => startTransition(() => setActiveDeepTab(tab))}
            mode={mode}
            waterfall={waterfall}
            bargeIn={bargeIn}
            jitterSim={jitterSim}
            slaAudit={slaAudit}
            slaColorClass={slaColorClass}
            jitterMs={jitterMs}
            packetLossPct={packetLossPct}
            burstRatio={burstRatio}
            networkRttMs={networkRttMs}
            opusFecEnabled={opusFecEnabled}
            callerRegion={callerRegion}
            sfuRegion={sfuRegion}
            iceTransport={iceTransport}
            turnFallbackPct={turnFallbackPct}
            pstnSipEnabled={pstnSipEnabled}
            sipCodec={sipCodec}
            concurrentCalls={concurrentCalls}
            gpuTier={gpuTier}
            utilizationTargetPct={utilizationTargetPct}
            copyFeedback={copyFeedback}
            onSetJitterMs={setJitterMs}
            onSetPacketLossPct={setPacketLossPct}
            onSetBurstRatio={setBurstRatio}
            onSetNetworkRttMs={setNetworkRttMs}
            onToggleOpusFec={() => startTransition(() => setOpusFecEnabled((v) => !v))}
            onApplyBaseline={applySlaPassBaseline}
            onInjectFault={injectCascadedEchoFault}
            onSetCallerRegion={(r) => startTransition(() => setCallerRegion(r))}
            onSetSfuRegion={(r) => startTransition(() => setSfuRegion(r))}
            onSetIceTransport={(m) => startTransition(() => setIceTransport(m))}
            onSetTurnFallbackPct={setTurnFallbackPct}
            onTogglePstnSip={() => startTransition(() => setPstnSipEnabled((v) => !v))}
            onSetSipCodec={(c) => startTransition(() => setSipCodec(c))}
            onSetConcurrentCalls={setConcurrentCalls}
            onSetGpuTier={(g) => startTransition(() => setGpuTier(g))}
            onSetUtilizationTargetPct={setUtilizationTargetPct}
            onCopyText={(label, content) => void handleCopyText(label, content)}
            onDownloadFile={handleDownloadFile}
          />
        </Suspense>
      ) : (
        <div className="workbench-defer-shell" aria-hidden="true" />
      )}

      <footer className="studio-footer">
        <span>{t.footerLeft}</span>
        <span>{t.footerRight}</span>
      </footer>

      {showShortcuts && (
        <aside
          className="studio-shortcut-pill"
          role="dialog"
          aria-modal="true"
          aria-label={isVi ? 'Phím tắt Studio' : 'Studio Keyboard Shortcuts'}
        >
          <div className="shortcut-pill-head">
            <span className="shortcut-pill-title">
              {isVi ? 'PHÍM TẮT STUDIO' : 'STUDIO SHORTCUTS'}
            </span>
            <button
              type="button"
              className="stage-icon-btn"
              onClick={() => setShowShortcuts(false)}
              aria-label="Close shortcuts"
            >
              ESC
            </button>
          </div>
          <div className="shortcut-pill-grid">
            <span className="shortcut-item">
              <kbd>1-5</kbd> {isVi ? 'Đổi module Lab' : 'Switch lab modules'}
            </span>
            <span className="shortcut-item">
              <kbd>Space</kbd> {isVi ? 'Chạy / Dừng 3D' : 'Play / Pause 3D'}
            </span>
            <span className="shortcut-item">
              <kbd>R</kbd> {isVi ? 'Đặt lại góc nhìn' : 'Reset 3D camera'}
            </span>
            <span className="shortcut-item">
              <kbd>L</kbd> {isVi ? 'Đổi EN / VI' : 'Toggle EN / VI'}
            </span>
            <span className="shortcut-item">
              <kbd>Ctrl+Wheel</kbd> {isVi ? 'Thu phóng 3D' : 'Zoom 3D stage'}
            </span>
          </div>
        </aside>
      )}
    </div>
  );
};
