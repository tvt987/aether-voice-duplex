# ADR-002: Multi-Region Edge SFU Placement, TURN-TLS Relay Overhead, SIP PSTN Transcoding & Voice AI FinOps

- **Status:** Accepted
- **Date:** 2026-12-04
- **Author:** Truong Van Tinh (Principal Full-Stack Systems Architect)
- **Repository:** `tvt987/aether-voice-duplex`
- **Supersedes / Extends:** [ADR-001](ADR-001-Full-Duplex-S2S-And-NetEQ-BargeIn.md)

---

## 1. Context & Enterprise Production Reality

ADR-001 solved local mouth-to-ear turn latency (`255 ms` Native S2S vs `980 ms` Cascaded), 50 ms Silero VAD barge-in interruption, and wireless jitter resilience. However, operating a **1,000-concurrent-call global enterprise Voice AI platform** introduces three infrastructural failure modes and FinOps cost drivers that dominate production deployments:

1. **Cross-Region Media Tromboning:** Routing a Singapore (`sg-asia`) caller through a US-East (`us-east`) SFU adds `214 ms` of unavoidable optical backbone RTT before a single neural token is generated, instantly breaching the `150 ms` interactive edge transport budget.
2. **Corporate Firewall TURN-TLS 443 Fallback:** Roughly 15–20% of enterprise callers operate behind symmetric NATs or UDP-blocking proxies that force WebRTC ICE negotiation onto **TURN-UDP (`+28..48 ms`)** or **TURN-TLS TCP/443 (`+45..65 ms` + `+10 ms` TCP head-of-line jitter + double relay egress billing)**.
3. **Legacy PSTN SIP Trunk Bridging (`G.711 PCMU 8kHz` -> `Opus 48kHz`):** Contact centers require PSTN phone-number ingress via SIP Trunks. Bridging G.711 narrowband PCMU through a carrier gateway and software transcoding to Opus adds `+40 ms` latency (`+30 ms` for G.722 16 kHz wideband), imposes a `-6.5` R-factor equipment impairment ceiling on ITU-T G.107 MOS, increases SFU vCPU consumption by `+0.035 vCPU/call`, and adds `$8.50 / 1,000 voice minutes` in carrier trunk fees.

---

## 2. Architectural Decisions

### Decision 1: 4-Region Edge SFU Anycast Placement Matrix
Media termination (LiveKit Edge SFU + Coturn + Silero VAD pre-filter) is distributed across four regional PoPs (`us-east`, `eu-frankfurt`, `sg-asia`, `tyo-edge`). Callers are deterministically pinned to the minimum-RTT Edge PoP (`14–18 ms` intra-metro RTT), keeping total edge transport latency under the **150 ms interactive budget** even when corporate TURN-TLS (`+45..65 ms`) and PSTN G.711 transcoding (`+40 ms`) stack simultaneously (`18 + 65 + 40 = 123 ms <= 150 ms` in `sg-asia`).

### Decision 2: Explicit TURN Relay & SIP Transcode Penalty Accounting
Every transport path is analytically modeled in both `services/voice-duplex-python/app/duplex_dsp.py` (`POST /api/v1/duplex/edge-economics`) and `web/aether-duplex-console/src/engines/duplexEngine.ts`:

| Edge PoP | Intra-Metro RTT | TURN-UDP Overhead | TURN-TLS 443 Overhead | GPU Cost Index | Egress Tariff ($/GB) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `us-east` (Ashburn) | 14 ms | +28 ms | +45 ms | 1.00x | $0.050 |
| `eu-frankfurt` (DE-CIX) | 16 ms | +34 ms | +51 ms | 1.08x | $0.060 |
| `tyo-edge` (Tokyo) | 15 ms | +42 ms | +59 ms | 1.12x | $0.080 |
| `sg-asia` (Singapore) | 18 ms | +48 ms | +65 ms | 1.14x | $0.085 |

- **SIP PSTN Codec Penalties:**
  - `g711_ulaw` (`PCMU/8000`): `+40 ms` latency, `-6.5` R-factor impairment, `+0.035 vCPU/call`, `$8.50 / 1k voice min`.
  - `g722_wideband` (`G722/16000`): `+30 ms` latency, `-2.2` R-factor impairment, `+0.045 vCPU/call`, `$9.50 / 1k voice min`.

### Decision 3: 1,000-Call GPU/CPU S2S Cluster Sizing & `$/1,000 Voice Minutes` FinOps Model
To provide CFO-grade unit economics comparing **Native Full-Duplex S2S** versus **Cascaded (`Whisper + LLM + TTS`)** at target utilization headroom $U \in [45\%, 90\%]$:

- **NVIDIA H100 80GB (`$3.20/hr` US-East baseline):**
  - Native S2S unified audio-token FP8 model sustains `36 concurrent calls/GPU` -> `39 GPUs` for 1,000 calls @ 72% utilization (`$2.08/1k min` GPU).
  - Cascaded pools require separate memory footprints for Streaming ASR (`120 calls/GPU`), TTFT-tuned LLM (`42 calls/GPU`), and Neural TTS (`85 calls/GPU`) -> `61 GPUs` (`$3.25/1k min` GPU) plus 3x microservice orchestration overhead (`$1.65` vs `$0.45 / 1k min`).
- **NVIDIA L40S 48GB (`$1.45/hr` US-East baseline):**
  - Sustains `18 concurrent S2S calls/GPU` vs `~11.6 cascaded calls/GPU`, allowing cost-sensitive edge PoPs to scale horizontally on mid-tier PCIe accelerators while maintaining >45% Native S2S unit-cost savings.
- **Baseline 1,000-Call US-East WebRTC Comparison (H100 @ 72% util, 15% fleet TURN fallback):**
  - **Native Full-Duplex S2S:** `$2.60 / 1,000 voice min` (`$0.0026/min`, `39 GPUs`, `2 x 32-vCPU SFU nodes`, `~$39.8k/mo` @ 35% duty).
  - **Cascaded Whisper+LLM+TTS:** `$4.98 / 1,000 voice min` (`$0.00498/min`, `61 GPUs`, `2 x 32-vCPU SFU nodes`, `~$76.4k/mo` @ 35% duty).
  - **Net FinOps Advantage:** **`-$2.38 / 1,000 voice min` (`-47.8% unit cost`)** alongside a `3.84x` P50 turn-latency reduction.

### Decision 4: Declarative Infrastructure-as-Code Export & Bilingual Operations Console
Operators can export a live, topology-consistent **LiveKit Edge SFU + Coturn TURN-TLS + SIP Trunk YAML manifest** (`aether-edge-sip-trunk.yaml`) and a **Voice Ops & FinOps JSON Scorecard** (`aether.voice.ops.v2`) directly from Tab 04, with full **EN / VI bilingual UI parity**.

---

## 3. Verification & Guardrails

- **Cross-Language Golden Parity:** `services/voice-duplex-python/tests/test_duplex_dsp.py` (`40 pytest tests`) and `web/aether-duplex-console/src/engines/duplexEngine.test.ts` (`38 Vitest tests`) enforce bit-exact numeric parity across both US-East Direct ICE and SG-Asia TURN-TLS + SIP G.711 scenarios.
- **Zero-Overflow Responsive Verification:** Every workbench tab (including Tab 03 SDP/JSON boxes and Tab 04 YAML/JSON boxes + 4-region matrix) enforces `minmax(0, 1fr)` grid containment and `0 px` horizontal overflow across `1440x900` desktop and `390x844` mobile viewports in both EN and VI locales.
