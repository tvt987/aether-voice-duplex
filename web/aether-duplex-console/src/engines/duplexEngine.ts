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
export type EdgeRegionId = "us-east" | "eu-frankfurt" | "sg-asia" | "tyo-edge";
export type IceTransportMode = "direct_ice_udp" | "turn_udp" | "turn_tls_443";
export type SipCodecMode = "g711_ulaw" | "g722_wideband";
export type GpuTierId = "h100_80gb" | "l40s_48gb";
export type UtteranceProfileId =
  | "english_conversational"
  | "vietnamese_tonal"
  | "mixed_code_switching"
  | "hesitant_technical";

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

// ---------------------------------------------------------------------------
// 5. Global Edge SFU / TURN Relay, SIP PSTN Bridge & Voice FinOps Twin (v2.0)
// ---------------------------------------------------------------------------

export interface EdgeEconomicsRequest {
  caller_region?: EdgeRegionId;
  sfu_region?: EdgeRegionId;
  ice_transport?: IceTransportMode;
  turn_fallback_pct?: number;
  pstn_sip_enabled?: boolean;
  sip_codec?: SipCodecMode;
  concurrent_calls?: number;
  gpu_tier?: GpuTierId;
  utilization_target_pct?: number;
  opus_fec_enabled?: boolean;
  jitter_ms?: number;
  packet_loss_pct?: number;
}

export interface PipelineUnitEconomics {
  pipeline_mode: PipelineMode;
  gpus_required: number;
  sfu_vcpus_required: number;
  sfu_nodes_32c: number;
  gpu_cost_per_1k_min_usd: number;
  sfu_cpu_cost_per_1k_min_usd: number;
  egress_turn_cost_per_1k_min_usd: number;
  pstn_sip_cost_per_1k_min_usd: number;
  orchestration_cost_per_1k_min_usd: number;
  total_cost_per_1k_min_usd: number;
  cost_per_voice_min_usd: number;
  hourly_cluster_spend_usd: number;
  monthly_runrate_usd: number;
}

export interface EdgeRegionEvaluation {
  region_id: EdgeRegionId;
  region_label: string;
  is_active_sfu: boolean;
  is_optimal_rtt: boolean;
  base_backbone_rtt_ms: number;
  turn_relay_overhead_ms: number;
  sip_transcode_penalty_ms: number;
  total_edge_rtt_ms: number;
  native_p50_e2e_ms: number;
  native_p95_e2e_ms: number;
  cascaded_p50_e2e_ms: number;
  effective_mos: number;
  meets_150ms_edge_budget: boolean;
  native_cost_per_1k_min_usd: number;
  cascaded_cost_per_1k_min_usd: number;
}

export interface EdgeEconomicsResponse {
  caller_region: EdgeRegionId;
  sfu_region: EdgeRegionId;
  optimal_sfu_region: EdgeRegionId;
  ice_transport: IceTransportMode;
  effective_turn_share_pct: number;
  pstn_sip_enabled: boolean;
  sip_codec: SipCodecMode;
  concurrent_calls: number;
  gpu_tier: GpuTierId;
  utilization_target_pct: number;
  base_backbone_rtt_ms: number;
  turn_relay_overhead_ms: number;
  sip_transcode_penalty_ms: number;
  total_edge_rtt_ms: number;
  effective_jitter_ms: number;
  effective_mos: number;
  meets_150ms_edge_budget: boolean;
  gb_per_1k_voice_min: number;
  native_s2s: PipelineUnitEconomics;
  cascaded: PipelineUnitEconomics;
  savings_per_1k_min_usd: number;
  savings_pct: number;
  region_matrix: EdgeRegionEvaluation[];
}

export const EDGE_REGIONS: readonly EdgeRegionId[] = [
  "us-east",
  "eu-frankfurt",
  "sg-asia",
  "tyo-edge",
];

interface RegionMeta {
  label: string;
  gpuIndex: number;
  egressPerGb: number;
  turnUdpMs: number;
  turnTlsMs: number;
}

const REGION_META: Record<EdgeRegionId, RegionMeta> = {
  "us-east": {
    label: "US-East (Ashburn)",
    gpuIndex: 1.0,
    egressPerGb: 0.05,
    turnUdpMs: 28.0,
    turnTlsMs: 45.0,
  },
  "eu-frankfurt": {
    label: "EU-Frankfurt (DE-CIX)",
    gpuIndex: 1.08,
    egressPerGb: 0.06,
    turnUdpMs: 34.0,
    turnTlsMs: 51.0,
  },
  "sg-asia": {
    label: "SG-Asia (Singapore)",
    gpuIndex: 1.14,
    egressPerGb: 0.085,
    turnUdpMs: 48.0,
    turnTlsMs: 65.0,
  },
  "tyo-edge": {
    label: "TYO-Edge (Tokyo)",
    gpuIndex: 1.12,
    egressPerGb: 0.08,
    turnUdpMs: 42.0,
    turnTlsMs: 59.0,
  },
};

