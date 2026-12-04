# Aether Voice Duplex (v3.0)

[![CI & GitHub Pages Deploy](https://github.com/tvt987/aether-voice-duplex/actions/workflows/ci-and-deploy.yml/badge.svg)](https://github.com/tvt987/aether-voice-duplex/actions/workflows/ci-and-deploy.yml)
[![Live Interactive Console](https://img.shields.io/badge/Live_Demo-GitHub_Pages-22D3EE?style=flat-square&logo=github)](https://tvt987.github.io/aether-voice-duplex/)
[![Python 3.12 FastAPI](https://img.shields.io/badge/Backend-Python_3.12_FastAPI-10B981?style=flat-square)](services/voice-duplex-python/)
[![React 18 + Three.js](https://img.shields.io/badge/Frontend-React_18_%2B_Three.js-FBBF24?style=flat-square)](web/aether-duplex-console/)
[![CI Verified Tests](https://img.shields.io/badge/Verified_CI_Tests-106_(54_Pytest_+_52_Vitest)-10B981?style=flat-square)](#local-development--verification)

**Full-Duplex Speech-to-Speech (S2S) AI Pipeline, WebRTC NetEQ Adaptive Jitter-Buffer, 50ms Silero VAD Barge-In, Global Edge SFU / TURN-TLS / SIP PSTN Voice FinOps & Semantic Turn-Taking Endpointing (Prosodic EOQ) Lab.**

Live interactive console (EN / VI Bilingual, Strict OWASP CSP, `React.lazy` Code-Split): **[https://tvt987.github.io/aether-voice-duplex/](https://tvt987.github.io/aether-voice-duplex/)**

---

## Architectural Highlights

1. **End-to-End Mouth-to-Ear Turn Latency Waterfall & ITU-T G.107 E-Model (`MOS 1.0–4.5`)**
   - Quantitative side-by-side comparison of **Native Full-Duplex S2S** (`VAD 45ms + Unified Audio-Token Core 165ms + WebRTC NetEQ 45ms = 255ms P50`) versus **Cascaded Pipelines** (`VAD 180ms + Streaming ASR 240ms + LLM TTFT 320ms + Neural TTS 190ms + Playout 50ms = 980ms P50`).
   - Analytical `P50 / P95 / P99` latency quantiles and calibrated ITU-T G.107 E-Model R-Factor / MOS scoring capturing conversational delay knees (`>177.3ms`), jitter micro-stutter, and wideband Opus packet-loss impairment.

2. **50ms Silero-Style Neural VAD Barge-In, 80ms Exponential Fade-Out & AEC ERLE Guard**
   - Models human interruption onset detection, playout ring-buffer flush (`14ms` Native S2S vs `68ms` Cascaded HTTP/TTS), click-free **80ms exponential fade-out** (`-40 dB` smooth ramp), talk-over collision span, and **Acoustic Echo Cancellation (`ERLE dB`)** margin preventing speaker-to-mic self-interruption loops.
   - Lazy-loaded **Three.js 3D Dual-Stream Acoustic Waveguide & Duplex Spectrogram** paired with an on-demand **Real Web Audio API Synthesizer** that executes an authentic `exponentialRampToValueAtTime` 80ms cut on the AI carrier tone when Human Barge-In fires.

3. **WebRTC NetEQ Adaptive Jitter Buffer & Opus In-Band FEC / Deep PLC Simulator**
   - Simulates RTP arrival jitter (`5–120ms`), Gilbert-Elliott correlated burst packet loss (`0–15%`, `1.0–4.0x` burst ratio), adaptive target jitter-buffer sizing, late-packet underrun rate, and analytical Opus LBRR FEC recovery (`useinbandfec=1`) vs Deep PLC concealment.
   - Generates a deterministic 40-frame RTP packet trace using a cross-language bit-identical Lehmer LCG.

4. **Production Audio Telemetry SLA Gate & Config Export**
   - Audits live voice session profiles against four production gates: `P95 E2E <= 650ms`, `Barge-In Cut <= 120ms`, `ITU-T G.107 MOS >= 3.80`, and `Echo False-Trigger == 0.0%`.
   - Synthesizes 1-click exportable **WebRTC SDP (`a=fmtp:111`)** and **LiveKit / S2S Agent JSON** configurations.

5. **Global Edge SFU / TURN-TLS Relay, SIP PSTN Bridge & 1,000-Call Voice FinOps (v2.0)**
   - Multi-region Edge SFU placement simulator across **`US-East`**, **`EU-Frankfurt`**, **`SG-Asia`**, and **`TYO-Edge`** modeling Direct ICE/STUN UDP vs **TURN-UDP (`+28..48ms`)** and **TURN-TLS 443 (`+45..65ms`)** firewall relay fallback penalties.
   - **SIP Trunk PSTN Bridge** modeling G.711 PCMU 8kHz (`+40ms`, `-6.5` R-factor cap, `$8.50/1k min`) and G.722 Wideband 16kHz (`+30ms`, `-2.2` R-factor, `$9.50/1k min`) transcoding to Opus 48kHz.
   - **Concurrent 1,000-Call GPU/CPU Cluster Sizing & Unit Economics (`$/1,000 voice min`)**: compares NVIDIA H100 80GB and L40S 48GB cluster sizing for Native S2S (`$2.60/1k min`, 39 H100s) vs Cascaded Whisper+LLM+TTS (`$4.98/1k min`, 61 H100s -> **`-47.8% unit cost savings`**).

6. **Semantic Turn-Taking Endpointing (Prosodic EOQ vs Fixed-Silence VAD) & Security Hardening (v3.0)**
   - Compares **Naive Fixed-Silence VAD** (`250ms` aggressive -> `34.0%` false cut-offs in EN / `46.4%` in EN-VI code-switching vs `900ms` conservative -> sluggish `1,150ms` dead air) against **Neural Semantic Turn-Completion Endpointing** fusing F0 pitch-fall contour, lexical tone adjustment (Vietnamese 6-tone), and syntactic completeness to hit **`220ms` turn-gap** with **`2.12%`–`2.85%` (`< 3.5%`) false cut-offs**.
   - Interactive **SVG Endpointing Pareto Curve** (`Turn Latency ms` vs `Premature Cut-Off %`) with 1-click EN, VI 6-Tone, Mixed EN/VI Technical Code-Switching, and Hesitant Readback presets + JSON policy export.
   - **Performance & OWASP Hardening:** `React.lazy` + `Suspense` splits `AcousticWaveguide3D` (Three.js), `NetEqLabPanel`, `SlaGatePanel`, `EdgeMediaRouterPanel`, `SemanticEndpointingPanel`, and `duplexAudioSynth` into async chunks (initial entry JS `53.21 kB` / `19.68 kB` gzip) paired with a Strict OWASP Content-Security-Policy (`script-src 'self'`, zero `unsafe-eval`, `object-src 'none'`).

---

## Monorepo Layout

```text
aether-voice-duplex/
├── services/voice-duplex-python/          # Python 3.12 FastAPI DSP, Edge FinOps & Semantic EOQ (54 pytest)
│   ├── app/duplex_dsp.py                  # ITU-T G.107, NetEQ, Opus FEC, Silero VAD, SLA, Edge & EOQ
│   ├── app/main.py                        # FastAPI v3.0 REST endpoints
│   └── tests/test_duplex_dsp.py           # 54 deterministic unit & API integration tests
├── web/aether-duplex-console/             # React 18 + TS + Vite Lazy-Split + Three.js + Strict OWASP CSP
│   ├── index.html                         # Strict OWASP CSP meta (zero unsafe-eval)
│   ├── src/engines/duplexEngine.ts        # Bit-exact TypeScript DSP, FinOps & Semantic EOQ twin
│   ├── src/engines/duplexEngine.test.ts   # 52 Vitest tests (Python golden parity, CSP, SAST, i18n)
│   ├── src/i18n/translations.ts           # Full EN / VI bilingual studio dictionary
│   ├── src/audio/duplexAudioSynth.ts      # Dynamically imported Web Audio API 80ms exp fade synth
│   └── src/components/                    # React.lazy split 3D waveguide, SVG charts & 5 workbench tabs
├── openapi/openapi.yaml                   # OpenAPI 3.1.0 specification (v3.0.0)
├── docs/
│   ├── ADR-001-Full-Duplex-S2S-And-NetEQ-BargeIn.md
│   ├── ADR-002-Edge-SFU-TURN-Routing-And-Voice-FinOps.md
│   └── ADR-003-Semantic-Endpointing-And-Turn-Taking.md
├── docker-compose.yml
└── .github/workflows/ci-and-deploy.yml
```

---

## Local Development & Verification

### 1. Python 3.12 FastAPI Backend (`54 pytest tests`)
```bash
cd services/voice-duplex-python
pip install -r requirements.txt
PYTHONPATH=. pytest -v
uvicorn app.main:app --reload --port 8080
```

### 2. React 18 + Three.js Mastering Console (`52 Vitest tests`)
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

## API Surface (`openapi/openapi.yaml` v3.0.0)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Service liveness and DSP v3.0 engine metadata |
| `POST` | `/api/v1/duplex/latency-waterfall` | Native S2S vs Cascaded E2E waterfall + ITU-T G.107 MOS |
| `POST` | `/api/v1/duplex/barge-in` | 50ms Silero VAD cut, 80ms fade envelope & AEC ERLE audit |
| `POST` | `/api/v1/webrtc/jitter-sim` | WebRTC NetEQ adaptive buffer, Opus FEC/PLC & 40-frame trace |
| `POST` | `/api/v1/duplex/sla-audit` | 4-gate production SLA audit + WebRTC SDP / LiveKit config |
| `POST` | `/api/v1/duplex/edge-economics` | Global Edge SFU / TURN-TLS / SIP PSTN & `$/1k min` Voice FinOps |
| `POST` | `/api/v1/duplex/endpointing` | Semantic EOQ vs Fixed-Silence VAD Pareto frontier & bilingual prosody |

---

## Author

**Truong Van Tinh** — Principal Full-Stack Systems Architect
GitHub: [github.com/tvt987](https://github.com/tvt987)
