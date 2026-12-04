"""
Aether Voice Duplex — Full-Duplex Speech-to-Speech (S2S) & WebRTC DSP Engine.

Implements deterministic mathematical models for:
1. End-to-End Mouth-to-Ear Turn Latency Waterfall (Cascaded ASR->LLM->TTS vs Native S2S)
   and ITU-T G.107 E-Model MOS (1.0 - 4.5) voice quality scoring.
2. 50ms Silero-Style Neural VAD & Active Barge-In Interruption Guard with
   80ms exponential fade-out envelope and AEC Echo Return Loss Enhancement (ERLE dB).
3. WebRTC NetEQ Adaptive Jitter Buffer & Opus In-Band FEC / Deep PLC Recovery Simulator
   under Gilbert-Elliott burst packet loss.
4. Production Audio Telemetry SLA Gate & WebRTC / LiveKit Agent Configuration Synthesizer.
"""

from __future__ import annotations

import math
from typing import Literal
from pydantic import BaseModel, Field

PipelineMode = Literal["native_s2s", "cascaded"]
PacketStatus = Literal["DELIVERED", "FEC_RECOVERED", "PLC_CONCEALED", "LATE_UNDERRUN"]
SlaStatus = Literal["PASS", "DEGRADED", "FAIL"]


# ---------------------------------------------------------------------------
# Request & Response Schemas
# ---------------------------------------------------------------------------


class LatencyStage(BaseModel):
    key: str
    label: str
    category: Literal["vad", "asr", "llm", "tts", "s2s_model", "webrtc"]
    duration_ms: float
    start_ms: float
    end_ms: float
    cv: float


class LatencyWaterfallRequest(BaseModel):
    mode: PipelineMode = "native_s2s"
    jitter_ms: float = Field(default=20.0, ge=5.0, le=120.0)
    network_rtt_ms: float = Field(default=30.0, ge=5.0, le=400.0)
    packet_loss_pct: float = Field(default=0.5, ge=0.0, le=15.0)
    opus_fec_enabled: bool = True
    model_load_factor: float = Field(default=1.0, ge=0.7, le=2.0)


class PipelineWaterfallSummary(BaseModel):
    mode: PipelineMode
    stages: list[LatencyStage]
    p50_e2e_ms: float
    p95_e2e_ms: float
    p99_e2e_ms: float
    effective_one_way_ms: float
    r_factor: float
    mos_score: float
    delay_impairment_id: float
    equipment_impairment_ie: float
    jitter_impairment_ij: float


class LatencyWaterfallResponse(BaseModel):
    active: PipelineWaterfallSummary
    comparison: PipelineWaterfallSummary
    p50_delta_ms: float
    p95_delta_ms: float
    speedup_ratio: float
    mos_delta: float


class BargeInRequest(BaseModel):
    pipeline_mode: PipelineMode = "native_s2s"
    vad_window_ms: float = Field(default=50.0, ge=10.0, le=250.0)
    fade_out_ramp_ms: float = Field(default=80.0, ge=10.0, le=200.0)
    speech_energy_dbfs: float = Field(default=-18.0, ge=-50.0, le=0.0)
    ai_playback_dbfs: float = Field(default=-14.0, ge=-40.0, le=0.0)
    aec_erle_db: float = Field(default=26.0, ge=0.0, le=45.0)
    vad_threshold_dbfs: float = Field(default=-34.0, ge=-45.0, le=-15.0)


class FadeEnvelopePoint(BaseModel):
    t_ms: float
    gain_linear: float
    gain_db: float


class BargeInResponse(BaseModel):
    pipeline_mode: PipelineMode
    barge_in_detected: bool
    vad_detection_ms: float
    buffer_flush_ms: float
    fade_out_ramp_ms: float
    effective_cut_ms: float
    talk_over_collision_ms: float
    raw_echo_dbfs: float
    residual_echo_dbfs: float
    echo_margin_db: float
    required_erle_db: float
    snr_db: float
    echo_false_trigger_pct: float
    aec_guard_healthy: bool
    fade_curve: list[FadeEnvelopePoint]


