"""FE/BE golden-vector parity: Python kernels must reproduce tests/golden_vectors.json
(the same file asserted by web/aether-duplex-console/src/engines/goldenParity.test.ts)."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import pytest

from app.golden_parity import (
    CASCADED_ASR_LLM_TTS_STAGES,
    LEHMER_MODULUS,
    NATIVE_S2S_STAGES,
    adaptive_playout_target_ms,
    build_golden_vectors,
    cosine_similarity,
    detect_barge_in,
    e_model_r,
    fade_gain,
    fade_gain_db,
    false_self_interruption_rate_pct,
    is_echo_transcript,
    jaccard_similarity,
    latency_ratio,
    lehmer_next,
    lehmer_sequence,
    mos_from_r,
    mouth_to_ear_budget,
    net_eq_trace,
    rfc3550_jitter,
    to_camel,
    vad_hysteresis_detect,
)

VECTORS_PATH = Path(__file__).resolve().parents[3] / "tests" / "golden_vectors.json"
V: dict[str, Any] = json.loads(VECTORS_PATH.read_text(encoding="utf-8"))
TOL: float = V["tolerance"]


def assert_parity(actual: Any, expected: Any, path: str = "$") -> None:
    if isinstance(expected, bool) or expected is None or isinstance(expected, str):
        assert actual == expected and type(actual) is type(expected), f"{path}: {actual!r} != {expected!r}"
        return
    if isinstance(expected, (int, float)):
        assert isinstance(actual, (int, float)) and not isinstance(actual, bool), path
        assert abs(actual - expected) <= TOL, f"{path}: {actual} vs {expected}"
        return
    if isinstance(expected, list):
        assert isinstance(actual, list) and len(actual) == len(expected), f"{path} length"
        for i, (a, e) in enumerate(zip(actual, expected)):
            assert_parity(a, e, f"{path}[{i}]")
        return
    assert isinstance(actual, dict), path
    assert sorted(actual) == sorted(expected), f"{path} keys {sorted(actual)} != {sorted(expected)}"
    for k, e in expected.items():
        assert_parity(actual[k], e, f"{path}.{k}")


def cases(key: str):
    return [pytest.param(c, id=c["name"]) for c in V[key]]


def test_vectors_file_is_regenerated_exactly():
    assert_parity(build_golden_vectors(), V)


@pytest.mark.parametrize("c", cases("vad"))
def test_vad_hysteresis(c):
    o = c["input"]["options"]
    got = vad_hysteresis_detect(
        c["input"]["framesDbfs"],
        frame_ms=o.get("frameMs", 10),
        on_threshold_dbfs=o.get("onThresholdDbfs", -34),
        off_threshold_dbfs=o.get("offThresholdDbfs", -42),
        attack_frames=o.get("attackFrames", 3),
        hangover_frames=o.get("hangoverFrames", 30),
    )
    assert_parity(to_camel(got), c["expected"])


@pytest.mark.parametrize("c", cases("bargeIn"))
def test_barge_in(c):
    o = c["input"]["options"]
    got = detect_barge_in(
        c["input"]["userFramesDbfs"],
        c["input"]["agentSpeaking"],
        agent_playback_dbfs=o.get("agentPlaybackDbfs", -14),
        aec_erle_db=o.get("aecErleDb", 26),
        frame_ms=o.get("frameMs", 10),
        on_threshold_dbfs=o.get("onThresholdDbfs", -34),
        min_speech_ms=o.get("minSpeechMs", 50),
        budget_ms=o.get("budgetMs", 300),
    )
    assert_parity(to_camel(got), c["expected"])


@pytest.mark.parametrize("c", cases("falseSelfInterruptionRate"))
def test_false_self_interruption_rate(c):
    assert_parity(false_self_interruption_rate_pct(c["input"]["erleDbList"]), c["expected"])


def test_erle_22_zero_pct_and_erle_10_false_trigger():
    assert false_self_interruption_rate_pct([22, 24, 26, 30]) == 0.0
    r = detect_barge_in([-70] * 60, [True] * 60, aec_erle_db=10)
    assert r["false_self_interruption"] is True and r["residual_echo_dbfs"] == -24


@pytest.mark.parametrize("c", cases("rfc3550"))
def test_rfc3550_jitter(c):
    pk = [{"seq": p["seq"], "send_ts_ms": p["sendTsMs"], "arrival_ms": p["arrivalMs"]} for p in c["input"]["packets"]]
    assert_parity(to_camel(rfc3550_jitter(pk)), c["expected"])


@pytest.mark.parametrize("c", cases("playout"))
def test_adaptive_playout(c):
    i = c["input"]
    got = adaptive_playout_target_ms(
        i["jitterMs"],
        frame_ms=i.get("frameMs", 20),
        base_ms=i.get("baseMs", 20),
        k=i.get("k", 4),
        min_ms=i.get("minMs", 20),
        max_ms=i.get("maxMs", 200),
    )
    assert_parity(got, c["expected"])


@pytest.mark.parametrize("c", cases("jaccard"))
def test_jaccard(c):
    assert_parity(jaccard_similarity(c["input"]["a"], c["input"]["b"]), c["expected"])


@pytest.mark.parametrize("c", cases("cosine"))
def test_cosine(c):
    assert_parity(cosine_similarity(c["input"]["a"], c["input"]["b"]), c["expected"])


@pytest.mark.parametrize("c", cases("echo"))
def test_echo_transcript(c):
    i = c["input"]
    got = {
        "jaccard": jaccard_similarity(i["stt"], i["lastTts"]),
        "isEcho": is_echo_transcript(i["stt"], i["lastTts"], i["threshold"]),
    }
    assert_parity(got, c["expected"])


def test_cosine_length_mismatch_raises():
    with pytest.raises(ValueError):
        cosine_similarity([1, 2], [1])


@pytest.mark.parametrize("c", cases("budget"))
def test_mouth_to_ear_budget(c):
    assert_parity(to_camel(mouth_to_ear_budget(c["input"]["stages"], c["input"]["budgetMs"])), c["expected"])


def test_native_vs_cascaded_constants():
    assert sum(s["ms"] for s in NATIVE_S2S_STAGES) == 255
    assert sum(s["ms"] for s in CASCADED_ASR_LLM_TTS_STAGES) == 980
    assert latency_ratio(980, 255) == 3.84 == V["latencyRatio"]["expected"]


@pytest.mark.parametrize("c", cases("fade"))
def test_fade_gain(c):
    i = c["input"]
    got = {"gain": fade_gain(i["tMs"], i["fadeMs"]), "gainDb": fade_gain_db(i["tMs"], i["fadeMs"])}
    assert_parity(got, c["expected"])


def test_fade_80ms_is_minus_40db():
    assert math.isclose(fade_gain(80), 0.01, abs_tol=1e-6)
    assert math.isclose(fade_gain_db(80), -40.0, abs_tol=1e-4)


@pytest.mark.parametrize("c", cases("eModel"))
def test_e_model(c):
    i = c["input"]
    if "rOverride" in i:
        r = i["rOverride"]
    else:
        r = e_model_r(
            i["delayMs"], i["bpl"], i["ppl"],
            r0=i.get("r0", 93.2), is_=i.get("is", 1.4), ie=i.get("ie", 0), burst_r=i.get("burstR", 1),
        )
    assert_parity({"r": r, "mos": mos_from_r(r)}, c["expected"])


def test_fec_beats_no_fec_and_mos_ge_3_80():
    fec = mos_from_r(e_model_r(150, 26.0, 3))
    no_fec = mos_from_r(e_model_r(150, 14.5, 3))
    assert fec >= 3.80 and fec > no_fec


@pytest.mark.parametrize("c", cases("lehmer"))
def test_lehmer_sequence(c):
    assert_parity(lehmer_sequence(c["input"]["seed"], c["input"]["n"]), c["expected"])


@pytest.mark.parametrize("c", cases("netEq"))
def test_net_eq_trace(c):
    assert_parity(to_camel(net_eq_trace(c["input"]["seed"], c["input"]["frames"])), c["expected"])


def test_lehmer_edge_exact():
    assert lehmer_next(1) == 48271
    assert lehmer_next(LEHMER_MODULUS - 1) == ((LEHMER_MODULUS - 1) * 48271) % LEHMER_MODULUS