const RTT_MATRIX_MS: Record<EdgeRegionId, Record<EdgeRegionId, number>> = {
  "us-east": { "us-east": 14.0, "eu-frankfurt": 88.0, "sg-asia": 214.0, "tyo-edge": 156.0 },
  "eu-frankfurt": { "us-east": 88.0, "eu-frankfurt": 16.0, "sg-asia": 162.0, "tyo-edge": 208.0 },
  "sg-asia": { "us-east": 214.0, "eu-frankfurt": 162.0, "sg-asia": 18.0, "tyo-edge": 72.0 },
  "tyo-edge": { "us-east": 156.0, "eu-frankfurt": 208.0, "sg-asia": 72.0, "tyo-edge": 15.0 },
};

interface GpuTierSpec {
  usdPerHr: number;
  nativeCallsPerGpu: number;
  asrCallsPerGpu: number;
  llmCallsPerGpu: number;
  ttsCallsPerGpu: number;
}

const GPU_TIER_SPECS: Record<GpuTierId, GpuTierSpec> = {
  h100_80gb: {
    usdPerHr: 3.2,
    nativeCallsPerGpu: 36.0,
    asrCallsPerGpu: 120.0,
    llmCallsPerGpu: 42.0,
    ttsCallsPerGpu: 85.0,
  },
  l40s_48gb: {
    usdPerHr: 1.45,
    nativeCallsPerGpu: 18.0,
    asrCallsPerGpu: 65.0,
    llmCallsPerGpu: 20.0,
    ttsCallsPerGpu: 48.0,
  },
};

function r5(val: number): number {
  return Math.round((val + Number.EPSILON) * 100000) / 100000;
}

function computePipelineUnitEconomics(
  pipelineMode: PipelineMode,
  regionId: EdgeRegionId,
  concurrentCalls: number,
  gpuTier: GpuTierId,
  utilizationTargetPct: number,
  effectiveTurnShare: number,
  pstnSipEnabled: boolean,
  sipCodec: SipCodecMode,
  gbPer1kMin: number
): PipelineUnitEconomics {
  const meta = REGION_META[regionId];
  const tier = GPU_TIER_SPECS[gpuTier];
  const util = utilizationTargetPct / 100.0;

  let gpusRequired: number;
  let baseVcpuPerCall: number;
  let orchPer1kMin: number;

  if (pipelineMode === "native_s2s") {
    gpusRequired = Math.max(1, Math.ceil(concurrentCalls / (tier.nativeCallsPerGpu * util)));
    baseVcpuPerCall = 0.025;
    orchPer1kMin = 0.45;
  } else {
    const cascadedGpuPerCall =
      1.0 / tier.asrCallsPerGpu + 1.0 / tier.llmCallsPerGpu + 1.0 / tier.ttsCallsPerGpu;
    gpusRequired = Math.max(3, Math.ceil((concurrentCalls * cascadedGpuPerCall) / util));
    baseVcpuPerCall = 0.038;
    orchPer1kMin = 1.65;
  }

  let sipVcpuPerCall = 0.0;
  let pstnPer1kMin = 0.0;
  if (pstnSipEnabled) {
    if (sipCodec === "g711_ulaw") {
      sipVcpuPerCall = 0.035;
      pstnPer1kMin = 8.5;
    } else {
      sipVcpuPerCall = 0.045;
      pstnPer1kMin = 9.5;
    }
  }

  const sfuVcpusRequired = Math.max(
    4,
    Math.ceil((concurrentCalls * (baseVcpuPerCall + sipVcpuPerCall)) / util)
  );
  const sfuNodes32c = Math.max(2, Math.ceil(sfuVcpusRequired / 32.0));

  const gpuHourlyUsd = gpusRequired * tier.usdPerHr * meta.gpuIndex;
  const cpuHourlyUsd = sfuVcpusRequired * 0.042 * meta.gpuIndex;
  const voiceMinPerHr = concurrentCalls * 60.0;

  const gpuPer1kMin = (gpuHourlyUsd / voiceMinPerHr) * 1000.0;
  const cpuPer1kMin = (cpuHourlyUsd / voiceMinPerHr) * 1000.0;

  const sfuEgressPer1kMin = gbPer1kMin * meta.egressPerGb;
  const turnRelayPer1kMin = gbPer1kMin * (meta.egressPerGb * 1.65 + 0.04) * effectiveTurnShare;
  const egressTurnPer1kMin = sfuEgressPer1kMin + turnRelayPer1kMin;

  const totalPer1kMin =
    gpuPer1kMin + cpuPer1kMin + egressTurnPer1kMin + pstnPer1kMin + orchPer1kMin;
  const costPerMin = totalPer1kMin / 1000.0;
  const hourlyClusterSpend = (totalPer1kMin / 1000.0) * voiceMinPerHr;
  const monthlyRunrate = hourlyClusterSpend * 730.0 * 0.35;

  return {
    pipeline_mode: pipelineMode,
    gpus_required: gpusRequired,
    sfu_vcpus_required: sfuVcpusRequired,
    sfu_nodes_32c: sfuNodes32c,
    gpu_cost_per_1k_min_usd: r2(gpuPer1kMin),
    sfu_cpu_cost_per_1k_min_usd: r2(cpuPer1kMin),
    egress_turn_cost_per_1k_min_usd: r2(egressTurnPer1kMin),
    pstn_sip_cost_per_1k_min_usd: r2(pstnPer1kMin),
    orchestration_cost_per_1k_min_usd: r2(orchPer1kMin),
    total_cost_per_1k_min_usd: r2(totalPer1kMin),
    cost_per_voice_min_usd: r5(costPerMin),
    hourly_cluster_spend_usd: r2(hourlyClusterSpend),
    monthly_runrate_usd: r2(monthlyRunrate),
  };
}