class JitterSimRequest(BaseModel):
    jitter_ms: float = Field(default=20.0, ge=5.0, le=120.0)
    packet_loss_pct: float = Field(default=2.0, ge=0.0, le=15.0)
    burst_ratio: float = Field(default=1.3, ge=1.0, le=4.0)
    opus_fec_enabled: bool = True
    frame_duration_ms: int = Field(default=20, ge=10, le=60)
    network_rtt_ms: float = Field(default=38.0, ge=5.0, le=400.0)


class PacketTelemetryFrame(BaseModel):
    seq: int
    timestamp_ms: int
    arrival_jitter_ms: float
    buffer_depth_ms: float
    status: PacketStatus


class JitterSimResponse(BaseModel):
    jitter_ms: float
    packet_loss_pct: float
    burst_ratio: float
    opus_fec_enabled: bool
    target_buffer_ms: float
    buffer_frames: int
    late_discard_pct: float
    fec_recovery_efficiency_pct: float
    fec_recovered_pct: float
    plc_concealed_pct: float
    effective_delivered_pct: float
    fec_bandwidth_overhead_kbps: float
    r_factor: float
    mos_score: float
    mos_without_fec: float
    mos_gain_from_fec: float
    timeline: list[PacketTelemetryFrame]


class SlaAuditRequest(BaseModel):
    mode: PipelineMode = "native_s2s"
    jitter_ms: float = Field(default=20.0, ge=5.0, le=120.0)
    network_rtt_ms: float = Field(default=30.0, ge=5.0, le=400.0)
    packet_loss_pct: float = Field(default=1.0, ge=0.0, le=15.0)
    burst_ratio: float = Field(default=1.3, ge=1.0, le=4.0)
    opus_fec_enabled: bool = True
    model_load_factor: float = Field(default=1.0, ge=0.7, le=2.0)
    vad_window_ms: float = Field(default=50.0, ge=10.0, le=250.0)
    fade_out_ramp_ms: float = Field(default=80.0, ge=10.0, le=200.0)
    speech_energy_dbfs: float = Field(default=-18.0, ge=-50.0, le=0.0)
    ai_playback_dbfs: float = Field(default=-14.0, ge=-40.0, le=0.0)
    aec_erle_db: float = Field(default=26.0, ge=0.0, le=45.0)
    vad_threshold_dbfs: float = Field(default=-34.0, ge=-45.0, le=-15.0)


class SlaGateCheck(BaseModel):
    id: str
    label: str
    actual: float
    threshold: float
    comparator: Literal["<=", ">=", "=="]
    unit: str
    passed: bool
    margin: float
    remediation: str


class WebRtcRecommendedConfig(BaseModel):
    pipeline_mode: PipelineMode
    opus_bitrate_bps: int
    opus_useinbandfec: int
    opus_dtx: int
    opus_ptime_ms: int
    neteq_min_delay_ms: int
    neteq_max_packets: int
    silero_vad_window_ms: int
    barge_in_fade_out_ms: int
    aec_erle_floor_db: float
    sdp_fmtp_line: str


class SlaAuditResponse(BaseModel):
    overall_status: SlaStatus
    passed_gates: int
    total_gates: int
    score_pct: float
    checks: list[SlaGateCheck]
    waterfall: PipelineWaterfallSummary
    barge_in: BargeInResponse
    jitter: JitterSimResponse
    recommended_config: WebRtcRecommendedConfig


# ---------------------------------------------------------------------------
# Core Mathematical & DSP Physics Helpers
# ---------------------------------------------------------------------------


def _r2(val: float) -> float:
    return round(val, 2)


def _r3(val: float) -> float:
    return round(val, 3)


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def compute_fec_recovery_ratio(
    packet_loss_pct: float,
    burst_ratio: float,
    opus_fec_enabled: bool,
) -> float:
    """Gilbert-Elliott 2-state Markov recovery ratio for Opus In-Band LBRR FEC."""
    if not opus_fec_enabled or packet_loss_pct <= 0.0:
        return 0.0
    p = _clamp(packet_loss_pct / 100.0, 0.0, 1.0)
    b = max(1.0, burst_ratio)
    p_cond_loss = min(0.95, p + (1.0 - p) * (1.0 - 1.0 / b))
    return (1.0 - p_cond_loss) * 0.92


