/**
 * Aether Voice Duplex — Deterministic TypeScript DSP Twin.
 *
 * Exact mathematical parity with services/voice-duplex-python/app/duplex_dsp.py:
 * 1. End-to-End Mouth-to-Ear Turn Latency Waterfall (Cascaded vs Native Full-Duplex S2S)
 * 2. ITU-T G.107 E-Model R-Factor & MOS (1.0 - 4.5)
 * 3. 50ms Silero-Style VAD Barge-In Guard, 80ms Exponential Fade-Out & AEC ERLE Margin
 * 4. WebRTC NetEQ Adaptive Jitter Buffer & Opus In-Band FEC / Deep PLC Recovery
 * 5. Production Telemetry SLA Gate & WebRTC SDP / LiveKit Agent JSON Config Export
 */

export type PipelineMode = "native_s2s" | "cascaded";
export type LatencyCategory = "vad" | "asr" | "llm" | "tts" | "s2s_model" | "webrtc";
export type PacketStatus = "DELIVERED" | "FEC_RECOVERED" | "PLC_CONCEALED" | "LATE_UNDERRUN";
export type SlaStatus = "PASS" | "DEGRADED" | "FAIL";

export interface LatencyStage {
  key: string;
  label: string;
  category: LatencyCategory;
  duration_ms: number;
  start_ms: number;
  end_ms: number;
  cv: number;
}

export interface LatencyWaterfallRequest {
  mode?: PipelineMode;
  jitter_ms?: number;
  network_rtt_ms?: number;
  packet_loss_pct?: number;
  opus_fec_enabled?: boolean;
  model_load_factor?: number;
}

export interface PipelineWaterfallSummary {
  mode: PipelineMode;
  stages: LatencyStage[];
  p50_e2e_ms: number;
  p95_e2e_ms: number;
  p99_e2e_ms: number;
  effective_one_way_ms: number;
  r_factor: number;
  mos_score: number;
  delay_impairment_id: number;
  equipment_impairment_ie: number;
  jitter_impairment_ij: number;
}

export interface LatencyWaterfallResponse {
  active: PipelineWaterfallSummary;
  comparison: PipelineWaterfallSummary;
  p50_delta_ms: number;
  p95_delta_ms: number;
  speedup_ratio: number;
  mos_delta: number;
}

export interface BargeInRequest {
  pipeline_mode?: PipelineMode;
  vad_window_ms?: number;
  fade_out_ramp_ms?: number;
  speech_energy_dbfs?: number;
  ai_playback_dbfs?: number;
  aec_erle_db?: number;
  vad_threshold_dbfs?: number;
}

export interface FadeEnvelopePoint {
  t_ms: number;
  gain_linear: number;
  gain_db: number;
}

export interface BargeInResponse {
  pipeline_mode: PipelineMode;
  barge_in_detected: boolean;
  vad_detection_ms: number;
  buffer_flush_ms: number;
  fade_out_ramp_ms: number;
  effective_cut_ms: number;
  talk_over_collision_ms: number;
  raw_echo_dbfs: number;
  residual_echo_dbfs: number;
  echo_margin_db: number;
  required_erle_db: number;
  snr_db: number;
  echo_false_trigger_pct: number;
  aec_guard_healthy: boolean;
  fade_curve: FadeEnvelopePoint[];
}

export interface JitterSimRequest {
  jitter_ms?: number;
  packet_loss_pct?: number;
  burst_ratio?: number;
  opus_fec_enabled?: boolean;
  frame_duration_ms?: number;
  network_rtt_ms?: number;
}

export interface PacketTelemetryFrame {
  seq: number;
  timestamp_ms: number;
  arrival_jitter_ms: number;
  buffer_depth_ms: number;
  status: PacketStatus;
}

export interface JitterSimResponse {
  jitter_ms: number;
  packet_loss_pct: number;
  burst_ratio: number;
  opus_fec_enabled: boolean;
  target_buffer_ms: number;
  buffer_frames: number;
  late_discard_pct: number;
  fec_recovery_efficiency_pct: number;
  fec_recovered_pct: number;
  plc_concealed_pct: number;
  effective_delivered_pct: number;
  fec_bandwidth_overhead_kbps: number;
  r_factor: number;
  mos_score: number;
  mos_without_fec: number;
  mos_gain_from_fec: number;
  timeline: PacketTelemetryFrame[];
}

