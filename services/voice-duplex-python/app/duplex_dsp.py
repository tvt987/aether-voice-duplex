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
EdgeRegionId = Literal["us-east", "eu-frankfurt", "sg-asia", "tyo-edge"]
IceTransportMode = Literal["direct_ice_udp", "turn_udp", "turn_tls_443"]
SipCodecMode = Literal["g711_ulaw", "g722_wideband"]
GpuTierId = Literal["h100_80gb", "l40s_48gb"]
UtteranceProfileId = Literal[
    "english_conversational",
    "vietnamese_tonal",
    "mixed_code_switching",
    "hesitant_technical",
]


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


# ---------------------------------------------------------------------------
# 5. Global Edge SFU / TURN Relay, SIP PSTN Bridge & Voice FinOps (v2.0)
# ---------------------------------------------------------------------------


class EdgeEconomicsRequest(BaseModel):
    caller_region: EdgeRegionId = "us-east"
    sfu_region: EdgeRegionId = "us-east"
    ice_transport: IceTransportMode = "direct_ice_udp"
    turn_fallback_pct: float = Field(default=15.0, ge=0.0, le=100.0)
    pstn_sip_enabled: bool = False
    sip_codec: SipCodecMode = "g711_ulaw"
    concurrent_calls: int = Field(default=1000, ge=50, le=10000)
    gpu_tier: GpuTierId = "h100_80gb"
    utilization_target_pct: float = Field(default=72.0, ge=45.0, le=90.0)
    opus_fec_enabled: bool = True
    jitter_ms: float = Field(default=20.0, ge=5.0, le=120.0)
    packet_loss_pct: float = Field(default=1.0, ge=0.0, le=15.0)


class PipelineUnitEconomics(BaseModel):
    pipeline_mode: PipelineMode
    gpus_required: int
    sfu_vcpus_required: int
    sfu_nodes_32c: int
    gpu_cost_per_1k_min_usd: float
    sfu_cpu_cost_per_1k_min_usd: float
    egress_turn_cost_per_1k_min_usd: float
    pstn_sip_cost_per_1k_min_usd: float
    orchestration_cost_per_1k_min_usd: float
    total_cost_per_1k_min_usd: float
    cost_per_voice_min_usd: float
    hourly_cluster_spend_usd: float
    monthly_runrate_usd: float


class EdgeRegionEvaluation(BaseModel):
    region_id: EdgeRegionId
    region_label: str
    is_active_sfu: bool
    is_optimal_rtt: bool
    base_backbone_rtt_ms: float
    turn_relay_overhead_ms: float
    sip_transcode_penalty_ms: float
    total_edge_rtt_ms: float
    native_p50_e2e_ms: float
    native_p95_e2e_ms: float
    cascaded_p50_e2e_ms: float
    effective_mos: float
    meets_150ms_edge_budget: bool
    native_cost_per_1k_min_usd: float
    cascaded_cost_per_1k_min_usd: float


class EdgeEconomicsResponse(BaseModel):
    caller_region: EdgeRegionId
    sfu_region: EdgeRegionId
    optimal_sfu_region: EdgeRegionId
    ice_transport: IceTransportMode
    effective_turn_share_pct: float
    pstn_sip_enabled: bool
    sip_codec: SipCodecMode
    concurrent_calls: int
    gpu_tier: GpuTierId
    utilization_target_pct: float
    base_backbone_rtt_ms: float
    turn_relay_overhead_ms: float
    sip_transcode_penalty_ms: float
    total_edge_rtt_ms: float
    effective_jitter_ms: float
    effective_mos: float
    meets_150ms_edge_budget: bool
    gb_per_1k_voice_min: float
    native_s2s: PipelineUnitEconomics
    cascaded: PipelineUnitEconomics
    savings_per_1k_min_usd: float
    savings_pct: float
    region_matrix: list[EdgeRegionEvaluation]


_EDGE_REGIONS: tuple[EdgeRegionId, ...] = ("us-east", "eu-frankfurt", "sg-asia", "tyo-edge")

