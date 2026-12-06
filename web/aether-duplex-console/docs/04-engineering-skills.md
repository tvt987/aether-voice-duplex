# 04 — Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix

> Ma trận năng lực **Solution Architect & Senior/Master Engineer** được chứng minh trực tiếp qua từng tập tin mã nguồn, mô hình toán học và cổng kiểm định chất lượng của dự án `aether-voice-duplex`.

---

## 1. Tổng Hợp Ma Trận Năng Lực / Core Competency Matrix

| Nhóm Kỹ Năng / Skill Domain | Hiện Thực Cụ Thể Trong Dự Án / Concrete Codebase Evidence | Mức Kiểm Chứng / Verified Proof |
| --- | --- | --- |
| **Voice DSP & Viễn Thông Thời Gian Thực** | ITU-T G.107 E-Model (`R-factor`, điểm gãy `177.3 ms`, đa thức MOS bậc 3), RFC 3550 interarrival jitter (`J += (\|D\| - J) / 16`), NetEQ adaptive playout, Gilbert-Elliott burst loss & Opus LBRR In-Band FEC, 50ms Silero-style hysteresis VAD, đường tắt `-40 dB` (`exp(-4.60517 * t / T)`), AEC ERLE guard & lọc vọng Jaccard/Cosine | Khớp `1e-6` giữa `app/duplex_dsp.py`, `app/golden_parity.py` và `duplexEngine.ts`, `goldenParity.ts` |
| **Speech AI & Prosodic Turn-Taking** | Mô hình Semantic EOQ kết hợp xác suất hoàn chỉnh cú pháp và cao độ F0, xử lý giao thoa 6 thanh điệu tiếng Việt & chuyển mã kỹ thuật EN-VI trên biên Pareto 7 điểm vs 9 điểm Fixed VAD | Giảm cắt lời sớm từ `46.43%` xuống `2.85%` (`230 ms` turn gap), tiết kiệm `920 ms` dead air |
| **Solution Architecture & Voice FinOps** | Quy hoạch 4 cụm Edge SFU (`us-east`, `eu-frankfurt`, `sg-asia`, `tyo-edge`), phân tích chi phí `TURN-UDP / TURN-TLS 443`, cầu nối SIP PSTN (`G.711 PCMU` vs `G.722`), tính toán cụm `H100 80GB / L40S 48GB` cho `1,000` cuộc gọi đồng thời + 3 tài liệu `ADR-001..003` | Chứng minh giảm `-47.79%` đơn giá (`$2.60` vs `$4.98 / 1k min`), xuất LiveKit YAML, SDP & A4 PDF |
| **Đồ Họa 3D WebGL2 & GLSL Shaders** | Three.js `r170`, 6 shader GLSL (`AcousticDuplexWaveGLSL`, `BargeInCancellationPlaneGLSL`, `CardioidPickupFieldGLSL`, `JitterBufferCutawayGLSL`, `OpusPacketConduitGLSL`, `MelBarGlassGLSL`), 8 bộ PBR tuần hoàn FBM, 2 PMREM IBL rig, thuật toán khuếch tán QRD nguyên tố 7, bộ điều phối diễn viên 3D Living World | `29+` bản đồ PBR runtime, `0` tải ảnh CDN, raycast picking & 5-ray Hero Line-of-Sight telemetry |
| **Tối Ưu Hiệu Năng 60 FPS & Quản Lý Tài Nguyên** | `0 PointLights`, tự phát hiện tầng `high-gpu` vs `balanced-swiftshader`, `WebGL2 fenceSync`, `preserveDrawingBuffer: false`, hạ bậc `hwDprScale` động, `tvt:pause-bg-webgl`, `DisposableRegistry`, `StageScratchPool` zero-allocation và phân tách chunk Vite (`+240 ms` defer) | `0` `setState` trong `rAF`, `0% GPU` khi mở Docs Reader, `0 px` overflow trên `1440x900` & `390x844` |
| **Web Audio API & Tổng Hợp Âm Thanh Thực** | Bộ tổng hợp `DuplexAudioSynthesizer` nạp động (`AudioContext`, `OscillatorNode` tam âm A3/E4/A4, `BiquadFilterNode` 980Hz, LFO 3.8Hz, `exponentialRampToValueAtTime`) | Cho phép nghe trực tiếp cú cắt hàm mũ `80 ms` không DC click khi kích hoạt Barge-In |
| **Bảo Mật Ứng Dụng, Testing & CI/CD** | Strict OWASP CSP (`script-src 'self'`, zero `unsafe-eval`, `object-src 'none'`), trình render Markdown thuần React JSX zero-XSS, kiểm thử tự động song ngữ EN/VI, Docker Compose & GitHub Actions (`Python 3.12 pytest` + `Node 22 vitest` + `tsc --noEmit` + GitHub Pages) | `74` backend pytest functions + `160+` Vitest tests + Playwright headless QA xanh 100% |

---

## 2. Chiều Sâu Toán Học & Hệ Thống / Mathematical & Systems Rigor

