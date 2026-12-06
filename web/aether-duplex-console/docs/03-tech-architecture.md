# 03 — Công Nghệ Bên Trong / Tech Stack & Architecture

> Tài liệu phân tích kiến trúc, bộ công nghệ xác thực từ mã nguồn (`package.json`, `requirements.txt`, `vite.config.ts`, `index.html`), đồ họa WebGL2 và chiến lược chống lag `60 FPS` của **Aether Voice Duplex (v3.0.0)**.

---

## 1. Danh Mục Công Nghệ Xác Thực / Verified Tech Stack

### Frontend Console (`web/aether-duplex-console/package.json`)
| Thành Phần / Package | Phiên Bản / Version | Vai Trò Kiến Trúc / Architectural Role |
| --- | --- | --- |
| `react` & `react-dom` | `^18.3.1` | Giao diện điều phối Mastering Studio, `React.lazy` + `Suspense`, `createPortal` cho Docs Reader |
| `three` & `@types/three` | `^0.170.0` | Động cơ WebGL2 3D buồng âm học, 6 GLSL shader tùy biến, `InstancedMesh`, `PMREMGenerator` |
| `typescript` | `^5.6.3` | Kiểm tra kiểu nghiêm ngặt (`strict: true`, `noUnusedLocals`, `noUnusedParameters`, `ES2022`) |
| `vite` & `@vitejs/plugin-react` | `^5.4.11` / `^4.3.4` | Đóng gói Rollup phân tách chunk thủ công (`manualChunks`), hỗ trợ `?raw` cho tài liệu Markdown |
| `vitest` | `^2.1.8` (runtime `2.1.9`) | Bộ kiểm thử tự động song ngữ, đối soát `golden_vectors.json`, CSP & zero-SAST guard |
| Native Web Audio API | Browser Built-in | Bộ tổng hợp âm thanh thử nghiệm `DuplexAudioSynthesizer` (`BiquadFilterNode`, `exponentialRampToValueAtTime`) |

### Backend Microservice (`services/voice-duplex-python/requirements.txt` & `Dockerfile`)
| Thành Phần / Package | Phiên Bản / Version | Vai Trò Kiến Trúc / Architectural Role |
| --- | --- | --- |
| Python Base Image | `python:3.12-slim` | Runtime nhẹ, cài đặt `PYTHONDONTWRITEBYTECODE=1` và Docker `HEALTHCHECK` |
| `fastapi` | `>=0.115.0` | API REST hiệu năng cao cung cấp `10` endpoint DSP, Edge FinOps & Semantic EOQ |
| `uvicorn[standard]` | `>=0.30.0` | ASGI server cổng `8080`, tích hợp Docker Compose cùng console Vite cổng `5173` |
| `pydantic` | `>=2.9.0` | Kiểm định lược đồ đầu vào/đầu ra chặt chẽ cho mọi tham số DSP và ngân sách độ trễ |
| `pytest` & `httpx` | `>=8.3.0` / `>=0.27.0` | `74` hàm kiểm thử backend gồm unit DSP, tích hợp API và đối soát `tests/golden_vectors.json` |
| OpenAPI Specification | `3.1.0` (`openapi/openapi.yaml`) | Hợp đồng API chuẩn hóa cho toàn bộ bề mặt `/api/v1/duplex/*` và `/api/v1/webrtc/*` |

---

## 2. Kiến Trúc Song Sinh Xác Định / Dual-Runtime Deterministic Twin

```text
+-----------------------------------------------------------------------------------+
|                        AETHER VOICE DUPLEX (v3.0.0 MONOREPO)                      |
+-----------------------------------------+-----------------------------------------+
|  BROWSER CLIENT (React 18 + Three.js)   |  PYTHON 3.12 FASTAPI SERVICE (:8080)    |
|  -------------------------------------  |  -------------------------------------  |
|  src/engines/duplexEngine.ts            |  app/duplex_dsp.py                      |
|  src/engines/goldenParity.ts            |  app/golden_parity.py                   |
|  src/engines/duplexActivityDirector.ts  |  app/main.py (10 REST endpoints)        |
|  src/audio/duplexAudioSynth.ts          |  openapi/openapi.yaml (OpenAPI 3.1.0)   |
|  src/scene/buildAcousticStudio.ts       |                                         |
|  src/scene/livingDuplexActors.ts        |  <-- Bit-Exact Parity (tol <= 1e-6) --> |
|  src/graphics/studioStageRuntime.ts     |      tests/golden_vectors.json          |
+-----------------------------------------+-----------------------------------------+
```

