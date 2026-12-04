"""Comprehensive unit and API tests for Aether Voice Duplex DSP engine."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.duplex_dsp import (
    BargeInRequest,
    JitterSimRequest,
    LatencyWaterfallRequest,
    SlaAuditRequest,
    compute_e_model_mos,
    compute_fec_recovery_ratio,
    evaluate_sla_gate,
    simulate_barge_in,
    simulate_latency_waterfall,
    simulate_webrtc_jitter,
)
from app.main import app

client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. End-to-End Turn Latency Waterfall & Native S2S vs Cascaded Tests
# ---------------------------------------------------------------------------


def test_native_s2s_baseline_waterfall_hits_255ms() -> None:
    res = simulate_latency_waterfall(
        LatencyWaterfallRequest(
            mode="native_s2s",
            jitter_ms=20.0,
            network_rtt_ms=30.0,
            packet_loss_pct=0.5,
            opus_fec_enabled=True,
            model_load_factor=1.0,
        )
    )
    assert res.active.mode == "native_s2s"
    assert len(res.active.stages) == 3
    assert res.active.p50_e2e_ms == pytest.approx(255.0, abs=0.01)
    assert res.comparison.mode == "cascaded"
    assert len(res.comparison.stages) == 5
    assert res.comparison.p50_e2e_ms == pytest.approx(980.0, abs=0.01)


def test_cascaded_vs_native_delta_and_speedup() -> None:
    res = simulate_latency_waterfall(LatencyWaterfallRequest(mode="cascaded"))
    assert res.p50_delta_ms == pytest.approx(725.0, abs=0.01)
    assert res.speedup_ratio == pytest.approx(3.84, abs=0.02)
    assert res.p95_delta_ms > 800.0
    assert res.mos_delta > 0.8


def test_waterfall_stage_boundaries_are_contiguous() -> None:
    res = simulate_latency_waterfall(LatencyWaterfallRequest(mode="cascaded"))
    cursor = 0.0
    for st in res.active.stages:
        assert st.start_ms == pytest.approx(cursor, abs=0.02)
        assert st.end_ms == pytest.approx(st.start_ms + st.duration_ms, abs=0.02)
        cursor = st.end_ms
    assert cursor == pytest.approx(res.active.p50_e2e_ms, abs=0.02)


def test_latency_quantiles_strictly_monotonic() -> None:
    for mode in ("native_s2s", "cascaded"):
        res = simulate_latency_waterfall(
            LatencyWaterfallRequest(mode=mode, jitter_ms=35.0, packet_loss_pct=3.0)
        )
        assert res.active.p50_e2e_ms < res.active.p95_e2e_ms < res.active.p99_e2e_ms


def test_model_load_factor_scales_inference_latency() -> None:
    low = simulate_latency_waterfall(LatencyWaterfallRequest(mode="native_s2s", model_load_factor=0.8))
    high = simulate_latency_waterfall(LatencyWaterfallRequest(mode="native_s2s", model_load_factor=1.8))
    assert high.active.p50_e2e_ms > low.active.p50_e2e_ms + 150.0
    assert high.active.p95_e2e_ms > low.active.p95_e2e_ms


# ---------------------------------------------------------------------------
# 2. ITU-T G.107 E-Model MOS Physics Tests
# ---------------------------------------------------------------------------


def test_e_model_mos_bounds_and_clean_studio_score() -> None:
    r_clean, mos_clean, i_d, i_e, i_j = compute_e_model_mos(
        effective_one_way_ms=80.0,
        unrecovered_loss_pct=0.0,
        jitter_ms=10.0,
        opus_fec_enabled=True,
    )
    assert 85.0 <= r_clean <= 95.0
    assert 4.15 <= mos_clean <= 4.50
    assert i_d == pytest.approx(1.92, abs=0.02)
    assert i_e == pytest.approx(3.0, abs=0.02)
    assert i_j == 0.0


def test_e_model_delay_knee_above_177_3ms() -> None:
    _, mos_below, id_below, _, _ = compute_e_model_mos(150.0, 0.0, 10.0, True)
    _, mos_above, id_above, _, _ = compute_e_model_mos(350.0, 0.0, 10.0, True)
    assert id_above > id_below + 20.0
    assert mos_above < mos_below - 0.5


def test_e_model_mos_degrades_monotonically_with_packet_loss() -> None:
    losses = [0.0, 1.0, 3.0, 7.0, 14.0]
    mos_values = [compute_e_model_mos(90.0, loss, 15.0, False)[1] for loss in losses]
    for prev, curr in zip(mos_values, mos_values[1:]):
        assert curr < prev
    assert 1.0 <= mos_values[-1] <= 4.5


def test_e_model_mos_degrades_with_jitter() -> None:
    _, mos_low_j, _, _, ij_low = compute_e_model_mos(90.0, 0.5, 10.0, True)
    _, mos_high_j, _, _, ij_high = compute_e_model_mos(90.0, 0.5, 110.0, True)
    assert ij_high > ij_low
    assert mos_high_j < mos_low_j


# ---------------------------------------------------------------------------
# 3. 50ms Silero VAD Barge-In & AEC ERLE Guard Tests
# ---------------------------------------------------------------------------


def test_native_s2s_50ms_barge_in_meets_120ms_sla() -> None:
    res = simulate_barge_in(
        BargeInRequest(
            pipeline_mode="native_s2s",
            vad_window_ms=50.0,
            fade_out_ramp_ms=80.0,
            speech_energy_dbfs=-18.0,
            ai_playback_dbfs=-14.0,
            aec_erle_db=26.0,
            vad_threshold_dbfs=-34.0,
        )
    )
    assert res.barge_in_detected is True
    assert res.vad_detection_ms == pytest.approx(50.0, abs=0.01)
    assert res.buffer_flush_ms == pytest.approx(14.0, abs=0.01)
    assert res.effective_cut_ms == pytest.approx(92.0, abs=0.01)
    assert res.effective_cut_ms <= 120.0
    assert res.talk_over_collision_ms == pytest.approx(144.0, abs=0.01)
    assert res.echo_false_trigger_pct == 0.0
    assert res.aec_guard_healthy is True


def test_cascaded_barge_in_suffers_longer_buffer_flush_and_collision() -> None:
    native = simulate_barge_in(BargeInRequest(pipeline_mode="native_s2s"))
    cascaded = simulate_barge_in(BargeInRequest(pipeline_mode="cascaded"))
    assert cascaded.buffer_flush_ms == pytest.approx(68.0, abs=0.01)
    assert cascaded.effective_cut_ms > native.effective_cut_ms + 50.0
    assert cascaded.talk_over_collision_ms > native.talk_over_collision_ms + 50.0


def test_aec_erle_threshold_prevents_or_causes_self_interruption() -> None:
    healthy = simulate_barge_in(BargeInRequest(aec_erle_db=28.0, ai_playback_dbfs=-14.0, vad_threshold_dbfs=-34.0))
    broken = simulate_barge_in(BargeInRequest(aec_erle_db=8.0, ai_playback_dbfs=-14.0, vad_threshold_dbfs=-34.0))

    assert healthy.required_erle_db == pytest.approx(18.0, abs=0.01)
    assert healthy.residual_echo_dbfs == pytest.approx(-48.0, abs=0.01)
    assert healthy.echo_false_trigger_pct == 0.0
    assert healthy.aec_guard_healthy is True

    assert broken.residual_echo_dbfs == pytest.approx(-28.0, abs=0.01)
    assert broken.echo_margin_db < 0.0
    assert broken.echo_false_trigger_pct > 80.0
    assert broken.aec_guard_healthy is False


def test_quiet_speech_below_vad_threshold_does_not_trigger_barge_in() -> None:
    res = simulate_barge_in(BargeInRequest(speech_energy_dbfs=-42.0, vad_threshold_dbfs=-34.0))
    assert res.barge_in_detected is False


def test_exponential_fade_out_envelope_shape_and_bounds() -> None:
    res = simulate_barge_in(BargeInRequest(fade_out_ramp_ms=80.0))
    assert len(res.fade_curve) == 17
    assert res.fade_curve[0].t_ms == 0.0
    assert res.fade_curve[0].gain_linear == pytest.approx(1.0, abs=0.001)
    assert res.fade_curve[-1].t_ms == pytest.approx(80.0, abs=0.01)
    assert res.fade_curve[-1].gain_linear == 0.0
    assert res.fade_curve[-1].gain_db == -60.0
    # Strict monotonic decay
    for a, b in zip(res.fade_curve, res.fade_curve[1:]):
        assert b.gain_linear < a.gain_linear


# ---------------------------------------------------------------------------
# 4. WebRTC NetEQ Adaptive Jitter Buffer & Opus In-Band FEC / PLC Tests
# ---------------------------------------------------------------------------


def test_neteq_target_buffer_scales_with_jitter() -> None:
    low = simulate_webrtc_jitter(JitterSimRequest(jitter_ms=5.0, packet_loss_pct=1.0))
    mid = simulate_webrtc_jitter(JitterSimRequest(jitter_ms=45.0, packet_loss_pct=1.0))
    high = simulate_webrtc_jitter(JitterSimRequest(jitter_ms=120.0, packet_loss_pct=1.0))
    assert low.target_buffer_ms < mid.target_buffer_ms < high.target_buffer_ms
    assert low.buffer_frames < mid.buffer_frames < high.buffer_frames
    assert high.late_discard_pct > low.late_discard_pct


def test_opus_fec_recovers_packets_and_lifts_mos() -> None:
    with_fec = simulate_webrtc_jitter(
        JitterSimRequest(jitter_ms=25.0, packet_loss_pct=8.0, burst_ratio=1.2, opus_fec_enabled=True)
    )
    no_fec = simulate_webrtc_jitter(
        JitterSimRequest(jitter_ms=25.0, packet_loss_pct=8.0, burst_ratio=1.2, opus_fec_enabled=False)
    )
    assert with_fec.fec_recovered_pct > 4.0
    assert no_fec.fec_recovered_pct == 0.0
    assert with_fec.plc_concealed_pct < no_fec.plc_concealed_pct
    assert with_fec.effective_delivered_pct > no_fec.effective_delivered_pct
    assert with_fec.mos_score > no_fec.mos_score
    assert with_fec.mos_gain_from_fec > 0.35
    assert with_fec.fec_bandwidth_overhead_kbps == pytest.approx(7.2, abs=0.01)
    assert no_fec.fec_bandwidth_overhead_kbps == 0.0


def test_gilbert_elliott_burst_loss_reduces_fec_efficiency() -> None:
    random_ratio = compute_fec_recovery_ratio(packet_loss_pct=6.0, burst_ratio=1.0, opus_fec_enabled=True)
    bursty_ratio = compute_fec_recovery_ratio(packet_loss_pct=6.0, burst_ratio=3.5, opus_fec_enabled=True)
    assert random_ratio > 0.80
    assert bursty_ratio < 0.35
    assert random_ratio > bursty_ratio


def test_neteq_timeline_is_deterministic_and_40_frames() -> None:
    req = JitterSimRequest(jitter_ms=30.0, packet_loss_pct=6.0, burst_ratio=1.4, opus_fec_enabled=True)
    run_a = simulate_webrtc_jitter(req)
    run_b = simulate_webrtc_jitter(req)
    assert len(run_a.timeline) == 40
    assert run_a.timeline == run_b.timeline
    assert run_a.timeline[0].seq == 1000
    assert run_a.timeline[-1].timestamp_ms == 39 * 20


# ---------------------------------------------------------------------------
# 5. Production Telemetry SLA Gate Tests
# ---------------------------------------------------------------------------


def test_sla_gate_passes_all_four_checks_for_tuned_native_s2s() -> None:
    res = evaluate_sla_gate(
        SlaAuditRequest(
            mode="native_s2s",
            jitter_ms=18.0,
            network_rtt_ms=28.0,
            packet_loss_pct=1.0,
            opus_fec_enabled=True,
            vad_window_ms=50.0,
            fade_out_ramp_ms=80.0,
            aec_erle_db=26.0,
        )
    )
    assert res.overall_status == "PASS"
    assert res.passed_gates == 4
    assert res.total_gates == 4
    assert all(c.passed for c in res.checks)
    assert res.score_pct >= 85.0
    assert "useinbandfec=1" in res.recommended_config.sdp_fmtp_line


def test_sla_gate_fails_for_cascaded_pipeline_and_weak_aec() -> None:
    res = evaluate_sla_gate(
        SlaAuditRequest(
            mode="cascaded",
            jitter_ms=40.0,
            packet_loss_pct=6.0,
            opus_fec_enabled=False,
            aec_erle_db=10.0,
        )
    )
    assert res.overall_status == "FAIL"
    assert res.passed_gates == 0
    check_map = {c.id: c for c in res.checks}
    assert check_map["p95_e2e_latency"].passed is False
    assert check_map["barge_in_cut"].passed is False
    assert check_map["itu_g107_mos"].passed is False
    assert check_map["echo_false_trigger"].passed is False


def test_sla_gate_degraded_when_only_one_moderate_gate_fails() -> None:
    res = evaluate_sla_gate(
        SlaAuditRequest(
            mode="native_s2s",
            jitter_ms=18.0,
            network_rtt_ms=28.0,
            packet_loss_pct=0.5,
            opus_fec_enabled=True,
            vad_window_ms=95.0,  # pushes effective_cut_ms slightly over 120ms while other 3 pass
            fade_out_ramp_ms=80.0,
            aec_erle_db=28.0,
        )
    )
    assert res.passed_gates == 3
    assert res.overall_status == "DEGRADED"


# ---------------------------------------------------------------------------
# 6. FastAPI Endpoint Integration Tests
# ---------------------------------------------------------------------------


def test_api_health_endpoint() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["service"] == "aether-voice-duplex"


def test_api_latency_waterfall_endpoint() -> None:
    resp = client.post(
        "/api/v1/duplex/latency-waterfall",
        json={"mode": "native_s2s", "jitter_ms": 20.0, "network_rtt_ms": 30.0},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["active"]["p50_e2e_ms"] == pytest.approx(255.0, abs=0.01)
    assert data["comparison"]["p50_e2e_ms"] == pytest.approx(980.0, abs=0.01)


def test_api_barge_in_endpoint() -> None:
    resp = client.post(
        "/api/v1/duplex/barge-in",
        json={"pipeline_mode": "native_s2s", "vad_window_ms": 50.0, "aec_erle_db": 26.0},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["barge_in_detected"] is True
    assert data["effective_cut_ms"] == pytest.approx(92.0, abs=0.01)
    assert len(data["fade_curve"]) == 17


def test_api_webrtc_jitter_sim_endpoint() -> None:
    resp = client.post(
        "/api/v1/webrtc/jitter-sim",
        json={"jitter_ms": 40.0, "packet_loss_pct": 5.0, "opus_fec_enabled": True},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["fec_recovered_pct"] > 2.0
    assert len(data["timeline"]) == 40


def test_api_sla_audit_and_validation_error() -> None:
    ok_resp = client.post("/api/v1/duplex/sla-audit", json={"mode": "native_s2s"})
    assert ok_resp.status_code == 200
    assert ok_resp.json()["overall_status"] == "PASS"

    bad_resp = client.post("/api/v1/webrtc/jitter-sim", json={"jitter_ms": 500.0})
    assert bad_resp.status_code == 422