def compute_e_model_mos(
    effective_one_way_ms: float,
    unrecovered_loss_pct: float,
    jitter_ms: float,
    opus_fec_enabled: bool,
) -> tuple[float, float, float, float, float]:
    """
    ITU-T G.107 E-Model adapted for Opus 24kHz WebRTC conversational telephony.

    Returns:
        (r_factor, mos_score, delay_impairment_id, equipment_impairment_ie, jitter_impairment_ij)
    """
    r0 = 93.2
    ta = max(0.0, effective_one_way_ms)
    if ta <= 177.3:
        i_d = 0.024 * ta
    else:
        i_d = 0.024 * ta + 0.11 * (ta - 177.3)

    ie_base = 3.0  # Wideband Opus @ 32kbps baseline coding impairment
    bpl = 26.0 if opus_fec_enabled else 14.5
    ppl = max(0.0, unrecovered_loss_pct)
    ie_eff = ie_base + (95.0 - ie_base) * (ppl / (ppl + bpl))

    # Micro-stutter & NetEQ time-scale modification impairment
    i_j = min(14.0, max(0.0, (jitter_ms - 15.0) * 0.085))

    r_factor = _clamp(r0 - i_d - ie_eff - i_j, 0.0, 100.0)
    if r_factor <= 0.0:
        mos = 1.0
    elif r_factor >= 100.0:
        mos = 4.5
    else:
        mos = 1.0 + 0.035 * r_factor + r_factor * (r_factor - 60.0) * (100.0 - r_factor) * 7.0e-6
        mos = _clamp(mos, 1.0, 4.5)

    return _r2(r_factor), _r2(mos), _r2(i_d), _r2(ie_eff), _r2(i_j)


def _compute_single_pipeline(
    mode: PipelineMode,
    jitter_ms: float,
    network_rtt_ms: float,
    packet_loss_pct: float,
    opus_fec_enabled: bool,
    model_load_factor: float,
) -> PipelineWaterfallSummary:
    if mode == "native_s2s":
        raw_stages: list[tuple[str, str, Literal["vad", "asr", "llm", "tts", "s2s_model", "webrtc"], float, float]] = [
            ("vad", "Neural Frame VAD (Silero)", "vad", 45.0, 0.12),
            ("s2s_model", "Unified Audio-Token S2S Core", "s2s_model", _r2(165.0 * model_load_factor), 0.18),
            ("webrtc", "WebRTC NetEQ + Transport", "webrtc", _r2(15.0 + jitter_ms * 0.75 + network_rtt_ms * 0.5), 0.22),
        ]
    else:
        raw_stages = [
            ("vad", "Endpointing VAD Silence Gate", "vad", 180.0, 0.15),
            ("asr", "Streaming ASR Finalization", "asr", _r2(240.0 * model_load_factor), 0.20),
            ("llm", "LLM Prefill & First Token (TTFT)", "llm", _r2(320.0 * model_load_factor), 0.30),
            ("tts", "Neural TTS Vocoder First Chunk", "tts", _r2(190.0 * model_load_factor), 0.22),
            ("webrtc", "WebRTC Playout + Transport", "webrtc", _r2(20.0 + jitter_ms * 0.75 + network_rtt_ms * 0.5), 0.22),
        ]

    stages: list[LatencyStage] = []
    cursor = 0.0
    variance_sum = 0.0
    for key, label, category, dur, cv in raw_stages:
        start_ms = _r2(cursor)
        end_ms = _r2(cursor + dur)
        stages.append(
            LatencyStage(
                key=key,
                label=label,
                category=category,
                duration_ms=_r2(dur),
                start_ms=start_ms,
                end_ms=end_ms,
                cv=cv,
            )
        )
        cursor += dur
        variance_sum += (dur * cv) ** 2

    p50_ms = _r2(cursor)
    sigma_total = math.sqrt(variance_sum)
    p95_ms = _r2(p50_ms + 1.6449 * sigma_total + jitter_ms * 1.15 + packet_loss_pct * 4.5)
    p99_ms = _r2(p50_ms + 2.3263 * sigma_total + jitter_ms * 2.10 + packet_loss_pct * 9.0)

    # Effective conversational one-way delay calibrated to 120ms natural human turn threshold
    excess_turn_delay = max(0.0, p50_ms - 120.0)
    effective_one_way_ms = _r2(40.0 + 0.36 * excess_turn_delay)

    # Unrecovered loss under baseline burst=1.3
    fec_ratio = compute_fec_recovery_ratio(packet_loss_pct, 1.3, opus_fec_enabled)
    unrecovered_loss = max(0.0, packet_loss_pct * (1.0 - fec_ratio))

    r_factor, mos_score, i_d, ie_eff, i_j = compute_e_model_mos(
        effective_one_way_ms=effective_one_way_ms,
        unrecovered_loss_pct=unrecovered_loss,
        jitter_ms=jitter_ms,
        opus_fec_enabled=opus_fec_enabled,
    )

    return PipelineWaterfallSummary(
        mode=mode,
        stages=stages,
        p50_e2e_ms=p50_ms,
        p95_e2e_ms=p95_ms,
        p99_e2e_ms=p99_ms,
        effective_one_way_ms=effective_one_way_ms,
        r_factor=r_factor,
        mos_score=mos_score,
        delay_impairment_id=i_d,
        equipment_impairment_ie=ie_eff,
        jitter_impairment_ij=i_j,
    )