_REGION_META: dict[EdgeRegionId, dict[str, float | str]] = {
    "us-east": {
        "label": "US-East (Ashburn)",
        "gpu_index": 1.00,
        "egress_per_gb": 0.050,
        "turn_udp_ms": 28.0,
        "turn_tls_ms": 45.0,
    },
    "eu-frankfurt": {
        "label": "EU-Frankfurt (DE-CIX)",
        "gpu_index": 1.08,
        "egress_per_gb": 0.060,
        "turn_udp_ms": 34.0,
        "turn_tls_ms": 51.0,
    },
    "sg-asia": {
        "label": "SG-Asia (Singapore)",
        "gpu_index": 1.14,
        "egress_per_gb": 0.085,
        "turn_udp_ms": 48.0,
        "turn_tls_ms": 65.0,
    },
    "tyo-edge": {
        "label": "TYO-Edge (Tokyo)",
        "gpu_index": 1.12,
        "egress_per_gb": 0.080,
        "turn_udp_ms": 42.0,
        "turn_tls_ms": 59.0,
    },
}

_RTT_MATRIX_MS: dict[EdgeRegionId, dict[EdgeRegionId, float]] = {
    "us-east": {"us-east": 14.0, "eu-frankfurt": 88.0, "sg-asia": 214.0, "tyo-edge": 156.0},
    "eu-frankfurt": {"us-east": 88.0, "eu-frankfurt": 16.0, "sg-asia": 162.0, "tyo-edge": 208.0},
    "sg-asia": {"us-east": 214.0, "eu-frankfurt": 162.0, "sg-asia": 18.0, "tyo-edge": 72.0},
    "tyo-edge": {"us-east": 156.0, "eu-frankfurt": 208.0, "sg-asia": 72.0, "tyo-edge": 15.0},
}

_GPU_TIER_SPECS: dict[GpuTierId, dict[str, float]] = {
    "h100_80gb": {
        "usd_per_hr": 3.20,
        "native_calls_per_gpu": 36.0,
        "asr_calls_per_gpu": 120.0,
        "llm_calls_per_gpu": 42.0,
        "tts_calls_per_gpu": 85.0,
    },
    "l40s_48gb": {
        "usd_per_hr": 1.45,
        "native_calls_per_gpu": 18.0,
        "asr_calls_per_gpu": 65.0,
        "llm_calls_per_gpu": 20.0,
        "tts_calls_per_gpu": 48.0,
    },
}


