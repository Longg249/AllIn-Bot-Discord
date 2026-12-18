# HUMANITY-WATCH

**HUMANITY-WATCH** là hệ thống bot Discord giám sát toàn cầu viết bằng Node.js (`discord.js v14` + `sqlite3`), tổng hợp dữ liệu **Tài chính Việt Nam & Thế giới**, **Kinh tế Vĩ mô**, **OSINT / An ninh Chiến lược / Thảm họa / Không gian**, kết hợp bộ chấm điểm rủi ro 3 màu, kênh cảnh báo khẩn cấp `#alerts` và phân tích theo yêu cầu qua Gemini AI.

---

## Kiến Trúc Kênh Discord

Mỗi kênh dashboard giữ các tin nhắn cố định **tự sửa đè tại chỗ** (lưu `messageId` trong SQLite, không gây trôi kênh, kèm thời gian cập nhật trên từng tin); riêng `#global-intel` tách làm **3 tin nhắn theo chủ đề** để không chạm giới hạn 4096 ký tự, và `#alerts` gửi tin nhắn mới để lưu lại toàn bộ lịch sử cảnh báo.

| Kênh | Chức năng chính |
| :--- | :--- |
| **`#financial`** | Tỷ giá (`VND`, `EUR`, `JPY`, `DXY`), Crypto (`BTC`, `ETH`, `SOL` + `Fear & Greed Index`), Giá vàng TP.HCM (`SJC`, `PNJ`, `DOJI`, `Mi Hồng`), Xăng dầu Petrolimex + Dầu thô thế giới (`WTI`, `Brent`), Chứng khoán VN (`VN-Index`, `VN30`, `HNX`, Top tăng/giảm). Hỗ trợ so sánh biến động từ lần cập nhật trước. |
| **`#macro-economy`** | `VIX` (Chỉ số Sợ hãi), `NFP`, `CPI (YoY)`, Tỷ lệ thất nghiệp, Lãi suất Fed (`FEDFUNDS`), Lợi suất trái phiếu Mỹ 10 năm (`DGS10`), điểm rủi ro tổng hợp (`🟢`/`🟡`/`🔴`) kèm 2 nút tương tác. |
| **`#global-intel`** | **1. An ninh Chiến lược, Không quân & AI (`intel:0`):** `E-4B Nightwatch`, Không quân chiến lược (`adsb.lol /v2/mil` — `E-6B TACAMO`, `RC-135S Cobra Ball`, `RQ-4`, tiếp dầu), Tàu sân bay Mỹ (`CSG`), Nhiễu sóng `GPSJam`, `OpenSky Network` (mất tín hiệu ADS-B `>=3p`, `Squawk 7500/7600/7700`), `CISA KEV` (7 ngày kèm CVSS, loại lỗ hổng, vendor/product, hạn vá), Phóng tên lửa (`Launch Library 2`), `Doomsday Clock`, Theo dõi Tên lửa/Hạt nhân 72h, `AI / AGI Watch` (Manifold Markets + FLI 2026).<br>**2. Địa chất, Không gian & Hạ tầng (`intel:1`):** Động đất `USGS >= 6.0M` (24h/7d, độ sâu, sóng thần), Thảm họa `UN GDACS`, Bão từ `NOAA Kp-index`, Trạm `ISS`, `Cloudflare Radar Outages` (Toàn cầu 24h & Việt Nam 7 ngày), Điểm nóng nhiệt `NASA FIRMS`.<br>**3. Tổng hợp & Biến động chậm (`intel:2`):** Dân số thế giới 2026 (JS), Thiếu đói `FAO/GHI 2026`, Kho đầu đạn hạt nhân `SIPRI 2026`, Bảng điểm rủi ro, Đối chiếu nhanh & Link nguồn OSINT. |
| **`#alerts`** | Kênh cảnh báo biến cố khẩn cấp (chống trùng qua SQLite, giữ nguyên tin cũ): Điểm rủi ro `>= 6 🔴`, `VIX > 25`, `E-4B >= 2/4`, `E-6B TACAMO >= 2`, `RC-135S Cobra Ball >= 1`, Động đất `>= 6.0M`, `Kp >= 5`, `Cloudflare Outages > 0`, Thảm họa `UN GDACS` cấp Đỏ, Sốc `BTC`/`WTI >= ±3%`, và theo dõi chuyển trạng thái máy bay `Squawk 7500/7600/7700` (đổi pha bay, hạ cánh, tắt mã, mất dấu radar). |
| **`#daily-news`** | Tin tức RSS Embed có ảnh thumbnail từng bài từ 6 đầu báo Việt Nam (**Tuổi Trẻ**, **Thanh Niên**, **Dân Trí**, **VietNamNet**, **GenK**, **CafeF**), tự lọc trùng bài. |
| **`#chat-chit` & `#bot-status`** | Thực thi slash commands tra cứu, AI, nhắc nhở và theo dõi trạng thái uptime / GitHub push. |