def simulate_latency_waterfall(req: LatencyWaterfallRequest) -> LatencyWaterfallResponse:
    """Compute E2E latency waterfall for requested mode alongside its opposite architecture."""
    other_mode: PipelineMode = "cascaded" if req.mode == "native_s2s" else "native_s2s"
    active = _compute_single_pipeline(
        mode=req.mode,
        jitter_ms=req.jitter_ms,
        network_rtt_ms=req.network_rtt_ms,
        packet_loss_pct=req.packet_loss_pct,
        opus_fec_enabled=req.opus_fec_enabled,
        model_load_factor=req.model_load_factor,
    )
    comparison = _compute_single_pipeline(
        mode=other_mode,
        jitter_ms=req.jitter_ms,
        network_rtt_ms=req.network_rtt_ms,
        packet_loss_pct=req.packet_loss_pct,
        opus_fec_enabled=req.opus_fec_enabled,
        model_load_factor=req.model_load_factor,
    )

    native_ref = active if req.mode == "native_s2s" else comparison
    cascaded_ref = comparison if req.mode == "native_s2s" else active

    p50_delta = _r2(cascaded_ref.p50_e2e_ms - native_ref.p50_e2e_ms)
    p95_delta = _r2(cascaded_ref.p95_e2e_ms - native_ref.p95_e2e_ms)
    speedup_ratio = _r2(cascaded_ref.p50_e2e_ms / max(1.0, native_ref.p50_e2e_ms))
    mos_delta = _r2(native_ref.mos_score - cascaded_ref.mos_score)

    return LatencyWaterfallResponse(
        active=active,
        comparison=comparison,
        p50_delta_ms=p50_delta,
        p95_delta_ms=p95_delta,
        speedup_ratio=speedup_ratio,
        mos_delta=mos_delta,
    )


