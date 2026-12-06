# 02 — Hướng Dẫn Sử Dụng / User Guide

> Tài liệu hướng dẫn thao tác từng bước trên **Aether Voice Duplex Mastering Console** (giao diện song ngữ `EN / VI`).

---

## 1. Bố Cục Tổng Thể Phòng Thu / Console Layout

1. **Thanh Tiêu Đề Mastering (`46px` Masthead):** Hiển thị 5 chỉ số sống trực tiếp theo thời gian thực (`P50`, `MOS`, `CUT / NGẮT`, `ERLE`, `SLA`), nút mở **Tài Liệu Dự Án (`Docs & Tech`)**, bộ chuyển đổi ngôn ngữ **`EN / VI`** và nút mở bảng phím tắt **`?`**.
2. **Sân Khấu Buồng Âm Học 3D (>=72% Chiều Ngang):** Chứa Cabin Người Gọi (trái), Lõi VAD Barge-In Iris (giữa), Cabin AI Voice Host (phải), cầu sóng âm song công và bộ đệm NetEQ phía trước.
3. **Tủ Tham Số DSP Mastering (Cột Phải `324px`):** Thanh phân bổ ngân sách độ trễ, 5 thanh trượt tham số cốt lõi, 4 ô chẩn đoán AEC/NetEQ và các nút kịch bản nhanh (`Inject Echo Fault`, `SLA Baseline`, `Below-Fold Modules`).
4. **Phòng Lab DSP 5 Phân Hệ (Bên Dưới / Deferred Workbench):** Tải lười sau `+240 ms` để giữ tốc độ vẽ màn hình đầu tối đa, gồm 5 tab chuyên sâu đồng bộ 100% trạng thái với phòng thu 3D.

---

## 2. Quan Sát Cabin Người Gọi & AI Voice Host / Human Caller & AI Voice Host Booths

- **Human Caller Booth (Trái):** Nhân vật người gọi mặc áo len đất nung, nghiêng người về phía micro khi đặt câu hỏi hoặc ngắt lời (`callerLeanForward = 0.09..0.14`). Vòng đèn micro bàn và xung trên mặt bàn chuyển **xanh ngọc / vàng ấm (`on_air_gold` / `barge_takeover`)** khi đang phát giọng nói.
- **AI Voice Host Holographic Booth (Phải):** Nhân vật AI mặc vest xanh coban trong vòm hologram cyan. Khi AI phản hồi ở pha `180 ms`, vòng micro sáng **cyan (`on_air_cyan`)** và dải sóng âm thanh cyan chạy từ phải sang trái. Ngay khi bị ngắt lời, nhân vật AI hơi ngả lùi (`aiLeanForward = -0.08`) và vòng micro chuyển **vàng hổ phách (`barge_muted`)**.
- **Nhấp Vật Thể 3D (Raycast Inspection):** Bạn có thể bấm trực tiếp vào **Micro bàn Người Gọi (`Mic STT`)**, **Lõi VAD Iris trung tâm (`VAD Iris`)**, **Khoang NetEQ (`NetEQ`)**, hoặc **Micro/Loa AI (`TTS Mon`)** — hoặc chọn các thẻ dưới góc trái sân khấu — để xem thông số tức thời. Riêng khi nhấp trực tiếp vào **Lõi VAD Iris**, hệ thống lập tức kích hoạt một cú **Human Barge-In `<300ms`**!

---

## 3. Điều Khiển 4 Pha Hội Thoại Sống / 4-Phase Living World Choreography

Thanh **`LIVE DUPLEX` / `HỘI THOẠI SỐNG`** ngay phía trên khung hình 3D cho phép theo dõi tự động hoặc khóa cứng từng pha kịch bản:

| Pha / Phase | Mã Nút / Button | Thời Lượng | Diễn Biến 3D & Tín Hiệu Âm Học / 3D Action & Telemetry |
| --- | --- | ---: | --- |
| **01 — Human Speaks** (`Khách Đặt Câu Hỏi`) | `01` | `5.5 s` | Người gọi phát vòng sóng vàng L->R (`CALLER TX · 50MS VAD`); AI Voice Host lắng nghe và gật đầu nhịp nhàng. |
| **02 — AI Duplex Reply** (`AI Đáp Lời 180ms`) | `02` | `5.5 s` | AI Host phản hồi bằng dải sóng cyan R->L (`AI S2S · 180MS TURN`); vòng xung bàn AI tăng tốc nhịp `3.1x`. |
| **03 — 300ms Barge-In** (`Ngắt Lời Tức Thì`) | `03` | `5.0 s` | Người gọi chen giữa câu (`VAD CUT <300MS · FLOOR RETURNED`); lá chắn gyro vàng-ngọc bùng sáng tại `x = 0`, sóng cyan của AI bị cắt ngọt về `0`, micro AI chuyển màu hổ phách tắt tiếng. |
| **04 — Echo Clean** (`Triệt Vọng AEC 100%`) | `04` | `5.5 s` | 3 vòng hào quang xanh ngọc phủ trên Cabin Người Gọi, Cabin AI và Lõi Iris xác nhận `AEC ERLE 100% · ZERO FEEDBACK` (chuyển đỏ nếu bạn hạ ERLE xuống dưới ngưỡng lỗi). |

