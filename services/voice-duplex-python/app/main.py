"""FastAPI application for Aether Voice Duplex S2S & WebRTC DSP Lab."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