def simulate_barge_in(req: BargeInRequest) -> BargeInResponse:
    """
    Model 50ms Silero-style neural VAD barge-in detection, speech-buffer flush,
    80ms exponential fade-out envelope, talk-over collision duration, and AEC ERLE guard.
    """
    room_coupling_loss_db = 6.0
    raw_echo_dbfs = _r2(req.ai_playback_dbfs - room_coupling_loss_db)
    residual_echo_dbfs = _r2(raw_echo_dbfs - req.aec_erle_db)
    echo_margin_db = _r2(req.vad_threshold_dbfs - residual_echo_dbfs)
    required_erle_db = _r2(max(0.0, raw_echo_dbfs - (req.vad_threshold_dbfs - 4.0)))

    # False self-interruption rate from residual speaker bleed crossing VAD floor
    safe_ceiling = req.vad_threshold_dbfs - 4.0
    if residual_echo_dbfs <= safe_ceiling:
        echo_false_trigger_pct = 0.0
    else:
        excess = residual_echo_dbfs - safe_ceiling
        echo_false_trigger_pct = _r2(min(100.0, 100.0 / (1.0 + math.exp(-0.45 * (excess - 4.0)))))

    snr_db = _r2(req.speech_energy_dbfs - residual_echo_dbfs)
    barge_in_detected = (req.speech_energy_dbfs >= req.vad_threshold_dbfs) and (snr_db >= 3.0)

    snr_penalty_ms = max(0.0, (12.0 - snr_db) * 1.5)
    vad_detection_ms = _r2(req.vad_window_ms + snr_penalty_ms)
    buffer_flush_ms = 14.0 if req.pipeline_mode == "native_s2s" else 68.0

    # Perceived -12dB attenuation cut point occurs at 35% of exponential ramp
    effective_cut_ms = _r2(vad_detection_ms + buffer_flush_ms + req.fade_out_ramp_ms * 0.35)
    talk_over_collision_ms = _r2(vad_detection_ms + buffer_flush_ms + req.fade_out_ramp_ms)

    # 17-point exponential decay curve (-40dB ramp to clean zero)
    steps = 16
    fade_curve: list[FadeEnvelopePoint] = []
    for idx in range(steps + 1):
        frac = idx / steps
        t_ms = _r2(frac * req.fade_out_ramp_ms)
        if idx == steps:
            gain_linear = 0.0
            gain_db = -60.0
        else:
            gain_linear = _r3(math.exp(-4.60517 * frac))
            gain_db = _r2(20.0 * math.log10(max(1.0e-3, gain_linear)))
        fade_curve.append(
            FadeEnvelopePoint(
                t_ms=t_ms,
                gain_linear=gain_linear,
                gain_db=gain_db,
            )
        )

    return BargeInResponse(
        pipeline_mode=req.pipeline_mode,
        barge_in_detected=barge_in_detected,
        vad_detection_ms=vad_detection_ms,
        buffer_flush_ms=buffer_flush_ms,
        fade_out_ramp_ms=_r2(req.fade_out_ramp_ms),
        effective_cut_ms=effective_cut_ms,
        talk_over_collision_ms=talk_over_collision_ms,
        raw_echo_dbfs=raw_echo_dbfs,
        residual_echo_dbfs=residual_echo_dbfs,
        echo_margin_db=echo_margin_db,
        required_erle_db=required_erle_db,
        snr_db=snr_db,
        echo_false_trigger_pct=echo_false_trigger_pct,
        aec_guard_healthy=echo_false_trigger_pct == 0.0,
        fade_curve=fade_curve,
    )