interface RegionLatencyMetrics {
  baseRtt: number;
  turnOverhead: number;
  sipPenalty: number;
  totalEdgeRtt: number;
  effJitter: number;
  nativeP50: number;
  nativeP95: number;
  effMos: number;
}

function evaluateRegionLatencyAndMos(
  callerRegion: EdgeRegionId,
  sfuRegion: EdgeRegionId,
  iceTransport: IceTransportMode,
  pstnSipEnabled: boolean,
  sipCodec: SipCodecMode,
  opusFecEnabled: boolean,
  jitterMs: number,
  packetLossPct: number
): RegionLatencyMetrics {
  const meta = REGION_META[sfuRegion];
  const baseRtt = RTT_MATRIX_MS[callerRegion][sfuRegion];

  let turnOverhead = 0.0;
  let turnJitterAdd = 0.0;
  if (iceTransport === "turn_udp") {
    turnOverhead = meta.turnUdpMs;
    turnJitterAdd = 4.0;
  } else if (iceTransport === "turn_tls_443") {
    turnOverhead = meta.turnTlsMs;
    turnJitterAdd = 10.0;
  }

  let sipPenalty = 0.0;
  let sipIePenalty = 0.0;
  if (pstnSipEnabled) {
    if (sipCodec === "g711_ulaw") {
      sipPenalty = 40.0;
      sipIePenalty = 6.5;
    } else {
      sipPenalty = 30.0;
      sipIePenalty = 2.2;
    }
  }

  const totalEdgeRtt = r2(baseRtt + turnOverhead + sipPenalty);
  const effJitter = r2(Math.min(120.0, jitterMs + turnJitterAdd));

  const wf = simulateLatencyWaterfall({
    mode: "native_s2s",
    jitter_ms: effJitter,
    network_rtt_ms: Math.min(400.0, totalEdgeRtt),
    packet_loss_pct: packetLossPct,
    opus_fec_enabled: opusFecEnabled,
    model_load_factor: 1.0,
  });

  const nativeP50 = r2(wf.active.p50_e2e_ms + sipPenalty * 0.5);
  const nativeP95 = r2(wf.active.p95_e2e_ms + sipPenalty * 0.65);

  const rAdj = clamp(wf.active.r_factor - sipIePenalty, 0.0, 100.0);
  let effMos: number;
  if (rAdj <= 0.0) {
    effMos = 1.0;
  } else if (rAdj >= 100.0) {
    effMos = 4.5;
  } else {
    effMos = r2(
      clamp(1.0 + 0.035 * rAdj + rAdj * (rAdj - 60.0) * (100.0 - rAdj) * 7.0e-6, 1.0, 4.5)
    );
  }

  return {
    baseRtt: r2(baseRtt),
    turnOverhead: r2(turnOverhead),
    sipPenalty: r2(sipPenalty),
    totalEdgeRtt,
    effJitter,
    nativeP50,
    nativeP95,
    effMos,
  };
}

