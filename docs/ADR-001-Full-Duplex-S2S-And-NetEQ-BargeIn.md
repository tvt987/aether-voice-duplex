# ADR-001: Native Full-Duplex Speech-to-Speech Pipeline, WebRTC NetEQ Adaptive Jitter-Buffer & 50ms Silero VAD Barge-In Guard

- **Status:** Accepted
- **Date:** 2026-12-04
- **Author:** Truong Van Tinh (Principal Full-Stack Systems Architect)
- **Repository:** `tvt987/aether-voice-duplex`

---

## 1. Context & Problem Statement

Conversational voice AI agents historically adopted a **cascaded 5-stage pipeline** (`Endpointing VAD -> Streaming ASR -> LLM TTFT -> Neural TTS Vocoder -> WebRTC Playout`). Even with aggressive streaming optimizations, summing median stage durations produces a ~980 ms P50 mouth-to-ear turn gap and >1,200 ms P95 tail latency:

| Pipeline Stage | Cascaded P50 (ms) | Native Full-Duplex S2S P50 (ms) | Delta (ms) |
| --- | ---: | ---: | ---: |
| Voice Activity Detection (VAD) | 180.0 | 45.0 | -135.0 |
| Streaming ASR Finalization | 240.0 | 0.0 (collapsed) | -240.0 |
| LLM / Unified Audio-Token Core | 320.0 | 165.0 | -155.0 |
| Neural TTS Vocoder First Chunk | 190.0 | 0.0 (collapsed) | -190.0 |
| WebRTC NetEQ + Transport (20ms jitter, 30ms RTT) | 50.0 | 45.0 | -5.0 |
| **Total P50 E2E Turn Latency** | **980.0** | **255.0** | **-725.0 (3.84x faster)** |

In natural human dialogue, inter-turn silence averages ~200 ms. Delays exceeding ~650 ms at P95 trigger double-talk collisions where the caller repeats themselves right as the agent begins speaking. Furthermore, two secondary acoustic failures degrade production voice AI:

1. **Talk-Over Collisions & Self-Interruption Echo Loops:** If the agent cannot detect human interruption within 50 ms, flush its playout ring buffer, and attenuate output smoothly without DC click artifacts, callers perceive the agent as unresponsive. Conversely, if Acoustic Echo Cancellation (AEC) delivers insufficient Echo Return Loss Enhancement (`ERLE dB`), residual downlink playback bleeds back into the microphone above the VAD floor, causing the agent to interrupt itself continuously.
2. **Wireless Packet Loss & Arrival Jitter:** Mobile/Wi-Fi WebRTC legs exhibit bursty packet loss (Gilbert-Elliott correlation) and 20–120 ms arrival jitter. Undersized jitter buffers induce late-packet underruns, while oversized static buffers destroy turn latency.

---

## 2. Architectural Decisions

### Decision 1: Unified Native Full-Duplex S2S Turn Architecture
We standardize production conversational SLA budgeting around a **3-stage Native Full-Duplex S2S pipeline** (Neural Frame VAD -> Unified Audio-Token S2S Core -> WebRTC NetEQ) while keeping the Cascaded model parameterized side-by-side for quantitative migration benchmarking. Analytical quantiles (`P50`, `P95`, `P99`) are computed deterministically from stage variance coefficients (`CV`), network jitter, and packet loss.

### Decision 2: ITU-T G.107 E-Model Voice Quality Telemetry (`MOS 1.0–4.5`)
Rather than relying solely on raw millisecond timers, every configuration is scored using the **ITU-T G.107 E-Model** calibrated for wideband Opus (`R0 = 93.2`, `Ie_base = 3.0`, `Bpl = 26.0` with In-Band FEC vs `14.5` without FEC):

$$R = \text{clamp}(R_0 - I_d(T_a) - I_{e,\text{eff}}(P_{pl}) - I_j(\text{jitter}),\; 0,\; 100)$$

$$\text{MOS} = 1 + 0.035 R + 7 \times 10^{-6} R (R - 60)(100 - R)$$

The conversational delay knee at $T_a > 177.3\text{ ms}$ directly penalizes cascaded pipelines whose effective turn-taking delay triggers conversational awkwardness, surfacing both acoustic and turn-taking quality in a single standardized score (`>= 3.80 MOS` SLA).

