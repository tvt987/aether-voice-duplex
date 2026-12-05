"""Golden-vector parity kernels (pure stdlib) — mirrored 1:1 by
``web/aether-duplex-console/src/engines/goldenParity.ts``.

Every function here has an identically ordered floating-point twin in
TypeScript so that both runtimes reproduce ``tests/golden_vectors.json``
within 1e-6 (integers / booleans / strings exactly).

Run ``python -m app.golden_parity`` (from ``services/voice-duplex-python``)
to regenerate the shared vectors file.
"""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any, Optional, Sequence

__all__ = [
    "LEHMER_MODULUS",
    "LEHMER_MULTIPLIER",
    "NATIVE_S2S_STAGES",
    "CASCADED_ASR_LLM_TTS_STAGES",
    "vad_hysteresis_detect",
    "detect_barge_in",
    "false_self_interruption_rate_pct",
    "rfc3550_jitter",
    "adaptive_playout_target_ms",
    "tokenize_words",
    "jaccard_similarity",
    "cosine_similarity",
    "is_echo_transcript",
    "mouth_to_ear_budget",
    "latency_ratio",
    "round2",
    "fade_gain",
    "fade_gain_db",
    "e_model_r",
    "mos_from_r",
    "lehmer_seed",
    "lehmer_next",
    "lehmer_sequence",
    "net_eq_trace",
    "build_golden_vectors",
    "GOLDEN_VECTORS_PATH",
]

GOLDEN_VECTORS_PATH = Path(__file__).resolve().parents[3] / "tests" / "golden_vectors.json"


def round2(x: float) -> float:
    """Half-up rounding to 2 dp — identical to JS ``Math.round(x*100)/100``."""
    return math.floor(x * 100 + 0.5) / 100


# ---------------------------------------------------------------------------
# 1. Energy VAD with hysteresis (attack / hangover state machine)
# ---------------------------------------------------------------------------
def vad_hysteresis_detect(
    frames_dbfs: Sequence[float],
    frame_ms: int = 10,
    on_threshold_dbfs: float = -34,
    off_threshold_dbfs: float = -42,
    attack_frames: int = 3,
    hangover_frames: int = 30,
) -> dict[str, Any]:
    segments: list[dict[str, int]] = []
    speech_onset_ms: Optional[int] = None
    turn_end_ms: Optional[int] = None
    in_speech = False
    attack = 0
    hang = 0
    seg_start = 0
    last_speech = -1
    for i, db in enumerate(frames_dbfs):
        if not in_speech:
            if db >= on_threshold_dbfs:
                attack += 1
                if attack >= attack_frames:
                    in_speech = True
                    seg_start = (i - attack_frames + 1) * frame_ms
                    if speech_onset_ms is None:
                        speech_onset_ms = seg_start
                    last_speech = i
                    hang = 0
                    turn_end_ms = None
            else:
                attack = 0
        else:
            if db >= off_threshold_dbfs:
                last_speech = i
                hang = 0
            else:
                hang += 1
                if hang >= hangover_frames:
                    end_ms = (last_speech + 1) * frame_ms
                    segments.append({"start_ms": seg_start, "end_ms": end_ms})
                    turn_end_ms = end_ms + hangover_frames * frame_ms
                    in_speech = False
                    attack = 0
                    hang = 0
    if in_speech:
        segments.append({"start_ms": seg_start, "end_ms": (last_speech + 1) * frame_ms})
        turn_end_ms = None
    decision_latency_ms = 0
    if turn_end_ms is not None and segments:
        decision_latency_ms = turn_end_ms - segments[-1]["end_ms"]
    return {
        "segments": segments,
        "speech_onset_ms": speech_onset_ms,
        "turn_end_ms": turn_end_ms,
        "decision_latency_ms": decision_latency_ms,
    }