export function simulateEdgeMediaEconomics(
  input: EdgeEconomicsRequest = {}
): EdgeEconomicsResponse {
  const callerRegion: EdgeRegionId = input.caller_region ?? "us-east";
  const sfuRegion: EdgeRegionId = input.sfu_region ?? "us-east";
  const iceTransport: IceTransportMode = input.ice_transport ?? "direct_ice_udp";
  const turnFallbackPct = clamp(input.turn_fallback_pct ?? 15.0, 0.0, 100.0);
  const pstnSipEnabled = input.pstn_sip_enabled ?? false;
  const sipCodec: SipCodecMode = input.sip_codec ?? "g711_ulaw";
  const concurrentCalls = Math.round(clamp(input.concurrent_calls ?? 1000, 50, 10000));
  const gpuTier: GpuTierId = input.gpu_tier ?? "h100_80gb";
  const utilizationTargetPct = clamp(input.utilization_target_pct ?? 72.0, 45.0, 90.0);
  const opusFecEnabled = input.opus_fec_enabled ?? true;
  const jitterMs = clamp(input.jitter_ms ?? 20.0, 5.0, 120.0);
  const packetLossPct = clamp(input.packet_loss_pct ?? 1.0, 0.0, 15.0);

  const effectiveTurnShare =
    iceTransport !== "direct_ice_udp" ? 1.0 : turnFallbackPct / 100.0;
  const perDirKbps = opusFecEnabled ? 36.0 : 28.0;
  const totalKbps = perDirKbps * 2.0 * 1.18;
  const gbPer1kMin = r3(((totalKbps * 1000.0) / 8.0) * (1000.0 * 60.0) / 1.0e9);

  let optimalSfuRegion: EdgeRegionId = EDGE_REGIONS[0];
  let bestRtt = RTT_MATRIX_MS[callerRegion][optimalSfuRegion];
  for (const rid of EDGE_REGIONS) {
    if (RTT_MATRIX_MS[callerRegion][rid] < bestRtt) {
      bestRtt = RTT_MATRIX_MS[callerRegion][rid];
      optimalSfuRegion = rid;
    }
  }

  const regionMatrix: EdgeRegionEvaluation[] = [];
  let activeMetrics: RegionLatencyMetrics | null = null;

  for (const rid of EDGE_REGIONS) {
    const metrics = evaluateRegionLatencyAndMos(
      callerRegion,
      rid,
      iceTransport,
      pstnSipEnabled,
      sipCodec,
      opusFecEnabled,
      jitterMs,
      packetLossPct
    );
    const wfCasc = simulateLatencyWaterfall({
      mode: "cascaded",
      jitter_ms: metrics.effJitter,
      network_rtt_ms: Math.min(400.0, metrics.totalEdgeRtt),
      packet_loss_pct: packetLossPct,
      opus_fec_enabled: opusFecEnabled,
      model_load_factor: 1.0,
    });
    const cascP50 = r2(wfCasc.active.p50_e2e_ms + metrics.sipPenalty * 0.5);

    const natEcon = computePipelineUnitEconomics(
      "native_s2s",
      rid,
      concurrentCalls,
      gpuTier,
      utilizationTargetPct,
      effectiveTurnShare,
      pstnSipEnabled,
      sipCodec,
      gbPer1kMin
    );
    const cascEcon = computePipelineUnitEconomics(
      "cascaded",
      rid,
      concurrentCalls,
      gpuTier,
      utilizationTargetPct,
      effectiveTurnShare,
      pstnSipEnabled,
      sipCodec,
      gbPer1kMin
    );

    regionMatrix.push({
      region_id: rid,
      region_label: REGION_META[rid].label,
      is_active_sfu: rid === sfuRegion,
      is_optimal_rtt: rid === optimalSfuRegion,
      base_backbone_rtt_ms: metrics.baseRtt,
      turn_relay_overhead_ms: metrics.turnOverhead,
      sip_transcode_penalty_ms: metrics.sipPenalty,
      total_edge_rtt_ms: metrics.totalEdgeRtt,
      native_p50_e2e_ms: metrics.nativeP50,
      native_p95_e2e_ms: metrics.nativeP95,
      cascaded_p50_e2e_ms: cascP50,
      effective_mos: metrics.effMos,
      meets_150ms_edge_budget: metrics.totalEdgeRtt <= 150.0,
      native_cost_per_1k_min_usd: natEcon.total_cost_per_1k_min_usd,
      cascaded_cost_per_1k_min_usd: cascEcon.total_cost_per_1k_min_usd,
    });

    if (rid === sfuRegion) {
      activeMetrics = metrics;
    }
  }

  const chosen = activeMetrics ?? regionMatrix[0];
  const baseRtt = "baseRtt" in chosen ? chosen.baseRtt : chosen.base_backbone_rtt_ms;
  const turnOv = "turnOverhead" in chosen ? chosen.turnOverhead : chosen.turn_relay_overhead_ms;
  const sipPen = "sipPenalty" in chosen ? chosen.sipPenalty : chosen.sip_transcode_penalty_ms;
  const totRtt = "totalEdgeRtt" in chosen ? chosen.totalEdgeRtt : chosen.total_edge_rtt_ms;
  const effJitter = "effJitter" in chosen ? chosen.effJitter : jitterMs;
  const effMos = "effMos" in chosen ? chosen.effMos : chosen.effective_mos;

  const nativeS2sEcon = computePipelineUnitEconomics(
    "native_s2s",
    sfuRegion,
    concurrentCalls,
    gpuTier,
    utilizationTargetPct,
    effectiveTurnShare,
    pstnSipEnabled,
    sipCodec,
    gbPer1kMin
  );
  const cascadedEcon = computePipelineUnitEconomics(
    "cascaded",
    sfuRegion,
    concurrentCalls,
    gpuTier,
    utilizationTargetPct,
    effectiveTurnShare,
    pstnSipEnabled,
    sipCodec,
    gbPer1kMin
  );

  const savingsUsd = r2(
    cascadedEcon.total_cost_per_1k_min_usd - nativeS2sEcon.total_cost_per_1k_min_usd
  );
  const savingsPct = r2(
    (savingsUsd / Math.max(0.01, cascadedEcon.total_cost_per_1k_min_usd)) * 100.0
  );

  return {
    caller_region: callerRegion,
    sfu_region: sfuRegion,
    optimal_sfu_region: optimalSfuRegion,
    ice_transport: iceTransport,
    effective_turn_share_pct: r2(effectiveTurnShare * 100.0),
    pstn_sip_enabled: pstnSipEnabled,
    sip_codec: sipCodec,
    concurrent_calls: concurrentCalls,
    gpu_tier: gpuTier,
    utilization_target_pct: r2(utilizationTargetPct),
    base_backbone_rtt_ms: baseRtt,
    turn_relay_overhead_ms: turnOv,
    sip_transcode_penalty_ms: sipPen,
    total_edge_rtt_ms: totRtt,
    effective_jitter_ms: effJitter,
    effective_mos: effMos,
    meets_150ms_edge_budget: totRtt <= 150.0,
    gb_per_1k_voice_min: gbPer1kMin,
    native_s2s: nativeS2sEcon,
    cascaded: cascadedEcon,
    savings_per_1k_min_usd: savingsUsd,
    savings_pct: savingsPct,
    region_matrix: regionMatrix,
  };
}