export interface SlaAuditRequest {
  mode?: PipelineMode;
  jitter_ms?: number;
  network_rtt_ms?: number;
  packet_loss_pct?: number;
  burst_ratio?: number;
  opus_fec_enabled?: boolean;
  model_load_factor?: number;
  vad_window_ms?: number;
  fade_out_ramp_ms?: number;
  speech_energy_dbfs?: number;
  ai_playback_dbfs?: number;
  aec_erle_db?: number;
  vad_threshold_dbfs?: number;
}

export interface SlaGateCheck {
  id: string;
  label: string;
  actual: number;
  threshold: number;
  comparator: "<=" | ">=" | "==";
  unit: string;
  passed: boolean;
  margin: number;
  remediation: string;
}

export interface WebRtcRecommendedConfig {
  pipeline_mode: PipelineMode;
  opus_bitrate_bps: number;
  opus_useinbandfec: number;
  opus_dtx: number;
  opus_ptime_ms: number;
  neteq_min_delay_ms: number;
  neteq_max_packets: number;
  silero_vad_window_ms: number;
  barge_in_fade_out_ms: number;
  aec_erle_floor_db: number;
  sdp_fmtp_line: string;
}

export interface SlaAuditResponse {
  overall_status: SlaStatus;
  passed_gates: number;
  total_gates: number;
  score_pct: number;
  checks: SlaGateCheck[];
  waterfall: PipelineWaterfallSummary;
  barge_in: BargeInResponse;
  jitter: JitterSimResponse;
  recommended_config: WebRtcRecommendedConfig;
}

export interface EModelResult {
  r_factor: number;
  mos_score: number;
  delay_impairment_id: number;
  equipment_impairment_ie: number;
  jitter_impairment_ij: number;
}

function r2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function r3(val: number): number {
  return Math.round((val + Number.EPSILON) * 1000) / 1000;
}

function clamp(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, val));
}

export function computeFecRecoveryRatio(
  packetLossPct: number,
  burstRatio: number,
  opusFecEnabled: boolean
): number {
  if (!opusFecEnabled || packetLossPct <= 0.0) {
    return 0.0;
  }
  const p = clamp(packetLossPct / 100.0, 0.0, 1.0);
  const b = Math.max(1.0, burstRatio);
  const pCondLoss = Math.min(0.95, p + (1.0 - p) * (1.0 - 1.0 / b));
  return (1.0 - pCondLoss) * 0.92;
}

export function computeEModelMos(
  effectiveOneWayMs: number,
  unrecoveredLossPct: number,
  jitterMs: number,
  opusFecEnabled: boolean
): EModelResult {
  const r0 = 93.2;
  const ta = Math.max(0.0, effectiveOneWayMs);
  const iD = ta <= 177.3 ? 0.024 * ta : 0.024 * ta + 0.11 * (ta - 177.3);

  const ieBase = 3.0;
  const bpl = opusFecEnabled ? 26.0 : 14.5;
  const ppl = Math.max(0.0, unrecoveredLossPct);
  const ieEff = ieBase + (95.0 - ieBase) * (ppl / (ppl + bpl));

  const iJ = Math.min(14.0, Math.max(0.0, (jitterMs - 15.0) * 0.085));

  const rFactor = clamp(r0 - iD - ieEff - iJ, 0.0, 100.0);
  let mos: number;
  if (rFactor <= 0.0) {
    mos = 1.0;
  } else if (rFactor >= 100.0) {
    mos = 4.5;
  } else {
    mos = clamp(
      1.0 + 0.035 * rFactor + rFactor * (rFactor - 60.0) * (100.0 - rFactor) * 7.0e-6,
      1.0,
      4.5
    );
  }

  return {
    r_factor: r2(rFactor),
    mos_score: r2(mos),
    delay_impairment_id: r2(iD),
    equipment_impairment_ie: r2(ieEff),
    jitter_impairment_ij: r2(iJ),
  };
}

