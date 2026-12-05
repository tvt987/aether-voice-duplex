import { describe, expect, it } from "vitest";
import vectors from "../../../../tests/golden_vectors.json";
import {
  CASCADED_ASR_LLM_TTS_STAGES,
  LEHMER_MODULUS,
  NATIVE_S2S_STAGES,
  adaptivePlayoutTargetMs,
  cosineSimilarity,
  detectBargeIn,
  eModelR,
  fadeGain,
  fadeGainDb,
  falseSelfInterruptionRatePct,
  isEchoTranscript,
  jaccardSimilarity,
  latencyRatio,
  lehmerNext,
  lehmerSequence,
  mosFromR,
  mouthToEarBudget,
  netEqTrace,
  rfc3550Jitter,
  vadHysteresisDetect,
  type LatencyStage,
  type RtpPacket,
} from "./goldenParity";

/* eslint-disable @typescript-eslint/no-explicit-any */
const V: any = vectors;
const TOL: number = V.tolerance;

/** Recursive parity assertion: numbers within 1e-6, everything else strictly equal. */
function expectParity(actual: unknown, expected: unknown, path = "$"): void {
  if (typeof expected === "number") {
    expect(typeof actual, path).toBe("number");
    expect(Math.abs((actual as number) - expected), `${path}: ${actual} vs ${expected}`).toBeLessThanOrEqual(TOL);
    return;
  }
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), path).toBe(true);
    expect((actual as unknown[]).length, `${path}.length`).toBe(expected.length);
    expected.forEach((e, i) => expectParity((actual as unknown[])[i], e, `${path}[${i}]`));
    return;
  }
  if (expected !== null && typeof expected === "object") {
    const act = actual as Record<string, unknown>;
    expect(Object.keys(act).sort(), `${path} keys`).toEqual(Object.keys(expected).sort());
    for (const [k, e] of Object.entries(expected)) expectParity(act[k], e, `${path}.${k}`);
    return;
  }
  expect(actual, path).toBe(expected);
}

const named = (arr: any[]) => arr.map((c) => [c.name, c] as [string, any]);

describe("golden vectors — file integrity", () => {
  it("has version 1 and tolerance 1e-6", () => {
    expect(V.version).toBe(1);
    expect(TOL).toBe(1e-6);
  });
  it("contains every kernel family", () => {
    for (const k of ["vad", "bargeIn", "rfc3550", "playout", "jaccard", "cosine", "echo", "budget", "fade", "eModel", "lehmer", "netEq"]) {
      expect(Array.isArray(V[k]) && V[k].length > 0, k).toBe(true);
    }
  });
});

describe("1. vadHysteresisDetect parity", () => {
  it.each(named(V.vad))("%s", (_n, c) => {
    expectParity(vadHysteresisDetect(c.input.framesDbfs, c.input.options), c.expected);
  });
  it("turn-end = last speech frame end + hangover (300 ms default)", () => {
    const r = vadHysteresisDetect([...Array(10).fill(-60), ...Array(40).fill(-20), ...Array(40).fill(-60)]);
    expect(r.turnEndMs).toBe(800);
    expect(r.decisionLatencyMs).toBe(300);
  });
});

describe("2. detectBargeIn parity", () => {
  it.each(named(V.bargeIn))("%s", (_n, c) => {
    expectParity(
      detectBargeIn({ userFramesDbfs: c.input.userFramesDbfs, agentSpeaking: c.input.agentSpeaking, ...c.input.options }),
      c.expected,
    );
  });
  it.each(named(V.falseSelfInterruptionRate))("false self-interruption rate %s", (_n, c) => {
    expectParity(falseSelfInterruptionRatePct(c.input.erleDbList), c.expected);
  });
  it("ERLE >= 22 dB => 0.0% false self-interruption; ERLE 10 dB => false trigger", () => {
    expect(falseSelfInterruptionRatePct([22, 24, 26, 30])).toBe(0);
    const r = detectBargeIn({ userFramesDbfs: Array(60).fill(-70), agentSpeaking: Array(60).fill(true), aecErleDb: 10 });
    expect(r.falseSelfInterruption).toBe(true);
    expect(r.residualEchoDbfs).toBe(-24);
  });
});

describe("3. rfc3550Jitter parity", () => {
  it.each(named(V.rfc3550))("%s", (_n, c) => {
    expectParity(rfc3550Jitter(c.input.packets as RtpPacket[]), c.expected);
  });
});