def simulate_webrtc_jitter(req: JitterSimRequest) -> JitterSimResponse:
    """
    Simulate WebRTC NetEQ adaptive jitter buffer sizing, Gilbert-Elliott burst packet loss,
    Opus In-Band FEC recovery vs Deep PLC concealment, and deterministic 40-frame trace.
    """
    raw_target = max(
        float(req.frame_duration_ms),
        18.0 + 2.15 * req.jitter_ms + (req.burst_ratio - 1.0) * 12.0,
    )
    target_buffer_ms = _r2(min(320.0, raw_target))
    buffer_frames = int(math.ceil(target_buffer_ms / req.frame_duration_ms))

    # Tail late-packet underrun rate when extreme jitter outruns NetEQ expansion ceiling
    late_discard_pct = _r3(max(0.0, (req.jitter_ms - 35.0) * 0.032 * req.burst_ratio))

    fec_ratio = compute_fec_recovery_ratio(
        packet_loss_pct=req.packet_loss_pct,
        burst_ratio=req.burst_ratio,
        opus_fec_enabled=req.opus_fec_enabled,
    )
    fec_recovery_efficiency_pct = _r2(fec_ratio * 100.0)
    fec_recovered_pct = _r3(req.packet_loss_pct * fec_ratio)
    plc_concealed_pct = _r3(max(0.0, req.packet_loss_pct - fec_recovered_pct) + late_discard_pct)
    effective_delivered_pct = _r3(max(0.0, 100.0 - plc_concealed_pct))
    fec_bandwidth_overhead_kbps = 7.2 if req.opus_fec_enabled else 0.0

    effective_one_way_ms = 0.5 * req.network_rtt_ms + target_buffer_ms
    r_factor, mos_score, _, _, _ = compute_e_model_mos(
        effective_one_way_ms=effective_one_way_ms,
        unrecovered_loss_pct=plc_concealed_pct,
        jitter_ms=req.jitter_ms,
        opus_fec_enabled=req.opus_fec_enabled,
    )

    unrecovered_no_fec = _r3(req.packet_loss_pct + late_discard_pct)
    _, mos_without_fec, _, _, _ = compute_e_model_mos(
        effective_one_way_ms=effective_one_way_ms,
        unrecovered_loss_pct=unrecovered_no_fec,
        jitter_ms=req.jitter_ms,
        opus_fec_enabled=False,
    )
    mos_gain_from_fec = _r2(max(0.0, mos_score - mos_without_fec))

    # Deterministic 40-frame NetEQ RTP trace using Lehmer LCG (exact parity with TypeScript)
    state = (
        int(round(req.jitter_ms * 100)) * 73856093
        ^ int(round(req.packet_loss_pct * 100)) * 19349663
        ^ int(round(req.burst_ratio * 100)) * 83492791
        ^ (1 if req.opus_fec_enabled else 0) * 2654435761
    ) & 0x7FFFFFFF
    if state == 0:
        state = 1234567

    def next_rand() -> float:
        nonlocal state
        state = (state * 48271) % 2147483647
        return state / 2147483647.0

    p_loss = req.packet_loss_pct / 100.0
    p_stay_lost = min(0.92, p_loss + (1.0 - p_loss) * (1.0 - 1.0 / max(1.0, req.burst_ratio)))
    in_loss_burst = False
    loss_flags: list[bool] = []
    jitter_samples: list[float] = []

    for _ in range(40):
        u1 = next_rand()
        u2 = next_rand()
        # Deterministic bell-shaped arrival jitter sample
        jitter_sample = _r2(max(1.0, req.jitter_ms * (0.35 + (u1 + u2) * 0.82)))
        jitter_samples.append(jitter_sample)

        u_loss = next_rand()
        threshold = p_stay_lost if in_loss_burst else p_loss
        is_lost = u_loss < threshold
        loss_flags.append(is_lost)
        in_loss_burst = is_lost

    timeline: list[PacketTelemetryFrame] = []
    running_depth = target_buffer_ms * 0.85

    for idx in range(40):
        arr_j = jitter_samples[idx]
        # NetEQ adaptive ramp toward target depth
        running_depth = running_depth * 0.78 + max(target_buffer_ms * 0.72, arr_j * 1.45) * 0.22
        running_depth = _clamp(running_depth, float(req.frame_duration_ms), 340.0)

        if loss_flags[idx]:
            next_arrived = (idx + 1 < 40) and (not loss_flags[idx + 1])
            if req.opus_fec_enabled and next_arrived:
                status: PacketStatus = "FEC_RECOVERED"
            else:
                status = "PLC_CONCEALED"
        elif arr_j > target_buffer_ms * 1.18:
            status = "LATE_UNDERRUN"
        else:
            status = "DELIVERED"

        timeline.append(
            PacketTelemetryFrame(
                seq=1000 + idx,
                timestamp_ms=idx * req.frame_duration_ms,
                arrival_jitter_ms=arr_j,
                buffer_depth_ms=_r2(running_depth),
                status=status,
            )
        )

    return JitterSimResponse(
        jitter_ms=_r2(req.jitter_ms),
        packet_loss_pct=_r2(req.packet_loss_pct),
        burst_ratio=_r2(req.burst_ratio),
        opus_fec_enabled=req.opus_fec_enabled,
        target_buffer_ms=target_buffer_ms,
        buffer_frames=buffer_frames,
        late_discard_pct=late_discard_pct,
        fec_recovery_efficiency_pct=fec_recovery_efficiency_pct,
        fec_recovered_pct=fec_recovered_pct,
        plc_concealed_pct=plc_concealed_pct,
        effective_delivered_pct=effective_delivered_pct,
        fec_bandwidth_overhead_kbps=fec_bandwidth_overhead_kbps,
        r_factor=r_factor,
        mos_score=mos_score,
        mos_without_fec=mos_without_fec,
        mos_gain_from_fec=mos_gain_from_fec,
        timeline=timeline,
    )


