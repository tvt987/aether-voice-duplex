/**
 * Golden-vector parity kernels — pure TS (no DOM, no node imports).
 * Mirrored 1:1 (same float operation order) by
 * `services/voice-duplex-python/app/golden_parity.py`; both runtimes must
 * reproduce `tests/golden_vectors.json` within 1e-6.
 */

export const round2 = (x: number): number => Math.floor(x * 100 + 0.5) / 100;

// ---------------------------------------------------------------------------
// 1. Energy VAD with hysteresis
// ---------------------------------------------------------------------------
export interface VadOptions {
  frameMs?: number;
  onThresholdDbfs?: number;
  offThresholdDbfs?: number;
  attackFrames?: number;
  hangoverFrames?: number;
}
export interface VadSegment {
  startMs: number;
  endMs: number;
}
export interface VadResult {
  segments: VadSegment[];
  speechOnsetMs: number | null;
  turnEndMs: number | null;
  decisionLatencyMs: number;
}

export function vadHysteresisDetect(framesDbfs: readonly number[], opts: VadOptions = {}): VadResult {
  const frameMs = opts.frameMs ?? 10;
  const on = opts.onThresholdDbfs ?? -34;
  const off = opts.offThresholdDbfs ?? -42;
  const attackFrames = opts.attackFrames ?? 3;
  const hangoverFrames = opts.hangoverFrames ?? 30;
  const segments: VadSegment[] = [];
  let speechOnsetMs: number | null = null;
  let turnEndMs: number | null = null;
  let inSpeech = false;
  let attack = 0;
  let hang = 0;
  let segStart = 0;
  let lastSpeech = -1;
  for (let i = 0; i < framesDbfs.length; i++) {
    const db = framesDbfs[i];
    if (!inSpeech) {
      if (db >= on) {
        attack += 1;
        if (attack >= attackFrames) {
          inSpeech = true;
          segStart = (i - attackFrames + 1) * frameMs;
          if (speechOnsetMs === null) speechOnsetMs = segStart;
          lastSpeech = i;
          hang = 0;
          turnEndMs = null;
        }
      } else {
        attack = 0;
      }
    } else if (db >= off) {
      lastSpeech = i;
      hang = 0;
    } else {
      hang += 1;
      if (hang >= hangoverFrames) {
        const endMs = (lastSpeech + 1) * frameMs;
        segments.push({ startMs: segStart, endMs });
        turnEndMs = endMs + hangoverFrames * frameMs;
        inSpeech = false;
        attack = 0;
        hang = 0;
      }
    }
  }
  if (inSpeech) {
    segments.push({ startMs: segStart, endMs: (lastSpeech + 1) * frameMs });
    turnEndMs = null;
  }
  let decisionLatencyMs = 0;
  if (turnEndMs !== null && segments.length > 0) {
    decisionLatencyMs = turnEndMs - segments[segments.length - 1].endMs;
  }
  return { segments, speechOnsetMs, turnEndMs, decisionLatencyMs };
}

// ---------------------------------------------------------------------------
// 2. Barge-in detection with residual-echo self-interruption guard
// ---------------------------------------------------------------------------
export interface BargeInInput {
  userFramesDbfs: readonly number[];
  agentSpeaking: readonly boolean[];
  agentPlaybackDbfs?: number;
  aecErleDb?: number;
  frameMs?: number;
  onThresholdDbfs?: number;
  minSpeechMs?: number;
  budgetMs?: number;
}
export interface BargeInResult {
  detected: boolean;
  detectionMs: number | null;
  withinBudget: boolean;
  residualEchoDbfs: number;
  falseSelfInterruption: boolean;
}

export function detectBargeIn(input: BargeInInput): BargeInResult {
  const playback = input.agentPlaybackDbfs ?? -14;
  const erle = input.aecErleDb ?? 26;
  const frameMs = input.frameMs ?? 10;
  const on = input.onThresholdDbfs ?? -34;
  const minSpeechMs = input.minSpeechMs ?? 50;
  const budgetMs = input.budgetMs ?? 300;
  const residual = playback - erle;
  const minFrames = Math.max(1, Math.ceil(minSpeechMs / frameMs));
  let run = 0;
  let runStart = -1;
  let userOnset: number | null = null;
  let detectedAt: number | null = null;
  const user = input.userFramesDbfs;
  for (let i = 0; i < user.length; i++) {
    const u = user[i];
    const agent = i < input.agentSpeaking.length ? Boolean(input.agentSpeaking[i]) : false;
    if (agent && u >= on && userOnset === null) userOnset = i;
    if (!agent) {
      run = 0;
      continue;
    }
    const mic = u > residual ? u : residual;
    if (mic >= on) {
      if (run === 0) runStart = i;
      run += 1;
      if (run >= minFrames) {
        detectedAt = i;
        break;
      }
    } else {
      run = 0;
    }
  }
  const detected = detectedAt !== null;
  const falseSelf = detected && (userOnset === null || runStart < userOnset);
  let detectionMs: number | null = null;
  if (detectedAt !== null) {
    const ref = falseSelf || userOnset === null ? runStart : userOnset;
    detectionMs = (detectedAt + 1 - ref) * frameMs;
  }
  return {
    detected,
    detectionMs,
    withinBudget: detected && detectionMs !== null && detectionMs <= budgetMs,
    residualEchoDbfs: residual,
    falseSelfInterruption: falseSelf,
  };
}