- **Khóa Pha & Tự Động Luân Chuyển:** Nhấn vào bất kỳ nút `01..04` nào sẽ tạm tắt `Auto-Cycle` để bạn quan sát kỹ pha đó. Nhấn **`Auto-Cycle: ON/OFF`** (`Tự động: BẬT/TẮT`) để bật lại vòng lặp 4 pha tự động.

---

## 4. Camera Presets, Ánh Sáng & Mặt Cắt NetEQ / Camera, Lighting & Cutaway

### Bộ Góc Máy Nhanh (Top Stage Toolbar)
- **`Studio Hero` (`Toàn cảnh`):** Khung hình rộng thấy trọn vẹn cả hai cabin, lõi VAD Iris ở giữa, cầu sóng đôi và bàn trộn NetEQ phía trước.
- **`VAD Iris` (`Lõi VAD`):** Cận cảnh cụm gimbal 3 tầng, 10 lá khẩu obsidian và màng triệt vọng `BargeInCancellationPlaneGLSL`.
- **`Mel Deck` (`Phổ Mel`):** Góc nhìn tập trung vào dãy `48` cột phổ Mel thủy tinh-đồng thau phản ứng theo năng lượng hai kênh.
- **`Top-Down` (`Trên cao`):** Nhìn thẳng từ trần phòng thu để quan sát hình học đối xứng của cầu sóng và hai đường ống gói tin `OpusPacketConduitGLSL`.
- **`Cutaway` (`Mặt cắt NetEQ`):** Kích hoạt shader cắt nửa vỏ kính `JitterBufferCutawayGLSL` để soi rõ bên trong **`40` gói tin RTP NetEQ** đang chạy qua con trỏ phát lại:
  - **Xanh ngọc (`DELIVERED`):** Gói tin đến đúng hạn.
  - **Vàng hổ phách (`FEC_RECOVERED`):** Gói bị mất nhưng phục hồi nguyên vẹn nhờ Opus In-Band LBRR FEC.
  - **Tím (`PLC_CONCEALED`):** Gói không khôi phục được bằng FEC, phải nội suy bằng Deep PLC.
  - **Đỏ thẫm (`LATE_UNDERRUN`):** Gói đến sau hạn playout gây hụt đệm.

### Thao Tác Chuột & Phím Tắt Studio
- **Kéo chuột trái trên khung 3D:** Xoay quỹ đạo camera quanh mục tiêu (`yaw` trong `[-1.05, +1.05] rad`, `pitch` trong `[-0.32, +0.45] rad`).
- **`Ctrl + Cuộn chuột`** (hoặc nút **`+` / `-`**): Thu phóng mượt (`0.62x` đến `1.55x`) mà không cướp thao tác cuộn trang thường.
- **`Obsidian Night` / `Walnut Day`:** Đổi tức thì bộ ánh sáng phòng thu (gỗ óc chó ấm áp hoặc phòng lab obsidian đêm tương phản cao).
- **Phím tắt nhanh:** `Space` (Dừng/Chạy 3D), `R` (Đặt lại góc máy gốc), `L` (Đổi EN/VI), `1`-`5` (Chuyển 5 tab Lab bên dưới), `?` (Mở/đóng hộp phím tắt), `ESC` (Đóng hộp phím tắt hoặc bảng Tài Liệu).

---

## 5. Thanh Trượt Mô Phỏng & Thử Nghiệm Barge-In / Simulation Sliders & Workflows

### Kịch Bản 1: Kiểm Chứng Native S2S (`255 ms`) vs Cascaded (`980 ms`)
1. Ở thanh hành động phía dưới khung 3D, chuyển qua lại giữa **`Native S2S 255ms`** và **`Cascaded 980ms`**.
2. Quan sát thanh **Mouth-to-Ear E2E Budget** ở cột phải: tỷ lệ tăng tốc **`3.84x`**, chỉ số `P50` trên masthead và tốc độ sóng âm 3D thay đổi tức thì.