export function buildLiveKitSipTrunkYaml(
  edge: EdgeEconomicsResponse,
  audit: SlaAuditResponse
): string {
  const cfg = audit.recommended_config;
  const sipCodecLine = edge.sip_codec === "g711_ulaw" ? "PCMU/8000" : "G722/16000";
  const turnPolicy =
    edge.ice_transport === "direct_ice_udp"
      ? "prefer-udp-direct"
      : edge.ice_transport === "turn_udp"
        ? "relay-udp-3478"
        : "force-turn-tls-443";

  return [
    "# Aether Voice Duplex v2.0 — LiveKit Edge SFU + SIP Trunk Deployment",
    "apiVersion: aether.voice/v2",
    "kind: EdgeVoiceMediaTopology",
    "metadata:",
    `  name: aether-sfu-${edge.sfu_region}`,
    `  callerOrigin: ${edge.caller_region}`,
    `  optimalSfuPop: ${edge.optimal_sfu_region}`,
    "sfu:",
    `  region: ${edge.sfu_region}`,
    `  replicas: ${edge.native_s2s.sfu_nodes_32c}`,
    `  vcpuAllocation: ${edge.native_s2s.sfu_vcpus_required}`,
    "  rtc:",
    "    portRangeStart: 50000",
    "    portRangeEnd: 60000",
    `    iceTransportPolicy: ${turnPolicy}`,
    "    turn:",
    "      enabled: true",
    `      tlsPort: 443`,
    `      udpPort: 3478`,
    `      domain: turn.${edge.sfu_region}.aether-voice.internal`,
    `      fleetFallbackPct: ${edge.effective_turn_share_pct}`,
    "sipTrunk:",
    `  enabled: ${edge.pstn_sip_enabled}`,
    `  inboundCodec: ${sipCodecLine}`,
    "  targetWebRtcCodec: opus/48000/2",
    `  transcodePenaltyBudgetMs: ${edge.sip_transcode_penalty_ms}`,
    `  opusUseInbandFec: ${cfg.opus_useinbandfec === 1}`,
    `  opusMaxAverageBitrateBps: ${cfg.opus_bitrate_bps}`,
    "s2sInferenceCluster:",
    `  gpuTier: ${edge.gpu_tier}`,
    `  concurrentCallTarget: ${edge.concurrent_calls}`,
    `  utilizationTargetPct: ${edge.utilization_target_pct}`,
    `  nativeS2sGpus: ${edge.native_s2s.gpus_required}`,
    `  cascadedBaselineGpus: ${edge.cascaded.gpus_required}`,
    `  unitCostPer1kVoiceMinUsd: ${edge.native_s2s.total_cost_per_1k_min_usd}`,
  ].join("\n");
}

export function buildVoiceOpsScorecardJson(
  edge: EdgeEconomicsResponse,
  audit: SlaAuditResponse
): string {
  const payload = {
    schema: "aether.voice.ops.v2",
    sla_gate: {
      overall_status: audit.overall_status,
      passed_gates: audit.passed_gates,
      total_gates: audit.total_gates,
      score_pct: audit.score_pct,
    },
    edge_routing: {
      caller_region: edge.caller_region,
      active_sfu_region: edge.sfu_region,
      optimal_sfu_region: edge.optimal_sfu_region,
      ice_transport: edge.ice_transport,
      effective_turn_share_pct: edge.effective_turn_share_pct,
      pstn_sip_enabled: edge.pstn_sip_enabled,
      sip_codec: edge.sip_codec,
      total_edge_rtt_ms: edge.total_edge_rtt_ms,
      meets_150ms_edge_budget: edge.meets_150ms_edge_budget,
      effective_mos: edge.effective_mos,
    },
    finops_unit_economics: {
      concurrent_calls: edge.concurrent_calls,
      gpu_tier: edge.gpu_tier,
      utilization_target_pct: edge.utilization_target_pct,
      gb_per_1k_voice_min: edge.gb_per_1k_voice_min,
      native_s2s_usd_per_1k_min: edge.native_s2s.total_cost_per_1k_min_usd,
      cascaded_usd_per_1k_min: edge.cascaded.total_cost_per_1k_min_usd,
      savings_usd_per_1k_min: edge.savings_per_1k_min_usd,
      savings_pct: edge.savings_pct,
      native_s2s_cluster: {
        gpus: edge.native_s2s.gpus_required,
        sfu_vcpus: edge.native_s2s.sfu_vcpus_required,
        sfu_nodes_32c: edge.native_s2s.sfu_nodes_32c,
        monthly_runrate_usd: edge.native_s2s.monthly_runrate_usd,
      },
      cascaded_cluster: {
        gpus: edge.cascaded.gpus_required,
        sfu_vcpus: edge.cascaded.sfu_vcpus_required,
        sfu_nodes_32c: edge.cascaded.sfu_nodes_32c,
        monthly_runrate_usd: edge.cascaded.monthly_runrate_usd,
      },
    },
    global_region_matrix: edge.region_matrix,
  };
  return JSON.stringify(payload, null, 2);
}