def evaluate_sla_gate(req: SlaAuditRequest) -> SlaAuditResponse:
    """
    Production Audio Telemetry Quality Gate:
    - P95 E2E Latency <= 650.0 ms
    - Barge-In Effective Cut <= 120.0 ms
    - ITU-T G.107 MOS >= 3.80
    - Echo False-Trigger Rate == 0.0%
    """
    waterfall_resp = simulate_latency_waterfall(
        LatencyWaterfallRequest(
            mode=req.mode,
            jitter_ms=req.jitter_ms,
            network_rtt_ms=req.network_rtt_ms,
            packet_loss_pct=req.packet_loss_pct,
            opus_fec_enabled=req.opus_fec_enabled,
            model_load_factor=req.model_load_factor,
        )
    )
    wf = waterfall_resp.active

    barge = simulate_barge_in(
        BargeInRequest(
            pipeline_mode=req.mode,
            vad_window_ms=req.vad_window_ms,
            fade_out_ramp_ms=req.fade_out_ramp_ms,
            speech_energy_dbfs=req.speech_energy_dbfs,
            ai_playback_dbfs=req.ai_playback_dbfs,
            aec_erle_db=req.aec_erle_db,
            vad_threshold_dbfs=req.vad_threshold_dbfs,
        )
    )

    jitter = simulate_webrtc_jitter(
        JitterSimRequest(
            jitter_ms=req.jitter_ms,
            packet_loss_pct=req.packet_loss_pct,
            burst_ratio=req.burst_ratio,
            opus_fec_enabled=req.opus_fec_enabled,
            frame_duration_ms=20,
            network_rtt_ms=req.network_rtt_ms,
        )
    )

    # Effective session MOS takes the stricter of conversational turn MOS & NetEQ transport MOS
    session_mos = min(wf.mos_score, jitter.mos_score)

    p95_pass = wf.p95_e2e_ms <= 650.0
    cut_pass = barge.effective_cut_ms <= 120.0
    mos_pass = session_mos >= 3.80
    echo_pass = barge.echo_false_trigger_pct == 0.0

    checks = [
        SlaGateCheck(
            id="p95_e2e_latency",
            label="P95 E2E Mouth-to-Ear Latency",
            actual=wf.p95_e2e_ms,
            threshold=650.0,
            comparator="<=",
            unit="ms",
            passed=p95_pass,
            margin=_r2(650.0 - wf.p95_e2e_ms),
            remediation=(
                "Nominal conversational turn latency."
                if p95_pass
                else "Migrate from cascaded ASR->LLM->TTS to Native Full-Duplex S2S or reduce network jitter/load."
            ),
        ),
        SlaGateCheck(
            id="barge_in_cut",
            label="Active Barge-In Interruption Cut",
            actual=barge.effective_cut_ms,
            threshold=120.0,
            comparator="<=",
            unit="ms",
            passed=cut_pass,
            margin=_r2(120.0 - barge.effective_cut_ms),
            remediation=(
                "Barge-in interrupt meets sub-120ms human turn-yield SLA."
                if cut_pass
                else "Clamp Silero VAD stride to <=50ms and use Native S2S ring-buffer flush (14ms)."
            ),
        ),
        SlaGateCheck(
            id="itu_g107_mos",
            label="ITU-T G.107 E-Model Voice MOS",
            actual=session_mos,
            threshold=3.80,
            comparator=">=",
            unit="MOS",
            passed=mos_pass,
            margin=_r2(session_mos - 3.80),
            remediation=(
                "Wideband Opus voice quality exceeds enterprise telephony threshold."
                if mos_pass
                else "Enable Opus In-Band FEC (useinbandfec=1), reduce jitter, or move to Native S2S."
            ),
        ),
        SlaGateCheck(
            id="echo_false_trigger",
            label="AEC Residual Echo False-Trigger Rate",
            actual=barge.echo_false_trigger_pct,
            threshold=0.0,
            comparator="==",
            unit="%",
            passed=echo_pass,
            margin=_r2(-barge.echo_false_trigger_pct),
            remediation=(
                "AEC ERLE cleanly suppresses downlink echo below VAD floor."
                if echo_pass
                else f"Increase AEC ERLE to >= {barge.required_erle_db:.1f} dB or raise VAD floor to prevent self-interruption."
            ),
        ),
    ]

    passed_gates = sum(1 for c in checks if c.passed)
    # Weighted quality score (0..100)
    lat_score = _clamp(100.0 - max(0.0, wf.p95_e2e_ms - 350.0) * 0.14, 0.0, 100.0)
    cut_score = _clamp(100.0 - max(0.0, barge.effective_cut_ms - 80.0) * 0.65, 0.0, 100.0)
    mos_score_pct = _clamp(((session_mos - 1.0) / 3.5) * 100.0, 0.0, 100.0)
    echo_score = _clamp(100.0 - barge.echo_false_trigger_pct * 2.5, 0.0, 100.0)
    score_pct = _r2(0.30 * lat_score + 0.25 * cut_score + 0.25 * mos_score_pct + 0.20 * echo_score)

    if passed_gates == 4:
        overall_status: SlaStatus = "PASS"
    elif passed_gates == 3 and session_mos >= 3.3 and barge.echo_false_trigger_pct <= 2.0:
        overall_status = "DEGRADED"
    else:
        overall_status = "FAIL"

    recommended_fec = 1 if (req.opus_fec_enabled or req.packet_loss_pct >= 1.0) else 0
    recommended_bitrate = 36000 if recommended_fec == 1 else 28000
    recommended_erle = _r2(max(22.0, barge.required_erle_db + 4.0))
    neteq_min_delay = int(max(20, round(jitter.target_buffer_ms * 0.65)))
    neteq_max_packets = int(max(12, jitter.buffer_frames * 3))
    sdp_fmtp = (
        f"a=fmtp:111 minptime=10;ptime=20;useinbandfec={recommended_fec};"
        f"usedtx=0;maxaveragebitrate={recommended_bitrate};stereo=0;cbr=0"
    )

    recommended_config = WebRtcRecommendedConfig(
        pipeline_mode="native_s2s",
        opus_bitrate_bps=recommended_bitrate,
        opus_useinbandfec=recommended_fec,
        opus_dtx=0,
        opus_ptime_ms=20,
        neteq_min_delay_ms=neteq_min_delay,
        neteq_max_packets=neteq_max_packets,
        silero_vad_window_ms=int(min(50, round(req.vad_window_ms))),
        barge_in_fade_out_ms=int(round(req.fade_out_ramp_ms)),
        aec_erle_floor_db=recommended_erle,
        sdp_fmtp_line=sdp_fmtp,
    )

    return SlaAuditResponse(
        overall_status=overall_status,
        passed_gates=passed_gates,
        total_gates=len(checks),
        score_pct=score_pct,
        checks=checks,
        waterfall=wf,
        barge_in=barge,
        jitter=jitter,
        recommended_config=recommended_config,
    )