# ---------------------------------------------------------------------------
# 2. Barge-in detection with residual-echo (AEC ERLE) self-interruption guard
# ---------------------------------------------------------------------------
def detect_barge_in(
    user_frames_dbfs: Sequence[float],
    agent_speaking: Sequence[bool],
    agent_playback_dbfs: float = -14,
    aec_erle_db: float = 26,
    frame_ms: int = 10,
    on_threshold_dbfs: float = -34,
    min_speech_ms: int = 50,
    budget_ms: int = 300,
) -> dict[str, Any]:
    residual = agent_playback_dbfs - aec_erle_db
    min_frames = max(1, math.ceil(min_speech_ms / frame_ms))
    run = 0
    run_start = -1
    user_onset: Optional[int] = None
    detected_at: Optional[int] = None
    for i, u in enumerate(user_frames_dbfs):
        agent = bool(agent_speaking[i]) if i < len(agent_speaking) else False
        if agent and u >= on_threshold_dbfs and user_onset is None:
            user_onset = i
        if not agent:
            run = 0
            continue
        mic = u if u > residual else residual
        if mic >= on_threshold_dbfs:
            if run == 0:
                run_start = i
            run += 1
            if run >= min_frames:
                detected_at = i
                break
        else:
            run = 0
    detected = detected_at is not None
    false_self = detected and (user_onset is None or run_start < user_onset)
    detection_ms: Optional[int] = None
    if detected_at is not None:
        ref = run_start if false_self or user_onset is None else user_onset
        detection_ms = (detected_at + 1 - ref) * frame_ms
    return {
        "detected": detected,
        "detection_ms": detection_ms,
        "within_budget": bool(detected and detection_ms is not None and detection_ms <= budget_ms),
        "residual_echo_dbfs": residual,
        "false_self_interruption": bool(false_self),
    }


def false_self_interruption_rate_pct(
    erle_db_list: Sequence[float],
    agent_playback_dbfs: float = -14,
    on_threshold_dbfs: float = -34,
) -> float:
    if not erle_db_list:
        return 0.0
    hits = 0
    for erle in erle_db_list:
        if agent_playback_dbfs - erle >= on_threshold_dbfs:
            hits += 1
    return 100 * hits / len(erle_db_list)


# ---------------------------------------------------------------------------
# 3. RFC 3550 interarrival jitter
# ---------------------------------------------------------------------------
def rfc3550_jitter(packets: Sequence[dict[str, float]]) -> dict[str, Any]:
    trace: list[float] = []
    j = 0.0
    for idx, p in enumerate(packets):
        if idx > 0:
            prev = packets[idx - 1]
            d = (p["arrival_ms"] - prev["arrival_ms"]) - (p["send_ts_ms"] - prev["send_ts_ms"])
            j = j + (abs(d) - j) / 16
        trace.append(j)
    return {"trace": trace, "final_jitter_ms": j}


# ---------------------------------------------------------------------------
# 4. Adaptive playout (NetEQ-style) target
# ---------------------------------------------------------------------------
def adaptive_playout_target_ms(
    jitter_ms: float,
    frame_ms: int = 20,
    base_ms: int = 20,
    k: float = 4,
    min_ms: int = 20,
    max_ms: int = 200,
) -> int:
    raw = frame_ms * math.ceil((base_ms + k * jitter_ms) / frame_ms)
    return int(min(max(raw, min_ms), max_ms))


# ---------------------------------------------------------------------------
# 5. Echo-rejection similarity
# ---------------------------------------------------------------------------
_WORD_RE = re.compile(r"[a-z0-9]+")


def tokenize_words(text: str) -> list[str]:
    return _WORD_RE.findall(text.lower())


def jaccard_similarity(a: str, b: str) -> float:
    sa = set(tokenize_words(a))
    sb = set(tokenize_words(b))
    union = len(sa | sb)
    if union == 0:
        return 0.0
    return len(sa & sb) / union


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b):
        raise ValueError("vector length mismatch")
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    if na == 0 or nb == 0:
        return 0.0
    return dot / (math.sqrt(na) * math.sqrt(nb))


def is_echo_transcript(stt: str, last_tts: str, threshold: float = 0.7) -> bool:
    return jaccard_similarity(stt, last_tts) > threshold


# ---------------------------------------------------------------------------
# 6. Mouth-to-ear latency budget
# ---------------------------------------------------------------------------
NATIVE_S2S_STAGES: list[dict[str, Any]] = [
    {"name": "mic_capture", "ms": 20},
    {"name": "uplink_network", "ms": 35},
    {"name": "s2s_first_audio", "ms": 150},
    {"name": "downlink_network", "ms": 35},
    {"name": "jitter_buffer", "ms": 15},
]  # = 255 ms

