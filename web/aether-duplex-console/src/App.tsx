import React, { useEffect, useMemo, useRef, useState } from "react";
import { DuplexAudioSynthesizer } from "./audio/duplexAudioSynth";
import { AcousticWaveguide3D, type CameraPreset } from "./components/AcousticWaveguide3D";
import { EdgeRttComparatorSvg, UnitEconomicsComparatorSvg } from "./components/EdgeMediaRouterSvg";
import { LatencyWaterfallSvg } from "./components/LatencyWaterfallSvg";
import { FadeEnvelopeSvg, NetEqJitterChartSvg } from "./components/NetEqJitterSvg";
import {
  buildLiveKitAgentJsonConfig,
  buildLiveKitSipTrunkYaml,
  buildVoiceOpsScorecardJson,
  buildWebRtcSdpFragment,
  EDGE_REGIONS,
  evaluateSlaGate,
  simulateBargeIn,
  simulateEdgeMediaEconomics,
  simulateLatencyWaterfall,
  simulateWebRtcJitter,
  type EdgeRegionId,
  type GpuTierId,
  type IceTransportMode,
  type PipelineMode,
  type SipCodecMode,
} from "./engines/duplexEngine";
import { TRANSLATIONS, type Locale } from "./i18n/translations";

type WorkbenchTab = "ARENA" | "NETEQ" | "SLA" | "EDGE";

interface NetworkPreset {
  label: string;
  jitter: number;
  loss: number;
  burst: number;
  rtt: number;
}

const NETWORK_PRESETS: NetworkPreset[] = [
  { label: "FIBER STUDIO", jitter: 8, loss: 0.2, burst: 1.0, rtt: 18 },
  { label: "OFFICE WIFI", jitter: 22, loss: 1.5, burst: 1.3, rtt: 34 },
  { label: "4G LTE COMMUTER", jitter: 52, loss: 5.5, burst: 1.8, rtt: 78 },
  { label: "CONGESTED 3G", jitter: 96, loss: 11.5, burst: 2.6, rtt: 165 },
];

const REGION_SHORT_LABELS: Record<EdgeRegionId, string> = {
  "us-east": "US-EAST (ASHBURN)",
  "eu-frankfurt": "EU-FRANKFURT",
  "sg-asia": "SG-ASIA (SINGAPORE)",
  "tyo-edge": "TYO-EDGE (TOKYO)",
};