// ---------------------------------------------------------------------------
// 6. Semantic Turn-Taking Endpointing: Prosodic EOQ vs Fixed-Silence VAD (v3.0)
// ---------------------------------------------------------------------------

export interface SemanticEndpointingRequest {
  utterance_profile?: UtteranceProfileId;
  fixed_vad_silence_ms?: number;
  semantic_eoq_threshold?: number;
  prosodic_pitch_weight?: number;
  syntactic_completeness_prob?: number;
  pitch_fall_confidence?: number;
  filler_hesitation_rate_pct?: number;
  background_noise_snr_db?: number;
}

export interface ParetoPoint {
  param_label: string;
  param_value: number;
  turn_latency_ms: number;
  false_cutoff_pct: number;
}

export interface FixedVadSummary {
  silence_timeout_ms: number;
  turn_latency_ms: number;
  false_cutoff_pct: number;
  aggressive_250ms_latency_ms: number;
  aggressive_250ms_cutoff_pct: number;
  conservative_900ms_latency_ms: number;
  conservative_900ms_cutoff_pct: number;
}

export interface SemanticEoqSummary {
  eoq_threshold: number;
  effective_pitch_prob: number;
  effective_syntax_prob: number;
  fused_eoq_prob: number;
  turn_latency_ms: number;
  false_cutoff_pct: number;
  meets_target_pareto_zone: boolean;
}

export interface SemanticEndpointingResponse {
  utterance_profile: UtteranceProfileId;
  profile_label: string;
  fixed_vad: FixedVadSummary;
  semantic_eoq: SemanticEoqSummary;
  cutoff_reduction_vs_250ms_pct: number;
  latency_saved_vs_900ms_ms: number;
  pareto_dominates_fixed_250ms: boolean;
  pareto_dominates_fixed_900ms: boolean;
  fixed_vad_curve: ParetoPoint[];
  semantic_eoq_curve: ParetoPoint[];
}

export const UTTERANCE_PROFILES: readonly UtteranceProfileId[] = [
  "english_conversational",
  "vietnamese_tonal",
  "mixed_code_switching",
  "hesitant_technical",
];

interface UtteranceProfileMeta {
  label: string;
  thinkingPauseMs: number;
  hesitationMult: number;
  tonalAmbiguity: number;
  lexicalAmbiguity: number;
  modelLatencyMs: number;
}

const UTTERANCE_PROFILE_META: Record<UtteranceProfileId, UtteranceProfileMeta> = {
  english_conversational: {
    label: "English Conversational",
    thinkingPauseMs: 360.0,
    hesitationMult: 1.0,
    tonalAmbiguity: 0.0,
    lexicalAmbiguity: 0.0,
    modelLatencyMs: 32.0,
  },
  vietnamese_tonal: {
    label: "Vietnamese 6-Tone Lexical",
    thinkingPauseMs: 390.0,
    hesitationMult: 1.08,
    tonalAmbiguity: 0.09,
    lexicalAmbiguity: 0.01,
    modelLatencyMs: 36.0,
  },
  mixed_code_switching: {
    label: "Mixed EN/VI Technical Code-Switching",
    thinkingPauseMs: 430.0,
    hesitationMult: 1.22,
    tonalAmbiguity: 0.06,
    lexicalAmbiguity: 0.04,
    modelLatencyMs: 42.0,
  },
  hesitant_technical: {
    label: "Hesitant Technical Readback",
    thinkingPauseMs: 480.0,
    hesitationMult: 1.35,
    tonalAmbiguity: 0.02,
    lexicalAmbiguity: 0.02,
    modelLatencyMs: 38.0,
  },
};

const FIXED_VAD_SWEEP_MS: readonly number[] = [
  150.0, 200.0, 250.0, 350.0, 450.0, 600.0, 750.0, 900.0, 1100.0,
];

const SEMANTIC_THRESH_SWEEP: readonly number[] = [0.5, 0.6, 0.7, 0.78, 0.85, 0.9, 0.94];