function computeSinglePipeline(
  mode: PipelineMode,
  jitterMs: number,
  networkRttMs: number,
  packetLossPct: number,
  opusFecEnabled: boolean,
  modelLoadFactor: number
): PipelineWaterfallSummary {
  const rawStages: Array<[string, string, LatencyCategory, number, number]> =
    mode === "native_s2s"
      ? [
          ["vad", "Neural Frame VAD (Silero)", "vad", 45.0, 0.12],
          ["s2s_model", "Unified Audio-Token S2S Core", "s2s_model", r2(165.0 * modelLoadFactor), 0.18],
          ["webrtc", "WebRTC NetEQ + Transport", "webrtc", r2(15.0 + jitterMs * 0.75 + networkRttMs * 0.5), 0.22],
        ]
      : [
          ["vad", "Endpointing VAD Silence Gate", "vad", 180.0, 0.15],
          ["asr", "Streaming ASR Finalization", "asr", r2(240.0 * modelLoadFactor), 0.2],
          ["llm", "LLM Prefill & First Token (TTFT)", "llm", r2(320.0 * modelLoadFactor), 0.3],
          ["tts", "Neural TTS Vocoder First Chunk", "tts", r2(190.0 * modelLoadFactor), 0.22],
          ["webrtc", "WebRTC Playout + Transport", "webrtc", r2(20.0 + jitterMs * 0.75 + networkRttMs * 0.5), 0.22],
        ];

  const stages: LatencyStage[] = [];
  let cursor = 0.0;
  let varianceSum = 0.0;

  for (const [key, label, category, dur, cv] of rawStages) {
    const startMs = r2(cursor);
    const endMs = r2(cursor + dur);
    stages.push({
      key,
      label,
      category,
      duration_ms: r2(dur),
      start_ms: startMs,
      end_ms: endMs,
      cv,
    });
    cursor += dur;
    varianceSum += (dur * cv) ** 2;
  }

  const p50Ms = r2(cursor);
  const sigmaTotal = Math.sqrt(varianceSum);
  const p95Ms = r2(p50Ms + 1.6449 * sigmaTotal + jitterMs * 1.15 + packetLossPct * 4.5);
  const p99Ms = r2(p50Ms + 2.3263 * sigmaTotal + jitterMs * 2.1 + packetLossPct * 9.0);

  const excessTurnDelay = Math.max(0.0, p50Ms - 120.0);
  const effectiveOneWayMs = r2(40.0 + 0.36 * excessTurnDelay);

  const fecRatio = computeFecRecoveryRatio(packetLossPct, 1.3, opusFecEnabled);
  const unrecoveredLoss = Math.max(0.0, packetLossPct * (1.0 - fecRatio));

  const em = computeEModelMos(effectiveOneWayMs, unrecoveredLoss, jitterMs, opusFecEnabled);

  return {
    mode,
    stages,
    p50_e2e_ms: p50Ms,
    p95_e2e_ms: p95Ms,
    p99_e2e_ms: p99Ms,
    effective_one_way_ms: effectiveOneWayMs,
    r_factor: em.r_factor,
    mos_score: em.mos_score,
    delay_impairment_id: em.delay_impairment_id,
    equipment_impairment_ie: em.equipment_impairment_ie,
    jitter_impairment_ij: em.jitter_impairment_ij,
  };
}