const CALL_PRESETS = [250, 1000, 2500, 5000] as const;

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
  const [bargeInNonce, setBargeInNonce] = useState<number>(0);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [copyFeedback, setCopyFeedback] = useState<string>("");

  const synthRef = useRef<DuplexAudioSynthesizer | null>(null);
  const t = TRANSLATIONS[locale];

  useEffect(() => {
    const synth = new DuplexAudioSynthesizer();
    synthRef.current = synth;
    return () => {
      synth.dispose();
      synthRef.current = null;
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

  const edgeEcon = useMemo(
    () =>
      simulateEdgeMediaEconomics({
        caller_region: callerRegion,
        sfu_region: sfuRegion,
        ice_transport: iceTransport,
        turn_fallback_pct: turnFallbackPct,
        pstn_sip_enabled: pstnSipEnabled,
        sip_codec: sipCodec,
        concurrent_calls: concurrentCalls,
        gpu_tier: gpuTier,
        utilization_target_pct: utilizationTargetPct,
        opus_fec_enabled: opusFecEnabled,
        jitter_ms: jitterMs,
        packet_loss_pct: packetLossPct,
      }),
    [
      callerRegion,
      sfuRegion,
      iceTransport,
      turnFallbackPct,
      pstnSipEnabled,
      sipCodec,
      concurrentCalls,
      gpuTier,
      utilizationTargetPct,
      opusFecEnabled,
      jitterMs,
      packetLossPct,
    ]
  );

  const sdpText = useMemo(() => buildWebRtcSdpFragment(slaAudit.recommended_config), [slaAudit]);
  const livekitJson = useMemo(() => buildLiveKitAgentJsonConfig(slaAudit), [slaAudit]);
  const sipTrunkYaml = useMemo(
    () => buildLiveKitSipTrunkYaml(edgeEcon, slaAudit),
    [edgeEcon, slaAudit]
  );
  const voiceOpsJson = useMemo(
    () => buildVoiceOpsScorecardJson(edgeEcon, slaAudit),
    [edgeEcon, slaAudit]
  );

  const handleToggleAudio = () => {
    if (!synthRef.current) return;
    if (audioEnabled) {
      synthRef.current.stop();
      setAudioEnabled(false);
    } else {
      const started = synthRef.current.start();
      setAudioEnabled(started);
    }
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

      {/* 4 Workbench Tabs */}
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
                onClick={handleToggleAudio}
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
            />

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
            <LatencyWaterfallSvg waterfall={waterfall} t={t} />
            <FadeEnvelopeSvg bargeIn={bargeIn} t={t} />
          </div>
        </>
      )}

      {/* TAB 02: WEBRTC NETEQ JITTER BUFFER & OPUS FEC LAB */}
      {activeTab === "NETEQ" && (
        <div className="lab-grid">
          <aside className="rack-panel">
            <div className="panel-header-row">
              <div>
                <div className="panel-eyebrow">{t.neteqCtrlEyebrow}</div>
                <div className="panel-title">{t.neteqCtrlTitle}</div>
              </div>
            </div>

            <div className="preset-row">
              {NETWORK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="preset-btn"
                  onClick={() => {
                    setJitterMs(p.jitter);
                    setPacketLossPct(p.loss);
                    setBurstRatio(p.burst);
                    setNetworkRttMs(p.rtt);
                  }}
                >
                  {p.label} ({p.jitter}ms / {p.loss}%)
                </button>
              ))}
            </div>

            <div className="param-list">
              <label className="param-item">
                <div className="param-top">
                  <span className="param-label">{t.sliderJitter}</span>
                  <span className="param-val">{jitterMs} ms</span>
                </div>
                <input
                  type="range"
                  className="studio-range"
                  min={5}
                  max={120}
                  step={1}
                  value={jitterMs}
                  onChange={(e) => setJitterMs(Number(e.target.value))}
                />
              </label>

              <label className="param-item">
                <div className="param-top">
                  <span className="param-label">{t.sliderLoss}</span>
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

              <label className="param-item">
                <div className="param-top">
                  <span className="param-label">{t.sliderBurst}</span>
                  <span className="param-val">{burstRatio.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  className="studio-range range-amber"
                  min={1.0}
                  max={4.0}
                  step={0.1}
                  value={burstRatio}
                  onChange={(e) => setBurstRatio(Number(e.target.value))}
                />
              </label>

              <label className="param-item">
                <div className="param-top">
                  <span className="param-label">{t.sliderRtt}</span>
                  <span className="param-val">{networkRttMs} ms</span>
                </div>
                <input
                  type="range"
                  className="studio-range"
                  min={10}
                  max={300}
                  step={2}
                  value={networkRttMs}
                  onChange={(e) => setNetworkRttMs(Number(e.target.value))}
                />
              </label>
            </div>

            <button
              type="button"
              className={`btn-studio ${opusFecEnabled ? "active-emerald" : "active-amber"}`}
              onClick={() => setOpusFecEnabled((v) => !v)}
            >
              OPUS IN-BAND FEC (useinbandfec={opusFecEnabled ? "1" : "0"}) //{" "}
              {opusFecEnabled ? t.opusFecEnabled : t.opusFecDisabled}
            </button>

            <div className="aec-meter-grid">
              <div className="mini-stat">
                <span className="mini-stat-label">{t.statFecEff}</span>
                <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovery_efficiency_pct.toFixed(1)}%</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">{t.statLateUnderruns}</span>
                <span className={`mini-stat-val ${jitterSim.late_discard_pct <= 0.5 ? "tele-cyan" : "tele-crimson"}`}>
                  {jitterSim.late_discard_pct.toFixed(2)}%
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">{t.statMosNoFec}</span>
                <span className="mini-stat-val tele-amber">{jitterSim.mos_without_fec.toFixed(2)}</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">{t.statFecLift}</span>
                <span className="mini-stat-val tele-emerald">+{jitterSim.mos_gain_from_fec.toFixed(2)}</span>
              </div>
            </div>
          </aside>

          <section style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
            <div className="kpi-strip-4">
              <div className="mini-stat">
                <span className="mini-stat-label">{t.kpiTargetDepth}</span>
                <span className="mini-stat-val tele-cyan">
                  {jitterSim.target_buffer_ms.toFixed(1)} ms ({jitterSim.buffer_frames}f)
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">{t.kpiFecRecovered}</span>
                <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovered_pct.toFixed(2)}%</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">{t.kpiPlcConcealed}</span>
                <span className={`mini-stat-val ${jitterSim.plc_concealed_pct <= 2 ? "tele-amber" : "tele-crimson"}`}>
                  {jitterSim.plc_concealed_pct.toFixed(2)}%
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">{t.kpiTransportMos}</span>
                <span className={`mini-stat-val ${jitterSim.mos_score >= 3.8 ? "tele-emerald" : "tele-amber"}`}>
                  {jitterSim.mos_score.toFixed(2)} (R={jitterSim.r_factor.toFixed(0)})
                </span>
              </div>
            </div>

            <NetEqJitterChartSvg jitter={jitterSim} t={t} />

            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.rtpLogEyebrow}</div>
                  <div className="panel-title">{t.rtpLogTitle}</div>
                </div>
                <span className="hud-badge badge-cyan">
                  {t.effectiveDelivery} {jitterSim.effective_delivered_pct.toFixed(2)}%
                </span>
              </div>
              <div className="table-wrap">
                <table className="studio-table">
                  <thead>
                    <tr>
                      <th>{t.colRtpSeq}</th>
                      <th>{t.colTimeMs}</th>
                      <th>{t.colArrivalJitter}</th>
                      <th>{t.colNeteqDepth}</th>
                      <th>{t.colRecoveryStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jitterSim.timeline.map((row) => (
                      <tr key={row.seq}>
                        <td>#{row.seq}</td>
                        <td>{row.timestamp_ms} ms</td>
                        <td>{row.arrival_jitter_ms.toFixed(2)} ms</td>
                        <td>{row.buffer_depth_ms.toFixed(2)} ms</td>
                        <td
                          className={
                            row.status === "DELIVERED"
                              ? "tele-cyan"
                              : row.status === "FEC_RECOVERED"
                                ? "tele-emerald"
                                : row.status === "PLC_CONCEALED"
                                  ? "tele-amber"
                                  : "tele-crimson"
                          }
                        >
                          {row.status}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 03: PRODUCTION TELEMETRY SLA GATE & WEBRTC CONFIG EXPORT */}
      {activeTab === "SLA" && (
        <>
          <div className="sla-banner">
            <div className="sla-score-wrap">
              <div className={`sla-big-score ${slaColorClass}`}>{slaAudit.score_pct.toFixed(1)}</div>
              <div>
                <div className="panel-eyebrow">{t.slaGateEyebrow}</div>
                <div className="panel-title">
                  {t.slaStatusPrefix} {slaAudit.overall_status} // {slaAudit.passed_gates} {t.slaOf}{" "}
                  {slaAudit.total_gates} {t.slaSatisfied}
                </div>
              </div>
            </div>

            <div className="transport-group">
              <button type="button" className="btn-studio active-emerald" onClick={applySlaPassBaseline}>
                {t.btnApplyBaseline}
              </button>
              <button type="button" className="btn-studio active-amber" onClick={injectCascadedEchoFault}>
                {t.btnInjectFault}
              </button>
            </div>
          </div>

          <div className="sla-grid">
            {slaAudit.checks.map((check) => (
              <div key={check.id} className={`sla-card ${check.passed ? "pass" : "fail"}`}>
                <div className="sla-card-top">
                  <span className="sla-card-title">{check.label}</span>
                  <span className={`hud-badge ${check.passed ? "badge-emerald" : "badge-crimson"}`}>
                    {check.passed ? "PASS" : "FAIL"}
                  </span>
                </div>
                <div className="sla-numbers">
                  <span>
                    {t.slaActual}{" "}
                    <strong className={check.passed ? "tele-emerald" : "tele-crimson"}>
                      {check.actual.toFixed(check.unit === "MOS" ? 2 : 1)} {check.unit}
                    </strong>
                  </span>
                  <span>
                    {t.slaTarget}{" "}
                    <strong>
                      {check.comparator} {check.threshold} {check.unit}
                    </strong>
                  </span>
                  <span>
                    {t.slaMargin}{" "}
                    <strong className={check.margin >= 0 ? "tele-cyan" : "tele-crimson"}>
                      {check.margin >= 0 ? "+" : ""}
                      {check.margin.toFixed(check.unit === "MOS" ? 2 : 1)} {check.unit}
                    </strong>
                  </span>
                </div>
                <div className="sla-remediation">{check.remediation}</div>
              </div>
            ))}
          </div>

          <div className="two-col-grid">
            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.sdpEyebrow}</div>
                  <div className="panel-title">{t.sdpTitle}</div>
                </div>
                <div className="transport-group">
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => void handleCopyText("WEBRTC SDP", sdpText)}
                  >
                    {t.copySdp}
                  </button>
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => handleDownloadFile("aether-webrtc-opus.sdp", sdpText, "text/plain")}
                  >
                    {t.exportSdp}
                  </button>
                </div>
              </div>
              <pre className="code-export-box">{sdpText}</pre>
            </div>

            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.livekitEyebrow}</div>
                  <div className="panel-title">{t.livekitTitle}</div>
                </div>
                <div className="transport-group">
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => void handleCopyText("LIVEKIT JSON", livekitJson)}
                  >
                    {t.copyJson}
                  </button>
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() =>
                      handleDownloadFile("aether-livekit-agent.json", livekitJson, "application/json")
                    }
                  >
                    {t.exportJson}
                  </button>
                </div>
              </div>
              <pre className="code-export-box">{livekitJson}</pre>
            </div>
          </div>

          {copyFeedback && (
            <div className="hud-badge badge-emerald" style={{ alignSelf: "flex-end" }}>
              {copyFeedback}
            </div>
          )}
        </>
      )}

      {/* TAB 04: SIP / WEBRTC TURN RELAY & GLOBAL EDGE MEDIA ROUTER */}
      {activeTab === "EDGE" && (
        <>
          <div className="lab-grid">
            <aside className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.edgeCtrlEyebrow}</div>
                  <div className="panel-title">{t.edgeCtrlTitle}</div>
                </div>
                <span
                  className={`hud-badge ${
                    sfuRegion === edgeEcon.optimal_sfu_region ? "badge-emerald" : "badge-amber"
                  }`}
                >
                  {sfuRegion === edgeEcon.optimal_sfu_region
                    ? t.optimalPopBadge
                    : t.suboptimalPopBadge}
                </span>
              </div>

              <div className="field-group">
                <div className="field-label-row">
                  <span>{t.callerOriginLabel}</span>
                </div>
                <div className="chip-grid-2">
                  {EDGE_REGIONS.map((rid) => (
                    <button
                      key={`caller-${rid}`}
                      type="button"
                      className={`chip-btn ${callerRegion === rid ? "active" : ""}`}
                      onClick={() => setCallerRegion(rid)}
                    >
                      {REGION_SHORT_LABELS[rid]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <div className="field-label-row">
                  <span>{t.sfuPlacementLabel}</span>
                  {sfuRegion !== edgeEcon.optimal_sfu_region && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => setSfuRegion(edgeEcon.optimal_sfu_region)}
                    >
                      {t.snapOptimalPop}
                    </button>
                  )}
                </div>
                <div className="chip-grid-2">
                  {EDGE_REGIONS.map((rid) => (
                    <button
                      key={`sfu-${rid}`}
                      type="button"
                      className={`chip-btn ${sfuRegion === rid ? "active-emerald" : ""}`}
                      onClick={() => setSfuRegion(rid)}
                    >
                      {REGION_SHORT_LABELS[rid]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <div className="field-label-row">
                  <span>{t.iceTransportLabel}</span>
                </div>
                <div className="param-list" style={{ gap: "6px" }}>
                  <button
                    type="button"
                    className={`chip-btn ${iceTransport === "direct_ice_udp" ? "active-emerald" : ""}`}
                    onClick={() => setIceTransport("direct_ice_udp")}
                  >
                    {t.iceDirect}
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${iceTransport === "turn_udp" ? "active-amber" : ""}`}
                    onClick={() => setIceTransport("turn_udp")}
                  >
                    {t.iceTurnUdp}
                  </button>
                  <button
                    type="button"
                    className={`chip-btn ${iceTransport === "turn_tls_443" ? "active-amber" : ""}`}
                    onClick={() => setIceTransport("turn_tls_443")}
                  >
                    {t.iceTurnTls}
                  </button>
                </div>
              </div>

              {iceTransport === "direct_ice_udp" && (
                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">{t.sliderTurnFallback}</span>
                    <span className="param-val">{turnFallbackPct}%</span>
                  </div>
                  <input
                    type="range"
                    className="studio-range range-amber"
                    min={0}
                    max={60}
                    step={2}
                    value={turnFallbackPct}
                    onChange={(e) => setTurnFallbackPct(Number(e.target.value))}
                  />
                </label>
              )}

              <div className="field-group">
                <div className="field-label-row">
                  <span>{t.pstnBridgeLabel}</span>
                </div>
                <button
                  type="button"
                  className={`btn-studio ${pstnSipEnabled ? "active-amber" : "active-emerald"}`}
                  onClick={() => setPstnSipEnabled((v) => !v)}
                >
                  {pstnSipEnabled ? t.pstnEnabledBtn : t.pstnDisabledBtn}
                </button>
              </div>

              {pstnSipEnabled && (
                <div className="field-group">
                  <div className="field-label-row">
                    <span>{t.sipCodecLabel}</span>
                  </div>
                  <div className="param-list" style={{ gap: "6px" }}>
                    <button
                      type="button"
                      className={`chip-btn ${sipCodec === "g711_ulaw" ? "active-amber" : ""}`}
                      onClick={() => setSipCodec("g711_ulaw")}
                    >
                      {t.sipG711}
                    </button>
                    <button
                      type="button"
                      className={`chip-btn ${sipCodec === "g722_wideband" ? "active" : ""}`}
                      onClick={() => setSipCodec("g722_wideband")}
                    >
                      {t.sipG722}
                    </button>
                  </div>
                </div>
              )}

              <div className="panel-header-row" style={{ marginTop: "4px" }}>
                <div>
                  <div className="panel-eyebrow">{t.clusterSizingEyebrow}</div>
                  <div className="panel-title">{t.clusterSizingTitle}</div>
                </div>
              </div>

              <div className="preset-row">
                {CALL_PRESETS.map((calls) => (
                  <button
                    key={calls}
                    type="button"
                    className={`chip-btn ${concurrentCalls === calls ? "active" : ""}`}
                    onClick={() => setConcurrentCalls(calls)}
                  >
                    {calls.toLocaleString()} CALLS
                  </button>
                ))}
              </div>

              <div className="param-list">
                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">{t.sliderConcurrentCalls}</span>
                    <span className="param-val">{concurrentCalls.toLocaleString()}</span>
                  </div>
                  <input
                    type="range"
                    className="studio-range"
                    min={100}
                    max={5000}
                    step={50}
                    value={concurrentCalls}
                    onChange={(e) => setConcurrentCalls(Number(e.target.value))}
                  />
                </label>

                <div className="field-group">
                  <div className="field-label-row">
                    <span>{t.gpuTierLabel}</span>
                  </div>
                  <div className="chip-grid-2">
                    <button
                      type="button"
                      className={`chip-btn ${gpuTier === "h100_80gb" ? "active-emerald" : ""}`}
                      onClick={() => setGpuTier("h100_80gb")}
                    >
                      H100 80GB (36/GPU)
                    </button>
                    <button
                      type="button"
                      className={`chip-btn ${gpuTier === "l40s_48gb" ? "active" : ""}`}
                      onClick={() => setGpuTier("l40s_48gb")}
                    >
                      L40S 48GB (18/GPU)
                    </button>
                  </div>
                </div>

                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">{t.sliderUtilTarget}</span>
                    <span className="param-val">{utilizationTargetPct}%</span>
                  </div>
                  <input
                    type="range"
                    className="studio-range range-emerald"
                    min={50}
                    max={88}
                    step={2}
                    value={utilizationTargetPct}
                    onChange={(e) => setUtilizationTargetPct(Number(e.target.value))}
                  />
                </label>
              </div>
            </aside>

            <section style={{ display: "flex", flexDirection: "column", gap: "14px", minWidth: 0 }}>
              <div className="kpi-strip-4">
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiEdgeRtt}</span>
                  <span
                    className={`mini-stat-val ${
                      edgeEcon.meets_150ms_edge_budget ? "tele-cyan" : "tele-crimson"
                    }`}
                  >
                    {edgeEcon.total_edge_rtt_ms.toFixed(0)} ms
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiNativeCost1k}</span>
                  <span className="mini-stat-val tele-emerald">
                    ${edgeEcon.native_s2s.total_cost_per_1k_min_usd.toFixed(2)}
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiCascadedCost1k}</span>
                  <span className="mini-stat-val tele-amber">
                    ${edgeEcon.cascaded.total_cost_per_1k_min_usd.toFixed(2)}
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiUnitSavings}</span>
                  <span className="mini-stat-val tele-emerald">
                    -${edgeEcon.savings_per_1k_min_usd.toFixed(2)} ({edgeEcon.savings_pct.toFixed(1)}%)
                  </span>
                </div>
              </div>

              <div className="kpi-strip-4">
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiNativeCluster}</span>
                  <span className="mini-stat-val tele-emerald">
                    {edgeEcon.native_s2s.gpus_required} GPU / {edgeEcon.native_s2s.sfu_nodes_32c} SFU
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiCascadedCluster}</span>
                  <span className="mini-stat-val tele-amber">
                    {edgeEcon.cascaded.gpus_required} GPU / {edgeEcon.cascaded.sfu_nodes_32c} SFU
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiMonthlyRunrate}</span>
                  <span className="mini-stat-val tele-cyan">
                    ${Math.round(edgeEcon.native_s2s.monthly_runrate_usd).toLocaleString()} / mo
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">{t.kpiEdgeMos}</span>
                  <span
                    className={`mini-stat-val ${
                      edgeEcon.effective_mos >= 3.8 ? "tele-emerald" : "tele-amber"
                    }`}
                  >
                    {edgeEcon.effective_mos.toFixed(2)} / 4.50
                  </span>
                </div>
              </div>

              <EdgeRttComparatorSvg edge={edgeEcon} t={t} onSelectSfuRegion={setSfuRegion} />

              <UnitEconomicsComparatorSvg edge={edgeEcon} t={t} />

              <div className="rack-panel">
                <div className="panel-header-row">
                  <div>
                    <div className="panel-eyebrow">{t.regionMatrixEyebrow}</div>
                    <div className="panel-title">{t.regionMatrixTitle}</div>
                  </div>
                  <span className="hud-badge badge-cyan">
                    {edgeEcon.gb_per_1k_voice_min.toFixed(3)} GB / 1K MIN
                  </span>
                </div>
                <div className="table-wrap">
                  <table className="studio-table">
                    <thead>
                      <tr>
                        <th>{t.colPopRegion}</th>
                        <th>{t.colBackboneRtt}</th>
                        <th>{t.colTurnPenalty}</th>
                        <th>{t.colSipPenalty}</th>
                        <th>{t.colTotalRtt}</th>
                        <th>{t.colNativeP50}</th>
                        <th>{t.colEdgeMos}</th>
                        <th>{t.colNative1k}</th>
                        <th>{t.colCascaded1k}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {edgeEcon.region_matrix.map((row) => (
                        <tr
                          key={row.region_id}
                          className={`row-clickable ${row.is_active_sfu ? "row-active" : ""}`}
                          onClick={() => setSfuRegion(row.region_id)}
                        >
                          <td className={row.is_active_sfu ? "tele-cyan" : ""}>
                            {row.region_label} {row.is_optimal_rtt ? "[OPT]" : ""}
                          </td>
                          <td>{row.base_backbone_rtt_ms.toFixed(0)} ms</td>
                          <td className={row.turn_relay_overhead_ms > 0 ? "tele-amber" : ""}>
                            +{row.turn_relay_overhead_ms.toFixed(0)} ms
                          </td>
                          <td className={row.sip_transcode_penalty_ms > 0 ? "tele-crimson" : ""}>
                            +{row.sip_transcode_penalty_ms.toFixed(0)} ms
                          </td>
                          <td className={row.meets_150ms_edge_budget ? "tele-emerald" : "tele-crimson"}>
                            {row.total_edge_rtt_ms.toFixed(0)} ms
                          </td>
                          <td>{row.native_p50_e2e_ms.toFixed(0)} ms</td>
                          <td className={row.effective_mos >= 3.8 ? "tele-emerald" : "tele-amber"}>
                            {row.effective_mos.toFixed(2)}
                          </td>
                          <td className="tele-emerald">${row.native_cost_per_1k_min_usd.toFixed(2)}</td>
                          <td className="tele-amber">${row.cascaded_cost_per_1k_min_usd.toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>

          <div className="two-col-grid">
            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.yamlExportEyebrow}</div>
                  <div className="panel-title">{t.yamlExportTitle}</div>
                </div>
                <div className="transport-group">
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => void handleCopyText("LIVEKIT SIP YAML", sipTrunkYaml)}
                  >
                    {t.copyYaml}
                  </button>
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() =>
                      handleDownloadFile("aether-edge-sip-trunk.yaml", sipTrunkYaml, "text/yaml")
                    }
                  >
                    {t.exportYaml}
                  </button>
                </div>
              </div>
              <pre className="code-export-box">{sipTrunkYaml}</pre>
            </div>

            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">{t.scorecardExportEyebrow}</div>
                  <div className="panel-title">{t.scorecardExportTitle}</div>
                </div>
                <div className="transport-group">
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => void handleCopyText("VOICE OPS JSON", voiceOpsJson)}
                  >
                    {t.copyJson}
                  </button>
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() =>
                      handleDownloadFile(
                        "aether-voice-ops-scorecard.json",
                        voiceOpsJson,
                        "application/json"
                      )
                    }
                  >
                    {t.exportJson}
                  </button>
                </div>
              </div>
              <pre className="code-export-box">{voiceOpsJson}</pre>
            </div>
          </div>

          {copyFeedback && (
            <div className="hud-badge badge-emerald" style={{ alignSelf: "flex-end" }}>
              {copyFeedback}
            </div>
          )}
        </>
      )}

      <footer className="studio-footer">
        <span>{t.footerLeft}</span>
        <span>{t.footerRight}</span>
      </footer>
    </div>
  );
};