def _compute_pipeline_unit_economics(
    pipeline_mode: PipelineMode,
    region_id: EdgeRegionId,
    concurrent_calls: int,
    gpu_tier: GpuTierId,
    utilization_target_pct: float,
    effective_turn_share: float,
    pstn_sip_enabled: bool,
    sip_codec: SipCodecMode,
    gb_per_1k_min: float,
) -> PipelineUnitEconomics:
    meta = _REGION_META[region_id]
    gpu_index = float(meta["gpu_index"])
    egress_per_gb = float(meta["egress_per_gb"])
    tier = _GPU_TIER_SPECS[gpu_tier]
    util = utilization_target_pct / 100.0

    if pipeline_mode == "native_s2s":
        gpus_required = max(1, int(math.ceil(concurrent_calls / (tier["native_calls_per_gpu"] * util))))
        base_vcpu_per_call = 0.025
        orch_per_1k_min = 0.45
    else:
        cascaded_gpu_per_call = (
            1.0 / tier["asr_calls_per_gpu"]
            + 1.0 / tier["llm_calls_per_gpu"]
            + 1.0 / tier["tts_calls_per_gpu"]
        )
        gpus_required = max(3, int(math.ceil((concurrent_calls * cascaded_gpu_per_call) / util)))
        base_vcpu_per_call = 0.038
        orch_per_1k_min = 1.65

    sip_vcpu_per_call = 0.0
    pstn_per_1k_min = 0.0
    if pstn_sip_enabled:
        if sip_codec == "g711_ulaw":
            sip_vcpu_per_call = 0.035
            pstn_per_1k_min = 8.50
        else:
            sip_vcpu_per_call = 0.045
            pstn_per_1k_min = 9.50

    sfu_vcpus_required = max(4, int(math.ceil((concurrent_calls * (base_vcpu_per_call + sip_vcpu_per_call)) / util)))
    sfu_nodes_32c = max(2, int(math.ceil(sfu_vcpus_required / 32.0)))

    gpu_hourly_usd = gpus_required * tier["usd_per_hr"] * gpu_index
    cpu_hourly_usd = sfu_vcpus_required * 0.042 * gpu_index
    voice_min_per_hr = concurrent_calls * 60.0

    gpu_per_1k_min = (gpu_hourly_usd / voice_min_per_hr) * 1000.0
    cpu_per_1k_min = (cpu_hourly_usd / voice_min_per_hr) * 1000.0

    sfu_egress_per_1k_min = gb_per_1k_min * egress_per_gb
    turn_relay_per_1k_min = gb_per_1k_min * (egress_per_gb * 1.65 + 0.04) * effective_turn_share
    egress_turn_per_1k_min = sfu_egress_per_1k_min + turn_relay_per_1k_min

    total_per_1k_min = (
        gpu_per_1k_min
        + cpu_per_1k_min
        + egress_turn_per_1k_min
        + pstn_per_1k_min
        + orch_per_1k_min
    )
    cost_per_min = total_per_1k_min / 1000.0
    hourly_cluster_spend = (total_per_1k_min / 1000.0) * voice_min_per_hr
    monthly_runrate = hourly_cluster_spend * 730.0 * 0.35

    return PipelineUnitEconomics(
        pipeline_mode=pipeline_mode,
        gpus_required=gpus_required,
        sfu_vcpus_required=sfu_vcpus_required,
        sfu_nodes_32c=sfu_nodes_32c,
        gpu_cost_per_1k_min_usd=_r2(gpu_per_1k_min),
        sfu_cpu_cost_per_1k_min_usd=_r2(cpu_per_1k_min),
        egress_turn_cost_per_1k_min_usd=_r2(egress_turn_per_1k_min),
        pstn_sip_cost_per_1k_min_usd=_r2(pstn_per_1k_min),
        orchestration_cost_per_1k_min_usd=_r2(orch_per_1k_min),
        total_cost_per_1k_min_usd=_r2(total_per_1k_min),
        cost_per_voice_min_usd=round(cost_per_min, 5),
        hourly_cluster_spend_usd=_r2(hourly_cluster_spend),
        monthly_runrate_usd=_r2(monthly_runrate),
    )


def _evaluate_region_latency_and_mos(
    caller_region: EdgeRegionId,
    sfu_region: EdgeRegionId,
    ice_transport: IceTransportMode,
    pstn_sip_enabled: bool,
    sip_codec: SipCodecMode,
    opus_fec_enabled: bool,
    jitter_ms: float,
    packet_loss_pct: float,
) -> tuple[float, float, float, float, float, float, float, float]:
    meta = _REGION_META[sfu_region]
    base_rtt = _RTT_MATRIX_MS[caller_region][sfu_region]
    if ice_transport == "direct_ice_udp":
        turn_overhead = 0.0
        turn_jitter_add = 0.0
    elif ice_transport == "turn_udp":
        turn_overhead = float(meta["turn_udp_ms"])
        turn_jitter_add = 4.0
    else:
        turn_overhead = float(meta["turn_tls_ms"])
        turn_jitter_add = 10.0

    if pstn_sip_enabled:
        if sip_codec == "g711_ulaw":
            sip_penalty = 40.0
            sip_ie_penalty = 6.5
        else:
            sip_penalty = 30.0
            sip_ie_penalty = 2.2
    else:
        sip_penalty = 0.0
        sip_ie_penalty = 0.0

    total_edge_rtt = _r2(base_rtt + turn_overhead + sip_penalty)
    eff_jitter = _r2(min(120.0, jitter_ms + turn_jitter_add))

    wf = simulate_latency_waterfall(
        LatencyWaterfallRequest(
            mode="native_s2s",
            jitter_ms=eff_jitter,
            network_rtt_ms=min(400.0, total_edge_rtt),
            packet_loss_pct=packet_loss_pct,
            opus_fec_enabled=opus_fec_enabled,
            model_load_factor=1.0,
        )
    )

    native_p50 = _r2(wf.active.p50_e2e_ms + sip_penalty * 0.5)
    native_p95 = _r2(wf.active.p95_e2e_ms + sip_penalty * 0.65)
    cascaded_p50 = _r2(wf.comparison.p50_e2e_ms + sip_penalty * 0.5)

    # Apply PSTN narrowband/wideband codec transcoding impairment on top of ITU-T G.107 R-Factor
    r_adj = _clamp(wf.active.r_factor - sip_ie_penalty, 0.0, 100.0)
    if r_adj <= 0.0:
        eff_mos = 1.0
    elif r_adj >= 100.0:
        eff_mos = 4.5
    else:
        eff_mos = _r2(
            _clamp(1.0 + 0.035 * r_adj + r_adj * (r_adj - 60.0) * (100.0 - r_adj) * 7.0e-6, 1.0, 4.5)
        )

    return (
        _r2(base_rtt),
        _r2(turn_overhead),
        _r2(sip_penalty),
        total_edge_rtt,
        eff_jitter,
        native_p50,
        native_p95,
        eff_mos,
    )