export function simulateLatencyWaterfall(
  input: LatencyWaterfallRequest = {}
): LatencyWaterfallResponse {
  const mode: PipelineMode = input.mode ?? "native_s2s";
  const jitterMs = clamp(input.jitter_ms ?? 20.0, 5.0, 120.0);
  const networkRttMs = clamp(input.network_rtt_ms ?? 30.0, 5.0, 400.0);
  const packetLossPct = clamp(input.packet_loss_pct ?? 0.5, 0.0, 15.0);
  const opusFecEnabled = input.opus_fec_enabled ?? true;
  const modelLoadFactor = clamp(input.model_load_factor ?? 1.0, 0.7, 2.0);

  const otherMode: PipelineMode = mode === "native_s2s" ? "cascaded" : "native_s2s";
  const active = computeSinglePipeline(
    mode,
    jitterMs,
    networkRttMs,
    packetLossPct,
    opusFecEnabled,
    modelLoadFactor
  );
  const comparison = computeSinglePipeline(
    otherMode,
    jitterMs,
    networkRttMs,
    packetLossPct,
    opusFecEnabled,
    modelLoadFactor
  );

  const nativeRef = mode === "native_s2s" ? active : comparison;
  const cascadedRef = mode === "native_s2s" ? comparison : active;

  return {
    active,
    comparison,
    p50_delta_ms: r2(cascadedRef.p50_e2e_ms - nativeRef.p50_e2e_ms),
    p95_delta_ms: r2(cascadedRef.p95_e2e_ms - nativeRef.p95_e2e_ms),
    speedup_ratio: r2(cascadedRef.p50_e2e_ms / Math.max(1.0, nativeRef.p50_e2e_ms)),
    mos_delta: r2(nativeRef.mos_score - cascadedRef.mos_score),
  };
}

export function simulateBargeIn(input: BargeInRequest = {}): BargeInResponse {
  const pipelineMode: PipelineMode = input.pipeline_mode ?? "native_s2s";
  const vadWindowMs = clamp(input.vad_window_ms ?? 50.0, 10.0, 250.0);
  const fadeOutRampMs = clamp(input.fade_out_ramp_ms ?? 80.0, 10.0, 200.0);
  const speechEnergyDbfs = clamp(input.speech_energy_dbfs ?? -18.0, -50.0, 0.0);
  const aiPlaybackDbfs = clamp(input.ai_playback_dbfs ?? -14.0, -40.0, 0.0);
  const aecErleDb = clamp(input.aec_erle_db ?? 26.0, 0.0, 45.0);
  const vadThresholdDbfs = clamp(input.vad_threshold_dbfs ?? -34.0, -45.0, -15.0);

  const roomCouplingLossDb = 6.0;
  const rawEchoDbfs = r2(aiPlaybackDbfs - roomCouplingLossDb);
  const residualEchoDbfs = r2(rawEchoDbfs - aecErleDb);
  const echoMarginDb = r2(vadThresholdDbfs - residualEchoDbfs);
  const requiredErleDb = r2(Math.max(0.0, rawEchoDbfs - (vadThresholdDbfs - 4.0)));

  const safeCeiling = vadThresholdDbfs - 4.0;
  let echoFalseTriggerPct = 0.0;
  if (residualEchoDbfs > safeCeiling) {
    const excess = residualEchoDbfs - safeCeiling;
    echoFalseTriggerPct = r2(Math.min(100.0, 100.0 / (1.0 + Math.exp(-0.45 * (excess - 4.0)))));
  }

  const snrDb = r2(speechEnergyDbfs - residualEchoDbfs);
  const bargeInDetected = speechEnergyDbfs >= vadThresholdDbfs && snrDb >= 3.0;

  const snrPenaltyMs = Math.max(0.0, (12.0 - snrDb) * 1.5);
  const vadDetectionMs = r2(vadWindowMs + snrPenaltyMs);
  const bufferFlushMs = pipelineMode === "native_s2s" ? 14.0 : 68.0;

  const effectiveCutMs = r2(vadDetectionMs + bufferFlushMs + fadeOutRampMs * 0.35);
  const talkOverCollisionMs = r2(vadDetectionMs + bufferFlushMs + fadeOutRampMs);

  const steps = 16;
  const fadeCurve: FadeEnvelopePoint[] = [];
  for (let idx = 0; idx <= steps; idx++) {
    const frac = idx / steps;
    const tMs = r2(frac * fadeOutRampMs);
    if (idx === steps) {
      fadeCurve.push({ t_ms: tMs, gain_linear: 0.0, gain_db: -60.0 });
    } else {
      const gainLinear = r3(Math.exp(-4.60517 * frac));
      const gainDb = r2(20.0 * Math.log10(Math.max(1.0e-3, gainLinear)));
      fadeCurve.push({ t_ms: tMs, gain_linear: gainLinear, gain_db: gainDb });
    }
  }

  return {
    pipeline_mode: pipelineMode,
    barge_in_detected: bargeInDetected,
    vad_detection_ms: vadDetectionMs,
    buffer_flush_ms: bufferFlushMs,
    fade_out_ramp_ms: r2(fadeOutRampMs),
    effective_cut_ms: effectiveCutMs,
    talk_over_collision_ms: talkOverCollisionMs,
    raw_echo_dbfs: rawEchoDbfs,
    residual_echo_dbfs: residualEchoDbfs,
    echo_margin_db: echoMarginDb,
    required_erle_db: requiredErleDb,
    snr_db: snrDb,
    echo_false_trigger_pct: echoFalseTriggerPct,
    aec_guard_healthy: echoFalseTriggerPct === 0.0,
    fade_curve: fadeCurve,
  };
}