### Bề Mặt REST API Thực Tế (`services/voice-duplex-python/app/main.py`)
- `GET /health` — Kiểm tra trạng thái hoạt động & định danh động cơ `itu-g107-neteq-silero-edge-semantic-eoq-v3`.
- `POST /api/v1/duplex/latency-waterfall` — Thác độ trễ P50/P95/P99 & ITU-T G.107 MOS.
- `POST /api/v1/duplex/barge-in` — Phát hiện Silero VAD `50 ms`, đường tắt `-40 dB` & kiểm định AEC ERLE.
- `POST /api/v1/webrtc/jitter-sim` — Bộ đệm thích ứng NetEQ, Opus LBRR FEC/PLC & chuỗi 40 khung RTP.
- `POST /api/v1/duplex/sla-audit` — Kiểm định 4 cổng SLA sản xuất + tổng hợp SDP & LiveKit JSON.
- `POST /api/v1/duplex/edge-economics` — Định tuyến 4 PoP SFU, TURN-UDP/TLS, SIP PSTN & định giá GPU H100/L40S.
- `POST /api/v1/duplex/endpointing` — Phân loại kết thúc lượt Semantic EOQ vs Fixed-Silence VAD.
- `POST /api/v1/duplex/vad-hysteresis`, `POST /api/v1/duplex/echo-filter`, `POST /api/v1/webrtc/neteq-trace` — Các hạt nhân đối soát vector chuẩn (Hysteresis VAD, Jaccard Echo Filter, RFC 3550 + Lehmer LCG).

### Đối Soát Toán Học Xuyên Ngôn Ngữ (`1e-6` Tolerance)
Cả TypeScript và Python thực thi chính xác cùng thứ tự phép tính dấu phẩy động và sử dụng bộ sinh giả ngẫu nhiên **Park-Miller Lehmer LCG** (`state = (state * 48271) % 2147483647`, dùng `BigInt` phía TypeScript để tránh sai số vượt giới hạn `2^53` ở biên modulus). Nhờ vậy phiên bản tĩnh chạy trên GitHub Pages có kết quả toán học khớp tuyệt đối với backend FastAPI mà không có độ trễ cold-start.

---

## 3. Đồ Họa WebGL2, 6 Custom GLSL Shaders & Procedural PBR Foundry

### 6 Chương Trình GLSL Tùy Biến (`src/graphics/duplexShaderLibrary.ts`)
1. **`AcousticDuplexWaveGLSL`:** Dựng 2 dải sóng điều hòa ngược chiều (`uDir = +1 / -1`), tích hợp công thức tắt hàm mũ chính xác `exp(-4.60517 * tau / max(uFadeMs, 1.0))` ngay trong vertex shader khi người gọi Barge-In.
2. **`BargeInCancellationPlaneGLSL`:** Màng triệt vọng tròn bên trong lõi VAD Iris với gợn sóng đồng tâm, 12 vạch khẩu độ và chớp phản hồi trạng thái AEC khỏe/lỗi.
3. **`CardioidPickupFieldGLSL`:** Trường thu hình tim Fresnel cộng tính (`AdditiveBlending`) bao quanh micro tụ điện và hào quang lõi trung tâm.
4. **`JitterBufferCutawayGLSL`:** Shader cắt mặt kính theo trục `Z` (`if (uCut > 0.5 && cutDist > 0.0) discard`) kèm viền gạch chéo kỹ thuật màu vàng khi bật chế độ `NetEQ Cutaway`.
5. **`OpusPacketConduitGLSL`:** Đường ống hiển thị dòng gói RTP/Opus đổi màu động giữa lưu lượng chuẩn (`#56f0d2`), gói phục hồi FEC (`#ffb547`) và gói che khuất PLC (`#b18cff`).
6. **`MelBarGlassGLSL`:** Tiêm GLSL qua `onBeforeCompile` vào `MeshStandardMaterial` để chuyển `vColor` theo từng instance thành phát xạ tăng dần theo chiều cao cột phổ Mel.

### Procedural PBR & Nén Lệnh Vẽ (Zero External Texture CDN)
- **`proceduralPbrFoundry.ts`:** Tạo runtime `8` bộ vật liệu PBR hoàn toàn bằng nhiễu tuần hoàn FBM (`walnut-slat`, `smoked-oak`, `champagne-gold`, `brushed-titanium`, `anodized-obsidian`, `fluted-bronze`, `optical-breadboard`, `acoustic-foam`) sinh `29+` bản đồ `DataTexture` (`map`, `normalMap`, `roughnessMap`, `metalnessMap`) với giới hạn `normalScale <= 0.24`.
- **`proceduralPmrem.ts`:** Sinh 2 bộ bản đồ môi trường IBL từ phòng softbox ảo (`AtelierSoftboxPMREM` và `ObsidianLabPMREM`) có kiểm tra bẩn (`dirty-check`) tránh biên dịch lại vật liệu thừa.
- **Nén Draw-Calls Bằng `InstancedMesh` & `mergeGeometries`:** `62` rãnh khuếch tán QRD nguyên tố 7 (`(i * i) % 7`), `264` nêm mút tiêu âm 2 tường bên, `28` cần gạt bàn trộn, `40` khe gói tin NetEQ, `10` lá khẩu VAD và `48` cột phổ Mel.