### Decision 3: 50ms Silero-Style VAD Barge-In Guard, 80ms Exponential Fade-Out & AEC ERLE Floor
- **Detection Window:** Frame-level neural VAD runs on a 50 ms confirmation stride (`vad_window_ms = 50`), adjusted dynamically if speech-to-residual-echo SNR drops below 12 dB.
- **Zero-Click Exponential Ramp:** Abruptly zeroing PCM playback creates audible pops/clicks. Upon barge-in trigger, the downlink ring buffer is flushed (`14 ms` in Native S2S vs `68 ms` in Cascaded HTTP/TTS streams) and an **80 ms exponential gain envelope** ($g(t) = e^{-4.60517 \cdot t / T_{\text{fade}}}$, reaching $-40\text{ dB}$ then clamping to $0.0$) cleanly yields the floor (`92 ms` perceived $-12\text{ dB}$ cut <= `120 ms` SLA).
- **AEC ERLE Interlock:** Residual echo is evaluated against the VAD noise floor (`residual_echo = ai_playback - 6 dB room_coupling - aec_erle_db`). A 4 dB safety margin below `vad_threshold_dbfs` enforces `0.0%` false self-interruption.

### Decision 4: WebRTC NetEQ Adaptive Buffer & Opus In-Band LBRR FEC
- **Adaptive Target Depth:** NetEQ tracks arrival jitter and burstiness to size `target_buffer_ms = min(320, max(frame_ms, 18 + 2.15 * jitter_ms + (burst_ratio - 1) * 12))`.
- **Gilbert-Elliott FEC Analytics:** Opus In-Band FEC (`useinbandfec=1`, ~7.2 kbps overhead) piggybacks a low-bitrate copy of frame $N-1$ inside packet $N$. Under burst ratio $B$, conditional consecutive loss is $p_{\text{cond}} = p + (1-p)(1 - 1/B)$, giving an analytical FEC recovery efficiency of $(1 - p_{\text{cond}}) \times 0.92$. Unrecovered frames fall back to Opus Deep PLC.

### Decision 5: Dual-Runtime Deterministic Engine Parity
To guarantee zero backend cold-start on static GitHub Pages while preserving an enterprise Python 3.12 FastAPI deployment target:
- `services/voice-duplex-python/app/duplex_dsp.py` implements the authoritative REST DSP engine (`26 pytest tests`).
- `web/aether-duplex-console/src/engines/duplexEngine.ts` implements an exact TypeScript mathematical twin including a bit-identical Lehmer LCG (`state = (state * 48271) % 2147483647`) for the 40-frame NetEQ RTP telemetry trace.

---

## 3. Production Telemetry SLA Quality Gate

All live session profiles are audited against four non-negotiable production gates:

1. `P95 E2E Mouth-to-Ear Latency <= 650.0 ms`
2. `Active Barge-In Effective Cut <= 120.0 ms`
3. `ITU-T G.107 E-Model Voice MOS >= 3.80`
4. `AEC Residual Echo False-Trigger Rate == 0.0%`

Failing any gate produces actionable remediation guidance and synthesizes an immediately exportable **WebRTC SDP `a=fmtp:111`** line and **LiveKit Agent JSON configuration**.

---

## 4. Consequences & Tradeoffs

- **Bandwidth vs. Resilience:** Enabling Opus In-Band FEC adds `7.2 kbps` uplink/downlink overhead (`~22%` at 32 kbps) in exchange for `>0.35 MOS` protection under 5–10% wireless packet loss.
- **AEC Aggressiveness vs. Double-Talk Transparency:** Requiring `ERLE >= 22 dB` guarantees zero self-interruption loops but assumes hardware/WebRTC APM3 acoustic echo cancellation is calibrated prior to VAD inference.
- **Client-Side Web Audio Synthesis:** The browser console uses native Web Audio API (`AudioContext`, dual harmonic oscillators, lowpass filter, `exponentialRampToValueAtTime`) so engineers can audibly verify the 80 ms fade-out behavior during barge-in events with zero external media dependencies.
