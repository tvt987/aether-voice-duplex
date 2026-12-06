# 01 — Tổng Quan Dự Án / Project Overview

> **Dự án / Project:** `aether-voice-duplex` (v3.0.0)
> **Kiến trúc sư / Architect:** Truong Van Tinh — Principal Full-Stack Systems Architect
> **Kiến trúc thực thi / Runtime Architecture:** Dual-Runtime Deterministic Twin — Python 3.12 FastAPI (`services/voice-duplex-python`) + React 18 / Three.js WebGL2 / Web Audio API (`web/aether-duplex-console`)

---

## 1. Bài Toán Thực Tế / Real-World Domain Problem

### Tiếng Việt
Các hệ thống trợ lý thoại AI truyền thống thường được lắp ghép theo mô hình **chuỗi nối tiếp 5 tầng (Cascaded Pipeline)**: `VAD cố định -> Streaming ASR -> LLM TTFT -> Neural TTS -> WebRTC Playout`. Ngay cả khi tối ưu streaming từng khâu, tổng độ trễ trung vị từ miệng đến tai (**Mouth-to-Ear P50**) vẫn lên tới **`980 ms`** và độ trễ đuôi **P95 vượt `1,200 ms`**. Trong hội thoại tự nhiên của con người, khoảng lặng chuyển lượt chỉ khoảng `200 ms`; khi độ trễ vượt ngưỡng `177.3 ms` (điểm gãy suy hao của chuẩn viễn thông **ITU-T G.107 E-Model**) và chạm mốc `>650 ms`, người gọi lập tức bị cảm giác trễ nhịp, nói lặp lại và va chạm lời nói (**double-talk collision**).

Ngoài độ trễ xử lý mô hình, một nền tảng Voice AI song công cấp doanh nghiệp (1,000+ cuộc gọi đồng thời) còn đối mặt với 4 điểm nghẽn chí mạng:

1. **Ngắt lời chậm & tiếng nổ DC click (Slow Barge-In):** Nếu hệ thống không phát hiện người gọi chen lời trong `50 ms`, không xả hàng đợi phát (playout ring buffer) và ngắt loa trực tiếp về `0.0` mà thiếu đường tắt hàm mũ `-40 dB`, người dùng nghe thấy tiếng tách khó chịu và AI nói đè kéo dài.
2. **Vòng lặp tự ngắt lời do vọng âm (Acoustic Echo Self-Interruption):** Khi hiệu suất triệt vọng **AEC ERLE** sụt giảm dưới ngưỡng an toàn (`< 22 dB`), âm thanh loa AI dội ngược vào micro vượt ngưỡng VAD `-34 dBFS`, khiến AI liên tục tự ngắt chính mình.
3. **Mất gói theo cụm & độ rung mạng di động (Gilbert-Elliott Jitter/Loss):** Đường truyền WebRTC Wi-Fi/4G thường xảy ra mất gói liên tiếp và jitter `20-120 ms`. Bộ đệm tĩnh quá nhỏ gây hụt gói trễ (**late underrun**), trong khi bộ đệm quá lớn lại phá vỡ ngân sách độ trễ hội thoại.
4. **Hạ tầng toàn cầu & nghịch lý VAD im lặng cố định:** Định tuyến sai vùng SFU (ví dụ khách hàng `sg-asia` gọi về `us-east`) cộng thêm `214 ms` RTT cáp quang; tường lửa doanh nghiệp ép rẽ sang **TURN-TLS 443** (`+45..65 ms`); tổng đài **PSTN SIP G.711** cộng `+40 ms` và trần chất lượng `-6.5` R-factor; còn bộ ngắt lượt **Fixed-Silence VAD** rơi vào thế lưỡng nan giữa cắt lời sớm (`34.0%` tiếng Anh / `46.43%` chuyển mã EN-VI ở mức `250 ms`) hoặc khoảng lặng chết `1,150 ms` ở mức `900 ms`.

### English
Traditional voice AI agents rely on a **5-stage Cascaded Pipeline** (`Fixed VAD -> Streaming ASR -> LLM TTFT -> Neural TTS -> WebRTC Playout`), accumulating **`980 ms` P50** mouth-to-ear latency and `>1,200 ms` P95 tail delay. Human turn-taking averages `~200 ms`; once conversational delay crosses the **ITU-T G.107 E-Model** knee (`177.3 ms`) and breaches `650 ms` P95, callers experience awkward dead air and frequent double-talk collisions.

Operating a production 1,000-concurrent-call full-duplex voice platform exposes four coupled engineering bottlenecks:

1. **Barge-In Latency & Playout Clicks:** Failing to detect human interruption within `50 ms`, flush the playout ring buffer, and ramp downlink gain smoothly via an `80 ms` `-40 dB` exponential envelope produces harsh DC pops and unresponsive talk-over collisions.
2. **Residual Echo Self-Triggering:** Insufficient Acoustic Echo Cancellation (`AEC ERLE < 22 dB`) lets downlink AI audio bleed into the uplink microphone above the `-34 dBFS` VAD threshold, locking the agent into self-interruption loops.
3. **Wireless Burst Loss & Arrival Jitter:** Mobile/Wi-Fi RTP legs suffer correlated Gilbert-Elliott packet bursts and `20-120 ms` jitter, requiring adaptive WebRTC NetEQ buffering paired with Opus In-Band LBRR FEC (`useinbandfec=1`) and Deep PLC.
4. **Global SFU Tromboning, PSTN Bridging & Fixed-Silence VAD Paradox:** Misplaced SFU regions (`214 ms` SG-to-US RTT), enterprise **TURN-TLS 443** relays (`+45..65 ms`), legacy **SIP G.711 PCMU** transcoding (`+40 ms`, `$8.50/1k min`), and naive fixed-silence endpointing (`34.0%` to `46.43%` premature cut-offs at `250 ms` vs `1,150 ms` dead air at `900 ms`) degrade both call quality and unit economics.

---

## 2. Mục Tiêu Hệ Thống & Giá Trị Kinh Doanh / System Goals & Engineering ROI

**Aether Voice Duplex** là một **Bản Sao Số Xác Định Song Công (Full-Duplex Deterministic Twin)** kết hợp phòng thu âm học 3D trực tiếp, bộ tổng hợp Web Audio thực và phòng lab DSP đối soát bit-chính-xác giữa TypeScript và Python FastAPI.

| Chỉ Số Kỹ Thuật & Kinh Doanh / Metric | Chuỗi Nối Tiếp / Cascaded Baseline | Aether Native Full-Duplex S2S | Giá Trị Cải Thiện / Verified ROI |
| --- | ---: | ---: | ---: |
| Độ trễ Miệng-đến-Tai P50 / Mouth-to-Ear P50 | `980.0 ms` | **`255.0 ms`** | **`-725 ms` (`3.84x` nhanh hơn / faster)** |
| Chất lượng Thoại ITU-T G.107 MOS | `3.20 / 4.50` | **`4.26 / 4.50`** | **`+1.06 MOS` đạt chuẩn sản xuất `>= 3.80`** |
| Xả đệm & Cắt lời Barge-In hiệu dụng (`-12 dB`) | `146 ms` (`68 ms` flush) | **`92 ms`** (`14 ms` flush) | **Đạt ngưỡng SLA `<= 120 ms` không click** |
| Tỷ lệ tự ngắt lời do vọng âm (`ERLE = 26 dB`) | `>80%` khi ERLE tụt `8-10 dB` | **`0.0%`** (`-46.0 dBFS` echo) | **Triệt tiêu 100% vòng lặp vọng âm** |
| Chi phí GPU/Hạ tầng 1,000 cuộc gọi (H100 80GB) | `$4.98 / 1k min` (`61 H100`) | **`$2.60 / 1k min`** (`39 H100`) | **Tiết kiệm `-47.79%` (`-$2.38 / 1k min`)** |
| Chi phí vận hành hàng tháng / Monthly Runrate | `~$76,356 / tháng` | **`~$39,828 / tháng`** | **Tiết kiệm `~$36.5k / tháng` @ 35% duty** |
| Ngắt lượt Ngữ nghĩa EN-VI (Semantic EOQ vs 250ms VAD) | `46.43%` cắt sớm / `1,150 ms` trễ | **`230 ms`** & **`2.85%`** cắt sớm | **Giảm `-43.58%` cắt sớm, tiết kiệm `920 ms`** |

---

## 3. Các Năng Lực Chủ Lực / Flagship Capabilities