---

## 4. Chiến Lược 60 FPS, Chống Lag SwiftShader & 0 PointLights

File `src/graphics/studioStageRuntime.ts` hiện thực hóa động cơ vòng lặp WebGL2 chịu tải thực chiến:

- **Tuyệt Đối `0` PointLights:** Toàn bộ buồng 3D chỉ sử dụng `1 HemisphereLight` + `2 DirectionalLight` (`key` đổ bóng và `rim` viền) + IBL PMREM + vật liệu phát xạ (`emissive`), triệt tiêu chi phí chiếu sáng đa nguồn điểm trên mỗi pixel.
- **Tự Nhận Diện 2 Tầng Render (`high-gpu` vs `balanced-swiftshader`):** Kiểm tra `WEBGL_debug_renderer_info` để phát hiện bộ kết xuất phần mềm (`SwiftShader`, `llvmpipe`, `Mesa Offscreen`).
  - Ở tầng **`balanced-swiftshader`**: khóa `maxDpr = 1.0`, dùng `512px PCFShadowMap` với `shadowMap.autoUpdate = false`, luôn đặt `preserveDrawingBuffer: false`, chèn **`WebGL2 fenceSync`** kiểm soát backpressure GPU và nhường luồng compositor bằng `setTimeout(145 ms)` sau 3 khung đầu.
  - Ở tầng **`high-gpu` (GPU tích hợp / rời):** Giới hạn `effectiveDpr` (`<= 1.25` trên GPU tích hợp Intel/Radeon, `<= 1.5` trên GPU rời), tự động hạ bậc `hwDprScale` (`1.0 -> 0.85 -> 0.72`) nếu phát hiện `6` khung liên tiếp vượt `24 ms`, và tạm ngưng vẽ `220 ms` trong cơn cuộn trang (`handleScrollBurst`) để cuộn DOM luôn mượt `60 FPS`.
- **Cơ Chế Dừng WebGL 0% GPU Khi Đọc Tài Liệu (`tvt:pause-bg-webgl`):** `StudioStageRuntime` lắng nghe sự kiện `window` `tvt:pause-bg-webgl`. Khi người dùng mở bảng **Docs & Tech**, sự kiện `{ detail: { paused: true } }` lập tức đóng băng vòng `tick` 3D; khi đóng bảng, WebGL tự phục hồi trơn tru. Kết hợp thêm `IntersectionObserver` và `document.visibilitychange`.
- **Zero-Allocation `rAF` & Không Gọi `setState` Trong Vòng Lặp Vẽ:** Toàn bộ vector/ma trận dùng chung `StageScratchPool` cấp phát sẵn; chỉ số FPS/ms cập nhật thẳng vào `fpsSpanRef.current.textContent`; mọi tài nguyên GPU đăng ký qua `DisposableRegistry` để giải phóng sạch khi unmount.

---

## 5. Phân Tách Bundle & Bảo Mật OWASP Strict CSP

### Chiến Lược Chia Chunk Trong `vite.config.ts`
- `vendor-react`: Tách riêng `react`, `react-dom`, `scheduler`.
- `vendor-three`: Tách riêng toàn bộ thư viện `three`.
- `studio-3d`: Gom lõi sân khấu 3D, shader, diễn viên Living World và động cơ DSP cốt lõi.
- `workbench-deep`: Gom toàn bộ 5 phòng Lab SVG, `goldenParity` và `duplexAudioSynth` vào **1 chunk trì hoãn `+240 ms`** sau khung sơn đầu tiên.
- `ProjectDocsDrawer`: Tự động tách thành chunk lười độc lập chứa 4 tài liệu `?raw`, không làm phình gói khởi tạo.

### Bảo Mật OWASP Strict CSP & SAST Guard (`index.html` & `duplexEngine.test.ts`)
```text
Content-Security-Policy:
  default-src 'self';
  script-src 'self';
  style-src 'self' 'unsafe-inline';
  font-src 'self' data:;
  img-src 'self' data: blob:;
  connect-src 'self';
  object-src 'none';
  base-uri 'self';
  form-action 'self';
```
- **0% XSS / 0% Eval:** Trình đọc tài liệu `ProjectDocsDrawer.tsx` phân tích Markdown sang thuần React JSX (không chèn HTML thô, không `eval`, không `new Function`), chỉ cho phép liên kết `https://`, `http://` hoặc neo `#`.
- Bộ kiểm thử Vitest tự động quét toàn bộ mã nguồn `.ts`, `.tsx`, `.css` và tài liệu `.md` trong mỗi lần chạy CI để đảm bảo tuân thủ tuyệt đối chuẩn bảo mật và không chứa ký tự emoji/dingbat rác.
