"""Comprehensive unit and API tests for Aether Voice Duplex DSP engine."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.duplex_dsp import (
    BargeInRequest,
    EdgeEconomicsRequest,
    JitterSimRequest,
    LatencyWaterfallRequest,
    SemanticEndpointingRequest,
    SlaAuditRequest,
    compute_e_model_mos,
    compute_fec_recovery_ratio,
    evaluate_sla_gate,
    simulate_barge_in,
    simulate_edge_media_economics,
    simulate_latency_waterfall,
    simulate_semantic_endpointing,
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


# ---------------------------------------------------------------------------
# 7. Global Edge SFU / TURN Relay, SIP PSTN Bridge & Voice FinOps Tests (v2.0)
# ---------------------------------------------------------------------------


def test_edge_economics_us_east_direct_ice_baseline() -> None:
    res = simulate_edge_media_economics(
        EdgeEconomicsRequest(
            caller_region="us-east",
            sfu_region="us-east",
            ice_transport="direct_ice_udp",
            turn_fallback_pct=15.0,
            pstn_sip_enabled=False,
            concurrent_calls=1000,
            gpu_tier="h100_80gb",
            utilization_target_pct=72.0,
        )
    )
    assert res.optimal_sfu_region == "us-east"
    assert res.base_backbone_rtt_ms == pytest.approx(14.0, abs=0.01)
    assert res.turn_relay_overhead_ms == 0.0
    assert res.sip_transcode_penalty_ms == 0.0
    assert res.total_edge_rtt_ms == pytest.approx(14.0, abs=0.01)
    assert res.meets_150ms_edge_budget is True
    assert res.native_s2s.gpus_required == 39
    assert res.cascaded.gpus_required == 61
    assert res.native_s2s.total_cost_per_1k_min_usd < res.cascaded.total_cost_per_1k_min_usd
    assert res.savings_pct > 40.0


def test_edge_economics_turn_udp_vs_turn_tls_443_penalties() -> None:
    for region, expected_udp, expected_tls in [
        ("us-east", 28.0, 45.0),
        ("eu-frankfurt", 34.0, 51.0),
        ("tyo-edge", 42.0, 59.0),
        ("sg-asia", 48.0, 65.0),
    ]:
        udp = simulate_edge_media_economics(
            EdgeEconomicsRequest(caller_region=region, sfu_region=region, ice_transport="turn_udp")
        )
        tls = simulate_edge_media_economics(
            EdgeEconomicsRequest(caller_region=region, sfu_region=region, ice_transport="turn_tls_443")
        )
        assert udp.turn_relay_overhead_ms == pytest.approx(expected_udp, abs=0.01)
        assert tls.turn_relay_overhead_ms == pytest.approx(expected_tls, abs=0.01)
        assert 28.0 <= udp.turn_relay_overhead_ms <= 65.0
        assert 28.0 <= tls.turn_relay_overhead_ms <= 65.0
        assert tls.total_edge_rtt_ms > udp.total_edge_rtt_ms
        assert tls.effective_jitter_ms > udp.effective_jitter_ms


def test_edge_economics_cross_region_placement_flags_optimal_pop() -> None:
    res = simulate_edge_media_economics(
        EdgeEconomicsRequest(
            caller_region="sg-asia",
            sfu_region="us-east",
            ice_transport="direct_ice_udp",
        )
    )
    assert res.optimal_sfu_region == "sg-asia"
    assert res.base_backbone_rtt_ms == pytest.approx(214.0, abs=0.01)
    assert res.meets_150ms_edge_budget is False
    sg_row = next(r for r in res.region_matrix if r.region_id == "sg-asia")
    us_row = next(r for r in res.region_matrix if r.region_id == "us-east")
    assert sg_row.is_optimal_rtt is True
    assert us_row.is_active_sfu is True
    assert sg_row.total_edge_rtt_ms < us_row.total_edge_rtt_ms - 180.0


def test_edge_economics_pstn_sip_g711_transcoding_penalty_and_cost() -> None:
    webrtc = simulate_edge_media_economics(
        EdgeEconomicsRequest(caller_region="eu-frankfurt", sfu_region="eu-frankfurt", pstn_sip_enabled=False)
    )
    pstn = simulate_edge_media_economics(
        EdgeEconomicsRequest(
            caller_region="eu-frankfurt",
            sfu_region="eu-frankfurt",
            pstn_sip_enabled=True,
            sip_codec="g711_ulaw",
        )
    )
    assert pstn.sip_transcode_penalty_ms == pytest.approx(40.0, abs=0.01)
    assert pstn.total_edge_rtt_ms == pytest.approx(webrtc.total_edge_rtt_ms + 40.0, abs=0.01)
    assert pstn.effective_mos < webrtc.effective_mos - 0.10
    assert pstn.native_s2s.pstn_sip_cost_per_1k_min_usd == pytest.approx(8.50, abs=0.01)
    assert pstn.native_s2s.sfu_vcpus_required > webrtc.native_s2s.sfu_vcpus_required


def test_edge_economics_pstn_sip_g722_wideband_outperforms_g711_mos() -> None:
    g711 = simulate_edge_media_economics(
        EdgeEconomicsRequest(pstn_sip_enabled=True, sip_codec="g711_ulaw")
    )
    g722 = simulate_edge_media_economics(
        EdgeEconomicsRequest(pstn_sip_enabled=True, sip_codec="g722_wideband")
    )
    assert g722.sip_transcode_penalty_ms == pytest.approx(30.0, abs=0.01)
    assert g722.total_edge_rtt_ms < g711.total_edge_rtt_ms
    assert g722.effective_mos > g711.effective_mos
    assert g722.native_s2s.pstn_sip_cost_per_1k_min_usd == pytest.approx(9.50, abs=0.01)


def test_edge_economics_gpu_cluster_sizing_h100_vs_l40s() -> None:
    h100 = simulate_edge_media_economics(
        EdgeEconomicsRequest(concurrent_calls=1000, gpu_tier="h100_80gb", utilization_target_pct=72.0)
    )
    l40s = simulate_edge_media_economics(
        EdgeEconomicsRequest(concurrent_calls=1000, gpu_tier="l40s_48gb", utilization_target_pct=72.0)
    )
    # L40S handles fewer calls per GPU so requires ~2x GPUs, yet lower hourly price makes $/1k min competitive
    assert l40s.native_s2s.gpus_required > h100.native_s2s.gpus_required
    assert l40s.cascaded.gpus_required > h100.cascaded.gpus_required
    assert l40s.native_s2s.total_cost_per_1k_min_usd < l40s.cascaded.total_cost_per_1k_min_usd


def test_edge_economics_utilization_headroom_scales_gpu_count_and_cost() -> None:
    tight = simulate_edge_media_economics(EdgeEconomicsRequest(utilization_target_pct=85.0))
    conservative = simulate_edge_media_economics(EdgeEconomicsRequest(utilization_target_pct=50.0))
    assert conservative.native_s2s.gpus_required > tight.native_s2s.gpus_required
    assert conservative.native_s2s.gpu_cost_per_1k_min_usd > tight.native_s2s.gpu_cost_per_1k_min_usd


def test_edge_economics_turn_tls_increases_relay_egress_cost() -> None:
    direct_zero = simulate_edge_media_economics(
        EdgeEconomicsRequest(ice_transport="direct_ice_udp", turn_fallback_pct=0.0)
    )
    turn_tls = simulate_edge_media_economics(
        EdgeEconomicsRequest(ice_transport="turn_tls_443", turn_fallback_pct=0.0)
    )
    assert direct_zero.effective_turn_share_pct == 0.0
    assert turn_tls.effective_turn_share_pct == 100.0
    assert turn_tls.native_s2s.egress_turn_cost_per_1k_min_usd > direct_zero.native_s2s.egress_turn_cost_per_1k_min_usd


def test_edge_economics_all_four_regions_matrix_complete() -> None:
    res = simulate_edge_media_economics(EdgeEconomicsRequest(caller_region="tyo-edge", sfu_region="eu-frankfurt"))
    assert len(res.region_matrix) == 4
    region_ids = [r.region_id for r in res.region_matrix]
    assert region_ids == ["us-east", "eu-frankfurt", "sg-asia", "tyo-edge"]
    assert sum(1 for r in res.region_matrix if r.is_optimal_rtt) == 1
    assert sum(1 for r in res.region_matrix if r.is_active_sfu) == 1
    assert res.optimal_sfu_region == "tyo-edge"


def test_edge_economics_scales_concurrent_calls_monotonically() -> None:
    small = simulate_edge_media_economics(EdgeEconomicsRequest(concurrent_calls=100))
    mid = simulate_edge_media_economics(EdgeEconomicsRequest(concurrent_calls=1000))
    large = simulate_edge_media_economics(EdgeEconomicsRequest(concurrent_calls=5000))
    assert small.native_s2s.gpus_required < mid.native_s2s.gpus_required < large.native_s2s.gpus_required
    assert small.native_s2s.sfu_vcpus_required < mid.native_s2s.sfu_vcpus_required < large.native_s2s.sfu_vcpus_required
    assert small.native_s2s.monthly_runrate_usd < mid.native_s2s.monthly_runrate_usd < large.native_s2s.monthly_runrate_usd


def test_edge_economics_opus_fec_increases_gb_per_1k_min() -> None:
    fec_on = simulate_edge_media_economics(EdgeEconomicsRequest(opus_fec_enabled=True))
    fec_off = simulate_edge_media_economics(EdgeEconomicsRequest(opus_fec_enabled=False))
    assert fec_on.gb_per_1k_voice_min > fec_off.gb_per_1k_voice_min


def test_api_edge_economics_endpoint_success() -> None:
    resp = client.post(
        "/api/v1/duplex/edge-economics",
        json={
            "caller_region": "sg-asia",
            "sfu_region": "sg-asia",
            "ice_transport": "turn_tls_443",
            "pstn_sip_enabled": True,
            "sip_codec": "g711_ulaw",
            "concurrent_calls": 1000,
            "gpu_tier": "h100_80gb",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["optimal_sfu_region"] == "sg-asia"
    assert data["turn_relay_overhead_ms"] == pytest.approx(65.0, abs=0.01)
    assert data["sip_transcode_penalty_ms"] == pytest.approx(40.0, abs=0.01)
    assert data["total_edge_rtt_ms"] == pytest.approx(123.0, abs=0.01)
    assert data["meets_150ms_edge_budget"] is True
    assert len(data["region_matrix"]) == 4
    assert data["native_s2s"]["total_cost_per_1k_min_usd"] < data["cascaded"]["total_cost_per_1k_min_usd"]


def test_api_edge_economics_endpoint_validation_error() -> None:
    bad_region = client.post("/api/v1/duplex/edge-economics", json={"caller_region": "mars-1"})
    assert bad_region.status_code == 422
    bad_calls = client.post("/api/v1/duplex/edge-economics", json={"concurrent_calls": 50000})
    assert bad_calls.status_code == 422


def test_api_health_reports_v3_engine() -> None:
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["version"] == "3.0.0"
    assert "semantic-eoq-v3" in body["engine"]


# ---------------------------------------------------------------------------
# 8. Semantic Turn-Taking Endpointing: Prosodic EOQ vs Fixed-Silence VAD (v3.0)
# ---------------------------------------------------------------------------


def test_endpointing_english_hits_220ms_under_3_5pct_vs_fixed_vad_tradeoff() -> None:
    res = simulate_semantic_endpointing(
        SemanticEndpointingRequest(
            utterance_profile="english_conversational",
            fixed_vad_silence_ms=250.0,
            semantic_eoq_threshold=0.78,
            prosodic_pitch_weight=0.30,
            syntactic_completeness_prob=0.86,
            pitch_fall_confidence=0.84,
            filler_hesitation_rate_pct=18.0,
            background_noise_snr_db=22.0,
        )
    )
    assert res.fixed_vad.aggressive_250ms_cutoff_pct == pytest.approx(34.0, abs=0.2)
    assert res.fixed_vad.conservative_900ms_latency_ms == pytest.approx(1150.0, abs=0.1)
    assert res.semantic_eoq.turn_latency_ms == pytest.approx(220.0, abs=0.1)
    assert res.semantic_eoq.false_cutoff_pct < 3.5
    assert res.semantic_eoq.meets_target_pareto_zone is True
    assert res.pareto_dominates_fixed_250ms is True
    assert res.pareto_dominates_fixed_900ms is True
    assert res.cutoff_reduction_vs_250ms_pct > 30.0
    assert res.latency_saved_vs_900ms_ms > 900.0


def test_endpointing_fixed_vad_strict_latency_vs_cutoff_tradeoff() -> None:
    agg = simulate_semantic_endpointing(SemanticEndpointingRequest(fixed_vad_silence_ms=200.0))
    mid = simulate_semantic_endpointing(SemanticEndpointingRequest(fixed_vad_silence_ms=500.0))
    cons = simulate_semantic_endpointing(SemanticEndpointingRequest(fixed_vad_silence_ms=950.0))
    assert agg.fixed_vad.turn_latency_ms < mid.fixed_vad.turn_latency_ms < cons.fixed_vad.turn_latency_ms
    assert agg.fixed_vad.false_cutoff_pct > mid.fixed_vad.false_cutoff_pct > cons.fixed_vad.false_cutoff_pct


def test_endpointing_vietnamese_tonal_prosody_adjustment() -> None:
    en = simulate_semantic_endpointing(
        SemanticEndpointingRequest(utterance_profile="english_conversational", prosodic_pitch_weight=0.30)
    )
    vi_balanced = simulate_semantic_endpointing(
        SemanticEndpointingRequest(utterance_profile="vietnamese_tonal", prosodic_pitch_weight=0.20)
    )
    vi_pitch_heavy = simulate_semantic_endpointing(
        SemanticEndpointingRequest(utterance_profile="vietnamese_tonal", prosodic_pitch_weight=0.55)
    )
    # 6-tone Vietnamese lexical contour adds tonal pitch ambiguity vs English
    assert vi_balanced.semantic_eoq.effective_pitch_prob < en.semantic_eoq.effective_pitch_prob
    assert vi_pitch_heavy.semantic_eoq.false_cutoff_pct > vi_balanced.semantic_eoq.false_cutoff_pct
    assert vi_balanced.semantic_eoq.false_cutoff_pct < 3.5
    assert vi_balanced.semantic_eoq.meets_target_pareto_zone is True


def test_endpointing_mixed_code_switching_beats_fixed_vad_dramatically() -> None:
    res = simulate_semantic_endpointing(
        SemanticEndpointingRequest(
            utterance_profile="mixed_code_switching",
            fixed_vad_silence_ms=250.0,
            semantic_eoq_threshold=0.78,
        )
    )
    # Code-switching triggers heavier thinking pauses -> naive 250ms VAD exceeds 40% false cuts
    assert res.fixed_vad.aggressive_250ms_cutoff_pct > 42.0
    # Neural Semantic EOQ stays under 3.5% false cut-offs and under 250ms turn gap
    assert res.semantic_eoq.false_cutoff_pct < 3.5
    assert res.semantic_eoq.turn_latency_ms < 250.0
    assert res.semantic_eoq.meets_target_pareto_zone is True
    assert res.pareto_dominates_fixed_250ms is True


def test_endpointing_hesitant_technical_profile_preserves_pareto_dominance() -> None:
    res = simulate_semantic_endpointing(
        SemanticEndpointingRequest(
            utterance_profile="hesitant_technical",
            fixed_vad_silence_ms=250.0,
            semantic_eoq_threshold=0.80,
        )
    )
    assert res.fixed_vad.aggressive_250ms_cutoff_pct > 48.0
    assert res.semantic_eoq.false_cutoff_pct < 3.5
    assert res.pareto_dominates_fixed_250ms is True


def test_endpointing_low_syntactic_completeness_triggers_holdback_delay() -> None:
    complete = simulate_semantic_endpointing(
        SemanticEndpointingRequest(syntactic_completeness_prob=0.92, pitch_fall_confidence=0.90)
    )
    incomplete = simulate_semantic_endpointing(
        SemanticEndpointingRequest(syntactic_completeness_prob=0.35, pitch_fall_confidence=0.40)
    )
    assert incomplete.semantic_eoq.fused_eoq_prob < complete.semantic_eoq.fused_eoq_prob
    assert incomplete.semantic_eoq.turn_latency_ms > complete.semantic_eoq.turn_latency_ms + 80.0


def test_endpointing_higher_semantic_threshold_lowers_cutoffs_and_raises_latency() -> None:
    fast = simulate_semantic_endpointing(SemanticEndpointingRequest(semantic_eoq_threshold=0.55))
    strict = simulate_semantic_endpointing(SemanticEndpointingRequest(semantic_eoq_threshold=0.92))
    assert strict.semantic_eoq.false_cutoff_pct < fast.semantic_eoq.false_cutoff_pct
    assert strict.semantic_eoq.turn_latency_ms > fast.semantic_eoq.turn_latency_ms


def test_endpointing_higher_filler_hesitation_rate_worsens_fixed_vad() -> None:
    fluent = simulate_semantic_endpointing(SemanticEndpointingRequest(filler_hesitation_rate_pct=4.0))
    hesitant = simulate_semantic_endpointing(SemanticEndpointingRequest(filler_hesitation_rate_pct=42.0))
    assert hesitant.fixed_vad.aggressive_250ms_cutoff_pct > fluent.fixed_vad.aggressive_250ms_cutoff_pct
    assert hesitant.cutoff_reduction_vs_250ms_pct > fluent.cutoff_reduction_vs_250ms_pct


def test_endpointing_low_background_snr_degrades_latency_and_accuracy() -> None:
    studio = simulate_semantic_endpointing(SemanticEndpointingRequest(background_noise_snr_db=32.0))
    noisy = simulate_semantic_endpointing(SemanticEndpointingRequest(background_noise_snr_db=8.0))
    assert noisy.fixed_vad.false_cutoff_pct > studio.fixed_vad.false_cutoff_pct
    assert noisy.semantic_eoq.turn_latency_ms > studio.semantic_eoq.turn_latency_ms
    assert noisy.semantic_eoq.false_cutoff_pct > studio.semantic_eoq.false_cutoff_pct


def test_endpointing_pareto_curves_are_ordered_and_complete() -> None:
    res = simulate_semantic_endpointing(SemanticEndpointingRequest())
    assert len(res.fixed_vad_curve) == 9
    assert len(res.semantic_eoq_curve) == 7
    # Fixed curve latencies strictly increase while false cut-offs strictly decrease
    for a, b in zip(res.fixed_vad_curve, res.fixed_vad_curve[1:]):
        assert b.turn_latency_ms > a.turn_latency_ms
        assert b.false_cutoff_pct < a.false_cutoff_pct
    # Semantic curve latencies strictly increase while false cut-offs strictly decrease
    for a, b in zip(res.semantic_eoq_curve, res.semantic_eoq_curve[1:]):
        assert b.turn_latency_ms > a.turn_latency_ms
        assert b.false_cutoff_pct < a.false_cutoff_pct


def test_endpointing_zero_prosodic_weight_relies_purely_on_syntax() -> None:
    res = simulate_semantic_endpointing(
        SemanticEndpointingRequest(
            utterance_profile="english_conversational",
            prosodic_pitch_weight=0.0,
            syntactic_completeness_prob=0.91,
            pitch_fall_confidence=0.25,
        )
    )
    assert res.semantic_eoq.fused_eoq_prob == pytest.approx(0.91, abs=0.002)


def test_api_endpointing_endpoint_english_and_mixed_code_switching() -> None:
    resp = client.post(
        "/api/v1/duplex/endpointing",
        json={
            "utterance_profile": "mixed_code_switching",
            "fixed_vad_silence_ms": 250.0,
            "semantic_eoq_threshold": 0.78,
            "prosodic_pitch_weight": 0.25,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["utterance_profile"] == "mixed_code_switching"
    assert data["semantic_eoq"]["false_cutoff_pct"] < 3.5
    assert data["pareto_dominates_fixed_250ms"] is True
    assert len(data["fixed_vad_curve"]) == 9
    assert len(data["semantic_eoq_curve"]) == 7


def test_api_endpointing_validation_rejects_invalid_profile_and_bounds() -> None:
    bad_prof = client.post("/api/v1/duplex/endpointing", json={"utterance_profile": "klingon"})
    assert bad_prof.status_code == 422
    bad_thresh = client.post("/api/v1/duplex/endpointing", json={"semantic_eoq_threshold": 1.5})
    assert bad_thresh.status_code == 422
    bad_vad = client.post("/api/v1/duplex/endpointing", json={"fixed_vad_silence_ms": 50.0})
    assert bad_vad.status_code == 422


def test_api_endpointing_default_body_returns_220ms_target() -> None:
    resp = client.post("/api/v1/duplex/endpointing", json={})
    assert resp.status_code == 200
    body = resp.json()
    assert body["semantic_eoq"]["turn_latency_ms"] == pytest.approx(220.0, abs=0.1)
    assert body["fixed_vad"]["aggressive_250ms_cutoff_pct"] == pytest.approx(34.0, abs=0.2)
    assert body["fixed_vad"]["conservative_900ms_latency_ms"] == pytest.approx(1150.0, abs=0.1)