| Phân Hệ / Subsystem | Mô Tả Thực Tế Trong Mã Nguồn / Verified Codebase Capability |
| --- | --- |
| **3D Anechoic Duplex Studio** | Buồng thu âm học 3D chuẩn Abbey-Road (`Walnut Day` & `Obsidian Night`) với tường khuếch tán QRD nguyên tố 7 (`62` rãnh), `264` nêm mút tiêu âm, `6` shader GLSL tùy biến, `0` PointLights và đo đạc khung hình thống nhất. |
| **Living World 4-Phase Director** | Bộ điều phối `duplexActivityDirector.ts` chạy 4 pha hội thoại song công liên tục (`human_speaks`, `ai_reply`, `barge_in`, `echo_clean`) với đồng bộ khẩu hình, gật đầu, cử chỉ tay và vòng trạng thái micro bàn. |
| **Waterfall & ITU-T G.107 E-Model** | Mô phỏng `P50 / P95 / P99` nối tiếp từng chặng giữa Native S2S và Cascaded, quy đổi sang chỉ số `R-factor` và `MOS 1.0-4.5` chuẩn viễn thông. |
| **50ms Silero VAD, -40 dB Fade & Echo Guard** | Mô phỏng phát hiện ngắt lời `50 ms`, đường cong suy giảm hàm mũ 17 điểm `exp(-4.60517 * t / T)`, bộ tổng hợp **Web Audio API** phát sóng thử nghiệm thật và bộ lọc chống vọng văn bản **Jaccard `> 0.70` + Cosine 16 chiều**. |
| **WebRTC NetEQ & Opus LBRR FEC** | Bộ đệm chống rung thích ứng theo RFC 3550, mô hình mất gói cụm Gilbert-Elliott, phục hồi **Opus In-Band FEC (`7.2 kbps`)** so với Deep PLC và chuỗi 40 khung RTP định danh bằng bộ sinh **Lehmer LCG** bit-chính-xác. |
| **Prosodic Semantic EOQ (v3.0)** | Mô hình kết hợp hoàn chỉnh cú pháp và đường nét cao độ F0 (có hiệu chỉnh 6 thanh điệu tiếng Việt), vẽ biên Pareto trên 4 kịch bản ngôn ngữ (`EN`, `VI 6-Tone`, `EN/VI Code-Switching`, `Hesitant Readback`). |
| **Edge SFU / TURN-TLS / SIP PSTN & SLA Export** | Ma trận 4 cụm PoP toàn cầu (`us-east`, `eu-frankfurt`, `sg-asia`, `tyo-edge`), định giá cụm GPU H100/L40S, kiểm định 4 cổng SLA và xuất 1-click **WebRTC SDP**, **LiveKit Agent JSON**, **SIP Trunk YAML** và **Hồ sơ PDF A4**. |

---

## 4. Hệ Sinh Thái Nhân Vật 3D Living World / Living World 3D Actors

Sân khấu 3D (`src/scene/livingDuplexActors.ts` kết hợp `src/scene/buildAcousticStudio.ts`) tái hiện trọn vẹn một phiên đối thoại song công trực quan:

- **Cabin Trái (`x = -2.72`) — Nhân Vật Người Gọi (Human Caller Booth):** Ngồi trước bàn thu âm gỗ óc chó với áo len màu đất nung, hệ khung xương phân khớp (`torsoPivot`, `headPivot`, `armPivotL/R`, `forearmPivotL/R`), miệng mở theo nhịp âm tiết (`syllabicSpeechEnvelope`), chu kỳ chớp mắt tự nhiên `4.2s`, tai nghe phát sóng có vòng LED và micro tụ điện để bàn (`callerMic`) tích hợp vòng trạng thái cùng đồng hồ xung độ trễ trên mặt bàn.
- **Cabin Phải (`x = +2.72`) — AI Voice Host (Holographic Booth):** Khoác vest phát sóng xanh coban viền ve áo phát quang cyan, đặt trong vòm âm học hologram trong mờ kèm vòng chiếu sàn xoay liên tục, micro bàn riêng (`aiMic`) và bảng điều khiển phát quang phản hồi trạng thái bị tắt tiếng khi ngắt lời.
- **Cụm Lõi Trung Tâm (`x = 0, y = 1.62`) — Lõi VAD & AEC ERLE Iris:** Vòng gimbal 3 tầng vàng champagne - titan với `10` lá khẩu obsidian dựng bằng `InstancedMesh`, màng triệt vọng `BargeInCancellationPlaneGLSL`, lá chắn ngắt lời `<300ms` đa trục vàng-ngọc và bộ 3 vòng hào quang xanh ngọc xác thực triệt vọng **AEC 100%** phủ trên cả hai cabin.
- **Cầu Sóng Âm Song Công & Bàn Trộn NetEQ:** Hai dải sóng ngược chiều `AcousticDuplexWaveGLSL` (vàng truyền trái-sang-phải, cyan truyền phải-sang-trái và bị cắt mượt theo hàm mũ tại `x = 0` khi Barge-In), `8 + 8` vòng sóng bay, `48` cột phổ Mel thủy tinh-đồng thau và khoang cắt mặt kính **NetEQ Jitter Buffer** chứa `40` khe gói RTP trực tiếp.