export function falseSelfInterruptionRatePct(
  erleDbList: readonly number[],
  agentPlaybackDbfs = -14,
  onThresholdDbfs = -34,
): number {
  if (erleDbList.length === 0) return 0;
  let hits = 0;
  for (const erle of erleDbList) {
    if (agentPlaybackDbfs - erle >= onThresholdDbfs) hits += 1;
  }
  return (100 * hits) / erleDbList.length;
}

// ---------------------------------------------------------------------------
// 3. RFC 3550 interarrival jitter
// ---------------------------------------------------------------------------
export interface RtpPacket {
  seq: number;
  sendTsMs: number;
  arrivalMs: number;
}
export interface JitterResult {
  trace: number[];
  finalJitterMs: number;
}

export function rfc3550Jitter(packets: readonly RtpPacket[]): JitterResult {
  const trace: number[] = [];
  let j = 0;
  for (let idx = 0; idx < packets.length; idx++) {
    if (idx > 0) {
      const p = packets[idx];
      const prev = packets[idx - 1];
      const d = p.arrivalMs - prev.arrivalMs - (p.sendTsMs - prev.sendTsMs);
      j = j + (Math.abs(d) - j) / 16;
    }
    trace.push(j);
  }
  return { trace, finalJitterMs: j };
}

// ---------------------------------------------------------------------------
// 4. Adaptive playout target
// ---------------------------------------------------------------------------
export interface PlayoutInput {
  jitterMs: number;
  frameMs?: number;
  baseMs?: number;
  k?: number;
  minMs?: number;
  maxMs?: number;
}

export function adaptivePlayoutTargetMs(input: PlayoutInput): number {
  const frameMs = input.frameMs ?? 20;
  const baseMs = input.baseMs ?? 20;
  const k = input.k ?? 4;
  const minMs = input.minMs ?? 20;
  const maxMs = input.maxMs ?? 200;
  const raw = frameMs * Math.ceil((baseMs + k * input.jitterMs) / frameMs);
  return Math.min(Math.max(raw, minMs), maxMs);
}

