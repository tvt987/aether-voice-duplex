# Aether Voice Duplex

[![CI & GitHub Pages Deploy](https://github.com/tvt987/aether-voice-duplex/actions/workflows/ci-and-deploy.yml/badge.svg)](https://github.com/tvt987/aether-voice-duplex/actions/workflows/ci-and-deploy.yml)
[![Live Interactive Console](https://img.shields.io/badge/Live_Demo-GitHub_Pages-22D3EE?style=flat-square&logo=github)](https://tvt987.github.io/aether-voice-duplex/)
[![Python 3.12 FastAPI](https://img.shields.io/badge/Backend-Python_3.12_FastAPI-10B981?style=flat-square)](services/voice-duplex-python/)
[![React 18 + Three.js](https://img.shields.io/badge/Frontend-React_18_%2B_Three.js-FBBF24?style=flat-square)](web/aether-duplex-console/)

**Full-Duplex Speech-to-Speech (S2S) AI Pipeline, WebRTC NetEQ Adaptive Jitter-Buffer & 50ms Silero VAD Barge-In Lab.**

Live interactive console: **[https://tvt987.github.io/aether-voice-duplex/](https://tvt987.github.io/aether-voice-duplex/)**

---

## Architectural Highlights

1. **End-to-End Mouth-to-Ear Turn Latency Waterfall & ITU-T G.107 E-Model (`MOS 1.0–4.5`)**
   - Quantitative side-by-side comparison of **Native Full-Duplex S2S** (`VAD 45ms + Unified Audio-Token Core 165ms + WebRTC NetEQ 45ms = 255ms P50`) versus **Cascaded Pipelines** (`VAD 180ms + Streaming ASR 240ms + LLM TTFT 320ms + Neural TTS 190ms + Playout 50ms = 980ms P50`).
   - Analytical `P50 / P95 / P99` latency quantiles and calibrated ITU-T G.107 E-Model R-Factor / MOS scoring capturing conversational delay knees (`>177.3ms`), jitter micro-stutter, and wideband Opus packet-loss impairment.

2. **50ms Silero-Style Neural VAD Barge-In, 80ms Exponential Fade-Out & AEC ERLE Guard**
   - Models human interruption onset detection, playout ring-buffer flush (`14ms` Native S2S vs `68ms` Cascaded HTTP/TTS), click-free **80ms exponential fade-out** (`-40 dB` smooth ramp), talk-over collision span, and **Acoustic Echo Cancellation (`ERLE dB`)** margin preventing speaker-to-mic self-interruption loops.
   - Interactive **Three.js 3D Dual-Stream Acoustic Waveguide & Duplex Spectrogram** paired with an optional **Real Web Audio API Synthesizer** that executes an authentic `exponentialRampToValueAtTime` 80ms cut on the AI carrier tone when Human Barge-In fires.

3. **WebRTC NetEQ Adaptive Jitter Buffer & Opus In-Band FEC / Deep PLC Simulator**
   - Simulates RTP arrival jitter (`5–120ms`), Gilbert-Elliott correlated burst packet loss (`0–15%`, `1.0–4.0x` burst ratio), adaptive target jitter-buffer sizing, late-packet underrun rate, and analytical Opus LBRR FEC recovery (`useinbandfec=1`) vs Deep PLC concealment.
   - Generates a deterministic 40-frame RTP packet trace using a cross-language bit-identical Lehmer LCG.

4. **Production Audio Telemetry SLA Gate & Config Export**
   - Audits live voice session profiles against four production gates: `P95 E2E <= 650ms`, `Barge-In Cut <= 120ms`, `ITU-T G.107 MOS >= 3.80`, and `Echo False-Trigger == 0.0%`.
   - Synthesizes 1-click exportable **WebRTC SDP (`a=fmtp:111`)** and **LiveKit / S2S Agent JSON** configurations.

---

## Monorepo Layout

```text
aether-voice-duplex/
├── services/voice-duplex-python/   # Python 3.12 FastAPI DSP Engine + 26 pytest tests + Dockerfile
│   ├── app/duplex_dsp.py           # ITU-T G.107, NetEQ, Opus FEC, Silero VAD & SLA Gate engine
│   ├── app/main.py                 # FastAPI REST endpoints
│   └── tests/test_duplex_dsp.py    # 26 deterministic unit & API integration tests
├── web/aether-duplex-console/      # React 18 + TypeScript + Vite + Three.js + Web Audio Console
│   ├── src/engines/duplexEngine.ts # Bit-exact TypeScript DSP twin (zero backend cold-start)
│   ├── src/engines/duplexEngine.test.ts  # 24 Vitest tests verifying cross-language parity
│   ├── src/audio/duplexAudioSynth.ts     # Real Web Audio API harmonic tone & 80ms exp fade
│   ├── src/components/AcousticWaveguide3D.tsx
│   ├── src/components/LatencyWaterfallSvg.tsx
│   └── src/components/NetEqJitterSvg.tsx
├── openapi/openapi.yaml            # OpenAPI 3.1.0 specification
├── docs/ADR-001-Full-Duplex-S2S-And-NetEQ-BargeIn.md
├── docker-compose.yml
└── .github/workflows/ci-and-deploy.yml
```

---

## Local Development & Verification

### 1. Python 3.12 FastAPI Backend
```bash
cd services/voice-duplex-python
pip install -r requirements.txt
PYTHONPATH=. pytest -v
uvicorn app.main:app --reload --port 8080
```

### 2. React 18 + Three.js Mastering Console
```bash
cd web/aether-duplex-console
npm ci
npm test
npm run build
npm run dev
```

### 3. Docker Compose
```bash
docker compose up --build
```

---

## API Surface (`openapi/openapi.yaml`)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Service liveness and DSP engine metadata |
| `POST` | `/api/v1/duplex/latency-waterfall` | Native S2S vs Cascaded E2E waterfall + ITU-T G.107 MOS |
| `POST` | `/api/v1/duplex/barge-in` | 50ms Silero VAD cut, 80ms fade envelope & AEC ERLE audit |
| `POST` | `/api/v1/webrtc/jitter-sim` | WebRTC NetEQ adaptive buffer, Opus FEC/PLC & 40-frame trace |
| `POST` | `/api/v1/duplex/sla-audit` | 4-gate production SLA audit + WebRTC SDP / LiveKit config |

---

## Author

**Truong Van Tinh** — Principal Full-Stack Systems Architect
GitHub: [github.com/tvt987](https://github.com/tvt987)
