# HUMANITY-WATCH

**HUMANITY-WATCH** là hệ thống bot giám sát toàn cầu song song trên **Discord** & **Telegram** viết bằng Node.js (`discord.js v14` + `sqlite3`), tổng hợp dữ liệu **Tài chính Việt Nam & Thế giới**, **Kinh tế Vĩ mô**, **OSINT / An ninh Chiến lược / Thảm họa / Không gian**, kết hợp **Cross-check đa nguồn**, **Phân cấp Severity Tiering**, **Bản đồ tĩnh**, **Lưu lịch sử sự kiện** và phân tích theo yêu cầu qua **Gemini AI**.

---

## Kiến Trúc Kênh Discord & Telegram Topics

Mỗi kênh dashboard giữ tin nhắn cố định **tự sửa đè tại chỗ** (lưu `messageId` trong SQLite, không gây trôi kênh, kèm thời gian cập nhật trên từng tin); các thông tin giám sát được tách riêng từng kênh trên **Discord** và từng **Topic** trong nhóm Telegram (chế độ chỉ xem). Riêng `#alerts` lưu từng sự kiện theo `event_id` để cập nhật tại chỗ khi có xác nhận đa nguồn hoặc thay đổi độ lớn.

| Kênh Discord / Topic Telegram | Chức năng chính |
| :--- | :--- |
| **`#financial`** (`💰 financial`) | Tỷ giá (`VND`, `EUR`, `JPY`, `DXY`), Crypto (`BTC`, `ETH`, `SOL` + `Fear & Greed Index`), Giá vàng TP.HCM (`SJC`, `PNJ`, `DOJI`, `Mi Hồng`), Xăng dầu Petrolimex + Dầu thô thế giới (`WTI`, `Brent`), Chứng khoán VN (`VN-Index`, `VN30`, `HNX`, Top tăng/giảm). Kèm nút `[🤖 AI Tóm tắt tác động]`. |
| **`#macro-economy`** (`🌐 macro-economy`) | `VIX` (Chỉ số Sợ hãi), `NFP`, `CPI (YoY)`, Tỷ lệ thất nghiệp, Lãi suất Fed (`FEDFUNDS`), Lợi suất trái phiếu Mỹ 10 năm (`DGS10`), điểm rủi ro tổng hợp (`🟢`/`🟡`/`🔴`) kèm 2 nút tương tác. |
| **`#intel-strategic`** (`☢️ intel-strategic`) | `E-4B Nightwatch`, **DEFCON (OSINT Estimate)** (`defconlevel.com`), Không quân chiến lược (`adsb.lol /v2/mil` — `E-6B TACAMO`, `RC-135S Cobra Ball`, `RQ-4`, tiếp dầu), Tàu sân bay Mỹ (`CSG`), Nhiễu sóng `GPSJam`, `OpenSky Network` (mất tín hiệu ADS-B `>=3p`, `Squawk 7500/7600/7700`), `CISA KEV` (7 ngày kèm CVSS, loại lỗ hổng, vendor/product, hạn vá, link CVE.org), Phóng tên lửa (`Launch Library 2`), `Doomsday Clock`, Theo dõi Tên lửa/Hạt nhân 72h, `AI / AGI Watch` (Manifold Markets + FLI 2026). |
| **`#intel-geo`** (`🌍 intel-geo`) | Động đất **USGS + EMSC** `>= 6.0M` (cross-check `CONFIRMED`/`UNVERIFIED`, 24h/7d, độ sâu, sóng thần, Discord timestamp), Thảm họa `UN GDACS` (tối đa 5 sự kiện Cam/Đỏ), Bão từ `NOAA Kp-index`, Trạm `ISS` (fallback Open-Notify), `Cloudflare Radar Outages` (Toàn cầu 24h & Việt Nam 7 ngày), Điểm nóng nhiệt `NASA FIRMS` (`VIIRS_NOAA20_NRT` ↔ `MODIS_NRT`). |
| **`#humanity-watch`** (`🛰️ humanity-watch`) | Dân số thế giới 2026 (JS), Thiếu đói `FAO & GHI 2026`, Kho đầu đạn hạt nhân `SIPRI 2026`, Bảng điểm rủi ro tổng hợp, Đối chiếu nhanh giữa các kênh & Link nguồn OSINT. |
| **`#osint-x`** (`📰 osint-feed`) | Tin nóng từ **Bluesky OSINT** (`@reuters.com`, `@apnews.com`, `@bloomberg.com`, `@financialtimes.com`) + hỗ trợ RSS từ **X** qua `OSINT_RSS_FEEDS`. |
| **`#alerts`** (`🚨 alerts`) | Cảnh báo sự kiện phân 3 cấp (`LEVEL 1 • INFO`, `LEVEL 2 • WARNING`, `LEVEL 3 • CRITICAL`), tự sửa đè theo `event_id` khi đổi trạng thái (`UNVERIFIED` → `CONFIRMED`), tự đính kèm **bản đồ tĩnh** (`static-maps.yandex.ru`) và **AI tóm tắt bối cảnh 2–3 dòng** cho Level 2–3. |
| **`#daily-news`** | Tin tức RSS Embed có ảnh thumbnail từng bài từ 6 đầu báo Việt Nam (**Tuổi Trẻ**, **Thanh Niên**, **Dân Trí**, **VietNamNet**, **GenK**, **CafeF**), tự lọc trùng bài. |
| **`#bot-status` & `#chat-chit`** | Bảng trạng thái live 5 API Keys + 8 nhóm dữ liệu + 18 API OSINT/Vĩ mô (`bot_status_apis`), heartbeat `💚 System Healthy` mỗi 24h, thông báo GitHub push và slash commands. |