---

## Hệ Thống Chấm Điểm Rủi Ro & Nút Tương Tác
- **Bộ chấm điểm (`src/intel-interpreter.js`):** Tổng hợp từ `VIX`, `CPI`, `NFP`, `E-4B`, `USGS`, `Bão từ NOAA`, `Cloudflare Radar`, `CISA KEV`, `Squawk 7500/7600/7700` và `GPSJam`:
  - `0–2 điểm`: **🟢 BÌNH THƯỜNG**
  - `3–5 điểm`: **🟡 CẢNH GIÁC**
  - `>= 6 điểm`: **🔴 BÁO ĐỘNG ĐỎ**
- **2 nút bấm tương tác dưới Embed (`#macro-economy` & `#global-intel`):**
  - **`📖 Từ điển nhanh`:** Trả lời ẩn (`ephemeral`) giải thích nhanh các chỉ số vĩ mô & OSINT.
  - **`🤖 AI Tóm tắt tác động`:** Đọc snapshot mới nhất trong `data-store.js` và gọi Gemini AI (`gemini-3.5-flash-lite`, dự phòng `3.7-flash` → `3.8-flash`) tóm tắt tác động trong 3–4 gạch đầu dòng (chỉ tốn token khi có người bấm).

---

## Danh Sách Lệnh Slash (16 lệnh)
- **Giám sát:** `/macro`, `/intel`, `/webhook-status`, `/help`
- **Thị trường & Tin tức:** `/news [now/on/off]`, `/crypto`, `/gold`, `/xang`, `/tygia`, `/vnindex`
- **AI & Tiện ích:** `/ask <câu hỏi>`, `/saeed <nội dung>`, `/remind <time> <message>`, `/wiki <từ khóa>`, `/define <từ>`, `/search <từ khóa>`

---

## Cài Đặt & Cấu Hình

```bash
git clone https://github.com/Longg249/HUMANITY-WATCH.git
cd HUMANITY-WATCH
npm install
cp .env.example .env
npm start
```

### Biến môi trường (`.env`)
- **Bắt buộc:** `DISCORD_TOKEN`, `CLIENT_ID`
- **Kênh Discord (tùy chọn ghi đè mặc định trong `src/config.js`):** `FINANCE_CHANNEL`, `MACRO_CHANNEL`, `INTEL_CHANNEL`, `ALERTS_CHANNEL`, `GITHUB_CHANNEL`
- **API Key mở rộng (tùy chọn — tự kích hoạt tính năng tương ứng khi có key):**
  - `GEMINI_API_KEY` (Nút tóm tắt AI, `/ask`, `/saeed`; tùy chọn `GEMINI_MODEL`)
  - `FRED_API_KEY` (NFP, CPI, Thất nghiệp, Lãi suất Fed, US 10Y)
  - `CLOUDFLARE_RADAR_TOKEN` (Sự cố sập mạng / cắt cáp quang)
  - `FIRMS_MAP_KEY` (Điểm nóng nhiệt NASA FIRMS 24h)
  - `OPENSKY_CLIENT_ID` & `OPENSKY_CLIENT_SECRET` (OpenSky OAuth2: chuyến bay toàn cầu, mất tín hiệu ADS-B, Squawk khẩn cấp)
- **Hệ thống & Deploy:** `WEBHOOK_PORT` (mặc định `3000`), `WEBHOOK_SECRET`, `SMEE_URL` (để trống/comment để tự bật Polling GitHub mỗi 15 phút), `GITHUB_TOKEN`, `GITHUB_REPO`, `BOT_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`), `SKIP_AUTO_UPDATE=1` (khi dev local).