def simulate_edge_media_economics(req: EdgeEconomicsRequest) -> EdgeEconomicsResponse:
    """
    Model global multi-region Edge SFU placement, Direct ICE vs TURN-TLS relay penalty,
    SIP Trunk PSTN G.711/G.722 -> Opus transcoding penalty, and 1,000-call GPU/CPU S2S
    cluster sizing ($/1,000 voice minutes Native S2S vs Cascaded Whisper+LLM+TTS).
    """
    effective_turn_share = 1.0 if req.ice_transport != "direct_ice_udp" else (req.turn_fallback_pct / 100.0)
    # Bidirectional Opus media + ~18% RTP/SRTP/UDP header overhead
    per_dir_kbps = 36.0 if req.opus_fec_enabled else 28.0
    total_kbps = per_dir_kbps * 2.0 * 1.18
    gb_per_1k_min = _r3((total_kbps * 1000.0 / 8.0) * (1000.0 * 60.0) / 1.0e9)

    optimal_sfu_region: EdgeRegionId = min(
        _EDGE_REGIONS,
        key=lambda rid: _RTT_MATRIX_MS[req.caller_region][rid],
    )

    region_matrix: list[EdgeRegionEvaluation] = []
    active_metrics: tuple[float, float, float, float, float, float, float, float] | None = None

    for rid in _EDGE_REGIONS:
        metrics = _evaluate_region_latency_and_mos(
            caller_region=req.caller_region,
            sfu_region=rid,
            ice_transport=req.ice_transport,
            pstn_sip_enabled=req.pstn_sip_enabled,
            sip_codec=req.sip_codec,
            opus_fec_enabled=req.opus_fec_enabled,
            jitter_ms=req.jitter_ms,
            packet_loss_pct=req.packet_loss_pct,
        )
        base_rtt, turn_ov, sip_pen, tot_rtt, eff_j, nat_p50, nat_p95, eff_mos = metrics
        wf_casc = simulate_latency_waterfall(
            LatencyWaterfallRequest(
                mode="cascaded",
                jitter_ms=eff_j,
                network_rtt_ms=min(400.0, tot_rtt),
                packet_loss_pct=req.packet_loss_pct,
                opus_fec_enabled=req.opus_fec_enabled,
                model_load_factor=1.0,
            )
        )
        casc_p50 = _r2(wf_casc.active.p50_e2e_ms + sip_pen * 0.5)

        nat_econ = _compute_pipeline_unit_economics(
            pipeline_mode="native_s2s",
            region_id=rid,
            concurrent_calls=req.concurrent_calls,
            gpu_tier=req.gpu_tier,
            utilization_target_pct=req.utilization_target_pct,
            effective_turn_share=effective_turn_share,
            pstn_sip_enabled=req.pstn_sip_enabled,
            sip_codec=req.sip_codec,
            gb_per_1k_min=gb_per_1k_min,
        )
        casc_econ = _compute_pipeline_unit_economics(
            pipeline_mode="cascaded",
            region_id=rid,
            concurrent_calls=req.concurrent_calls,
            gpu_tier=req.gpu_tier,
            utilization_target_pct=req.utilization_target_pct,
            effective_turn_share=effective_turn_share,
            pstn_sip_enabled=req.pstn_sip_enabled,
            sip_codec=req.sip_codec,
            gb_per_1k_min=gb_per_1k_min,
        )

        region_matrix.append(
            EdgeRegionEvaluation(
                region_id=rid,
                region_label=str(_REGION_META[rid]["label"]),
                is_active_sfu=(rid == req.sfu_region),
                is_optimal_rtt=(rid == optimal_sfu_region),
                base_backbone_rtt_ms=base_rtt,
                turn_relay_overhead_ms=turn_ov,
                sip_transcode_penalty_ms=sip_pen,
                total_edge_rtt_ms=tot_rtt,
                native_p50_e2e_ms=nat_p50,
                native_p95_e2e_ms=nat_p95,
                cascaded_p50_e2e_ms=casc_p50,
                effective_mos=eff_mos,
                meets_150ms_edge_budget=(tot_rtt <= 150.0),
                native_cost_per_1k_min_usd=nat_econ.total_cost_per_1k_min_usd,
                cascaded_cost_per_1k_min_usd=casc_econ.total_cost_per_1k_min_usd,
            )
        )

        if rid == req.sfu_region:
            active_metrics = metrics

    assert active_metrics is not None
    base_rtt, turn_ov, sip_pen, tot_rtt, eff_j, _, _, eff_mos = active_metrics

    native_s2s_econ = _compute_pipeline_unit_economics(
        pipeline_mode="native_s2s",
        region_id=req.sfu_region,
        concurrent_calls=req.concurrent_calls,
        gpu_tier=req.gpu_tier,
        utilization_target_pct=req.utilization_target_pct,
        effective_turn_share=effective_turn_share,
        pstn_sip_enabled=req.pstn_sip_enabled,
        sip_codec=req.sip_codec,
        gb_per_1k_min=gb_per_1k_min,
    )
    cascaded_econ = _compute_pipeline_unit_economics(
        pipeline_mode="cascaded",
        region_id=req.sfu_region,
        concurrent_calls=req.concurrent_calls,
        gpu_tier=req.gpu_tier,
        utilization_target_pct=req.utilization_target_pct,
        effective_turn_share=effective_turn_share,
        pstn_sip_enabled=req.pstn_sip_enabled,
        sip_codec=req.sip_codec,
        gb_per_1k_min=gb_per_1k_min,
    )

    savings_usd = _r2(cascaded_econ.total_cost_per_1k_min_usd - native_s2s_econ.total_cost_per_1k_min_usd)
    savings_pct = _r2((savings_usd / max(0.01, cascaded_econ.total_cost_per_1k_min_usd)) * 100.0)

    return EdgeEconomicsResponse(
        caller_region=req.caller_region,
        sfu_region=req.sfu_region,
        optimal_sfu_region=optimal_sfu_region,
        ice_transport=req.ice_transport,
        effective_turn_share_pct=_r2(effective_turn_share * 100.0),
        pstn_sip_enabled=req.pstn_sip_enabled,
        sip_codec=req.sip_codec,
        concurrent_calls=req.concurrent_calls,
        gpu_tier=req.gpu_tier,
        utilization_target_pct=_r2(req.utilization_target_pct),
        base_backbone_rtt_ms=base_rtt,
        turn_relay_overhead_ms=turn_ov,
        sip_transcode_penalty_ms=sip_pen,
        total_edge_rtt_ms=tot_rtt,
        effective_jitter_ms=eff_j,
        effective_mos=eff_mos,
        meets_150ms_edge_budget=(tot_rtt <= 150.0),
        gb_per_1k_voice_min=gb_per_1k_min,
        native_s2s=native_s2s_econ,
        cascaded=cascaded_econ,
        savings_per_1k_min_usd=savings_usd,
        savings_pct=savings_pct,
        region_matrix=region_matrix,
    )