### Kịch Bản 2: Nghe Thật Đường Tắt Hàm Mũ 80ms (`-40 dB`) Với Web Audio API
1. Nhấn nút **`Synth: MUTE`** để chuyển sang **`Synth: LIVE`** — trình duyệt sẽ nạp động `DuplexAudioSynthesizer` và phát sóng hài AI ấm áp (hợp âm `A3 220Hz / E4 329.63Hz / A4 440Hz` qua bộ lọc thông thấp `980Hz` điều biên `3.8Hz`).
2. Kéo thanh **`Silero VAD Window`** (mặc định `50 ms`) và **`Exp Fade-Out Ramp`** (mặc định `80 ms`).
3. Nhấn **`Fire Human Barge-In`** (hoặc bấm thẳng vào Lõi VAD Iris 3D): bạn sẽ nghe tiếng tín hiệu ngắt lời `340 -> 520 Hz` dài `65 ms`, tiếp nối ngay bằng cú tắt hàm mũ êm tai không click trên loa AI và chuyển sang pha `03` trong không gian 3D.

### Kịch Bản 3: Bơm Lỗi Vọng Âm AEC & Khôi Phục Chuẩn SLA 4/4
1. Nhấn **`Inject Echo Fault`** (`Bơm lỗi Vọng âm`) ở cột phải: hệ thống lập tức chuyển sang `Cascaded`, hạ **`AEC ERLE Guard`** xuống **`10 dB`**, nâng **`RTP Packet Loss`** lên **`6.5%`**, tắt **`Opus FEC`** và xoay camera vào cận cảnh **`IRIS`**.
2. Quan sát: ô **`RESIDUAL ECHO`** chuyển đỏ, **`SELF-TRIGGER`** vọt lên vùng lỗi, màng lõi VAD chuyển màu đỏ cảnh báo và `SLA` trên masthead tụt về **`0/4`**.
3. Nhấn **`SLA Baseline`** (`Chuẩn S2S 4/4`) để khôi phục cấu hình vàng (`Native S2S`, `ERLE 26 dB`, `VAD 50 ms`, `Fade 80 ms`, `Jitter 20 ms`, `Loss 1.0%`, `Opus FEC: ON`) và đưa `SLA` trở lại **`4/4 PASS`**.

---

## 6. Khám Phá 5 Phân Hệ Chuyên Sâu / Deep DSP Workbench Workflows

Nhấn **`Below-Fold Modules`** (`Xem Phân hệ bên dưới`) hoặc phím `1`-`5` để thao tác trên 5 tab đồng bộ trực tiếp với sân khấu 3D:

1. **`01 // Waterfall, -40dB & Echo Guard`:** Xem biểu đồ thác độ trễ SVG so sánh Native S2S vs Cascaded, đồ thị 17 điểm đường cong `-40 dB`, thử nghiệm **Bộ lọc chống vọng văn bản Jaccard (`>70%`)** với 2 mẫu câu sẵn có (chặn vọng loa vs cho qua lượt ngắt lời thật) và thay đổi hạt giống **Lehmer LCG (`#1..#9999`)** để kiểm chứng tính nhất quán TS == Python.
2. **`02 // NetEQ Jitter & Opus FEC`:** Điều chỉnh `Burst Ratio` (`1.0-4.0x`), `Network RTT` và bật/tắt `Opus FEC` để xem biểu đồ chuỗi 40 khung RTP và mức tăng MOS nhờ FEC.
3. **`03 // Prosodic Semantic EOQ`:** Chọn 4 hồ sơ ngôn ngữ (**English**, **Vietnamese 6-Tone**, **EN/VI Code-Switching**, **Hesitant Readback**), điều chỉnh trọng số cao độ `prosodic_pitch_weight` và ngưỡng `EOQ`, xem điểm làm việc nằm gọn trong vùng tối ưu Pareto (`<= 300ms`, `< 3.5%` false cut-offs) và xuất JSON chính sách.
4. **`04 // Edge SFU & Voice FinOps`:** Chọn vùng người gọi (`Caller Region`) và cụm SFU (`us-east`, `eu-frankfurt`, `sg-asia`, `tyo-edge`), thử chuyển `Direct ICE UDP` sang `TURN-TLS 443`, bật cầu tổng đài `PSTN SIP` (`G.711` / `G.722`), thay đổi số cuộc gọi đồng thời và GPU (`H100 80GB` / `L40S 48GB`) để xuất file **LiveKit SIP Trunk YAML** và **FinOps JSON Scorecard**.
5. **`05 // 4/4 SLA, SDP & A4 PDF`:** Kiểm tra 4 cổng SLA sản xuất, sao chép dòng **WebRTC SDP (`a=fmtp:111`)**, xuất **LiveKit Agent JSON** và nhấn **`Download A4 Voice Proof (.PDF)`** để tải bản hồ sơ chứng minh kiến trúc PDF A4 tạo trực tiếp trên trình duyệt.
