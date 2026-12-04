import { describe, expect, it } from "vitest";
import {
  buildLiveKitAgentJsonConfig,
  buildWebRtcSdpFragment,
  computeEModelMos,
  computeFecRecoveryRatio,
  evaluateSlaGate,
  simulateBargeIn,
  simulateLatencyWaterfall,
  simulateWebRtcJitter,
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
});