---

## Hệ Thống Chấm Điểm Rủi Ro & Nút Tương Tác
- **Bộ chấm điểm (`src/intel-interpreter.js`):** Tổng hợp từ `VIX`, `CPI`, `NFP`, `E-4B`, `DEFCON`, `USGS`, `Bão từ NOAA`, `Cloudflare Radar`, `CISA KEV`, `Squawk 7500/7600/7700` và `GPSJam`:
  - `0–2 điểm`: **🟢 BÌNH THƯỜNG**
  - `3–5 điểm`: **🟡 CẢNH GIÁC**
  - `>= 6 điểm`: **🔴 BÁO ĐỘNG ĐỎ**
- **2 nút bấm tương tác trên cả Discord & Telegram (từng kênh/topic có trọng tâm phân tích riêng):**
  - **`📖 Từ điển nhanh`:** Giải thích ngắn gọn các chỉ số vĩ mô & OSINT.
  - **`🤖 AI Tóm tắt tác động`:** Đọc snapshot mới nhất và gọi Gemini AI (`gemini-3.5-flash-lite`, dự phòng `3.7-flash` → `3.8-flash`) tóm tắt tác động 3–4 dòng (trên Telegram tự sửa đè trên 1 tin trả lời riêng của topic, không gây trôi kênh).

---