### A. Tín Hiệu Số & Viễn Thông (Telecom DSP)
- **ITU-T G.107 E-Model:** Tính toán suy hao trễ tuyến tính kết hợp điểm gãy hội thoại tại `T_a > 177.3 ms` (`Idd = 0.024 * d + 0.11 * max(0, d - 177.3)`), kết hợp suy hao mất gói `Ie_eff` có hệ số chống chịu `Bpl = 26.0` (bật Opus FEC) so với `14.5` (tắt FEC) và hệ số cụm `burstR`.
- **Bộ Ước Lượng Jitter RFC 3550 & NetEQ Playout:** Lọc mũ trơn theo đúng công thức chuẩn `J_i = J_{i-1} + (|D(i-1, i)| - J_{i-1}) / 16` và định cỡ mục tiêu bộ đệm bội số khung `20 ms` trong dải `[20, 200] ms` (hoặc `[frame_ms, 320] ms` cho bộ mô phỏng tải cao).
- **Xác Suất Phục Hồi Opus In-Band FEC Dưới Mất Gói Cụm Gilbert-Elliott:** Với tỷ lệ mất gói `p` và hệ số cụm `B`, xác suất mất hai gói liên tiếp có điều kiện là `p_cond = p + (1 - p) * (1 - 1 / B)`, từ đó dẫn xuất hiệu suất khôi phục phân tích `(1 - p_cond) * 0.92` cho bản sao LBRR gói `N - 1` gắn trong gói `N`.
- **Xác Thực Parity Bằng Số Học Nguyên Lớn (`BigInt` Lehmer LCG):** Tránh hoàn toàn sai số làm tròn IEEE-754 khi nhân `2147483646 * 48271` (~`1.04e14`) nhằm bảo chứng 40 khung RTP sinh ra trên trình duyệt trùng từng bit với Python `int` độ chính xác tùy ý.

### B. Kiến Trúc Phần Mềm & Quản Trị Rủi Ro (Architecture Governance)
- **Tư Duy ADR (Architecture Decision Records):** Toàn bộ quyết định kỹ thuật có đánh đổi (băng thông FEC `+7.2 kbps` đổi `+0.35..0.89 MOS`, ngưỡng `ERLE >= 22 dB` đổi độ nhạy double-talk, chi phí cụm GPU H100 so với L40S, bài toán thanh điệu tiếng Việt trong Semantic EOQ) đều được tài liệu hóa bài bản tại `docs/ADR-001..003`.
- **Thiết Kế Hợp Đồng API Trước (Contract-First):** Đồng bộ chặt chẽ `openapi/openapi.yaml` (`3.1.0`), mô hình Pydantic v2 ở `app/duplex_dsp.py` và các interface TypeScript nghiêm ngặt ở `src/engines/duplexEngine.ts`.
- **Khả Năng Tạo Tài Liệu Độc Lập Trên Client:** Tự sinh tệp **PDF-1.4 A4 hợp lệ** (`buildA4VoiceArchitecturePdf` tính bảng `xref` offset chính xác từng byte không cần thư viện ngoài), cùng cấu hình **WebRTC SDP**, **LiveKit Agent JSON**, **SIP Trunk YAML** sẵn sàng copy hoặc tải về triển khai.

---

## 3. Kỹ Thuật Giao Diện, Độ Tin Cậy & Kỷ Luật Sản Xuất / UI/UX, Testing & DevOps Rigor

1. **Responsive Zero-Overflow Layout Engineering:** Sử dụng `minmax(0, 1fr)` trên toàn bộ lưới rack, `overflow-x: clip` ở cấp trang (không khóa `overscroll-behavior` gây kẹt cuộn), cùng cơ chế cuộn độc lập trong hộp mã/bảng để đạt `0 px` tràn ngang trên cả desktop `1440x900` và di động `390x844`.
2. **Song Ngữ Sạch & Không Emoji Rác:** 100% khóa từ điển `TRANSLATIONS.en` và `TRANSLATIONS.vi` được kiểm tra tương đương trong Vitest, kết hợp regex kiểm soát loại bỏ tuyệt đối ký tự emoji/dingbat khỏi giao diện chuyên nghiệp và tài liệu kỹ thuật.
3. **Kiểm Thử Đa Tầng Tự Động (Multi-Layer Verification):**
   - **Tầng 1 (Backend Python 3.12):** `pytest` kiểm tra toàn bộ hàm DSP, endpoint FastAPI và tính tái tạo chính xác của `tests/golden_vectors.json`.
   - **Tầng 2 (Frontend Vitest):** Kiểm thử `duplexEngine.test.ts`, `goldenParity.test.ts`, `duplexActivityDirector.test.ts`, `studioMotion.test.ts` và `projectDocs.test.ts` (đối soát toán học, chuyển pha Living World, CSP, zero-SAST và tính toàn vẹn 4 tài liệu Markdown).
   - **Tầng 3 (Build & Visual QA):** `tsc --noEmit && vite build` kết hợp Playwright Chromium SwiftShader kiểm tra thực tế không lỗi console/pageerror, kiểm chứng tương tác mở/chuyển 4 tab Docs Reader và chụp kiểm ảnh trực quan.