# ---------------------------------------------------------------------------
# 6. Semantic Turn-Taking Endpointing: Prosodic EOQ vs Fixed-Silence VAD (v3.0)
# ---------------------------------------------------------------------------


class SemanticEndpointingRequest(BaseModel):
    utterance_profile: UtteranceProfileId = "english_conversational"
    fixed_vad_silence_ms: float = Field(default=250.0, ge=150.0, le=1200.0)
    semantic_eoq_threshold: float = Field(default=0.78, ge=0.40, le=0.95)
    prosodic_pitch_weight: float = Field(default=0.30, ge=0.0, le=0.60)
    syntactic_completeness_prob: float = Field(default=0.86, ge=0.10, le=0.99)
    pitch_fall_confidence: float = Field(default=0.84, ge=0.10, le=0.99)
    filler_hesitation_rate_pct: float = Field(default=18.0, ge=0.0, le=50.0)
    background_noise_snr_db: float = Field(default=22.0, ge=5.0, le=40.0)


class ParetoPoint(BaseModel):
    param_label: str
    param_value: float
    turn_latency_ms: float
    false_cutoff_pct: float


class FixedVadSummary(BaseModel):
    silence_timeout_ms: float
    turn_latency_ms: float
    false_cutoff_pct: float
    aggressive_250ms_latency_ms: float
    aggressive_250ms_cutoff_pct: float
    conservative_900ms_latency_ms: float
    conservative_900ms_cutoff_pct: float