export function simulateWebRtcJitter(input: JitterSimRequest = {}): JitterSimResponse {
  const jitterMs = clamp(input.jitter_ms ?? 20.0, 5.0, 120.0);
  const packetLossPct = clamp(input.packet_loss_pct ?? 2.0, 0.0, 15.0);
  const burstRatio = clamp(input.burst_ratio ?? 1.3, 1.0, 4.0);
  const opusFecEnabled = input.opus_fec_enabled ?? true;
  const frameDurationMs = Math.round(clamp(input.frame_duration_ms ?? 20, 10, 60));
  const networkRttMs = clamp(input.network_rtt_ms ?? 38.0, 5.0, 400.0);

  const rawTarget = Math.max(
    frameDurationMs,
    18.0 + 2.15 * jitterMs + (burstRatio - 1.0) * 12.0
  );
  const targetBufferMs = r2(Math.min(320.0, rawTarget));
  const bufferFrames = Math.ceil(targetBufferMs / frameDurationMs);

  const lateDiscardPct = r3(Math.max(0.0, (jitterMs - 35.0) * 0.032 * burstRatio));
  const fecRatio = computeFecRecoveryRatio(packetLossPct, burstRatio, opusFecEnabled);
  const fecRecoveryEfficiencyPct = r2(fecRatio * 100.0);
  const fecRecoveredPct = r3(packetLossPct * fecRatio);
  const plcConcealedPct = r3(Math.max(0.0, packetLossPct - fecRecoveredPct) + lateDiscardPct);
  const effectiveDeliveredPct = r3(Math.max(0.0, 100.0 - plcConcealedPct));
  const fecBandwidthOverheadKbps = opusFecEnabled ? 7.2 : 0.0;

  const effectiveOneWayMs = 0.5 * networkRttMs + targetBufferMs;
  const em = computeEModelMos(effectiveOneWayMs, plcConcealedPct, jitterMs, opusFecEnabled);

  const unrecoveredNoFec = r3(packetLossPct + lateDiscardPct);
  const emNoFec = computeEModelMos(effectiveOneWayMs, unrecoveredNoFec, jitterMs, false);
  const mosGainFromFec = r2(Math.max(0.0, em.mos_score - emNoFec.mos_score));

  let state =
    (Math.imul(Math.round(jitterMs * 100), 73856093) ^
      Math.imul(Math.round(packetLossPct * 100), 19349663) ^
      Math.imul(Math.round(burstRatio * 100), 83492791) ^
      Math.imul(opusFecEnabled ? 1 : 0, 2654435761)) &
    0x7fffffff;
  if (state === 0) {
    state = 1234567;
  }

  const nextRand = (): number => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647.0;
  };

  const pLoss = packetLossPct / 100.0;
  const pStayLost = Math.min(0.92, pLoss + (1.0 - pLoss) * (1.0 - 1.0 / Math.max(1.0, burstRatio)));
  let inLossBurst: boolean = false;
  const lossFlags: boolean[] = [];
  const jitterSamples: number[] = [];

  for (let i = 0; i < 40; i++) {
    const u1 = nextRand();
    const u2 = nextRand();
    const jSample = r2(Math.max(1.0, jitterMs * (0.35 + (u1 + u2) * 0.82)));
    jitterSamples.push(jSample);

    const uLoss = nextRand();
    const threshold: number = inLossBurst ? pStayLost : pLoss;
    const isLost: boolean = uLoss < threshold;
    lossFlags.push(isLost);
    inLossBurst = isLost;
  }

  const timeline: PacketTelemetryFrame[] = [];
  let runningDepth = targetBufferMs * 0.85;

  for (let idx = 0; idx < 40; idx++) {
    const arrJ = jitterSamples[idx];
    runningDepth = runningDepth * 0.78 + Math.max(targetBufferMs * 0.72, arrJ * 1.45) * 0.22;
    runningDepth = clamp(runningDepth, frameDurationMs, 340.0);

    let status: PacketStatus;
    if (lossFlags[idx]) {
      const nextArrived = idx + 1 < 40 && !lossFlags[idx + 1];
      status = opusFecEnabled && nextArrived ? "FEC_RECOVERED" : "PLC_CONCEALED";
    } else if (arrJ > targetBufferMs * 1.18) {
      status = "LATE_UNDERRUN";
    } else {
      status = "DELIVERED";
    }

    timeline.push({
      seq: 1000 + idx,
      timestamp_ms: idx * frameDurationMs,
      arrival_jitter_ms: arrJ,
      buffer_depth_ms: r2(runningDepth),
      status,
    });
  }

  return {
    jitter_ms: r2(jitterMs),
    packet_loss_pct: r2(packetLossPct),
    burst_ratio: r2(burstRatio),
    opus_fec_enabled: opusFecEnabled,
    target_buffer_ms: targetBufferMs,
    buffer_frames: bufferFrames,
    late_discard_pct: lateDiscardPct,
    fec_recovery_efficiency_pct: fecRecoveryEfficiencyPct,
    fec_recovered_pct: fecRecoveredPct,
    plc_concealed_pct: plcConcealedPct,
    effective_delivered_pct: effectiveDeliveredPct,
    fec_bandwidth_overhead_kbps: fecBandwidthOverheadKbps,
    r_factor: em.r_factor,
    mos_score: em.mos_score,
    mos_without_fec: emNoFec.mos_score,
    mos_gain_from_fec: mosGainFromFec,
    timeline,
  };
}

