import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { DuplexAudioSynthesizer } from "./audio/duplexAudioSynth";
import type { CameraPreset } from "./components/AcousticWaveguide3D";
import { StudioSkeleton } from "./components/StudioSkeleton";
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
} from "./engines/duplexEngine";
import { TRANSLATIONS, type Locale } from "./i18n/translations";
import { matchStudioShortcut } from "./utils/studioMotion";

const AcousticWaveguide3D = lazy(() => import("./components/AcousticWaveguide3D"));
const LatencyWaterfallSvg = lazy(() => import("./components/LatencyWaterfallSvg"));
const FadeEnvelopeSvg = lazy(() => import("./components/FadeEnvelopeSvg"));
const NetEqLabPanel = lazy(() => import("./components/NetEqLabPanel"));
const SlaGatePanel = lazy(() => import("./components/SlaGatePanel"));
const EdgeMediaRouterPanel = lazy(() => import("./components/EdgeMediaRouterPanel"));
const SemanticEndpointingPanel = lazy(() => import("./components/SemanticEndpointingPanel"));

type WorkbenchTab = "ARENA" | "NETEQ" | "SLA" | "EDGE" | "EOQ";
const WORKBENCH_TABS: readonly WorkbenchTab[] = ["ARENA", "NETEQ", "SLA", "EDGE", "EOQ"];