// ---------------------------------------------------------------------------
// 5. Echo-rejection similarity
// ---------------------------------------------------------------------------
export function tokenizeWords(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

export function jaccardSimilarity(a: string, b: string): number {
  const sa = new Set(tokenizeWords(a));
  const sb = new Set(tokenizeWords(b));
  let inter = 0;
  for (const t of sa) if (sb.has(t)) inter += 1;
  const union = sa.size + sb.size - inter;
  if (union === 0) return 0;
  return inter / union;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) throw new Error("vector length mismatch");
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

export function isEchoTranscript(stt: string, lastTts: string, threshold = 0.7): boolean {
  return jaccardSimilarity(stt, lastTts) > threshold;
}

// ---------------------------------------------------------------------------
// 6. Mouth-to-ear latency budget
// ---------------------------------------------------------------------------
export interface LatencyStage {
  name: string;
  ms: number;
}
export interface BudgetResult {
  totalMs: number;
  withinBudget: boolean;
  headroomMs: number;
  dominantStage: string | null;
}

/** Native speech-to-speech pipeline — sums to exactly 255 ms. */
export const NATIVE_S2S_STAGES: readonly LatencyStage[] = Object.freeze([
  { name: "mic_capture", ms: 20 },
  { name: "uplink_network", ms: 35 },
  { name: "s2s_first_audio", ms: 150 },
  { name: "downlink_network", ms: 35 },
  { name: "jitter_buffer", ms: 15 },
]);

/** Cascaded ASR → LLM → TTS pipeline — sums to exactly 980 ms. */
export const CASCADED_ASR_LLM_TTS_STAGES: readonly LatencyStage[] = Object.freeze([
  { name: "mic_capture", ms: 20 },
  { name: "uplink_network", ms: 35 },
  { name: "asr_endpointing", ms: 300 },
  { name: "llm_ttft", ms: 350 },
  { name: "tts_first_audio", ms: 220 },
  { name: "downlink_network", ms: 35 },
  { name: "jitter_buffer", ms: 20 },
]);

export function mouthToEarBudget(stages: readonly LatencyStage[], budgetMs: number): BudgetResult {
  let total = 0;
  let dominant: string | null = null;
  let dominantMs = -Infinity;
  for (const s of stages) {
    total += s.ms;
    if (s.ms > dominantMs) {
      dominantMs = s.ms;
      dominant = s.name;
    }
  }
  return { totalMs: total, withinBudget: total <= budgetMs, headroomMs: budgetMs - total, dominantStage: dominant };
}

export function latencyRatio(slowMs: number, fastMs: number): number {
  return round2(slowMs / fastMs);
}

// ---------------------------------------------------------------------------
// 7. Barge-in fade-out gain (-40 dB over fadeMs)
// ---------------------------------------------------------------------------
export function fadeGain(tMs: number, fadeMs = 80): number {
  const t = Math.min(Math.max(tMs, 0), fadeMs);
  return Math.exp((-4.60517 * t) / fadeMs);
}

export function fadeGainDb(tMs: number, fadeMs = 80): number {
  return 20 * Math.log10(fadeGain(tMs, fadeMs));
}

// ---------------------------------------------------------------------------
// 8. ITU-T G.107 E-Model
// ---------------------------------------------------------------------------
export interface EModelInput {
  delayMs: number;
  bpl: number;
  ppl: number;
  r0?: number;
  is?: number;
  ie?: number;
  burstR?: number;
}

export function eModelR(input: EModelInput): number {
  const r0 = input.r0 ?? 93.2;
  const is = input.is ?? 1.4;
  const ie = input.ie ?? 0;
  const burstR = input.burstR ?? 1;
  let idd = 0.024 * input.delayMs;
  if (input.delayMs > 177.3) idd += 0.11 * (input.delayMs - 177.3);
  const ieEff = ie + ((95 - ie) * input.ppl) / (input.ppl / burstR + input.bpl);
  return r0 - is - idd - ieEff;
}

export function mosFromR(r: number): number {
  if (r <= 0) return 1;
  if (r >= 100) return 4.5;
  return 1 + 0.035 * r + r * (r - 60) * (100 - r) * 7e-6;
}

// ---------------------------------------------------------------------------
// 9. Lehmer (Park–Miller) LCG + deterministic NetEQ trace
// ---------------------------------------------------------------------------
export const LEHMER_MODULUS = 2147483647;
export const LEHMER_MULTIPLIER = 48271;
const LEHMER_MODULUS_BIG = 2147483647n;
const LEHMER_MULTIPLIER_BIG = 48271n;

export function lehmerSeed(seed: number): number {
  const s = ((Math.trunc(seed) % LEHMER_MODULUS) + LEHMER_MODULUS) % LEHMER_MODULUS;
  return s === 0 ? 1 : s;
}

/** Exact via BigInt (product can reach ~1.04e14; BigInt keeps it provably exact). */
export function lehmerNext(s: number): number {
  return Number((BigInt(s) * LEHMER_MULTIPLIER_BIG) % LEHMER_MODULUS_BIG);
}

export function lehmerSequence(seed: number, n: number): number[] {
  let s = lehmerSeed(seed);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    s = lehmerNext(s);
    out.push(s);
  }
  return out;
}

export interface NetEqFrame {
  index: number;
  jitterMs: number;
  lost: boolean;
  smoothedJitterMs: number;
  playoutTargetMs: number;
}
export interface NetEqTrace {
  frames: NetEqFrame[];
  lossCount: number;
  finalSmoothedJitterMs: number;
  maxPlayoutTargetMs: number;
  finalSeed: number;
}

export function netEqTrace(seed: number, frames = 40, frameMs = 20, lossRate = 0.03, spikeProb = 0.08): NetEqTrace {
  let s = lehmerSeed(seed);
  let j = 0;
  const out: NetEqFrame[] = [];
  let lossCount = 0;
  let maxTarget = 0;
  for (let i = 0; i < frames; i++) {
    s = lehmerNext(s);
    const u1 = s / LEHMER_MODULUS;
    const jitter = u1 > 1 - spikeProb ? 60 + (u1 - (1 - spikeProb)) * 500 : u1 * 15;
    s = lehmerNext(s);
    const u2 = s / LEHMER_MODULUS;
    const lost = u2 < lossRate;
    if (lost) lossCount += 1;
    j = j + (jitter - j) / 16;
    const target = adaptivePlayoutTargetMs({ jitterMs: j, frameMs });
    if (target > maxTarget) maxTarget = target;
    out.push({ index: i, jitterMs: jitter, lost, smoothedJitterMs: j, playoutTargetMs: target });
  }
  return { frames: out, lossCount, finalSmoothedJitterMs: j, maxPlayoutTargetMs: maxTarget, finalSeed: s };
}