CASCADED_ASR_LLM_TTS_STAGES: list[dict[str, Any]] = [
    {"name": "mic_capture", "ms": 20},
    {"name": "uplink_network", "ms": 35},
    {"name": "asr_endpointing", "ms": 300},
    {"name": "llm_ttft", "ms": 350},
    {"name": "tts_first_audio", "ms": 220},
    {"name": "downlink_network", "ms": 35},
    {"name": "jitter_buffer", "ms": 20},
]  # = 980 ms


def mouth_to_ear_budget(stages: Sequence[dict[str, Any]], budget_ms: float) -> dict[str, Any]:
    total = 0
    dominant: Optional[str] = None
    dominant_ms = -math.inf
    for s in stages:
        total += s["ms"]
        if s["ms"] > dominant_ms:
            dominant_ms = s["ms"]
            dominant = s["name"]
    return {
        "total_ms": total,
        "within_budget": total <= budget_ms,
        "headroom_ms": budget_ms - total,
        "dominant_stage": dominant,
    }


def latency_ratio(slow_ms: float, fast_ms: float) -> float:
    return round2(slow_ms / fast_ms)


# ---------------------------------------------------------------------------
# 7. Barge-in fade-out gain (-40 dB over fade_ms)
# ---------------------------------------------------------------------------
def fade_gain(t_ms: float, fade_ms: float = 80) -> float:
    t = min(max(t_ms, 0), fade_ms)
    return math.exp(-4.60517 * t / fade_ms)


def fade_gain_db(t_ms: float, fade_ms: float = 80) -> float:
    return 20 * math.log10(fade_gain(t_ms, fade_ms))


# ---------------------------------------------------------------------------
# 8. ITU-T G.107 E-Model (simplified Cole-Rosenbluth delay impairment)
# ---------------------------------------------------------------------------
def e_model_r(
    delay_ms: float,
    bpl: float,
    ppl: float,
    r0: float = 93.2,
    is_: float = 1.4,
    ie: float = 0,
    burst_r: float = 1,
) -> float:
    idd = 0.024 * delay_ms
    if delay_ms > 177.3:
        idd += 0.11 * (delay_ms - 177.3)
    ie_eff = ie + (95 - ie) * ppl / (ppl / burst_r + bpl)
    return r0 - is_ - idd - ie_eff


def mos_from_r(r: float) -> float:
    if r <= 0:
        return 1.0
    if r >= 100:
        return 4.5
    return 1 + 0.035 * r + r * (r - 60) * (100 - r) * 7e-6


# ---------------------------------------------------------------------------
# 9. Lehmer (Park-Miller minimal standard) LCG + deterministic NetEQ trace
# ---------------------------------------------------------------------------
LEHMER_MODULUS = 2147483647
LEHMER_MULTIPLIER = 48271


def lehmer_seed(seed: int) -> int:
    s = int(seed) % LEHMER_MODULUS
    return 1 if s == 0 else s


def lehmer_next(s: int) -> int:
    return (s * LEHMER_MULTIPLIER) % LEHMER_MODULUS


def lehmer_sequence(seed: int, n: int) -> list[int]:
    s = lehmer_seed(seed)
    out: list[int] = []
    for _ in range(n):
        s = lehmer_next(s)
        out.append(s)
    return out


def net_eq_trace(
    seed: int,
    frames: int = 40,
    frame_ms: int = 20,
    loss_rate: float = 0.03,
    spike_prob: float = 0.08,
) -> dict[str, Any]:
    s = lehmer_seed(seed)
    j = 0.0
    out: list[dict[str, Any]] = []
    loss_count = 0
    max_target = 0
    for i in range(frames):
        s = lehmer_next(s)
        u1 = s / LEHMER_MODULUS
        if u1 > 1 - spike_prob:
            jitter = 60 + (u1 - (1 - spike_prob)) * 500
        else:
            jitter = u1 * 15
        s = lehmer_next(s)
        u2 = s / LEHMER_MODULUS
        lost = u2 < loss_rate
        if lost:
            loss_count += 1
        j = j + (jitter - j) / 16
        target = adaptive_playout_target_ms(j, frame_ms=frame_ms)
        if target > max_target:
            max_target = target
        out.append(
            {
                "index": i,
                "jitter_ms": jitter,
                "lost": lost,
                "smoothed_jitter_ms": j,
                "playout_target_ms": target,
            }
        )
    return {
        "frames": out,
        "loss_count": loss_count,
        "final_smoothed_jitter_ms": j,
        "max_playout_target_ms": max_target,
        "final_seed": s,
    }