describe("4. adaptivePlayoutTargetMs parity", () => {
  it.each(named(V.playout))("%s", (_n, c) => {
    expectParity(adaptivePlayoutTargetMs(c.input), c.expected);
  });
});

describe("5. similarity / echo rejection parity", () => {
  it.each(named(V.jaccard))("jaccard %s", (_n, c) => {
    expectParity(jaccardSimilarity(c.input.a, c.input.b), c.expected);
  });
  it.each(named(V.cosine))("cosine %s", (_n, c) => {
    expectParity(cosineSimilarity(c.input.a, c.input.b), c.expected);
  });
  it.each(named(V.echo))("echo %s", (_n, c) => {
    expectParity(
      {
        jaccard: jaccardSimilarity(c.input.stt, c.input.lastTts),
        isEcho: isEchoTranscript(c.input.stt, c.input.lastTts, c.input.threshold),
      },
      c.expected,
    );
  });
  it("cosine throws on length mismatch", () => {
    expect(() => cosineSimilarity([1, 2], [1])).toThrow();
  });
});

describe("6. mouthToEarBudget parity", () => {
  it.each(named(V.budget))("%s", (_n, c) => {
    expectParity(mouthToEarBudget(c.input.stages as LatencyStage[], c.input.budgetMs), c.expected);
  });
  it("NATIVE_S2S = 255 ms, CASCADED = 980 ms, ratio 3.84", () => {
    expect(mouthToEarBudget(NATIVE_S2S_STAGES, 300).totalMs).toBe(255);
    expect(mouthToEarBudget(CASCADED_ASR_LLM_TTS_STAGES, 300).totalMs).toBe(980);
    expect(latencyRatio(980, 255)).toBe(V.latencyRatio.expected);
    expect(V.latencyRatio.expected).toBe(3.84);
  });
  it("vector stage constants match TS constants", () => {
    expect(V.budget.find((c: any) => c.name === "native_s2s_300").input.stages).toEqual(NATIVE_S2S_STAGES);
    expect(V.budget.find((c: any) => c.name === "cascaded_300").input.stages).toEqual(CASCADED_ASR_LLM_TTS_STAGES);
  });
});

describe("7. fadeGain parity", () => {
  it.each(named(V.fade))("%s", (_n, c) => {
    expectParity({ gain: fadeGain(c.input.tMs, c.input.fadeMs), gainDb: fadeGainDb(c.input.tMs, c.input.fadeMs) }, c.expected);
  });
  it("t = 80 ms -> 0.01 gain / -40 dB", () => {
    expect(fadeGain(80)).toBeCloseTo(0.01, 6);
    expect(fadeGainDb(80)).toBeCloseTo(-40, 4);
  });
});

describe("8. ITU-T G.107 E-Model parity", () => {
  it.each(named(V.eModel))("%s", (_n, c) => {
    const r = c.input.rOverride !== undefined ? c.input.rOverride : eModelR(c.input);
    expectParity({ r, mos: mosFromR(r) }, c.expected);
  });
  it("FEC (Bpl 26) beats no-FEC (Bpl 14.5) and reaches MOS >= 3.80", () => {
    const fec = mosFromR(eModelR({ delayMs: 150, bpl: 26.0, ppl: 3 }));
    const noFec = mosFromR(eModelR({ delayMs: 150, bpl: 14.5, ppl: 3 }));
    expect(fec).toBeGreaterThanOrEqual(3.8);
    expect(fec).toBeGreaterThan(noFec);
  });
});

describe("9. Lehmer LCG + NetEQ trace parity", () => {
  it.each(named(V.lehmer))("lehmer %s", (_n, c) => {
    expectParity(lehmerSequence(c.input.seed, c.input.n), c.expected);
  });
  it.each(named(V.netEq))("netEq %s", (_n, c) => {
    expectParity(netEqTrace(c.input.seed, c.input.frames), c.expected);
  });
  it("lehmerNext is exact at the modulus edge (BigInt)", () => {
    const s = LEHMER_MODULUS - 1;
    expect(lehmerNext(s)).toBe(Number((BigInt(s) * 48271n) % 2147483647n));
    expect(lehmerNext(1)).toBe(48271);
  });
  it("netEq trace has 40 frames with bounded playout targets", () => {
    const t = netEqTrace(42, 40);
    expect(t.frames).toHaveLength(40);
    for (const f of t.frames) {
      expect(f.playoutTargetMs).toBeGreaterThanOrEqual(20);
      expect(f.playoutTargetMs).toBeLessThanOrEqual(200);
    }
  });
});