function evalFixedVadPoint(
  silenceMs: number,
  profile: UtteranceProfileMeta,
  fillerHesitationRatePct: number,
  backgroundNoiseSnrDb: number
): { turnLatencyMs: number; falseCutoffPct: number } {
  const noiseFactor = 1.0 + Math.max(0.0, (20.0 - backgroundNoiseSnrDb) * 0.025);
  const pauseDecay =
    216.4 * (profile.thinkingPauseMs / 360.0) * (0.82 + fillerHesitationRatePct / 100.0);
  const cutoffPct = clamp(
    68.0 *
      profile.hesitationMult *
      noiseFactor *
      Math.exp(-Math.max(0.0, silenceMs - 100.0) / Math.max(40.0, pauseDecay)),
    0.5,
    92.0
  );
  const snrExtraMs = Math.max(0.0, (18.0 - backgroundNoiseSnrDb) * 1.8);
  const turnLatencyMs = silenceMs + 250.0 + snrExtraMs;
  return { turnLatencyMs: r2(turnLatencyMs), falseCutoffPct: r2(cutoffPct) };
}

function evalSemanticEoqPoint(
  eoqThreshold: number,
  prosodicPitchWeight: number,
  syntacticCompletenessProb: number,
  pitchFallConfidence: number,
  profile: UtteranceProfileMeta,
  fillerHesitationRatePct: number,
  backgroundNoiseSnrDb: number
): {
  effPitch: number;
  effSyntax: number;
  fusedEoq: number;
  turnLatencyMs: number;
  falseCutoffPct: number;
} {
  const effPitch = clamp(
    pitchFallConfidence - profile.tonalAmbiguity * (0.5 + prosodicPitchWeight),
    0.05,
    0.99
  );
  const effSyntax = clamp(syntacticCompletenessProb - profile.lexicalAmbiguity, 0.05, 0.99);
  const fusedEoq = clamp(
    prosodicPitchWeight * effPitch + (1.0 - prosodicPitchWeight) * effSyntax,
    0.05,
    0.99
  );

  const thresholdWaitMs = 115.0 + (eoqThreshold - 0.5) * 210.0;
  const uncertaintyHoldbackMs = Math.max(0.0, (eoqThreshold - fusedEoq) * 260.0);
  const snrDelayMs = Math.max(0.0, (20.0 - backgroundNoiseSnrDb) * 1.4);
  const turnLatencyMs =
    profile.modelLatencyMs + thresholdWaitMs + uncertaintyHoldbackMs + snrDelayMs + 14.2;

  const threshRisk = Math.max(0.0, (0.96 - eoqThreshold) * 6.8);
  const tonalMismatch = profile.tonalAmbiguity * prosodicPitchWeight * 9.5;
  const lexicalRisk = profile.lexicalAmbiguity * 12.0;
  const noiseRisk = Math.max(0.0, (20.0 - backgroundNoiseSnrDb) * 0.14);
  const hesitationRisk = (fillerHesitationRatePct / 18.0) * 0.45 * profile.hesitationMult;
  const falseCutoffPct = clamp(
    0.45 + threshRisk + tonalMismatch + lexicalRisk + noiseRisk + hesitationRisk,
    0.3,
    35.0
  );

  return {
    effPitch: r3(effPitch),
    effSyntax: r3(effSyntax),
    fusedEoq: r3(fusedEoq),
    turnLatencyMs: r2(turnLatencyMs),
    falseCutoffPct: r2(falseCutoffPct),
  };
}

