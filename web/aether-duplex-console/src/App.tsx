import React, { useEffect, useMemo, useRef, useState } from "react";
import { DuplexAudioSynthesizer } from "./audio/duplexAudioSynth";
import { AcousticWaveguide3D, type CameraPreset } from "./components/AcousticWaveguide3D";
import { LatencyWaterfallSvg } from "./components/LatencyWaterfallSvg";
import { FadeEnvelopeSvg, NetEqJitterChartSvg } from "./components/NetEqJitterSvg";
import {
  buildLiveKitAgentJsonConfig,
  buildWebRtcSdpFragment,
  evaluateSlaGate,
  simulateBargeIn,
  simulateLatencyWaterfall,
  simulateWebRtcJitter,
  type PipelineMode,
} from "./engines/duplexEngine";

type WorkbenchTab = "ARENA" | "NETEQ" | "SLA";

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

export const App: React.FC = () => {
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

  // Interactive 3D & Web Audio State
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("WAVEGUIDE");
  const [bargeInNonce, setBargeInNonce] = useState<number>(0);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [copyFeedback, setCopyFeedback] = useState<string>("");

  const synthRef = useRef<DuplexAudioSynthesizer | null>(null);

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

  const sdpText = useMemo(() => buildWebRtcSdpFragment(slaAudit.recommended_config), [slaAudit]);
  const livekitJson = useMemo(() => buildLiveKitAgentJsonConfig(slaAudit), [slaAudit]);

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
      setCopyFeedback(`${label} COPIED TO CLIPBOARD`);
    } catch {
      setCopyFeedback(`${label} READY FOR MANUAL COPY`);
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
          <span className="brand-eyebrow">AETHER VOICE DUPLEX // MASTERING STUDIO DSP BENCH</span>
          <h1 className="brand-title">Full-Duplex S2S Pipeline, WebRTC NetEQ &amp; 50ms Barge-In Lab</h1>
          <span className="brand-sub">
            ITU-T G.107 E-Model | Silero Neural VAD + 80ms Exp Ramp | Opus LBRR FEC &amp; AEC ERLE Telemetry
          </span>
        </div>

        <div className="telemetry-strip" aria-label="Live DSP Telemetry Readouts">
          <div className="tele-cell">
            <span className="tele-label">E2E P50 TURN</span>
            <span className={`tele-value ${waterfall.active.p50_e2e_ms <= 350 ? "tele-cyan" : "tele-amber"}`}>
              {waterfall.active.p50_e2e_ms.toFixed(0)} ms
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">E2E P95 TAIL</span>
            <span className={`tele-value ${waterfall.active.p95_e2e_ms <= 650 ? "tele-emerald" : "tele-crimson"}`}>
              {waterfall.active.p95_e2e_ms.toFixed(0)} ms
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">G.107 MOS</span>
            <span className={`tele-value ${sessionMos >= 3.8 ? "tele-emerald" : "tele-amber"}`}>
              {sessionMos.toFixed(2)} / 4.50
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">BARGE-IN CUT</span>
            <span className={`tele-value ${bargeIn.effective_cut_ms <= 120 ? "tele-emerald" : "tele-crimson"}`}>
              {bargeIn.effective_cut_ms.toFixed(0)} ms
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">AEC ERLE</span>
            <span className={`tele-value ${bargeIn.aec_guard_healthy ? "tele-cyan" : "tele-crimson"}`}>
              {aecErleDb.toFixed(0)} dB
            </span>
          </div>
          <div className="tele-cell">
            <span className="tele-label">SLA GATE</span>
            <span className={`tele-value ${slaColorClass}`}>
              {slaAudit.overall_status} ({slaAudit.passed_gates}/4)
            </span>
          </div>
        </div>
      </header>

      {/* 3 Workbench Tabs */}
      <nav className="workbench-tabs" role="tablist" aria-label="Workbench Modules">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "ARENA"}
          className={`tab-btn ${activeTab === "ARENA" ? "active" : ""}`}
          onClick={() => setActiveTab("ARENA")}
        >
          01 // 3D ACOUSTIC WAVEGUIDE &amp; 50MS BARGE-IN ARENA
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "NETEQ"}
          className={`tab-btn ${activeTab === "NETEQ" ? "active" : ""}`}
          onClick={() => setActiveTab("NETEQ")}
        >
          02 // WEBRTC NETEQ JITTER BUFFER &amp; OPUS FEC LAB
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "SLA"}
          className={`tab-btn ${activeTab === "SLA" ? "active" : ""}`}
          onClick={() => setActiveTab("SLA")}
        >
          03 // PRODUCTION TELEMETRY SLA GATE &amp; WEBRTC CONFIG EXPORT
        </button>
      </nav>

      {/* TAB 01: 3D WAVEGUIDE & 50MS BARGE-IN ARENA */}
      {activeTab === "ARENA" && (
        <>
          <div className="transport-bar">
            <div className="transport-group">
              <button type="button" className="btn-barge" onClick={handleFireBargeIn}>
                FIRE HUMAN BARGE-IN ({bargeInNonce > 0 ? `#${bargeInNonce}` : "READY"})
              </button>
              <button
                type="button"
                className={`btn-studio ${audioEnabled ? "active-emerald" : ""}`}
                onClick={handleToggleAudio}
              >
                {audioEnabled ? "WEB AUDIO SYNTH: LIVE 80MS FADE" : "WEB AUDIO SYNTH: MUTED"}
              </button>
            </div>

            <div className="transport-group">
              <div className="segmented-control" role="group" aria-label="Speech Pipeline Architecture">
                <button
                  type="button"
                  className={`seg-btn ${mode === "native_s2s" ? "active" : ""}`}
                  onClick={() => setMode("native_s2s")}
                >
                  NATIVE FULL-DUPLEX S2S (~255MS)
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mode === "cascaded" ? "active" : ""}`}
                  onClick={() => setMode("cascaded")}
                >
                  CASCADED ASR-LLM-TTS (~980MS)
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
            />

            <aside className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">ACOUSTIC FRONT-END &amp; VAD INTERLOCK</div>
                  <div className="panel-title">50MS SILERO VAD, 80MS FADE &amp; AEC ERLE RACK</div>
                </div>
                <span className={`hud-badge ${bargeIn.aec_guard_healthy ? "badge-emerald" : "badge-crimson"}`}>
                  {bargeIn.aec_guard_healthy ? "AEC LOCKED" : "ECHO LOOP"}
                </span>
              </div>

              <div className="param-list">
                <label className="param-item">
                  <div className="param-top">
                    <span className="param-label">SILERO VAD DETECTION WINDOW</span>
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
                    <span className="param-label">EXPONENTIAL FADE-OUT RAMP</span>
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
                    <span className="param-label">AEC ERLE SUPPRESSION (ECHO GUARD)</span>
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
                    <span className="param-label">HUMAN BARGE-IN SPEECH LEVEL</span>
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
                    <span className="param-label">INFERENCE COMPUTE LOAD FACTOR</span>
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
                  <span className="mini-stat-label">RESIDUAL ECHO LEVEL</span>
                  <span className={`mini-stat-val ${bargeIn.aec_guard_healthy ? "tele-emerald" : "tele-crimson"}`}>
                    {bargeIn.residual_echo_dbfs.toFixed(1)} dBFS
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">ECHO FALSE-TRIGGER</span>
                  <span className={`mini-stat-val ${bargeIn.echo_false_trigger_pct === 0 ? "tele-emerald" : "tele-crimson"}`}>
                    {bargeIn.echo_false_trigger_pct.toFixed(1)}%
                  </span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">BUFFER FLUSH LATENCY</span>
                  <span className="mini-stat-val tele-cyan">{bargeIn.buffer_flush_ms.toFixed(0)} ms</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-label">TOTAL TALK-OVER SPAN</span>
                  <span className="mini-stat-val tele-amber">{bargeIn.talk_over_collision_ms.toFixed(0)} ms</span>
                </div>
              </div>
            </aside>
          </div>

          <div className="two-col-grid">
            <LatencyWaterfallSvg waterfall={waterfall} />
            <FadeEnvelopeSvg bargeIn={bargeIn} />
          </div>
        </>
      )}

      {/* TAB 02: WEBRTC NETEQ JITTER BUFFER & OPUS FEC LAB */}
      {activeTab === "NETEQ" && (
        <div className="lab-grid">
          <aside className="rack-panel">
            <div className="panel-header-row">
              <div>
                <div className="panel-eyebrow">TRANSPORT IMPAIRMENT SIMULATOR</div>
                <div className="panel-title">WEBRTC NETEQ &amp; OPUS IN-BAND FEC CONTROLS</div>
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
                  <span className="param-label">RTP ARRIVAL JITTER</span>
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
                  <span className="param-label">PACKET LOSS RATE</span>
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
                  <span className="param-label">GILBERT-ELLIOTT BURST RATIO</span>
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
                  <span className="param-label">NETWORK ROUND-TRIP TIME (RTT)</span>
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
              {opusFecEnabled ? "ENABLED (+7.2 KBPS)" : "DISABLED (PLC ONLY)"}
            </button>

            <div className="aec-meter-grid">
              <div className="mini-stat">
                <span className="mini-stat-label">FEC RECOVERY EFF</span>
                <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovery_efficiency_pct.toFixed(1)}%</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">LATE UNDERRUNS</span>
                <span className={`mini-stat-val ${jitterSim.late_discard_pct <= 0.5 ? "tele-cyan" : "tele-crimson"}`}>
                  {jitterSim.late_discard_pct.toFixed(2)}%
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">MOS WITHOUT FEC</span>
                <span className="mini-stat-val tele-amber">{jitterSim.mos_without_fec.toFixed(2)}</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">FEC MOS LIFT</span>
                <span className="mini-stat-val tele-emerald">+{jitterSim.mos_gain_from_fec.toFixed(2)}</span>
              </div>
            </div>
          </aside>

          <section style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
            <div className="kpi-strip-4">
              <div className="mini-stat">
                <span className="mini-stat-label">NETEQ TARGET DEPTH</span>
                <span className="mini-stat-val tele-cyan">
                  {jitterSim.target_buffer_ms.toFixed(1)} ms ({jitterSim.buffer_frames}f)
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">OPUS FEC RECOVERED</span>
                <span className="mini-stat-val tele-emerald">{jitterSim.fec_recovered_pct.toFixed(2)}%</span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">DEEP PLC CONCEALED</span>
                <span className={`mini-stat-val ${jitterSim.plc_concealed_pct <= 2 ? "tele-amber" : "tele-crimson"}`}>
                  {jitterSim.plc_concealed_pct.toFixed(2)}%
                </span>
              </div>
              <div className="mini-stat">
                <span className="mini-stat-label">EFFECTIVE TRANSPORT MOS</span>
                <span className={`mini-stat-val ${jitterSim.mos_score >= 3.8 ? "tele-emerald" : "tele-amber"}`}>
                  {jitterSim.mos_score.toFixed(2)} (R={jitterSim.r_factor.toFixed(0)})
                </span>
              </div>
            </div>

            <NetEqJitterChartSvg jitter={jitterSim} />

            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">DETERMINISTIC 20MS OPUS FRAME LOG</div>
                  <div className="panel-title">RTP PACKET SEQUENCE, ARRIVAL JITTER &amp; NETEQ ACTION</div>
                </div>
                <span className="hud-badge badge-cyan">
                  EFFECTIVE DELIVERY {jitterSim.effective_delivered_pct.toFixed(2)}%
                </span>
              </div>
              <div className="table-wrap">
                <table className="studio-table">
                  <thead>
                    <tr>
                      <th>RTP SEQ</th>
                      <th>TIME (MS)</th>
                      <th>ARRIVAL JITTER</th>
                      <th>NETEQ DEPTH</th>
                      <th>RECOVERY STATUS</th>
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
                <div className="panel-eyebrow">PRODUCTION AUDIO TELEMETRY QUALITY GATE</div>
                <div className="panel-title">
                  STATUS: {slaAudit.overall_status} // {slaAudit.passed_gates} OF {slaAudit.total_gates} SLAS SATISFIED
                </div>
              </div>
            </div>

            <div className="transport-group">
              <button type="button" className="btn-studio active-emerald" onClick={applySlaPassBaseline}>
                APPLY NATIVE S2S SLA BASELINE
              </button>
              <button type="button" className="btn-studio active-amber" onClick={injectCascadedEchoFault}>
                INJECT CASCADED + ECHO FAULT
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
                    ACTUAL:{" "}
                    <strong className={check.passed ? "tele-emerald" : "tele-crimson"}>
                      {check.actual.toFixed(check.unit === "MOS" ? 2 : 1)} {check.unit}
                    </strong>
                  </span>
                  <span>
                    SLA: <strong>{check.comparator} {check.threshold} {check.unit}</strong>
                  </span>
                  <span>
                    MARGIN:{" "}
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
                  <div className="panel-eyebrow">WEBRTC SDP AUDIO MEDIA PROFILE</div>
                  <div className="panel-title">OPUS 48KHZ FMTP &amp; NETEQ CONSTRAINTS</div>
                </div>
                <div className="transport-group">
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => void handleCopyText("WEBRTC SDP", sdpText)}
                  >
                    COPY SDP
                  </button>
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => handleDownloadFile("aether-webrtc-opus.sdp", sdpText, "text/plain")}
                  >
                    EXPORT .SDP
                  </button>
                </div>
              </div>
              <pre className="code-export-box">{sdpText}</pre>
            </div>

            <div className="rack-panel">
              <div className="panel-header-row">
                <div>
                  <div className="panel-eyebrow">LIVEKIT / FULL-DUPLEX S2S AGENT SPEC</div>
                  <div className="panel-title">PRODUCTION JSON DEPLOYMENT CONFIG</div>
                </div>
                <div className="transport-group">
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() => void handleCopyText("LIVEKIT JSON", livekitJson)}
                  >
                    COPY JSON
                  </button>
                  <button
                    type="button"
                    className="btn-studio"
                    onClick={() =>
                      handleDownloadFile("aether-livekit-agent.json", livekitJson, "application/json")
                    }
                  >
                    EXPORT .JSON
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

      <footer className="studio-footer">
        <span>AETHER VOICE DUPLEX // DETERMINISTIC TS-PYTHON ENGINE PARITY (ITU-T G.107 + NETEQ + SILERO VAD)</span>
        <span>ARCHITECT: TRUONG VAN TINH (GITHUB.COM/TVT987/AETHER-VOICE-DUPLEX)</span>
      </footer>
    </div>
  );
};