# ---------------------------------------------------------------------------
# Golden-vector builder (inputs + expected in FE camelCase convention)
# ---------------------------------------------------------------------------
def _camel(key: str) -> str:
    head, *rest = key.split("_")
    return head + "".join(p[:1].upper() + p[1:] for p in rest)


def to_camel(obj: Any) -> Any:
    if isinstance(obj, dict):
        return {_camel(k): to_camel(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [to_camel(v) for v in obj]
    return obj


def _frames(*runs: tuple[float, int]) -> list[float]:
    out: list[float] = []
    for db, n in runs:
        out.extend([db] * n)
    return out


def _vad_cases() -> list[dict[str, Any]]:
    cases = [
        ("single_utterance", _frames((-60, 10), (-20, 40), (-60, 40)), {}),
        ("click_rejected_by_attack", _frames((-60, 10), (-20, 2), (-60, 40)), {}),
        ("pause_bridged_by_hangover", _frames((-60, 5), (-22, 20), (-50, 15), (-22, 20), (-60, 40)), {}),
        ("two_turns_long_gap", _frames((-60, 5), (-22, 20), (-55, 45), (-25, 15), (-60, 35)), {}),
        ("hysteresis_band_sustains", _frames((-60, 5), (-30, 5), (-38, 30), (-60, 35)), {}),
        ("speech_until_eof", _frames((-60, 8), (-18, 30)), {}),
        ("all_silence", _frames((-70, 50)), {}),
        ("fast_profile_20ms", _frames((-60, 4), (-25, 10), (-60, 12)),
         {"frameMs": 20, "attackFrames": 2, "hangoverFrames": 10}),
    ]
    out = []
    for name, frames, opts in cases:
        kw = {
            "frame_ms": opts.get("frameMs", 10),
            "on_threshold_dbfs": opts.get("onThresholdDbfs", -34),
            "off_threshold_dbfs": opts.get("offThresholdDbfs", -42),
            "attack_frames": opts.get("attackFrames", 3),
            "hangover_frames": opts.get("hangoverFrames", 30),
        }
        out.append({
            "name": name,
            "input": {"framesDbfs": frames, "options": opts},
            "expected": to_camel(vad_hysteresis_detect(frames, **kw)),
        })
    return out


def _barge_cases() -> list[dict[str, Any]]:
    def scenario(user_onset: int, user_len: int, total: int = 60, user_db: float = -24):
        user = [-70.0] * total
        for i in range(user_onset, min(total, user_onset + user_len)):
            user[i] = user_db
        return user, [True] * total

    out = []
    base_user, base_agent = scenario(20, 25)
    for erle in (30, 26, 22, 20, 15, 10):
        out.append(("erle_%d_db" % erle, base_user, base_agent, {"aecErleDb": erle}))
    dip_user = list(base_user)
    dip_user[22] = -60
    out.append(("user_dip_resets_run", dip_user, base_agent, {}))
    out.append(("agent_silent_no_barge", base_user, [False] * 60, {}))
    quiet_user, _ = scenario(20, 25, user_db=-45)
    out.append(("user_too_quiet", quiet_user, base_agent, {}))
    out.append(("tight_budget_40ms", base_user, base_agent, {"budgetMs": 40}))
    agent_late = [False] * 30 + [True] * 30
    out.append(("agent_starts_mid_user", base_user, agent_late, {}))

    cases = []
    for name, user, agent, opts in out:
        kw = {
            "agent_playback_dbfs": opts.get("agentPlaybackDbfs", -14),
            "aec_erle_db": opts.get("aecErleDb", 26),
            "frame_ms": opts.get("frameMs", 10),
            "on_threshold_dbfs": opts.get("onThresholdDbfs", -34),
            "min_speech_ms": opts.get("minSpeechMs", 50),
            "budget_ms": opts.get("budgetMs", 300),
        }
        cases.append({
            "name": name,
            "input": {"userFramesDbfs": user, "agentSpeaking": agent, "options": opts},
            "expected": to_camel(detect_barge_in(user, agent, **kw)),
        })
    return cases


def _rfc_cases() -> list[dict[str, Any]]:
    def pk(rows):
        return [{"seq": i, "sendTsMs": s, "arrivalMs": a} for i, (s, a) in enumerate(rows)]

    raw = [
        ("perfect_pacing", pk([(i * 20, 50 + i * 20) for i in range(8)])),
        ("alternating_5ms", pk([(i * 20, 50 + i * 20 + (5 if i % 2 else 0)) for i in range(10)])),
        ("single_spike_40ms", pk([(i * 20, 50 + i * 20 + (40 if i == 4 else 0)) for i in range(10)])),
        ("ramp_delay", pk([(i * 20, 50 + i * 23) for i in range(8)])),
        ("single_packet", pk([(0, 33)])),
    ]
    out = []
    for name, packets in raw:
        snake = [{"seq": p["seq"], "send_ts_ms": p["sendTsMs"], "arrival_ms": p["arrivalMs"]} for p in packets]
        out.append({"name": name, "input": {"packets": packets}, "expected": to_camel(rfc3550_jitter(snake))})
    return out


def _playout_cases() -> list[dict[str, Any]]:
    raw = [
        ("zero_jitter", {"jitterMs": 0}),
        ("jitter_2_5", {"jitterMs": 2.5}),
        ("jitter_5", {"jitterMs": 5}),
        ("jitter_7_3", {"jitterMs": 7.3}),
        ("jitter_12", {"jitterMs": 12}),
        ("clamp_max", {"jitterMs": 80}),
        ("frame_10ms", {"jitterMs": 6.1, "frameMs": 10}),
        ("k_2_min_40", {"jitterMs": 3, "k": 2, "minMs": 40}),
    ]
    out = []
    for name, inp in raw:
        val = adaptive_playout_target_ms(
            inp["jitterMs"],
            frame_ms=inp.get("frameMs", 20),
            base_ms=inp.get("baseMs", 20),
            k=inp.get("k", 4),
            min_ms=inp.get("minMs", 20),
            max_ms=inp.get("maxMs", 200),
        )
        out.append({"name": name, "input": inp, "expected": val})
    return out


def _similarity_cases() -> dict[str, list[dict[str, Any]]]:
    jac = [
        ("identical", "The voucher API scales", "the voucher api scales"),
        ("disjoint", "hello world", "redis lock"),
        ("partial", "we use redis optimistic locking", "redis locking at scale"),
        ("punctuation", "Hello, world!!", "hello world"),
        ("both_empty", "", "   "),
        ("duplicates", "go go go now", "go now"),
    ]
    cos = [
        ("parallel", [1, 2, 3], [2, 4, 6]),
        ("orthogonal", [1, 0, 0], [0, 1, 0]),
        ("opposite", [1, -2, 0.5], [-1, 2, -0.5]),
        ("generic", [0.3, 0.8, -0.1, 0.45], [0.25, 0.7, 0.05, 0.5]),
        ("zero_vector", [0, 0, 0], [1, 2, 3]),
    ]
    echo = [
        ("exact_echo", "Well I scaled the voucher API", "well i scaled the voucher api", 0.7),
        ("near_echo", "well i scaled the voucher api to 5000 rps", "well i scaled the voucher api to five thousand rps", 0.5),
        ("genuine_reply", "can you explain the redis lock", "well i scaled the voucher api", 0.7),
        ("boundary_equal_not_echo", "a b c d e f g h i", "a b c d e f g j", 0.7),
        ("loose_threshold", "redis lock design", "redis lock", 0.6),
    ]
    return {
        "jaccard": [{"name": n, "input": {"a": a, "b": b}, "expected": jaccard_similarity(a, b)} for n, a, b in jac],
        "cosine": [{"name": n, "input": {"a": a, "b": b}, "expected": cosine_similarity(a, b)} for n, a, b in cos],
        "echo": [
            {
                "name": n,
                "input": {"stt": s, "lastTts": t, "threshold": th},
                "expected": {"jaccard": jaccard_similarity(s, t), "isEcho": is_echo_transcript(s, t, th)},
            }
            for n, s, t, th in echo
        ],
    }


def _budget_cases() -> list[dict[str, Any]]:
    raw = [
        ("native_s2s_300", NATIVE_S2S_STAGES, 300),
        ("cascaded_300", CASCADED_ASR_LLM_TTS_STAGES, 300),
        ("cascaded_1000", CASCADED_ASR_LLM_TTS_STAGES, 1000),
        ("native_exact_255", NATIVE_S2S_STAGES, 255),
        ("tie_first_wins", [{"name": "a", "ms": 50}, {"name": "b", "ms": 50}, {"name": "c", "ms": 10}], 100),
    ]
    return [
        {"name": n, "input": {"stages": st, "budgetMs": b}, "expected": to_camel(mouth_to_ear_budget(st, b))}
        for n, st, b in raw
    ]


def _fade_cases() -> list[dict[str, Any]]:
    raw = [(0, 80), (10, 80), (20, 80), (40, 80), (80, 80), (120, 80), (-5, 80), (25, 50)]
    return [
        {
            "name": "t%s_T%s" % (t, f),
            "input": {"tMs": t, "fadeMs": f},
            "expected": {"gain": fade_gain(t, f), "gainDb": fade_gain_db(t, f)},
        }
        for t, f in raw
    ]


def _emodel_cases() -> list[dict[str, Any]]:
    raw = [
        ("fec_ppl3_d150", {"delayMs": 150, "bpl": 26.0, "ppl": 3}),
        ("nofec_ppl3_d150", {"delayMs": 150, "bpl": 14.5, "ppl": 3}),
        ("fec_ppl5_d150", {"delayMs": 150, "bpl": 26.0, "ppl": 5}),
        ("nofec_ppl5_d150", {"delayMs": 150, "bpl": 14.5, "ppl": 5}),
        ("clean_d50", {"delayMs": 50, "bpl": 26.0, "ppl": 0}),
        ("long_delay_d300", {"delayMs": 300, "bpl": 26.0, "ppl": 1}),
        ("bursty_ppl4_burst2", {"delayMs": 120, "bpl": 26.0, "ppl": 4, "burstR": 2}),
        ("codec_ie10_d100", {"delayMs": 100, "bpl": 20.0, "ppl": 1, "ie": 10}),
    ]
    out = []
    for name, inp in raw:
        r = e_model_r(
            inp["delayMs"], inp["bpl"], inp["ppl"],
            r0=inp.get("r0", 93.2), is_=inp.get("is", 1.4), ie=inp.get("ie", 0), burst_r=inp.get("burstR", 1),
        )
        out.append({"name": name, "input": inp, "expected": {"r": r, "mos": mos_from_r(r)}})
    for name, r in (("mos_clamp_low", -5.0), ("mos_clamp_high", 104.0), ("mos_r_60", 60.0)):
        out.append({"name": name, "input": {"rOverride": r}, "expected": {"r": r, "mos": mos_from_r(r)}})
    return out


def build_golden_vectors() -> dict[str, Any]:
    sim = _similarity_cases()
    return {
        "version": 1,
        "tolerance": 1e-6,
        "generator": "services/voice-duplex-python/app/golden_parity.py::build_golden_vectors",
        "vad": _vad_cases(),
        "bargeIn": _barge_cases(),
        "falseSelfInterruptionRate": [
            {"name": n, "input": {"erleDbList": lst}, "expected": false_self_interruption_rate_pct(lst)}
            for n, lst in (
                ("erle_ge_22_zero_pct", [22, 24, 26, 28, 30, 35]),
                ("erle_10_full_pct", [10]),
                ("mixed_half", [10, 15, 26, 30]),
            )
        ],
        "rfc3550": _rfc_cases(),
        "playout": _playout_cases(),
        "jaccard": sim["jaccard"],
        "cosine": sim["cosine"],
        "echo": sim["echo"],
        "budget": _budget_cases(),
        "latencyRatio": {
            "input": {"slowMs": 980, "fastMs": 255},
            "expected": latency_ratio(980, 255),
        },
        "fade": _fade_cases(),
        "eModel": _emodel_cases(),
        "lehmer": [
            {"name": "seed_%d" % s, "input": {"seed": s, "n": 6}, "expected": lehmer_sequence(s, 6)}
            for s in (1, 42, 20261205, 2147483646, 0)
        ],
        "netEq": [
            {"name": "seed_%d" % s, "input": {"seed": s, "frames": 40}, "expected": to_camel(net_eq_trace(s, 40))}
            for s in (42, 7, 20261205)
        ],
    }


def write_golden_vectors(path: Path = GOLDEN_VECTORS_PATH) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(build_golden_vectors(), indent=2) + "\n", encoding="utf-8")
    return path


if __name__ == "__main__":  # pragma: no cover
    print(write_golden_vectors())