export function evaluateSlaGate(input: SlaAuditRequest = {}): SlaAuditResponse {
  const mode: PipelineMode = input.mode ?? "native_s2s";
  const jitterMs = clamp(input.jitter_ms ?? 20.0, 5.0, 120.0);
  const networkRttMs = clamp(input.network_rtt_ms ?? 30.0, 5.0, 400.0);
  const packetLossPct = clamp(input.packet_loss_pct ?? 1.0, 0.0, 15.0);
  const burstRatio = clamp(input.burst_ratio ?? 1.3, 1.0, 4.0);
  const opusFecEnabled = input.opus_fec_enabled ?? true;
  const modelLoadFactor = clamp(input.model_load_factor ?? 1.0, 0.7, 2.0);
  const vadWindowMs = clamp(input.vad_window_ms ?? 50.0, 10.0, 250.0);
  const fadeOutRampMs = clamp(input.fade_out_ramp_ms ?? 80.0, 10.0, 200.0);
  const speechEnergyDbfs = clamp(input.speech_energy_dbfs ?? -18.0, -50.0, 0.0);
  const aiPlaybackDbfs = clamp(input.ai_playback_dbfs ?? -14.0, -40.0, 0.0);
  const aecErleDb = clamp(input.aec_erle_db ?? 26.0, 0.0, 45.0);
  const vadThresholdDbfs = clamp(input.vad_threshold_dbfs ?? -34.0, -45.0, -15.0);

  const waterfallResp = simulateLatencyWaterfall({
    mode,
    jitter_ms: jitterMs,
    network_rtt_ms: networkRttMs,
    packet_loss_pct: packetLossPct,
    opus_fec_enabled: opusFecEnabled,
    model_load_factor: modelLoadFactor,
  });
  const wf = waterfallResp.active;

  const barge = simulateBargeIn({
    pipeline_mode: mode,
    vad_window_ms: vadWindowMs,
    fade_out_ramp_ms: fadeOutRampMs,
    speech_energy_dbfs: speechEnergyDbfs,
    ai_playback_dbfs: aiPlaybackDbfs,
    aec_erle_db: aecErleDb,
    vad_threshold_dbfs: vadThresholdDbfs,
  });

  const jitter = simulateWebRtcJitter({
    jitter_ms: jitterMs,
    packet_loss_pct: packetLossPct,
    burst_ratio: burstRatio,
    opus_fec_enabled: opusFecEnabled,
    frame_duration_ms: 20,
    network_rtt_ms: networkRttMs,
  });

  const sessionMos = Math.min(wf.mos_score, jitter.mos_score);
  const p95Pass = wf.p95_e2e_ms <= 650.0;
  const cutPass = barge.effective_cut_ms <= 120.0;
  const mosPass = sessionMos >= 3.8;
  const echoPass = barge.echo_false_trigger_pct === 0.0;

  const checks: SlaGateCheck[] = [
    {
      id: "p95_e2e_latency",
      label: "P95 E2E Mouth-to-Ear Latency",
      actual: wf.p95_e2e_ms,
      threshold: 650.0,
      comparator: "<=",
      unit: "ms",
      passed: p95Pass,
      margin: r2(650.0 - wf.p95_e2e_ms),
      remediation: p95Pass
        ? "Nominal conversational turn latency."
        : "Migrate from cascaded ASR->LLM->TTS to Native Full-Duplex S2S or reduce network jitter/load.",
    },
    {
      id: "barge_in_cut",
      label: "Active Barge-In Interruption Cut",
      actual: barge.effective_cut_ms,
      threshold: 120.0,
      comparator: "<=",
      unit: "ms",
      passed: cutPass,
      margin: r2(120.0 - barge.effective_cut_ms),
      remediation: cutPass
        ? "Barge-in interrupt meets sub-120ms human turn-yield SLA."
        : "Clamp Silero VAD stride to <=50ms and use Native S2S ring-buffer flush (14ms).",
    },
    {
      id: "itu_g107_mos",
      label: "ITU-T G.107 E-Model Voice MOS",
      actual: sessionMos,
      threshold: 3.8,
      comparator: ">=",
      unit: "MOS",
      passed: mosPass,
      margin: r2(sessionMos - 3.8),
      remediation: mosPass
        ? "Wideband Opus voice quality exceeds enterprise telephony threshold."
        : "Enable Opus In-Band FEC (useinbandfec=1), reduce jitter, or move to Native S2S.",
    },
    {
      id: "echo_false_trigger",
      label: "AEC Residual Echo False-Trigger Rate",
      actual: barge.echo_false_trigger_pct,
      threshold: 0.0,
      comparator: "==",
      unit: "%",
      passed: echoPass,
      margin: r2(-barge.echo_false_trigger_pct),
      remediation: echoPass
        ? "AEC ERLE cleanly suppresses downlink echo below VAD floor."
        : `Increase AEC ERLE to >= ${barge.required_erle_db.toFixed(1)} dB or raise VAD floor to prevent self-interruption.`,
    },
  ];

  const passedGates = checks.filter((c) => c.passed).length;
  const latScore = clamp(100.0 - Math.max(0.0, wf.p95_e2e_ms - 350.0) * 0.14, 0.0, 100.0);
  const cutScore = clamp(100.0 - Math.max(0.0, barge.effective_cut_ms - 80.0) * 0.65, 0.0, 100.0);
  const mosScorePct = clamp(((sessionMos - 1.0) / 3.5) * 100.0, 0.0, 100.0);
  const echoScore = clamp(100.0 - barge.echo_false_trigger_pct * 2.5, 0.0, 100.0);
  const scorePct = r2(0.3 * latScore + 0.25 * cutScore + 0.25 * mosScorePct + 0.2 * echoScore);

  let overallStatus: SlaStatus;
  if (passedGates === 4) {
    overallStatus = "PASS";
  } else if (passedGates === 3 && sessionMos >= 3.3 && barge.echo_false_trigger_pct <= 2.0) {
    overallStatus = "DEGRADED";
  } else {
    overallStatus = "FAIL";
  }

  const recommendedFec = opusFecEnabled || packetLossPct >= 1.0 ? 1 : 0;
  const recommendedBitrate = recommendedFec === 1 ? 36000 : 28000;
  const recommendedErle = r2(Math.max(22.0, barge.required_erle_db + 4.0));
  const neteqMinDelay = Math.max(20, Math.round(jitter.target_buffer_ms * 0.65));
  const neteqMaxPackets = Math.max(12, jitter.buffer_frames * 3);
  const sdpFmtpLine = `a=fmtp:111 minptime=10;ptime=20;useinbandfec=${recommendedFec};usedtx=0;maxaveragebitrate=${recommendedBitrate};stereo=0;cbr=0`;

  const recommendedConfig: WebRtcRecommendedConfig = {
    pipeline_mode: "native_s2s",
    opus_bitrate_bps: recommendedBitrate,
    opus_useinbandfec: recommendedFec,
    opus_dtx: 0,
    opus_ptime_ms: 20,
    neteq_min_delay_ms: neteqMinDelay,
    neteq_max_packets: neteqMaxPackets,
    silero_vad_window_ms: Math.min(50, Math.round(vadWindowMs)),
    barge_in_fade_out_ms: Math.round(fadeOutRampMs),
    aec_erle_floor_db: recommendedErle,
    sdp_fmtp_line: sdpFmtpLine,
  };

  return {
    overall_status: overallStatus,
    passed_gates: passedGates,
    total_gates: checks.length,
    score_pct: scorePct,
    checks,
    waterfall: wf,
    barge_in: barge,
    jitter,
    recommended_config: recommendedConfig,
  };
}