export const App: React.FC = () => {
  const [locale, setLocale] = useState<Locale>("en");
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("ARENA");

  // Shared Duplex S2S & WebRTC DSP Parameters
  const [mode, setMode] = useState<PipelineMode>("native_s2s");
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

  // Tab 04: Global Edge SFU, TURN-TLS, SIP PSTN & Voice FinOps Parameters
  const [callerRegion, setCallerRegion] = useState<EdgeRegionId>("sg-asia");
  const [sfuRegion, setSfuRegion] = useState<EdgeRegionId>("sg-asia");
  const [iceTransport, setIceTransport] = useState<IceTransportMode>("direct_ice_udp");
  const [turnFallbackPct, setTurnFallbackPct] = useState<number>(18);
  const [pstnSipEnabled, setPstnSipEnabled] = useState<boolean>(false);
  const [sipCodec, setSipCodec] = useState<SipCodecMode>("g711_ulaw");
  const [concurrentCalls, setConcurrentCalls] = useState<number>(1000);
  const [gpuTier, setGpuTier] = useState<GpuTierId>("h100_80gb");
  const [utilizationTargetPct, setUtilizationTargetPct] = useState<number>(72);

  // Interactive 3D & Web Audio State
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("WAVEGUIDE");
  const [isScenePaused, setIsScenePaused] = useState<boolean>(false);
  const [cameraResetSeq, setCameraResetSeq] = useState<number>(0);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [bargeInNonce, setBargeInNonce] = useState<number>(0);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [copyFeedback, setCopyFeedback] = useState<string>("");

  const synthRef = useRef<DuplexAudioSynthesizer | null>(null);
  const t = TRANSLATIONS[locale];

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = matchStudioShortcut(ev, WORKBENCH_TABS.length);
      if (!action) return;
      switch (action.type) {
        case "tab":
          setActiveTab(WORKBENCH_TABS[action.index]);
          break;
        case "togglePlay":
          ev.preventDefault();
          setIsScenePaused((prev) => !prev);
          break;
        case "resetCamera":
          setCameraPreset("WAVEGUIDE");
          setCameraResetSeq((n) => n + 1);
          break;
        case "toggleLocale":
          setLocale((prev) => (prev === "en" ? "vi" : "en"));
          break;
        case "toggleShortcuts":
          setShowShortcuts((prev) => !prev);
          break;
        case "closeShortcuts":
          setShowShortcuts(false);
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      if (synthRef.current) {
        synthRef.current.dispose();
        synthRef.current = null;
      }
    };
  }, []);

  // Deterministic DSP Twin Outputs
  const waterfall = useMemo(
    () =>
      simulateLatencyWaterfall({
        mode,
        jitter_ms: jitterMs,
        network_rtt_ms: networkRttMs,
        packet_loss_pct: packetLossPct,
        opus_fec_enabled: opusFecEnabled,
        model_load_factor: modelLoadFactor,
      }),
    [mode, jitterMs, networkRttMs, packetLossPct, opusFecEnabled, modelLoadFactor]
  );

  const bargeIn = useMemo(
    () =>
      simulateBargeIn({
        pipeline_mode: mode,
        vad_window_ms: vadWindowMs,
        fade_out_ramp_ms: fadeOutRampMs,
        speech_energy_dbfs: speechEnergyDbfs,
        ai_playback_dbfs: aiPlaybackDbfs,
        aec_erle_db: aecErleDb,
        vad_threshold_dbfs: vadThresholdDbfs,
      }),
    [mode, vadWindowMs, fadeOutRampMs, speechEnergyDbfs, aiPlaybackDbfs, aecErleDb, vadThresholdDbfs]
  );

  const jitterSim = useMemo(
    () =>
      simulateWebRtcJitter({
        jitter_ms: jitterMs,
        packet_loss_pct: packetLossPct,
        burst_ratio: burstRatio,
        opus_fec_enabled: opusFecEnabled,
        frame_duration_ms: 20,
        network_rtt_ms: networkRttMs,
      }),
    [jitterMs, packetLossPct, burstRatio, opusFecEnabled, networkRttMs]
  );

  const slaAudit = useMemo(
    () =>
      evaluateSlaGate({
        mode,
        jitter_ms: jitterMs,
        network_rtt_ms: networkRttMs,
        packet_loss_pct: packetLossPct,
        burst_ratio: burstRatio,
        opus_fec_enabled: opusFecEnabled,
        model_load_factor: modelLoadFactor,
        vad_window_ms: vadWindowMs,
        fade_out_ramp_ms: fadeOutRampMs,
        speech_energy_dbfs: speechEnergyDbfs,
        ai_playback_dbfs: aiPlaybackDbfs,
        aec_erle_db: aecErleDb,
        vad_threshold_dbfs: vadThresholdDbfs,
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
      speechEnergyDbfs,
      aiPlaybackDbfs,
      aecErleDb,
      vadThresholdDbfs,
    ]
  );

  const handleToggleAudio = async () => {
    if (audioEnabled && synthRef.current) {
      synthRef.current.stop();
      setAudioEnabled(false);
      return;
    }
    if (!synthRef.current) {
      const mod = await import("./audio/duplexAudioSynth");
      synthRef.current = new mod.DuplexAudioSynthesizer();
    }
    const started = synthRef.current.start();
    setAudioEnabled(started);
  };

  const handleFireBargeIn = () => {
    setBargeInNonce((n) => n + 1);
    if (audioEnabled && synthRef.current) {
      synthRef.current.triggerBargeIn(
        bargeIn.vad_detection_ms,
        bargeIn.buffer_flush_ms,
        bargeIn.fade_out_ramp_ms
      );
    }
  };

  const handleCopyText = async (label: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopyFeedback(`${label} ${t.copiedSuffix}`);
    } catch {
      setCopyFeedback(`${label} ${t.copyManualSuffix}`);
    }
    window.setTimeout(() => setCopyFeedback(""), 2400);
  };

  const handleDownloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const applySlaPassBaseline = () => {
    setMode("native_s2s");
    setJitterMs(18);
    setNetworkRttMs(28);
    setPacketLossPct(0.8);
    setBurstRatio(1.2);
    setOpusFecEnabled(true);
    setModelLoadFactor(1.0);
    setVadWindowMs(50);
    setFadeOutRampMs(80);
    setAecErleDb(26);
    setSpeechEnergyDbfs(-18);
  };

  const injectCascadedEchoFault = () => {
    setMode("cascaded");
    setJitterMs(55);
    setNetworkRttMs(85);
    setPacketLossPct(6.5);
    setBurstRatio(1.9);
    setOpusFecEnabled(false);
    setModelLoadFactor(1.25);
    setVadWindowMs(90);
    setFadeOutRampMs(110);
    setAecErleDb(10);
  };

  const sessionMos = Math.min(waterfall.active.mos_score, jitterSim.mos_score);
  const slaColorClass =
    slaAudit.overall_status === "PASS"
      ? "tele-emerald"
      : slaAudit.overall_status === "DEGRADED"
        ? "tele-amber"
        : "tele-crimson";

  return (
    <div className="studio-shell">
      {/* Mastering Studio Rack Header */}
      <header className="rack-header">
        <div className="brand-block">
          <div className="brand-top-row">
            <span className="brand-eyebrow">{t.brandEyebrow}</span>
            <div className="brand-actions-inline">
              <div className="locale-toggle" role="group" aria-label="Language Switcher">
                <button
                  type="button"
                  className={`locale-btn ${locale === "en" ? "active" : ""}`}
                  aria-pressed={locale === "en"}
                  onClick={() => setLocale("en")}
                >
                  EN
                </button>
                <button
                  type="button"
                  className={`locale-btn ${locale === "vi" ? "active" : ""}`}
                  aria-pressed={locale === "vi"}
                  onClick={() => setLocale("vi")}
                >
                  VI
                </button>
              </div>
              <button
                type="button"
                className={`shortcut-trigger-btn ${showShortcuts ? "active" : ""}`}
                aria-expanded={showShortcuts}
                aria-label={locale === "vi" ? "Phím tắt Studio (?)" : "Studio Keyboard Shortcuts (?)"}
                title={locale === "vi" ? "Phím tắt (?)" : "Keyboard Shortcuts (?)"}
                onClick={() => setShowShortcuts((prev) => !prev)}
              >
                ?
              </button>
            </div>
          </div>
          <h1 className="brand-title">{t.brandTitle}</h1>
          <span className="brand-sub">{t.brandSub}</span>
        </div>

        <div className="telemetry-strip" aria-label="Live DSP Telemetry Readouts">
          <div className="tele-cell">
            <span className="tele-label">{t.kpiP50}</span>
            <span className={`tele-value ${waterfall.active.p50_e2e_ms <= 350 ? "tele-cyan" : "tele-amber"}`}>
              {waterfall.active.p50_e2e_ms.toFixed(0)} ms
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">{t.kpiP95}</span>
            <span className={`tele-value ${waterfall.active.p95_e2e_ms <= 650 ? "tele-emerald" : "tele-crimson"}`}>
              {waterfall.active.p95_e2e_ms.toFixed(0)} ms
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">{t.kpiMos}</span>
            <span className={`tele-value ${sessionMos >= 3.8 ? "tele-emerald" : "tele-amber"}`}>
              {sessionMos.toFixed(2)} / 4.50
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">{t.kpiBargeCut}</span>
            <span className={`tele-value ${bargeIn.effective_cut_ms <= 120 ? "tele-emerald" : "tele-crimson"}`}>
              {bargeIn.effective_cut_ms.toFixed(0)} ms
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">{t.kpiAecErle}</span>
            <span className={`tele-value ${bargeIn.aec_guard_healthy ? "tele-cyan" : "tele-crimson"}`}>
              {aecErleDb.toFixed(0)} dB
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">{t.kpiSlaGate}</span>
            <span className={`tele-value ${slaColorClass}`}>
              {slaAudit.overall_status} ({slaAudit.passed_gates}/4)
            </span>
          </div>
        </div>
      </header>

      {/* 5 Workbench Tabs */}
      <nav className="workbench-tabs" role="tablist" aria-label="Workbench Modules">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ARENA"}
          className={`tab-btn ${activeTab === "ARENA" ? "active" : ""}`}
          onClick={() => setActiveTab("ARENA")}
        >
          {t.tab01}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "NETEQ"}
          className={`tab-btn ${activeTab === "NETEQ" ? "active" : ""}`}
          onClick={() => setActiveTab("NETEQ")}
        >
          {t.tab02}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "SLA"}
          className={`tab-btn ${activeTab === "SLA" ? "active" : ""}`}
          onClick={() => setActiveTab("SLA")}
        >
          {t.tab03}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "EDGE"}
          className={`tab-btn ${activeTab === "EDGE" ? "active" : ""}`}
          onClick={() => setActiveTab("EDGE")}
        >
          {t.tab04}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "EOQ"}
          className={`tab-btn ${activeTab === "EOQ" ? "active" : ""}`}
          onClick={() => setActiveTab("EOQ")}
        >
          {t.tab05}
        </button>
      </nav>

      {/* TAB 01: 3D WAVEGUIDE & 50MS BARGE-IN ARENA */}
      {activeTab === "ARENA" && (
        <>
          <div className="transport-bar">
            <div className="transport-group">
              <button type="button" className="btn-barge" onClick={handleFireBargeIn}>
                {t.fireBargeIn} ({bargeInNonce > 0 ? `#${bargeInNonce}` : t.ready})
              </button>
              <button
                type="button"
                className={`btn-studio ${audioEnabled ? "active-emerald" : ""}`}
                onClick={() => void handleToggleAudio()}
              >
                {audioEnabled ? t.audioLive : t.audioMuted}
              </button>
            </div>

            <div className="transport-group">
              <div className="segmented-control" role="group" aria-label="Speech Pipeline Architecture">
                <button
                  type="button"
                  className={`seg-btn ${mode === "native_s2s" ? "active" : ""}`}
                  onClick={() => setMode("native_s2s")}
                >
                  {t.modeNativeS2s}
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mode === "cascaded" ? "active" : ""}`}
                  onClick={() => setMode("cascaded")}
                >
                  {t.modeCascaded}
                </button>
              </div>
            </div>
          </div>

          <div className="arena-grid">
            <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={496} />}>
              <AcousticWaveguide3D
                mode={mode}
                bargeIn={bargeIn}
                bargeInNonce={bargeInNonce}
                mosScore={sessionMos}
                jitterMs={jitterMs}
                cameraPreset={cameraPreset}
                onCameraPresetChange={setCameraPreset}
                onFireBargeIn={handleFireBargeIn}
                t={t}
                isPaused={isScenePaused}
                onTogglePause={() => setIsScenePaused((prev) => !prev)}
                cameraResetSeq={cameraResetSeq}
                onResetCamera={() => {
                  setCameraPreset("WAVEGUIDE");
                  setCameraResetSeq((n) => n + 1);
                }}
                locale={locale}
              />
            </Suspense>

            <aside className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.vadEyebrow}</div>
                  <div className="panel-title">{t.vadTitle}</div>
                </div>
                <span className={`hud-badge ${bargeIn.aec_guard_healthy ? "badge-emerald" : "badge-crimson"}`}>
                  {bargeIn.aec_guard_healthy ? t.aecLockedBadge : t.echoLoopBadge}
                </span>
              </div>

              <div className="param-list">
                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">{t.sliderVadWindow}</span>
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
                    <span className="param-label">{t.sliderFadeRamp}</span>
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
                    <span className="param-label">{t.sliderAecErle}</span>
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
                    <span className="param-label">{t.sliderSpeechEnergy}</span>
                    <span className="param-val">{speechEnergyDbfs} dBFS</span>
                  </div>
                  <input
                    type="range"
                    className="studio-range"
                    min={-44}
                    max={-6}
                    step={1}
                    value={speechEnergyDbfs}
                    onChange={(e) => setSpeechEnergyDbfs(Number(e.target.value))}
                  />
                </label>

                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">{t.sliderComputeLoad}</span>
                    <span className="param-val">{modelLoadFactor.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    className="studio-range range-amber"
                    min={0.7}
                    max={2.0}
                    step={0.05}
                    value={modelLoadFactor}
                    onChange={(e) => setModelLoadFactor(Number(e.target.value))}
                  />
                </label>
              </div>

              <div className="aec-meter-grid">
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.statResidualEcho}</span>
                  <span className={`mini-stat-val ${bargeIn.aec_guard_healthy ? "tele-emerald" : "tele-crimson"}`}>
                    {bargeIn.residual_echo_dbfs.toFixed(1)} dBFS
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.statFalseTrigger}</span>
                  <span className={`mini-stat-val ${bargeIn.echo_false_trigger_pct === 0 ? "tele-emerald" : "tele-crimson"}`}>
                    {bargeIn.echo_false_trigger_pct.toFixed(1)}%
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.statBufferFlush}</span>
                  <span className="mini-stat-val tele-cyan">{bargeIn.buffer_flush_ms.toFixed(0)} ms</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.statTalkOverSpan}</span>
                  <span className="mini-stat-val tele-amber">{bargeIn.talk_over_collision_ms.toFixed(0)} ms</span>
                </div>
              </div>
            </aside>
          </div>

          <div className="two-col-grid">
            <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={260} />}>
              <LatencyWaterfallSvg waterfall={waterfall} t={t} />
            </Suspense>
            <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={260} />}>
              <FadeEnvelopeSvg bargeIn={bargeIn} t={t} />
            </Suspense>
          </div>
        </>
      )}

      {/* TAB 02: WEBRTC NETEQ JITTER BUFFER & OPUS FEC LAB (LAZY) */}
      {activeTab === "NETEQ" && (
        <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={520} />}>
          <NetEqLabPanel
            t={t}
            jitterMs={jitterMs}
            packetLossPct={packetLossPct}
            burstRatio={burstRatio}
            networkRttMs={networkRttMs}
            opusFecEnabled={opusFecEnabled}
            jitterSim={jitterSim}
            onSetJitterMs={setJitterMs}
            onSetPacketLossPct={setPacketLossPct}
            onSetBurstRatio={setBurstRatio}
            onSetNetworkRttMs={setNetworkRttMs}
            onToggleOpusFec={() => setOpusFecEnabled((v) => !v)}
          />
        </Suspense>
      )}

      {/* TAB 03: PRODUCTION TELEMETRY SLA GATE & WEBRTC CONFIG EXPORT (LAZY) */}
      {activeTab === "SLA" && (
        <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={520} />}>
          <SlaGatePanel
            t={t}
            slaAudit={slaAudit}
            slaColorClass={slaColorClass}
            copyFeedback={copyFeedback}
            onApplyBaseline={applySlaPassBaseline}
            onInjectFault={injectCascadedEchoFault}
            onCopyText={(label, content) => void handleCopyText(label, content)}
            onDownloadFile={handleDownloadFile}
          />
        </Suspense>
      )}

      {/* TAB 04: SIP / WEBRTC TURN RELAY & GLOBAL EDGE MEDIA ROUTER (LAZY) */}
      {activeTab === "EDGE" && (
        <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={580} />}>
          <EdgeMediaRouterPanel
            t={t}
            slaAudit={slaAudit}
            opusFecEnabled={opusFecEnabled}
            jitterMs={jitterMs}
            packetLossPct={packetLossPct}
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
            onSetCallerRegion={setCallerRegion}
            onSetSfuRegion={setSfuRegion}
            onSetIceTransport={setIceTransport}
            onSetTurnFallbackPct={setTurnFallbackPct}
            onTogglePstnSip={() => setPstnSipEnabled((v) => !v)}
            onSetSipCodec={setSipCodec}
            onSetConcurrentCalls={setConcurrentCalls}
            onSetGpuTier={setGpuTier}
            onSetUtilizationTargetPct={setUtilizationTargetPct}
            onCopyText={(label, content) => void handleCopyText(label, content)}
            onDownloadFile={handleDownloadFile}
          />
        </Suspense>
      )}

      {/* TAB 05: SEMANTIC TURN-TAKING ENDPOINTING & PARETO LAB (LAZY) */}
      {activeTab === "EOQ" && (
        <Suspense fallback={<StudioSkeleton label={t.loadingModule} height={580} />}>
          <SemanticEndpointingPanel
            t={t}
            copyFeedback={copyFeedback}
            onCopyText={(label, content) => void handleCopyText(label, content)}
            onDownloadFile={handleDownloadFile}
          />
        </Suspense>
      )}

      <footer className="studio-footer">
        <span>{t.footerLeft}</span>
        <span>{t.footerRight}</span>
      </footer>

      {showShortcuts && (
        <aside
          className="studio-shortcut-pill"
          role="dialog"
          aria-label={locale === "vi" ? "Phím tắt Studio" : "Studio Keyboard Shortcuts"}
        >
          <div className="shortcut-pill-head">
            <span className="shortcut-pill-title">
              {locale === "vi" ? "PHÍM TẮT STUDIO" : "STUDIO SHORTCUTS"}
            </span>
            <button
              type="button"
              className="cam-btn"
              onClick={() => setShowShortcuts(false)}
              aria-label="Close shortcuts"
            >
              ESC
            </button>
          </div>
          <div className="shortcut-pill-grid">
            <span className="shortcut-item">
              <kbd>1-5</kbd> {locale === "vi" ? "Chuyển tab" : "Switch tabs"}
            </span>
            <span className="shortcut-item">
              <kbd>Space</kbd> {locale === "vi" ? "Chạy / Dừng 3D" : "Play / Pause 3D"}
            </span>
            <span className="shortcut-item">
              <kbd>R</kbd> {locale === "vi" ? "Đặt lại camera" : "Reset camera"}
            </span>
            <span className="shortcut-item">
              <kbd>L</kbd> {locale === "vi" ? "Đổi EN / VI" : "Toggle EN / VI"}
            </span>
            <span className="shortcut-item">
              <kbd>?</kbd> {locale === "vi" ? "Bảng phím tắt" : "Toggle legend"}
            </span>
          </div>
        </aside>
      )}
    </div>
  );
};
