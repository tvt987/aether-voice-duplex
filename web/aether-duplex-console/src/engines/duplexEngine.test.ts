import { describe, expect, it } from "vitest";
import indexHtmlRaw from "../../index.html?raw";
import { TRANSLATIONS } from "../i18n/translations";
import {
  buildEndpointingPolicyJson,
  buildLiveKitAgentJsonConfig,
  buildLiveKitSipTrunkYaml,
  buildVoiceOpsScorecardJson,
  buildWebRtcSdpFragment,
  computeEModelMos,
  computeFecRecoveryRatio,
  EDGE_REGIONS,
  evaluateSlaGate,
  simulateBargeIn,
  simulateEdgeMediaEconomics,
  simulateLatencyWaterfall,
  simulateSemanticEndpointing,
  simulateWebRtcJitter,
  UTTERANCE_PROFILES,
} from "./duplexEngine";

describe("Aether Voice Duplex TypeScript DSP Twin", () => {
  it("matches Python golden parity for Native S2S vs Cascaded waterfall", () => {
    const res = simulateLatencyWaterfall({
      mode: "native_s2s",
      jitter_ms: 20,
      network_rtt_ms: 30,
      packet_loss_pct: 0.5,
      opus_fec_enabled: true,
      model_load_factor: 1.0,
    });
    expect(res.active.p50_e2e_ms).toBe(255);
    expect(res.active.p95_e2e_ms).toBeCloseTo(332.51, 2);
    expect(res.active.p99_e2e_ms).toBeCloseTo(375.4, 1);
    expect(res.active.mos_score).toBeCloseTo(4.26, 2);
    expect(res.comparison.p50_e2e_ms).toBe(980);
    expect(res.comparison.mos_score).toBeCloseTo(3.2, 2);
  });

  it("computes 725ms P50 delta and ~3.84x speedup ratio over cascaded pipeline", () => {
    const res = simulateLatencyWaterfall({ mode: "cascaded" });
    expect(res.p50_delta_ms).toBeCloseTo(725, 2);
    expect(res.speedup_ratio).toBeCloseTo(3.84, 2);
    expect(res.p95_delta_ms).toBeGreaterThan(800);
    expect(res.mos_delta).toBeGreaterThan(0.8);
  });

  it("produces contiguous latency stage timestamps summing to P50", () => {
    const res = simulateLatencyWaterfall({ mode: "cascaded" });
    let cursor = 0;
    for (const stage of res.active.stages) {
      expect(stage.start_ms).toBeCloseTo(cursor, 2);
      expect(stage.end_ms).toBeCloseTo(stage.start_ms + stage.duration_ms, 2);
      cursor = stage.end_ms;
    }
    expect(cursor).toBeCloseTo(res.active.p50_e2e_ms, 2);
  });

  it("maintains strict monotonic P50 < P95 < P99 latency quantiles", () => {
    for (const mode of ["native_s2s", "cascaded"] as const) {
      const res = simulateLatencyWaterfall({
        mode,
        jitter_ms: 35,
        packet_loss_pct: 3.0,
      });
      expect(res.active.p50_e2e_ms).toBeLessThan(res.active.p95_e2e_ms);
      expect(res.active.p95_e2e_ms).toBeLessThan(res.active.p99_e2e_ms);
    }
  });

  it("scales model compute stages with model_load_factor", () => {
    const low = simulateLatencyWaterfall({ mode: "native_s2s", model_load_factor: 0.8 });
    const high = simulateLatencyWaterfall({ mode: "native_s2s", model_load_factor: 1.8 });
    expect(high.active.p50_e2e_ms).toBeGreaterThan(low.active.p50_e2e_ms + 150);
  });

  it("scores clean studio wideband audio in 4.15 - 4.50 ITU-T G.107 MOS range", () => {
    const em = computeEModelMos(80, 0, 10, true);
    expect(em.r_factor).toBeGreaterThanOrEqual(85);
    expect(em.mos_score).toBeGreaterThanOrEqual(4.15);
    expect(em.mos_score).toBeLessThanOrEqual(4.5);
    expect(em.jitter_impairment_ij).toBe(0);
  });

  it("applies ITU-T G.107 delay knee impairment above 177.3ms", () => {
    const below = computeEModelMos(150, 0, 10, true);
    const above = computeEModelMos(350, 0, 10, true);
    expect(above.delay_impairment_id).toBeGreaterThan(below.delay_impairment_id + 20);
    expect(above.mos_score).toBeLessThan(below.mos_score - 0.5);
  });

  it("degrades E-Model MOS monotonically under rising packet loss", () => {
    const losses = [0, 1, 3, 7, 14];
    const scores = losses.map((l) => computeEModelMos(90, l, 15, false).mos_score);
    for (let i = 1; i < scores.length; i++) {
      expect(scores[i]).toBeLessThan(scores[i - 1]);
    }
    expect(scores[scores.length - 1]).toBeGreaterThanOrEqual(1.0);
  });

  it("degrades E-Model MOS under high arrival jitter", () => {
    const clean = computeEModelMos(90, 0.5, 10, true);
    const jittery = computeEModelMos(90, 0.5, 110, true);
    expect(jittery.jitter_impairment_ij).toBeGreaterThan(clean.jitter_impairment_ij);
    expect(jittery.mos_score).toBeLessThan(clean.mos_score);
  });

  it("matches Python golden parity for 50ms Silero VAD barge-in & 80ms fade-out", () => {
    const res = simulateBargeIn({
      pipeline_mode: "native_s2s",
      vad_window_ms: 50,
      fade_out_ramp_ms: 80,
      aec_erle_db: 26,
    });
    expect(res.barge_in_detected).toBe(true);
    expect(res.effective_cut_ms).toBe(92);
    expect(res.talk_over_collision_ms).toBe(144);
    expect(res.residual_echo_dbfs).toBe(-46);
    expect(res.echo_false_trigger_pct).toBe(0);
    expect(res.aec_guard_healthy).toBe(true);
    expect(res.fade_curve[8].gain_linear).toBeCloseTo(0.1, 2);
  });

  it("penalizes cascaded pipeline with 68ms buffer flush vs 14ms Native S2S", () => {
    const native = simulateBargeIn({ pipeline_mode: "native_s2s" });
    const cascaded = simulateBargeIn({ pipeline_mode: "cascaded" });
    expect(native.buffer_flush_ms).toBe(14);
    expect(cascaded.buffer_flush_ms).toBe(68);
    expect(cascaded.effective_cut_ms).toBeGreaterThan(native.effective_cut_ms + 50);
  });

  it("triggers high self-interruption rate when AEC ERLE drops below floor", () => {
    const healthy = simulateBargeIn({ aec_erle_db: 26 });
    const degraded = simulateBargeIn({ aec_erle_db: 8 });
    expect(healthy.required_erle_db).toBe(18);
    expect(healthy.echo_false_trigger_pct).toBe(0);
    expect(degraded.echo_margin_db).toBeLessThan(0);
    expect(degraded.echo_false_trigger_pct).toBeGreaterThan(80);
    expect(degraded.aec_guard_healthy).toBe(false);
  });

  it("ignores quiet microphone energy below VAD threshold", () => {
    const res = simulateBargeIn({ speech_energy_dbfs: -42, vad_threshold_dbfs: -34 });
    expect(res.barge_in_detected).toBe(false);
  });

  it("generates monotonic 17-point exponential fade-out envelope ending at 0.0", () => {
    const res = simulateBargeIn({ fade_out_ramp_ms: 80 });
    expect(res.fade_curve).toHaveLength(17);
    expect(res.fade_curve[0].gain_linear).toBe(1);
    expect(res.fade_curve[16].gain_linear).toBe(0);
    expect(res.fade_curve[16].gain_db).toBe(-60);
    for (let i = 1; i < res.fade_curve.length; i++) {
      expect(res.fade_curve[i].gain_linear).toBeLessThan(res.fade_curve[i - 1].gain_linear);
    }
  });

  it("matches Python golden parity for WebRTC NetEQ & 40-frame Lehmer LCG trace", () => {
    const res = simulateWebRtcJitter({
      jitter_ms: 35,
      packet_loss_pct: 6,
      burst_ratio: 1.5,
      opus_fec_enabled: true,
    });
    expect(res.target_buffer_ms).toBe(99.25);
    expect(res.fec_recovered_pct).toBeCloseTo(3.459, 3);
    expect(res.plc_concealed_pct).toBeCloseTo(2.541, 3);
    expect(res.mos_score).toBeCloseTo(3.92, 2);
    expect(res.mos_gain_from_fec).toBeCloseTo(0.89, 2);
    expect(res.timeline).toHaveLength(40);
    // Exact bit-for-bit Lehmer LCG parity with Python backend
    expect(res.timeline[0]).toMatchObject({
      seq: 1000,
      arrival_jitter_ms: 39.69,
      buffer_depth_ms: 81.52,
      status: "DELIVERED",
    });
    expect(res.timeline[1]).toMatchObject({
      seq: 1001,
      arrival_jitter_ms: 50.16,
      buffer_depth_ms: 79.59,
      status: "DELIVERED",
    });
    expect(res.timeline[4]).toMatchObject({
      seq: 1004,
      arrival_jitter_ms: 29.31,
      buffer_depth_ms: 75.32,
      status: "DELIVERED",
    });
  });

  it("scales NetEQ target jitter buffer depth with network jitter", () => {
    const low = simulateWebRtcJitter({ jitter_ms: 5 });
    const mid = simulateWebRtcJitter({ jitter_ms: 45 });
    const high = simulateWebRtcJitter({ jitter_ms: 120 });
    expect(low.target_buffer_ms).toBeLessThan(mid.target_buffer_ms);
    expect(mid.target_buffer_ms).toBeLessThan(high.target_buffer_ms);
    expect(high.late_discard_pct).toBeGreaterThan(low.late_discard_pct);
  });

  it("lifts effective packet delivery and MOS when Opus In-Band FEC is enabled", () => {
    const on = simulateWebRtcJitter({ jitter_ms: 25, packet_loss_pct: 8, burst_ratio: 1.2, opus_fec_enabled: true });
    const off = simulateWebRtcJitter({ jitter_ms: 25, packet_loss_pct: 8, burst_ratio: 1.2, opus_fec_enabled: false });
    expect(on.fec_recovered_pct).toBeGreaterThan(4.0);
    expect(off.fec_recovered_pct).toBe(0);
    expect(on.plc_concealed_pct).toBeLessThan(off.plc_concealed_pct);
    expect(on.mos_score).toBeGreaterThan(off.mos_score);
    expect(on.fec_bandwidth_overhead_kbps).toBe(7.2);
    expect(off.fec_bandwidth_overhead_kbps).toBe(0);
  });

  it("reduces Opus FEC recovery efficiency under Gilbert-Elliott bursty loss", () => {
    const randomRatio = computeFecRecoveryRatio(6, 1.0, true);
    const burstRatio = computeFecRecoveryRatio(6, 3.5, true);
    expect(randomRatio).toBeGreaterThan(0.8);
    expect(burstRatio).toBeLessThan(0.35);
    expect(computeFecRecoveryRatio(6, 1.0, false)).toBe(0);
  });

  it("matches Python golden parity for Production Telemetry SLA Audit PASS", () => {
    const res = evaluateSlaGate({});
    expect(res.overall_status).toBe("PASS");
    expect(res.passed_gates).toBe(4);
    expect(res.total_gates).toBe(4);
    expect(res.score_pct).toBeCloseTo(96.26, 2);
  });

  it("flags FAIL across all four gates for cascaded pipeline with degraded AEC and high loss", () => {
    const res = evaluateSlaGate({
      mode: "cascaded",
      jitter_ms: 40,
      packet_loss_pct: 6,
      opus_fec_enabled: false,
      aec_erle_db: 10,
    });
    expect(res.overall_status).toBe("FAIL");
    expect(res.passed_gates).toBe(0);
  });

  it("classifies DEGRADED when 3 of 4 gates pass with healthy MOS and zero echo bleed", () => {
    const res = evaluateSlaGate({
      mode: "native_s2s",
      jitter_ms: 18,
      network_rtt_ms: 28,
      packet_loss_pct: 0.5,
      vad_window_ms: 95,
      aec_erle_db: 28,
    });
    expect(res.passed_gates).toBe(3);
    expect(res.overall_status).toBe("DEGRADED");
  });

  it("synthesizes valid WebRTC SDP fmtp opus fragment", () => {
    const audit = evaluateSlaGate({ packet_loss_pct: 4, opus_fec_enabled: true });
    const sdp = buildWebRtcSdpFragment(audit.recommended_config);
    expect(sdp).toContain("a=rtpmap:111 opus/48000/2");
    expect(sdp).toContain("useinbandfec=1");
    expect(sdp).toContain("a=x-neteq-min-delay-ms:");
  });

  it("synthesizes valid LiveKit Agent JSON config matching audit state", () => {
    const audit = evaluateSlaGate({ mode: "native_s2s", vad_window_ms: 50, fade_out_ramp_ms: 80 });
    const jsonStr = buildLiveKitAgentJsonConfig(audit);
    const parsed = JSON.parse(jsonStr) as {
      schema: string;
      sla_status: string;
      barge_in_guard: { vad_window_ms: number; fade_out_ramp_ms: number };
    };
    expect(parsed.schema).toBe("aether.voice.duplex.v1");
    expect(parsed.sla_status).toBe("PASS");
    expect(parsed.barge_in_guard.vad_window_ms).toBe(50);
    expect(parsed.barge_in_guard.fade_out_ramp_ms).toBe(80);
  });

  it("clamps extreme out-of-range inputs safely without NaN", () => {
    const wf = simulateLatencyWaterfall({ jitter_ms: 999, network_rtt_ms: -50, model_load_factor: 10 });
    const jit = simulateWebRtcJitter({ jitter_ms: 999, packet_loss_pct: 99, burst_ratio: 0.1 });
    expect(Number.isFinite(wf.active.mos_score)).toBe(true);
    expect(wf.active.mos_score).toBeGreaterThanOrEqual(1);
    expect(wf.active.mos_score).toBeLessThanOrEqual(4.5);
    expect(Number.isFinite(jit.target_buffer_ms)).toBe(true);
    expect(jit.target_buffer_ms).toBeLessThanOrEqual(320);
  });

  // -------------------------------------------------------------------------
  // v2.0 Global Edge SFU / TURN Relay, SIP PSTN & Voice FinOps Twin Parity
  // -------------------------------------------------------------------------

  it("matches Python golden parity for US-East Direct ICE 1,000-call H100 FinOps baseline", () => {
    const res = simulateEdgeMediaEconomics({});
    expect(res.optimal_sfu_region).toBe("us-east");
    expect(res.total_edge_rtt_ms).toBe(14);
    expect(res.effective_mos).toBeCloseTo(4.25, 2);
    expect(res.gb_per_1k_voice_min).toBeCloseTo(0.637, 3);
    expect(res.native_s2s.gpus_required).toBe(39);
    expect(res.native_s2s.sfu_vcpus_required).toBe(35);
    expect(res.native_s2s.sfu_nodes_32c).toBe(2);
    expect(res.native_s2s.total_cost_per_1k_min_usd).toBeCloseTo(2.6, 2);
    expect(res.native_s2s.monthly_runrate_usd).toBeCloseTo(39828.18, 2);
    expect(res.cascaded.gpus_required).toBe(61);
    expect(res.cascaded.total_cost_per_1k_min_usd).toBeCloseTo(4.98, 2);
    expect(res.savings_per_1k_min_usd).toBeCloseTo(2.38, 2);
    expect(res.savings_pct).toBeCloseTo(47.79, 2);
  });

  it("matches Python golden parity for SG-Asia TURN-TLS 443 + SIP PSTN G.711 bridge", () => {
    const res = simulateEdgeMediaEconomics({
      caller_region: "sg-asia",
      sfu_region: "sg-asia",
      ice_transport: "turn_tls_443",
      pstn_sip_enabled: true,
      sip_codec: "g711_ulaw",
      concurrent_calls: 1000,
      gpu_tier: "h100_80gb",
    });
    expect(res.turn_relay_overhead_ms).toBe(65);
    expect(res.sip_transcode_penalty_ms).toBe(40);
    expect(res.total_edge_rtt_ms).toBe(123);
    expect(res.effective_mos).toBeCloseTo(3.98, 2);
    expect(res.native_s2s.sfu_vcpus_required).toBe(84);
    expect(res.native_s2s.total_cost_per_1k_min_usd).toBeCloseTo(11.56, 2);
    expect(res.cascaded.total_cost_per_1k_min_usd).toBeCloseTo(14.11, 2);
    expect(res.savings_pct).toBeCloseTo(18.07, 2);
  });

  it("applies +28..65ms TURN relay overhead across all 4 global Edge PoPs", () => {
    for (const region of EDGE_REGIONS) {
      const udp = simulateEdgeMediaEconomics({
        caller_region: region,
        sfu_region: region,
        ice_transport: "turn_udp",
      });
      const tls = simulateEdgeMediaEconomics({
        caller_region: region,
        sfu_region: region,
        ice_transport: "turn_tls_443",
      });
      expect(udp.turn_relay_overhead_ms).toBeGreaterThanOrEqual(28);
      expect(udp.turn_relay_overhead_ms).toBeLessThanOrEqual(48);
      expect(tls.turn_relay_overhead_ms).toBeGreaterThanOrEqual(45);
      expect(tls.turn_relay_overhead_ms).toBeLessThanOrEqual(65);
      expect(tls.total_edge_rtt_ms).toBeGreaterThan(udp.total_edge_rtt_ms);
    }
  });

  it("identifies optimal lowest-RTT Edge PoP and flags cross-region budget breach", () => {
    const res = simulateEdgeMediaEconomics({
      caller_region: "sg-asia",
      sfu_region: "us-east",
      ice_transport: "direct_ice_udp",
    });
    expect(res.optimal_sfu_region).toBe("sg-asia");
    expect(res.base_backbone_rtt_ms).toBe(214);
    expect(res.meets_150ms_edge_budget).toBe(false);
    expect(res.region_matrix).toHaveLength(4);
    const optimalRow = res.region_matrix.find((r) => r.is_optimal_rtt);
    expect(optimalRow?.region_id).toBe("sg-asia");
    expect(optimalRow?.meets_150ms_edge_budget).toBe(true);
  });

  it("adds +40ms G.711 transcoding latency, $8.50/1k min trunk cost, and MOS cap when PSTN SIP is enabled", () => {
    const pureWebRtc = simulateEdgeMediaEconomics({
      caller_region: "eu-frankfurt",
      sfu_region: "eu-frankfurt",
      pstn_sip_enabled: false,
    });
    const pstnG711 = simulateEdgeMediaEconomics({
      caller_region: "eu-frankfurt",
      sfu_region: "eu-frankfurt",
      pstn_sip_enabled: true,
      sip_codec: "g711_ulaw",
    });
    expect(pstnG711.sip_transcode_penalty_ms).toBe(40);
    expect(pstnG711.total_edge_rtt_ms).toBe(pureWebRtc.total_edge_rtt_ms + 40);
    expect(pstnG711.native_s2s.pstn_sip_cost_per_1k_min_usd).toBe(8.5);
    expect(pstnG711.native_s2s.sfu_vcpus_required).toBeGreaterThan(
      pureWebRtc.native_s2s.sfu_vcpus_required
    );
    expect(pstnG711.effective_mos).toBeLessThan(pureWebRtc.effective_mos - 0.1);
  });

  it("gives G.722 wideband PSTN lower transcode penalty and higher MOS than G.711 PCMU", () => {
    const g711 = simulateEdgeMediaEconomics({ pstn_sip_enabled: true, sip_codec: "g711_ulaw" });
    const g722 = simulateEdgeMediaEconomics({ pstn_sip_enabled: true, sip_codec: "g722_wideband" });
    expect(g722.sip_transcode_penalty_ms).toBe(30);
    expect(g722.total_edge_rtt_ms).toBeLessThan(g711.total_edge_rtt_ms);
    expect(g722.effective_mos).toBeGreaterThan(g711.effective_mos);
    expect(g722.native_s2s.pstn_sip_cost_per_1k_min_usd).toBe(9.5);
  });

  it("keeps Native S2S $/1k voice min below Cascaded across both H100 and L40S GPU tiers", () => {
    for (const tier of ["h100_80gb", "l40s_48gb"] as const) {
      const res = simulateEdgeMediaEconomics({ concurrent_calls: 1000, gpu_tier: tier });
      expect(res.native_s2s.gpus_required).toBeLessThan(res.cascaded.gpus_required);
      expect(res.native_s2s.total_cost_per_1k_min_usd).toBeLessThan(
        res.cascaded.total_cost_per_1k_min_usd
      );
      expect(res.savings_pct).toBeGreaterThan(35);
    }
  });

  it("scales GPU cluster size, SFU nodes, and monthly runrate monotonically with concurrent calls", () => {
    const c200 = simulateEdgeMediaEconomics({ concurrent_calls: 200 });
    const c1000 = simulateEdgeMediaEconomics({ concurrent_calls: 1000 });
    const c4000 = simulateEdgeMediaEconomics({ concurrent_calls: 4000 });
    expect(c200.native_s2s.gpus_required).toBeLessThan(c1000.native_s2s.gpus_required);
    expect(c1000.native_s2s.gpus_required).toBeLessThan(c4000.native_s2s.gpus_required);
    expect(c200.native_s2s.monthly_runrate_usd).toBeLessThan(c1000.native_s2s.monthly_runrate_usd);
    expect(c1000.native_s2s.monthly_runrate_usd).toBeLessThan(c4000.native_s2s.monthly_runrate_usd);
  });

  it("requires more GPUs and higher unit cost when utilization headroom target is lowered", () => {
    const highUtil = simulateEdgeMediaEconomics({ utilization_target_pct: 85 });
    const lowUtil = simulateEdgeMediaEconomics({ utilization_target_pct: 50 });
    expect(lowUtil.native_s2s.gpus_required).toBeGreaterThan(highUtil.native_s2s.gpus_required);
    expect(lowUtil.native_s2s.gpu_cost_per_1k_min_usd).toBeGreaterThan(
      highUtil.native_s2s.gpu_cost_per_1k_min_usd
    );
  });

  it("forces 100% TURN share and raises egress cost under TURN-TLS 443", () => {
    const directZero = simulateEdgeMediaEconomics({
      ice_transport: "direct_ice_udp",
      turn_fallback_pct: 0,
    });
    const turnTls = simulateEdgeMediaEconomics({
      ice_transport: "turn_tls_443",
      turn_fallback_pct: 0,
    });
    expect(directZero.effective_turn_share_pct).toBe(0);
    expect(turnTls.effective_turn_share_pct).toBe(100);
    expect(turnTls.native_s2s.egress_turn_cost_per_1k_min_usd).toBeGreaterThan(
      directZero.native_s2s.egress_turn_cost_per_1k_min_usd
    );
  });

  it("synthesizes valid LiveKit Edge SFU & SIP Trunk YAML deployment manifest", () => {
    const audit = evaluateSlaGate({ mode: "native_s2s" });
    const edge = simulateEdgeMediaEconomics({
      caller_region: "tyo-edge",
      sfu_region: "tyo-edge",
      ice_transport: "turn_tls_443",
      pstn_sip_enabled: true,
      sip_codec: "g711_ulaw",
    });
    const yaml = buildLiveKitSipTrunkYaml(edge, audit);
    expect(yaml).toContain("apiVersion: aether.voice/v2");
    expect(yaml).toContain("region: tyo-edge");
    expect(yaml).toContain("iceTransportPolicy: force-turn-tls-443");
    expect(yaml).toContain("inboundCodec: PCMU/8000");
    expect(yaml).toContain("targetWebRtcCodec: opus/48000/2");
  });

  it("synthesizes valid Voice Ops & FinOps JSON scorecard with schema v2", () => {
    const audit = evaluateSlaGate({ mode: "native_s2s" });
    const edge = simulateEdgeMediaEconomics({ concurrent_calls: 1000, sfu_region: "sg-asia" });
    const jsonStr = buildVoiceOpsScorecardJson(edge, audit);
    const parsed = JSON.parse(jsonStr) as {
      schema: string;
      edge_routing: { active_sfu_region: string };
      finops_unit_economics: { concurrent_calls: number; savings_pct: number };
      global_region_matrix: unknown[];
    };
    expect(parsed.schema).toBe("aether.voice.ops.v2");
    expect(parsed.edge_routing.active_sfu_region).toBe("sg-asia");
    expect(parsed.finops_unit_economics.concurrent_calls).toBe(1000);
    expect(parsed.finops_unit_economics.savings_pct).toBeGreaterThan(30);
    expect(parsed.global_region_matrix).toHaveLength(4);
  });

  it("clamps extreme out-of-range Edge Economics inputs safely without NaN", () => {
    const res = simulateEdgeMediaEconomics({
      concurrent_calls: 999999,
      utilization_target_pct: 5,
      turn_fallback_pct: -20,
      jitter_ms: 500,
      packet_loss_pct: 90,
    });
    expect(res.concurrent_calls).toBe(10000);
    expect(res.utilization_target_pct).toBe(45);
    expect(res.effective_turn_share_pct).toBe(0);
    expect(Number.isFinite(res.native_s2s.total_cost_per_1k_min_usd)).toBe(true);
    expect(Number.isFinite(res.effective_mos)).toBe(true);
  });

  it("maintains 100% EN/VI bilingual dictionary parity with zero empty strings and zero emojis", () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const viKeys = Object.keys(TRANSLATIONS.vi).sort();
    expect(viKeys).toEqual(enKeys);
    const emojiPattern = /\p{Extended_Pictographic}/u;
    for (const key of enKeys as Array<keyof typeof TRANSLATIONS.en>) {
      expect(TRANSLATIONS.en[key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.vi[key].trim().length).toBeGreaterThan(0);
      expect(emojiPattern.test(TRANSLATIONS.en[key])).toBe(false);
      expect(emojiPattern.test(TRANSLATIONS.vi[key])).toBe(false);
    }
  });

  // -------------------------------------------------------------------------
  // v3.0 Semantic Turn-Taking Endpointing (Prosodic EOQ vs Fixed-Silence VAD)
  // -------------------------------------------------------------------------

  it("matches Python golden parity for English conversational 220ms semantic EOQ vs 34% / 1150ms fixed VAD", () => {
    const res = simulateSemanticEndpointing({});
    expect(res.fixed_vad.aggressive_250ms_cutoff_pct).toBeCloseTo(34.0, 2);
    expect(res.fixed_vad.conservative_900ms_latency_ms).toBeCloseTo(1150.0, 1);
    expect(res.fixed_vad.conservative_900ms_cutoff_pct).toBeCloseTo(1.69, 2);
    expect(res.semantic_eoq.turn_latency_ms).toBeCloseTo(220.0, 1);
    expect(res.semantic_eoq.false_cutoff_pct).toBeCloseTo(2.12, 2);
    expect(res.semantic_eoq.fused_eoq_prob).toBeCloseTo(0.854, 3);
    expect(res.cutoff_reduction_vs_250ms_pct).toBeCloseTo(31.88, 2);
    expect(res.latency_saved_vs_900ms_ms).toBeCloseTo(930.0, 1);
    expect(res.semantic_eoq.meets_target_pareto_zone).toBe(true);
    expect(res.pareto_dominates_fixed_250ms).toBe(true);
    expect(res.pareto_dominates_fixed_900ms).toBe(true);
  });

  it("matches Python golden parity for Mixed EN/VI Technical Code-Switching endpointing", () => {
    const res = simulateSemanticEndpointing({
      utterance_profile: "mixed_code_switching",
      fixed_vad_silence_ms: 250,
      semantic_eoq_threshold: 0.78,
      prosodic_pitch_weight: 0.25,
    });
    expect(res.fixed_vad.aggressive_250ms_cutoff_pct).toBeCloseTo(46.43, 2);
    expect(res.semantic_eoq.effective_pitch_prob).toBeCloseTo(0.795, 3);
    expect(res.semantic_eoq.effective_syntax_prob).toBeCloseTo(0.82, 3);
    expect(res.semantic_eoq.fused_eoq_prob).toBeCloseTo(0.814, 3);
    expect(res.semantic_eoq.turn_latency_ms).toBeCloseTo(230.0, 1);
    expect(res.semantic_eoq.false_cutoff_pct).toBeCloseTo(2.85, 2);
    expect(res.cutoff_reduction_vs_250ms_pct).toBeCloseTo(43.58, 2);
    expect(res.semantic_eoq.meets_target_pareto_zone).toBe(true);
  });

  it("matches Python golden parity for Vietnamese 6-tone lexical prosody adjustment", () => {
    const res = simulateSemanticEndpointing({
      utterance_profile: "vietnamese_tonal",
      fixed_vad_silence_ms: 900,
    });
    expect(res.fixed_vad.aggressive_250ms_cutoff_pct).toBeCloseTo(38.73, 2);
    expect(res.fixed_vad.turn_latency_ms).toBeCloseTo(1150.0, 1);
    expect(res.semantic_eoq.effective_pitch_prob).toBeCloseTo(0.768, 3);
    expect(res.semantic_eoq.turn_latency_ms).toBeCloseTo(224.0, 1);
    expect(res.semantic_eoq.false_cutoff_pct).toBeCloseTo(2.54, 2);
    expect(res.semantic_eoq.meets_target_pareto_zone).toBe(true);
  });

  it("enforces strict latency-vs-cutoff tradeoff across naive Fixed-Silence VAD timeouts", () => {
    const fast = simulateSemanticEndpointing({ fixed_vad_silence_ms: 200 });
    const mid = simulateSemanticEndpointing({ fixed_vad_silence_ms: 500 });
    const slow = simulateSemanticEndpointing({ fixed_vad_silence_ms: 950 });
    expect(fast.fixed_vad.turn_latency_ms).toBeLessThan(mid.fixed_vad.turn_latency_ms);
    expect(mid.fixed_vad.turn_latency_ms).toBeLessThan(slow.fixed_vad.turn_latency_ms);
    expect(fast.fixed_vad.false_cutoff_pct).toBeGreaterThan(mid.fixed_vad.false_cutoff_pct);
    expect(mid.fixed_vad.false_cutoff_pct).toBeGreaterThan(slow.fixed_vad.false_cutoff_pct);
  });

  it("penalizes excessive pitch-fall weighting on Vietnamese 6-tone utterances", () => {
    const lowPitchW = simulateSemanticEndpointing({
      utterance_profile: "vietnamese_tonal",
      prosodic_pitch_weight: 0.15,
    });
    const highPitchW = simulateSemanticEndpointing({
      utterance_profile: "vietnamese_tonal",
      prosodic_pitch_weight: 0.55,
    });
    expect(highPitchW.semantic_eoq.false_cutoff_pct).toBeGreaterThan(
      lowPitchW.semantic_eoq.false_cutoff_pct
    );
  });

  it("keeps Semantic EOQ below 3.5% false cut-offs across all 4 linguistic profiles", () => {
    for (const profile of UTTERANCE_PROFILES) {
      const res = simulateSemanticEndpointing({
        utterance_profile: profile,
        semantic_eoq_threshold: 0.78,
      });
      expect(res.semantic_eoq.false_cutoff_pct).toBeLessThan(3.5);
      expect(res.semantic_eoq.turn_latency_ms).toBeLessThan(260);
      expect(res.pareto_dominates_fixed_250ms).toBe(true);
    }
  });

  it("adds uncertainty holdback delay when syntactic completeness probability drops", () => {
    const complete = simulateSemanticEndpointing({
      syntactic_completeness_prob: 0.92,
      pitch_fall_confidence: 0.9,
    });
    const incomplete = simulateSemanticEndpointing({
      syntactic_completeness_prob: 0.35,
      pitch_fall_confidence: 0.4,
    });
    expect(incomplete.semantic_eoq.turn_latency_ms).toBeGreaterThan(
      complete.semantic_eoq.turn_latency_ms + 80
    );
  });

  it("produces strictly monotonic 9-point Fixed VAD and 7-point Semantic EOQ Pareto curves", () => {
    const res = simulateSemanticEndpointing({});
    expect(res.fixed_vad_curve).toHaveLength(9);
    expect(res.semantic_eoq_curve).toHaveLength(7);
    for (let i = 1; i < res.fixed_vad_curve.length; i++) {
      expect(res.fixed_vad_curve[i].turn_latency_ms).toBeGreaterThan(
        res.fixed_vad_curve[i - 1].turn_latency_ms
      );
      expect(res.fixed_vad_curve[i].false_cutoff_pct).toBeLessThan(
        res.fixed_vad_curve[i - 1].false_cutoff_pct
      );
    }
    for (let i = 1; i < res.semantic_eoq_curve.length; i++) {
      expect(res.semantic_eoq_curve[i].turn_latency_ms).toBeGreaterThan(
        res.semantic_eoq_curve[i - 1].turn_latency_ms
      );
      expect(res.semantic_eoq_curve[i].false_cutoff_pct).toBeLessThan(
        res.semantic_eoq_curve[i - 1].false_cutoff_pct
      );
    }
  });

  it("degrades both Fixed VAD and Semantic EOQ under noisy low-SNR microphones", () => {
    const clean = simulateSemanticEndpointing({ background_noise_snr_db: 32 });
    const noisy = simulateSemanticEndpointing({ background_noise_snr_db: 8 });
    expect(noisy.fixed_vad.false_cutoff_pct).toBeGreaterThan(clean.fixed_vad.false_cutoff_pct);
    expect(noisy.semantic_eoq.turn_latency_ms).toBeGreaterThan(clean.semantic_eoq.turn_latency_ms);
    expect(noisy.semantic_eoq.false_cutoff_pct).toBeGreaterThan(
      clean.semantic_eoq.false_cutoff_pct
    );
  });

  it("worsens Fixed VAD 250ms cut-offs significantly under elevated filler hesitation rate", () => {
    const fluent = simulateSemanticEndpointing({ filler_hesitation_rate_pct: 4 });
    const hesitant = simulateSemanticEndpointing({ filler_hesitation_rate_pct: 42 });
    expect(hesitant.fixed_vad.aggressive_250ms_cutoff_pct).toBeGreaterThan(
      fluent.fixed_vad.aggressive_250ms_cutoff_pct
    );
  });

  it("synthesizes valid v3.0 Semantic Endpointing Policy JSON export", () => {
    const res = simulateSemanticEndpointing({ utterance_profile: "mixed_code_switching" });
    const parsed = JSON.parse(buildEndpointingPolicyJson(res)) as {
      schema: string;
      utterance_profile: string;
      neural_semantic_eoq: { expected_turn_latency_ms: number; expected_false_cutoff_pct: number };
      baseline_fixed_vad_comparison: { pareto_dominates_250ms: boolean };
    };
    expect(parsed.schema).toBe("aether.voice.endpointing.v3");
    expect(parsed.utterance_profile).toBe("mixed_code_switching");
    expect(parsed.neural_semantic_eoq.expected_false_cutoff_pct).toBeLessThan(3.5);
    expect(parsed.baseline_fixed_vad_comparison.pareto_dominates_250ms).toBe(true);
  });

  it("clamps extreme out-of-range Semantic Endpointing inputs safely without NaN", () => {
    const res = simulateSemanticEndpointing({
      fixed_vad_silence_ms: 99999,
      semantic_eoq_threshold: -5,
      prosodic_pitch_weight: 5,
      syntactic_completeness_prob: 2,
      background_noise_snr_db: -40,
    });
    expect(res.fixed_vad.silence_timeout_ms).toBe(1200);
    expect(res.semantic_eoq.eoq_threshold).toBe(0.4);
    expect(Number.isFinite(res.semantic_eoq.turn_latency_ms)).toBe(true);
    expect(Number.isFinite(res.semantic_eoq.false_cutoff_pct)).toBe(true);
  });

  // -------------------------------------------------------------------------
  // v3.0 Security Hardening: Strict OWASP CSP & Zero-SAST / Zero-Emoji Guards
  // -------------------------------------------------------------------------

  it("enforces strict OWASP Content-Security-Policy meta in index.html without unsafe-eval", () => {
    expect(indexHtmlRaw).toContain('http-equiv="Content-Security-Policy"');
    expect(indexHtmlRaw).toContain("script-src 'self'");
    expect(indexHtmlRaw).toContain("object-src 'none'");
    expect(indexHtmlRaw).toContain("base-uri 'self'");
    expect(indexHtmlRaw).not.toContain("unsafe-eval");
  });

  it("contains zero SAST anti-patterns and zero emojis across all frontend source files", () => {
    const rawModules = import.meta.glob<string>("../**/*.{ts,tsx,css}", {
      query: "?raw",
      import: "default",
      eager: true,
    });
    const entries = Object.entries(rawModules).filter(([p]) => !p.endsWith(".test.ts"));
    expect(entries.length).toBeGreaterThanOrEqual(10);
    const forbidden = [
      /dangerouslySetInnerHTML/,
      /\.innerHTML\b/,
      /\beval\s*\(/,
      /\bnew\s+Function\b/,
      /\p{Extended_Pictographic}/u,
    ];
    for (const [filePath, text] of entries) {
      for (const rx of forbidden) {
        expect(rx.test(text), `Forbidden pattern ${rx} matched in ${filePath}`).toBe(false);
      }
    }
  });
});