## API Endpoints & Lưu Trữ Lịch Sử
- `GET /health`: Trạng thái từng nguồn dữ liệu + uptime.
- `GET /ping`: Endpoint nhẹ cho UptimeRobot (`{ ok: true, uptime }`).
- `GET /api/snapshot`: Trả về JSON snapshot mới nhất (Vĩ mô, OSINT, Tài chính).
- `GET /api/events?format=csv|json&limit=100`: Xuất lịch sử cảnh báo từ bảng SQLite `event_logs` (đồng thời ghi `logs/events.jsonl`) để thống kê hoặc nạp vào NotebookLM.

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
- **Kênh Discord (tùy chọn ghi đè mặc định trong `src/config.js`):** `FINANCE_CHANNEL`, `MACRO_CHANNEL`, `INTEL_CHANNEL` (`#humanity-watch`), `INTEL_STRATEGIC_CHANNEL`, `INTEL_GEO_CHANNEL`, `OSINT_FEED_CHANNEL`, `ALERTS_CHANNEL`, `GITHUB_CHANNEL`
- **Telegram Bridge (tùy chọn):** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TG_TOPIC_FINANCE`, `TG_TOPIC_MACRO`, `TG_TOPIC_INTEL`, `TG_TOPIC_INTEL_STRATEGIC`, `TG_TOPIC_INTEL_GEO`, `TG_TOPIC_ALERTS`, `TG_TOPIC_OSINT` (hoặc `TG_CHAT_*` nếu tách nhiều channel riêng)
- **API Key & OSINT mở rộng (tùy chọn):**
  - `GEMINI_API_KEY` (Nút tóm tắt AI, AI cảnh báo Level 2–3, `/ask`, `/saeed`; tùy chọn `GEMINI_MODEL`)
  - `FRED_API_KEY` (NFP, CPI, Thất nghiệp, Lãi suất Fed, US 10Y)
  - `CLOUDFLARE_RADAR_TOKEN` (Sự cố sập mạng Toàn cầu & Việt Nam)
  - `FIRMS_MAP_KEY` (Điểm nóng nhiệt NASA FIRMS 24h)
  - `OPENSKY_CLIENT_ID` & `OPENSKY_CLIENT_SECRET` (OpenSky OAuth2: chuyến bay toàn cầu, mất tín hiệu ADS-B, Squawk khẩn cấp)
  - `OSINT_BSKY_HANDLES` (mặc định `reuters.com,apnews.com,bloomberg.com,financialtimes.com`) & `OSINT_RSS_FEEDS` (link RSS từ X / `rss.app`)
- **Hệ thống & Deploy:** `WEBHOOK_PORT` (mặc định `3000`), `WEBHOOK_SECRET`, `PUSH_INTERVAL` (mặc định `7200000` ms cho CLI; `index.js` chạy mỗi 60 phút), `SMEE_URL` (để trống để tự bật Polling GitHub mỗi 15 phút), `GITHUB_TOKEN`, `GITHUB_REPO`, `BOT_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`), `SKIP_AUTO_UPDATE=1` (khi dev local).

### Hướng Dẫn Lấy API Key (Miễn Phí)
| Biến `.env` | Tính năng mở khóa | Cách lấy nhanh |
| :--- | :--- | :--- |
| `DISCORD_TOKEN`, `CLIENT_ID` | Khởi chạy bot & đăng ký 16 slash commands | Vào [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → mục **Bot** lấy `Token`, mục **OAuth2 / General** lấy `Application ID` (`CLIENT_ID`). |
| `TELEGRAM_BOT_TOKEN` | Đồng bộ bản tin, cảnh báo & nút AI sang Telegram | Nhắn `/newbot` cho `@BotFather` trên Telegram để lấy token. |
| `GEMINI_API_KEY` | Nút `🤖 AI Tóm tắt tác động`, AI cảnh báo, `/ask`, `/saeed` | Vào [Google AI Studio](https://aistudio.google.com/apikey) → **Create API key** → copy dán vào `.env`. |
| `FRED_API_KEY` | NFP, CPI (YoY), Thất nghiệp, Lãi suất Fed, US 10Y | Đăng ký tài khoản miễn phí tại [FRED API Keys](https://fred.stlouisfed.org/docs/api/api_key.html) → **Request API Key** → nhận key ngay trên trang tài khoản. |
| `CLOUDFLARE_RADAR_TOKEN` | Theo dõi sự cố sập mạng / cắt cáp quang | Vào [Cloudflare API Tokens](https://dash.cloudflare.com/profile/api-tokens) → **Create Custom Token** → cấp quyền **Account → Radar → Read**. |
| `FIRMS_MAP_KEY` | Điểm nóng nhiệt / cháy nổ toàn cầu 24h (NASA) | Truy cập [NASA FIRMS API](https://firms.modaps.eosdis.nasa.gov/api/area/) → bấm **Get MAP_KEY** → nhập email → kiểm tra hộp thư (hoặc Spam) để lấy mã 32 ký tự. |
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | Chuyến bay toàn cầu, mất tín hiệu ADS-B & Squawk `7500/7600/7700` | Đăng ký tại [OpenSky Network](https://opensky-network.org/) → vào **Account → API Clients** → tạo **OAuth2 Client** để lấy `clientId` và `clientSecret`. |
| `GITHUB_TOKEN` *(tùy chọn)* | Tự động cấu hình GitHub Webhook theo IP/Smee | Vào [GitHub Tokens](https://github.com/settings/tokens?type=beta) → tạo Fine-grained token có quyền **Webhooks: Read & Write** trên repo. |

---

## Cấu Trúc Dự Án
```text
HUMANITY-WATCH/
├── index.js                   # Điểm khởi chạy chính (Discord, Telegram listener, cron, polling/Smee, heartbeat)
├── deploy-commands.js         # Đăng ký 16 slash commands
├── webhook-pusher.js          # Thu thập Tài chính, Tin tức RSS, Dầu thô, FNG và đẩy webhook
├── health-check.js            # Kiểm tra sức khỏe /health
├── ecosystem.config.js        # Cấu hình PM2
├── prompts/saeed-system.txt   # System prompt cho /saeed
└── src/
    ├── config.js              # Cấu hình kênh Discord, múi giờ GMT+7, formatDate/formatDateTime
    ├── database.js            # SQLite WAL (news_subscriptions, reminders, finance_snapshots, event_logs)
    ├── data-store.js          # Cache trạng thái thị trường, macro, intel
    ├── intel-sources.js       # Thu thập OSINT/Vĩ mô (USGS+EMSC cross-check, DEFCON, adsb.lol, Bluesky/X...)
    ├── intel-interpreter.js   # Chấm điểm rủi ro, 3 Embed chủ đề, Severity Tiering, bản đồ tĩnh, trạng thái API
    ├── telegram-bridge.js     # Đồng bộ Telegram Group Topics (edit-in-place), alerts & inline AI callbacks
    ├── console-dashboard.js   # Startup & Live Dashboard trên terminal Clooud
    ├── slash.js               # Xử lý slash commands & nút bấm tương tác Discord
    ├── webhook-server.js      # HTTP server (/health, /ping, /api/*, /webhook/*), upsert & event logging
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
