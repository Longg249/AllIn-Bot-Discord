# HUMANITY-WATCH

**HUMANITY-WATCH** là hệ thống bot Discord giám sát toàn cầu viết bằng Node.js (`discord.js v14` + `sqlite3`), tổng hợp dữ liệu **Tài chính Việt Nam & Thế giới**, **Kinh tế Vĩ mô**, và **OSINT / Địa chính trị / Địa chất / Không gian**, kèm bộ chấm điểm rủi ro 3 màu và phân tích theo yêu cầu qua Gemini AI.

---

## Kiến Trúc 3 Kênh Giám Sát

### 1. `#financial` — Tài chính & Thị trường
- **Tỷ giá ngoại tệ:** USD → VND, EUR, JPY (kèm so sánh biến động từ lần cập nhật trước).
- **Crypto:** BTC, ETH, SOL (CoinGecko).
- **Giá vàng TP.HCM:** SJC, PNJ, DOJI, Mi Hồng (đồng/chỉ, từ WebGia kèm biến động).
- **Giá xăng dầu Petrolimex:** Lấy trực tiếp từ API chính thức của Petrolimex (Vùng 1 & Vùng 2, dự phòng WebGia) kèm biến động.
- **Chứng khoán Việt Nam:** `VN-Index`, `VN30`, `HNX`, thanh khoản HOSE và Top 3 mã tăng/giảm mạnh trong ngày (CafeF).
- **Tin tức RSS Embed:** Tổng hợp 6 đầu báo Việt Nam có thumbnail từng tin (`/news`).

### 2. `#macro-economy` — Kinh tế Vĩ mô (`/macro`)
- **VIX (Chỉ số Sợ hãi):** Theo dõi trực tiếp qua Yahoo Finance (`^VIX`).
- **NFP, CPI (YoY), Tỷ lệ thất nghiệp (Mỹ):** Tự động kích hoạt khi cấu hình `FRED_API_KEY`.
- **Bộ chấm điểm rủi ro (`src/intel-interpreter.js`):** Quy đổi về 3 mức **🟢 BÌNH THƯỜNG** (`0–2`), **🟡 CẢNH GIÁC** (`3–5`), **🔴 BÁO ĐỘNG ĐỎ** (`>= 6`).

### 3. `#global-intel` — Giám sát Nhân loại (`/intel`)
- **Dân số thế giới:** Đồng hồ nội suy theo thời gian thực (0 request).
- **An ninh lương thực & Doomsday Clock & AI Watch:** Baseline 2026 (FAO/GHI, BAS 85 giây, FLI AI Safety).
- **E-4B Nightwatch ("Doomsday Plane"):** Theo dõi 4 mã hex cố định qua `api.adsb.lol`.
- **Động đất USGS >= 6.0M (24h):** GeoJSON trực tiếp từ USGS.
- **Bão từ NOAA (Kp-index):** Cảnh báo khi `Kp >= 5`.
- **Tọa độ Trạm Vũ trụ Quốc tế (ISS):** `wheretheiss.at`.
- **Cloudflare Radar Outages:** Tự động kích hoạt khi có `CLOUDFLARE_RADAR_TOKEN`.
- **2 nút tương tác:** `📖 Từ điển nhanh` (ephemeral) và `🤖 AI Tóm tắt tác động` (gọi Gemini on-demand khi bấm).

---

## Danh Sách Lệnh Slash (16 lệnh)
- **Giám sát:** `/macro`, `/intel`, `/webhook-status`, `/help`
- **Thị trường & Tin tức:** `/news [now/on/off]`, `/crypto`, `/gold`, `/xang`, `/tygia`, `/vnindex`
- **AI & Tiện ích:** `/ask`, `/saeed`, `/remind`, `/wiki`, `/define`, `/search`

---

## Cài Đặt & Chạy

```bash
git clone https://github.com/Longg249/HUMANITY-WATCH.git
cd HUMANITY-WATCH
npm install
cp .env.example .env
npm start
```

### Biến môi trường chính (`.env`)
- **Bắt buộc:** `DISCORD_TOKEN`, `CLIENT_ID`
- **Kênh tùy chọn:** `FINANCE_CHANNEL`, `MACRO_CHANNEL`, `INTEL_CHANNEL`, `GITHUB_CHANNEL`
- **Mở rộng (tùy chọn):** `GEMINI_API_KEY`, `FRED_API_KEY`, `CLOUDFLARE_RADAR_TOKEN`, `WEBHOOK_SECRET`, `SMEE_URL`, `BOT_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`), `SKIP_AUTO_UPDATE=1`