class SemanticEoqSummary(BaseModel):
    eoq_threshold: float
    effective_pitch_prob: float
    effective_syntax_prob: float
    fused_eoq_prob: float
    turn_latency_ms: float
    false_cutoff_pct: float
    meets_target_pareto_zone: bool


class SemanticEndpointingResponse(BaseModel):
    utterance_profile: UtteranceProfileId
    profile_label: str
    fixed_vad: FixedVadSummary
    semantic_eoq: SemanticEoqSummary
    cutoff_reduction_vs_250ms_pct: float
    latency_saved_vs_900ms_ms: float
    pareto_dominates_fixed_250ms: bool
    pareto_dominates_fixed_900ms: bool
    fixed_vad_curve: list[ParetoPoint]
    semantic_eoq_curve: list[ParetoPoint]


_UTTERANCE_PROFILE_META: dict[UtteranceProfileId, dict[str, float | str]] = {
    "english_conversational": {
        "label": "English Conversational",
        "thinking_pause_ms": 360.0,
        "hesitation_mult": 1.00,
        "tonal_ambiguity": 0.00,
        "lexical_ambiguity": 0.00,
        "model_latency_ms": 32.0,
    },
    "vietnamese_tonal": {
        "label": "Vietnamese 6-Tone Lexical",
        "thinking_pause_ms": 390.0,
        "hesitation_mult": 1.08,
        "tonal_ambiguity": 0.09,
        "lexical_ambiguity": 0.01,
        "model_latency_ms": 36.0,
    },
    "mixed_code_switching": {
        "label": "Mixed EN/VI Technical Code-Switching",
        "thinking_pause_ms": 430.0,
        "hesitation_mult": 1.22,
        "tonal_ambiguity": 0.06,
        "lexical_ambiguity": 0.04,
        "model_latency_ms": 42.0,
    },
    "hesitant_technical": {
        "label": "Hesitant Technical Readback",
        "thinking_pause_ms": 480.0,
        "hesitation_mult": 1.35,
        "tonal_ambiguity": 0.02,
        "lexical_ambiguity": 0.02,
        "model_latency_ms": 38.0,
    },
}

_FIXED_VAD_SWEEP_MS: tuple[float, ...] = (
    150.0,
    200.0,
    250.0,
    350.0,
    450.0,
    600.0,
    750.0,
    900.0,
    1100.0,
)

_SEMANTIC_THRESH_SWEEP: tuple[float, ...] = (0.50, 0.60, 0.70, 0.78, 0.85, 0.90, 0.94)