### Hướng Dẫn Lấy API Key (Miễn Phí)
| Biến `.env` | Tính năng mở khóa | Cách lấy nhanh |
| :--- | :--- | :--- |
| `DISCORD_TOKEN`, `CLIENT_ID` | Khởi chạy bot & đăng ký 16 slash commands | Vào [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → mục **Bot** lấy `Token`, mục **OAuth2 / General** lấy `Application ID` (`CLIENT_ID`). |
| `GEMINI_API_KEY` | Nút `🤖 AI Tóm tắt tác động`, `/ask`, `/saeed` | Vào [Google AI Studio](https://aistudio.google.com/apikey) → **Create API key** → copy dán vào `.env`. |
| `FRED_API_KEY` | NFP, CPI (YoY), Thất nghiệp, Lãi suất Fed, US 10Y | Đăng ký tài khoản miễn phí tại [FRED API Keys](https://fred.stlouisfed.org/docs/api/api_key.html) → **Request API Key** → nhận key ngay trên trang tài khoản. |
| `CLOUDFLARE_RADAR_TOKEN` | Theo dõi sự cố sập mạng / cắt cáp quang | Vào [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens) → **Create Custom Token** → cấp quyền **Account → Radar → Read**. |
| `FIRMS_MAP_KEY` | Điểm nóng nhiệt / cháy nổ toàn cầu 24h (NASA) | Truy cập [NASA FIRMS API](https://firms.modaps.eosdis.nasa.gov/api/area/) → bấm **Get MAP_KEY** → nhập email → kiểm tra hộp thư (hoặc Spam) để lấy mã 32 ký tự. |
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | Chuyến bay toàn cầu, mất tín hiệu ADS-B & Squawk `7500/7600/7700` | Đăng ký tại [OpenSky Network](https://opensky-network.org/) → vào **Account → API Clients** → tạo **OAuth2 Client** để lấy `clientId` và `clientSecret`. |
| `GITHUB_TOKEN` *(tùy chọn)* | Tự động cấu hình GitHub Webhook theo IP/Smee | Vào [GitHub Tokens](https://github.com/settings/tokens?type=beta) → tạo Fine-grained token có quyền **Webhooks: Read & Write** trên repo. |

---

## Cấu Trúc Dự Án
```text
HUMANITY-WATCH/
├── index.js                   # Điểm khởi chạy chính (Discord client, cron, polling/Smee, graceful shutdown)
├── deploy-commands.js         # Đăng ký 16 slash commands
├── webhook-pusher.js          # Thu thập Tài chính, Tin tức RSS, Dầu thô, FNG và đẩy webhook
├── health-check.js            # Kiểm tra sức khỏe /health
├── ecosystem.config.js        # Cấu hình PM2
├── prompts/saeed-system.txt   # System prompt cho /saeed
└── src/
    ├── config.js              # Cấu hình kênh, múi giờ GMT+7, formatDate/formatDateTime
    ├── database.js            # SQLite (WAL mode: news_subscriptions, reminders, finance_snapshots)
    ├── data-store.js          # Cache trạng thái thị trường, macro, intel
    ├── intel-sources.js       # Thu thập dữ liệu Tier 1, Tier 2, Tier 3 & theo dõi chuyến bay khẩn cấp
    ├── intel-interpreter.js   # Chấm điểm rủi ro 3 màu, Embed builder, từ điển & bộ lọc #alerts
    ├── slash.js               # Xử lý slash commands & nút bấm tương tác
    ├── webhook-server.js      # HTTP server (/health, /webhook/*), sửa tin tại chỗ & gửi #alerts
    ├── ai.js                  # Gemini AI (model fallback + LRU history)
    ├── lookup.js              # Tra cứu Wikipedia, DictionaryAPI, DuckDuckGo
    ├── reminders.js           # Phân tích thời gian & gửi nhắc nhở
    ├── github-config.js       # Tự cấu hình GitHub Webhook
    ├── github-notifier.js     # Thông báo GitHub push + diff
    ├── polling-update.js      # Tự kiểm tra & cập nhật GitHub mỗi 15 phút (bất đồng bộ)
    ├── logger.js              # Ghi log ra logs/bot-updates.log
    └── restart.js             # Cleanup & graceful shutdown
```

---
*Phát triển và duy trì bởi **Longg249**.*
