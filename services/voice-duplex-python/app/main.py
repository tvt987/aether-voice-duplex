"""FastAPI application for Aether Voice Duplex S2S & WebRTC DSP Lab."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.duplex_dsp import (
    BargeInRequest,
    BargeInResponse,
    EdgeEconomicsRequest,
    EdgeEconomicsResponse,
    JitterSimRequest,
    JitterSimResponse,
    LatencyWaterfallRequest,
    LatencyWaterfallResponse,
    SemanticEndpointingRequest,
    SemanticEndpointingResponse,
    SlaAuditRequest,
    SlaAuditResponse,
    evaluate_sla_gate,
    simulate_barge_in,
    simulate_edge_media_economics,
    simulate_latency_waterfall,
    simulate_semantic_endpointing,
    simulate_webrtc_jitter,
)
from app.golden_parity import (
    is_echo_transcript,
    jaccard_similarity,
    net_eq_trace,
    vad_hysteresis_detect,
)


class VadHysteresisApiRequest(BaseModel):
    frames_dbfs: list[float] = Field(default_factory=list)
    frame_ms: int = Field(default=10, ge=5, le=100)
    on_threshold_dbfs: float = Field(default=-34.0, ge=-80.0, le=0.0)
    off_threshold_dbfs: float = Field(default=-42.0, ge=-90.0, le=0.0)
    attack_frames: int = Field(default=3, ge=1, le=20)
    hangover_frames: int = Field(default=30, ge=1, le=200)


class EchoFilterApiRequest(BaseModel):
    stt_transcript: str = ""
    last_tts_transcript: str = ""
    threshold: float = Field(default=0.7, ge=0.0, le=1.0)


class NetEqTraceApiRequest(BaseModel):
    seed: int = 1337
    frames: int = Field(default=40, ge=1, le=200)
    frame_ms: int = Field(default=20, ge=10, le=60)
    loss_rate: float = Field(default=0.03, ge=0.0, le=0.5)
    spike_prob: float = Field(default=0.08, ge=0.0, le=0.5)


app = FastAPI(
    title="Aether Voice Duplex DSP & WebRTC Telemetry API",
    version="3.0.0",
    description=(
        "Full-Duplex Speech-to-Speech (S2S) AI Pipeline, WebRTC NetEQ Adaptive Jitter-Buffer, "
        "Opus In-Band FEC/PLC, ITU-T G.107 E-Model MOS, 50ms Silero VAD Barge-In Engine, "
        "Global Edge SFU / TURN-TLS / SIP PSTN Voice FinOps, and Semantic Turn-Taking EOQ Engine."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", tags=["System"])
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "aether-voice-duplex",
        "engine": "itu-g107-neteq-silero-edge-semantic-eoq-v3",
        "version": "3.0.0",
    }


@app.post(
    "/api/v1/duplex/latency-waterfall",
    response_model=LatencyWaterfallResponse,
    tags=["Duplex S2S Pipeline"],
)
def latency_waterfall(req: LatencyWaterfallRequest) -> LatencyWaterfallResponse:
    return simulate_latency_waterfall(req)


@app.post(
    "/api/v1/duplex/barge-in",
    response_model=BargeInResponse,
    tags=["VAD & AEC Guard"],
)
def barge_in(req: BargeInRequest) -> BargeInResponse:
    return simulate_barge_in(req)


@app.post(
    "/api/v1/webrtc/jitter-sim",
    response_model=JitterSimResponse,
    tags=["WebRTC NetEQ & Opus FEC"],
)
def jitter_sim(req: JitterSimRequest) -> JitterSimResponse:
    return simulate_webrtc_jitter(req)


@app.post(
    "/api/v1/duplex/sla-audit",
    response_model=SlaAuditResponse,
    tags=["Telemetry SLA Gate"],
)
def sla_audit(req: SlaAuditRequest) -> SlaAuditResponse:
    return evaluate_sla_gate(req)


@app.post(
    "/api/v1/duplex/edge-economics",
    response_model=EdgeEconomicsResponse,
    tags=["Edge SFU, TURN & Voice FinOps"],
)
def edge_economics(req: EdgeEconomicsRequest) -> EdgeEconomicsResponse:
    return simulate_edge_media_economics(req)


@app.post(
    "/api/v1/duplex/endpointing",
    response_model=SemanticEndpointingResponse,
    tags=["Semantic Turn-Taking & EOQ"],
)
def semantic_endpointing(req: SemanticEndpointingRequest) -> SemanticEndpointingResponse:
    return simulate_semantic_endpointing(req)


@app.post("/api/v1/duplex/vad-hysteresis", tags=["VAD & AEC Guard"])
def vad_hysteresis(req: VadHysteresisApiRequest) -> dict[str, Any]:
    return vad_hysteresis_detect(
        req.frames_dbfs,
        frame_ms=req.frame_ms,
        on_threshold_dbfs=req.on_threshold_dbfs,
        off_threshold_dbfs=req.off_threshold_dbfs,
        attack_frames=req.attack_frames,
        hangover_frames=req.hangover_frames,
    )


@app.post("/api/v1/duplex/echo-filter", tags=["VAD & AEC Guard"])
def echo_filter(req: EchoFilterApiRequest) -> dict[str, Any]:
    sim = jaccard_similarity(req.stt_transcript, req.last_tts_transcript)
    return {
        "jaccard_similarity": sim,
        "is_echo": is_echo_transcript(req.stt_transcript, req.last_tts_transcript, req.threshold),
        "threshold": req.threshold,
    }


@app.post("/api/v1/webrtc/neteq-trace", tags=["WebRTC NetEQ & Opus FEC"])
def neteq_trace_api(req: NetEqTraceApiRequest) -> dict[str, Any]:
    return net_eq_trace(
        req.seed,
        frames=req.frames,
        frame_ms=req.frame_ms,
        loss_rate=req.loss_rate,
        spike_prob=req.spike_prob,
    )