def _eval_fixed_vad_point(
    silence_ms: float,
    profile: dict[str, float | str],
    filler_hesitation_rate_pct: float,
    background_noise_snr_db: float,
) -> tuple[float, float]:
    thinking_pause = float(profile["thinking_pause_ms"])
    hesitation_mult = float(profile["hesitation_mult"])
    noise_factor = 1.0 + max(0.0, (20.0 - background_noise_snr_db) * 0.025)
    pause_decay = 216.4 * (thinking_pause / 360.0) * (0.82 + filler_hesitation_rate_pct / 100.0)
    cutoff_pct = _clamp(
        68.0 * hesitation_mult * noise_factor * math.exp(-max(0.0, silence_ms - 100.0) / max(40.0, pause_decay)),
        0.5,
        92.0,
    )
    # Fixed-silence VAD cannot speculatively prefill before timeout -> adds 250ms confirmation + cold S2S start
    snr_extra_ms = max(0.0, (18.0 - background_noise_snr_db) * 1.8)
    turn_latency_ms = silence_ms + 250.0 + snr_extra_ms
    return _r2(turn_latency_ms), _r2(cutoff_pct)


def _eval_semantic_eoq_point(
    eoq_threshold: float,
    prosodic_pitch_weight: float,
    syntactic_completeness_prob: float,
    pitch_fall_confidence: float,
    profile: dict[str, float | str],
    filler_hesitation_rate_pct: float,
    background_noise_snr_db: float,
) -> tuple[float, float, float, float, float]:
    tonal_amb = float(profile["tonal_ambiguity"])
    lexical_amb = float(profile["lexical_ambiguity"])
    hesitation_mult = float(profile["hesitation_mult"])
    model_lat = float(profile["model_latency_ms"])

    eff_pitch = _clamp(pitch_fall_confidence - tonal_amb * (0.5 + prosodic_pitch_weight), 0.05, 0.99)
    eff_syntax = _clamp(syntactic_completeness_prob - lexical_amb, 0.05, 0.99)
    fused_eoq = _clamp(
        prosodic_pitch_weight * eff_pitch + (1.0 - prosodic_pitch_weight) * eff_syntax,
        0.05,
        0.99,
    )

    # Incremental KV prefill overlap lets semantic endpointing release right after final phoneme
    threshold_wait_ms = 115.0 + (eoq_threshold - 0.50) * 210.0
    uncertainty_holdback_ms = max(0.0, (eoq_threshold - fused_eoq) * 260.0)
    snr_delay_ms = max(0.0, (20.0 - background_noise_snr_db) * 1.4)
    turn_latency_ms = model_lat + threshold_wait_ms + uncertainty_holdback_ms + snr_delay_ms + 14.2

    thresh_risk = max(0.0, (0.96 - eoq_threshold) * 6.8)
    tonal_mismatch = tonal_amb * prosodic_pitch_weight * 9.5
    lexical_risk = lexical_amb * 12.0
    noise_risk = max(0.0, (20.0 - background_noise_snr_db) * 0.14)
    hesitation_risk = (filler_hesitation_rate_pct / 18.0) * 0.45 * hesitation_mult
    false_cutoff_pct = _clamp(
        0.45 + thresh_risk + tonal_mismatch + lexical_risk + noise_risk + hesitation_risk,
        0.3,
        35.0,
    )

    return _r3(eff_pitch), _r3(eff_syntax), _r3(fused_eoq), _r2(turn_latency_ms), _r2(false_cutoff_pct)