export function simulateSemanticEndpointing(
  input: SemanticEndpointingRequest = {}
): SemanticEndpointingResponse {
  const utteranceProfile: UtteranceProfileId = input.utterance_profile ?? "english_conversational";
  const fixedVadSilenceMs = clamp(input.fixed_vad_silence_ms ?? 250.0, 150.0, 1200.0);
  const semanticEoqThreshold = clamp(input.semantic_eoq_threshold ?? 0.78, 0.4, 0.95);
  const prosodicPitchWeight = clamp(input.prosodic_pitch_weight ?? 0.3, 0.0, 0.6);
  const syntacticCompletenessProb = clamp(input.syntactic_completeness_prob ?? 0.86, 0.1, 0.99);
  const pitchFallConfidence = clamp(input.pitch_fall_confidence ?? 0.84, 0.1, 0.99);
  const fillerHesitationRatePct = clamp(input.filler_hesitation_rate_pct ?? 18.0, 0.0, 50.0);
  const backgroundNoiseSnrDb = clamp(input.background_noise_snr_db ?? 22.0, 5.0, 40.0);

  const profile = UTTERANCE_PROFILE_META[utteranceProfile];

  const fixedActive = evalFixedVadPoint(
    fixedVadSilenceMs,
    profile,
    fillerHesitationRatePct,
    backgroundNoiseSnrDb
  );
  const agg250 = evalFixedVadPoint(250.0, profile, fillerHesitationRatePct, backgroundNoiseSnrDb);
  const cons900 = evalFixedVadPoint(900.0, profile, fillerHesitationRatePct, backgroundNoiseSnrDb);

  const sem = evalSemanticEoqPoint(
    semanticEoqThreshold,
    prosodicPitchWeight,
    syntacticCompletenessProb,
    pitchFallConfidence,
    profile,
    fillerHesitationRatePct,
    backgroundNoiseSnrDb
  );

  const fixedCurve: ParetoPoint[] = FIXED_VAD_SWEEP_MS.map((sMs) => {
    const pt = evalFixedVadPoint(sMs, profile, fillerHesitationRatePct, backgroundNoiseSnrDb);
    return {
      param_label: `${Math.round(sMs)}ms`,
      param_value: sMs,
      turn_latency_ms: pt.turnLatencyMs,
      false_cutoff_pct: pt.falseCutoffPct,
    };
  });

  const semanticCurve: ParetoPoint[] = SEMANTIC_THRESH_SWEEP.map((th) => {
    const pt = evalSemanticEoqPoint(
      th,
      prosodicPitchWeight,
      syntacticCompletenessProb,
      pitchFallConfidence,
      profile,
      fillerHesitationRatePct,
      backgroundNoiseSnrDb
    );
    return {
      param_label: `p=${th.toFixed(2)}`,
      param_value: th,
      turn_latency_ms: pt.turnLatencyMs,
      false_cutoff_pct: pt.falseCutoffPct,
    };
  });

  const cutoffReductionVs250 = r2(Math.max(0.0, agg250.falseCutoffPct - sem.falseCutoffPct));
  const latencySavedVs900 = r2(Math.max(0.0, cons900.turnLatencyMs - sem.turnLatencyMs));
  const dom250 =
    sem.turnLatencyMs < agg250.turnLatencyMs && sem.falseCutoffPct < agg250.falseCutoffPct;
  const dom900 =
    sem.turnLatencyMs < cons900.turnLatencyMs && sem.falseCutoffPct <= cons900.falseCutoffPct + 2.0;

  return {
    utterance_profile: utteranceProfile,
    profile_label: profile.label,
    fixed_vad: {
      silence_timeout_ms: r2(fixedVadSilenceMs),
      turn_latency_ms: fixedActive.turnLatencyMs,
      false_cutoff_pct: fixedActive.falseCutoffPct,
      aggressive_250ms_latency_ms: agg250.turnLatencyMs,
      aggressive_250ms_cutoff_pct: agg250.falseCutoffPct,
      conservative_900ms_latency_ms: cons900.turnLatencyMs,
      conservative_900ms_cutoff_pct: cons900.falseCutoffPct,
    },
    semantic_eoq: {
      eoq_threshold: r2(semanticEoqThreshold),
      effective_pitch_prob: sem.effPitch,
      effective_syntax_prob: sem.effSyntax,
      fused_eoq_prob: sem.fusedEoq,
      turn_latency_ms: sem.turnLatencyMs,
      false_cutoff_pct: sem.falseCutoffPct,
      meets_target_pareto_zone: sem.turnLatencyMs <= 300.0 && sem.falseCutoffPct <= 3.5,
    },
    cutoff_reduction_vs_250ms_pct: cutoffReductionVs250,
    latency_saved_vs_900ms_ms: latencySavedVs900,
    pareto_dominates_fixed_250ms: dom250,
    pareto_dominates_fixed_900ms: dom900,
    fixed_vad_curve: fixedCurve,
    semantic_eoq_curve: semanticCurve,
  };
}

export function buildEndpointingPolicyJson(res: SemanticEndpointingResponse): string {
  const payload = {
    schema: "aether.voice.endpointing.v3",
    utterance_profile: res.utterance_profile,
    profile_label: res.profile_label,
    neural_semantic_eoq: {
      classifier: "aether-eoq-transformer-prosody-v3",
      eoq_confidence_threshold: res.semantic_eoq.eoq_threshold,
      fused_eoq_probability: res.semantic_eoq.fused_eoq_prob,
      effective_syntax_probability: res.semantic_eoq.effective_syntax_prob,
      effective_pitch_probability: res.semantic_eoq.effective_pitch_prob,
      speculative_kv_prefill: true,
      expected_turn_latency_ms: res.semantic_eoq.turn_latency_ms,
      expected_false_cutoff_pct: res.semantic_eoq.false_cutoff_pct,
      meets_pareto_target: res.semantic_eoq.meets_target_pareto_zone,
    },
    baseline_fixed_vad_comparison: {
      active_silence_timeout_ms: res.fixed_vad.silence_timeout_ms,
      aggressive_250ms_cutoff_pct: res.fixed_vad.aggressive_250ms_cutoff_pct,
      conservative_900ms_latency_ms: res.fixed_vad.conservative_900ms_latency_ms,
      cutoff_reduction_vs_250ms_pct: res.cutoff_reduction_vs_250ms_pct,
      latency_saved_vs_900ms_ms: res.latency_saved_vs_900ms_ms,
      pareto_dominates_250ms: res.pareto_dominates_fixed_250ms,
      pareto_dominates_900ms: res.pareto_dominates_fixed_900ms,
    },
  };
  return JSON.stringify(payload, null, 2);
}