export function buildWebRtcSdpFragment(cfg: WebRtcRecommendedConfig): string {
  return [
    "m=audio 9 UDP/TLS/RTP/SAVPF 111",
    "a=rtpmap:111 opus/48000/2",
    cfg.sdp_fmtp_line,
    "a=rtcp-fb:111 transport-cc",
    "a=extmap:1 urn:ietf:params:rtp-hdrext:ssrc-audio-level",
    `a=x-neteq-min-delay-ms:${cfg.neteq_min_delay_ms}`,
    `a=x-neteq-max-packets:${cfg.neteq_max_packets}`,
    "a=sendrecv",
  ].join("\n");
}

export function buildLiveKitAgentJsonConfig(audit: SlaAuditResponse): string {
  const cfg = audit.recommended_config;
  const payload = {
    schema: "aether.voice.duplex.v1",
    sla_status: audit.overall_status,
    sla_score_pct: audit.score_pct,
    pipeline: {
      architecture: cfg.pipeline_mode,
      target_p95_e2e_ms: 650,
      observed_p95_e2e_ms: audit.waterfall.p95_e2e_ms,
    },
    webrtc_audio: {
      codec: "opus/48000/2",
      ptime_ms: cfg.opus_ptime_ms,
      max_average_bitrate_bps: cfg.opus_bitrate_bps,
      use_inband_fec: cfg.opus_useinbandfec === 1,
      use_dtx: cfg.opus_dtx === 1,
      sdp_fmtp: cfg.sdp_fmtp_line,
      neteq: {
        min_playout_delay_ms: cfg.neteq_min_delay_ms,
        max_buffer_packets: cfg.neteq_max_packets,
        target_buffer_ms: audit.jitter.target_buffer_ms,
      },
    },
    barge_in_guard: {
      vad_engine: "silero-v5-onnx",
      vad_window_ms: cfg.silero_vad_window_ms,
      fade_out_ramp_ms: cfg.barge_in_fade_out_ms,
      fade_curve_shape: "exponential_-40db",
      aec_apm3_erle_floor_db: cfg.aec_erle_floor_db,
      echo_false_trigger_budget_pct: 0.0,
    },
  };
  return JSON.stringify(payload, null, 2);
}