def simulate_semantic_endpointing(req: SemanticEndpointingRequest) -> SemanticEndpointingResponse:
    """
    Compare Naive Fixed-Silence VAD (250ms aggressive vs 900ms conservative tradeoff)
    against Neural Semantic Turn-Completion Endpointing fusing prosodic pitch-fall contour,
    syntactic completeness probability, and pause duration across EN, VI tonal, and Code-Switching.
    """
    profile = _UTTERANCE_PROFILE_META[req.utterance_profile]

    fixed_lat, fixed_cut = _eval_fixed_vad_point(
        req.fixed_vad_silence_ms,
        profile,
        req.filler_hesitation_rate_pct,
        req.background_noise_snr_db,
    )
    agg_lat, agg_cut = _eval_fixed_vad_point(
        250.0,
        profile,
        req.filler_hesitation_rate_pct,
        req.background_noise_snr_db,
    )
    cons_lat, cons_cut = _eval_fixed_vad_point(
        900.0,
        profile,
        req.filler_hesitation_rate_pct,
        req.background_noise_snr_db,
    )

    eff_p, eff_s, fused_eoq, sem_lat, sem_cut = _eval_semantic_eoq_point(
        eoq_threshold=req.semantic_eoq_threshold,
        prosodic_pitch_weight=req.prosodic_pitch_weight,
        syntactic_completeness_prob=req.syntactic_completeness_prob,
        pitch_fall_confidence=req.pitch_fall_confidence,
        profile=profile,
        filler_hesitation_rate_pct=req.filler_hesitation_rate_pct,
        background_noise_snr_db=req.background_noise_snr_db,
    )

    fixed_curve: list[ParetoPoint] = []
    for s_ms in _FIXED_VAD_SWEEP_MS:
        lat, cut = _eval_fixed_vad_point(
            s_ms, profile, req.filler_hesitation_rate_pct, req.background_noise_snr_db
        )
        fixed_curve.append(
            ParetoPoint(
                param_label=f"{int(s_ms)}ms",
                param_value=s_ms,
                turn_latency_ms=lat,
                false_cutoff_pct=cut,
            )
        )

    semantic_curve: list[ParetoPoint] = []
    for th in _SEMANTIC_THRESH_SWEEP:
        _, _, _, lat, cut = _eval_semantic_eoq_point(
            eoq_threshold=th,
            prosodic_pitch_weight=req.prosodic_pitch_weight,
            syntactic_completeness_prob=req.syntactic_completeness_prob,
            pitch_fall_confidence=req.pitch_fall_confidence,
            profile=profile,
            filler_hesitation_rate_pct=req.filler_hesitation_rate_pct,
            background_noise_snr_db=req.background_noise_snr_db,
        )
        semantic_curve.append(
            ParetoPoint(
                param_label=f"p={th:.2f}",
                param_value=th,
                turn_latency_ms=lat,
                false_cutoff_pct=cut,
            )
        )

    cutoff_reduction_vs_250 = _r2(max(0.0, agg_cut - sem_cut))
    latency_saved_vs_900 = _r2(max(0.0, cons_lat - sem_lat))
    dom_250 = (sem_lat < agg_lat) and (sem_cut < agg_cut)
    dom_900 = (sem_lat < cons_lat) and (sem_cut <= cons_cut + 2.0)

    return SemanticEndpointingResponse(
        utterance_profile=req.utterance_profile,
        profile_label=str(profile["label"]),
        fixed_vad=FixedVadSummary(
            silence_timeout_ms=_r2(req.fixed_vad_silence_ms),
            turn_latency_ms=fixed_lat,
            false_cutoff_pct=fixed_cut,
            aggressive_250ms_latency_ms=agg_lat,
            aggressive_250ms_cutoff_pct=agg_cut,
            conservative_900ms_latency_ms=cons_lat,
            conservative_900ms_cutoff_pct=cons_cut,
        ),
        semantic_eoq=SemanticEoqSummary(
            eoq_threshold=_r2(req.semantic_eoq_threshold),
            effective_pitch_prob=eff_p,
            effective_syntax_prob=eff_s,
            fused_eoq_prob=fused_eoq,
            turn_latency_ms=sem_lat,
            false_cutoff_pct=sem_cut,
            meets_target_pareto_zone=(sem_lat <= 300.0 and sem_cut <= 3.5),
        ),
        cutoff_reduction_vs_250ms_pct=cutoff_reduction_vs_250,
        latency_saved_vs_900ms_ms=latency_saved_vs_900,
        pareto_dominates_fixed_250ms=dom_250,
        pareto_dominates_fixed_900ms=dom_900,
        fixed_vad_curve=fixed_curve,
        semantic_eoq_curve=semantic_curve,
    )
