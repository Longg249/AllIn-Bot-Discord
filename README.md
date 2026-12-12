# AllIn-Bot-Discord

**AllIn-Bot** là bot Discord đa năng viết bằng Node.js (`discord.js v14` + `sqlite3`), tích hợp mini-game giải trí, hệ thống điểm ảo, trợ lý AI Gemini, tra cứu nhanh, nhắc nhở và cập nhật tin tức / thị trường tự động qua Webhook. Hỗ trợ chạy mượt trên **Windows**, **Linux/Cloud Panel (Pterodactyl)** và **Termux (Android)**.

> **⚠️ Tuyên bố miễn trừ trách nhiệm (Disclaimer):** Toàn bộ mini-game trong bot (bao gồm **Tìu Xải**, **Slot**, **Câu Cá**, **Lụm Rác**) chỉ nhằm mục đích **giải trí thuần túy** trên Discord. Đơn vị tiền tệ trong game (**Tekniq Alloy**) hoàn toàn là **điểm ảo**, không có giá trị quy đổi ra tiền thật, hiện vật hay bất kỳ hình thức giao dịch ngoài đời thực nào.

---

## Tính Năng Nổi Bật

### 🎮 Mini-Game Giải Trí
| Lệnh | Mô tả |
| :--- | :--- |
| `/noitu` | Chơi **Nối Từ** tiếng Việt với bộ từ điển SQLite cục bộ (`dictionary.db`), bộ đệm LRU và đếm ngược 15 giây mỗi lượt. |
| `/tiuxai`, `/over`, `/under` | Mini-game **Tìu Xải** tung 3 viên xúc xắc vui nhộn trong kênh chuyên dụng, hỗ trợ đặt nhanh bằng nút bấm tương tác (`Tìu` / `Xải`). |
| `/slot <bet>` | Máy quay trái cây may mắn kèm nút quay tiếp ngay trên giao diện Embed. |
| `/scavenge` & `/storage` | Giả lập **Lụm Rác Delta Force** (4 bản đồ, auto-loot định kỳ, mua thêm ô balo, quản lý/nâng cấp/bán vật phẩm trong kho đồ). |
| `/fishing` | **Câu Cá** với 5 địa điểm, 5 loại cần câu, 4 loại mồi, 7 bậc độ hiếm, hồi thể lực tự động, giỏ cá và cửa hàng dụng cụ. |
| `/stop` | Dừng trò chơi đang hoạt động trong kênh hiện tại. |

### 💰 Kinh Tế Điểm Ảo (`Tekniq Alloy`)
- **Hồ sơ & số dư:** `/profile`, `/bal`, `/leaderboard`.
- **Quà miễn phí:** `/reward` nhận điểm ngẫu nhiên mỗi 4 giờ.
- **Ngân hàng (trong kênh chuyên dụng):** `/deposit`, `/withdraw`, `/loan` (tối đa 5.000, hồi 1 giờ), `/payback <số tiền | all>`.

### 🤖 Trợ Lý AI & Tiện Ích
- **Trợ lý AI Gemini:** `/ask <câu hỏi>` và `/saeed <nội dung>` (nhập vai nhân vật Saeed Ziaten theo `prompts/saeed-system.txt`, lưu lịch sử hội thoại LRU theo từng người dùng).
- **Tra cứu nhanh:** `/wiki <từ khóa>` (Wikipedia tiếng Việt), `/define <từ>` (từ điển Anh-Anh), `/search <từ khóa>` (DuckDuckGo).
- **Nhắc nhở:** `/remind <thời gian> <nội dung>` hỗ trợ định dạng tương đối (`30s`, `15m`, `2h30m`, `1d`) và giờ cố định (`14:30`).

### 📰 Tin Tức & Thị Trường Tự Động
- **Tin tức RSS dạng Embed có ảnh thumbnail từng tin:** Tổng hợp từ 6 đầu báo Việt Nam (**Tuổi Trẻ**, **Thanh Niên**, **Dân Trí**, **VietNamNet**, **GenK**, **CafeF**), tự lọc trùng bài giữa các chu kỳ và chuẩn hóa thời gian đăng.
  - `/news` hoặc `/news status:now`: Xem ngay 5 tin mới nhất kèm thumbnail.
  - `/news status:on` / `off`: Bật hoặc tắt tự động nhận tin hàng giờ tại kênh hiện tại.
- **Giá xăng dầu Petrolimex (`/xang`):** Lấy trực tiếp từ **API JSON chính thức của Petrolimex** (`portals.petrolimex.com.vn`, đầy đủ Vùng 1 & Vùng 2 theo kỳ điều chỉnh), tự động dự phòng qua `webgia.com` nếu cần.
- **Thị trường & Webhook:** `/crypto` (BTC/ETH/SOL từ CoinGecko), `/tygia` (USD/VND/EUR/JPY), `/gold` (giá vàng), `/webhook-status` (trạng thái sống/chết các nguồn dữ liệu).

### 🛠 Hệ Thống & Vận Hành
- **Tự đồng bộ & sửa lỗi:** Tự động kiểm tra `sqlite3`, đồng bộ code từ GitHub (qua **Smee Webhook** kèm thông báo diff vào Discord hoặc **Polling 15 phút** bất đồng bộ).
- **Tắt/khởi động lại an toàn:** Hỗ trợ `SIGTERM`/`SIGINT` graceful shutdown (dọn sạch timer, HTTP server, Smee, Discord client, SQLite và log stream).
- **Chế độ phát triển local:** Hỗ trợ biến môi trường `SKIP_AUTO_UPDATE=1` để chạy thử mà không bị `git reset --hard origin/main`.

---

## 💻 Hướng Dẫn Cài Đặt

### 1. Yêu Cầu
- **Node.js** `>= 18` (khuyên dùng **Node.js 20 / 24**)
- **Git**
- Ứng dụng Bot trên [Discord Developer Portal](https://discord.com/developers/applications) (bật **Message Content Intent**).

### 2. Clone & Cài Dependencies
```bash
git clone https://github.com/Longg249/AllIn-Bot-Discord.git
cd AllIn-Bot-Discord
npm install
```

### 3. Ghép File Từ Điển Cho Game Nối Từ
Do giới hạn dung lượng file của GitHub, `dictionary.db` được chia làm 2 phần (`dictionary.db.partaa` và `dictionary.db.partab`). Hãy ghép lại trước khi chơi `/noitu`:

- **Linux / macOS / Termux:**
  ```bash
  cat dictionary.db.part* > dictionary.db
  ```
- **Windows (PowerShell):**
  ```powershell
  cmd /c copy /b dictionary.db.partaa + dictionary.db.partab dictionary.db
  ```

### 4. Cấu Hình Biến Môi Trường (`.env`)
Sao chép `.env.example` thành `.env` và điền thông tin của bạn (xem thêm tại [SETUP_ENV.md](./SETUP_ENV.md)):

```env
# Bắt buộc
DISCORD_TOKEN=your_bot_token_here
CLIENT_ID=your_client_id_here

# Webhook & Auto-update (Tùy chọn)
WEBHOOK_PORT=3000
WEBHOOK_SECRET=your_webhook_secret_here
# SMEE_URL=https://smee.io/your_channel   # Bỏ comment nếu dùng Smee; để trống để dùng Polling 15 phút

# AI & GitHub Auto-Config (Tùy chọn)
GEMINI_API_KEY=
GITHUB_TOKEN=
GITHUB_REPO=Longg249/AllIn-Bot-Discord
GITHUB_CHANNEL=1513126892587192370

# Chạy local không tự reset Git (Tùy chọn)
# SKIP_AUTO_UPDATE=1
```

### 5. Khởi Chạy
- **Chạy mặc định (tự động đồng bộ GitHub + chạy webhook in-process):**
  ```bash
  npm start
  ```
- **Chạy local khi đang sửa code (bỏ qua auto-update):**
  ```powershell
  $env:SKIP_AUTO_UPDATE="1"; node index.js
  ```
- **Chạy với PM2 (khuyên dùng trên VPS/Linux):**
  ```bash
  pm2 start ecosystem.config.js
  ```
- **Đăng ký lại Slash Commands thủ công (nếu cần):**
  ```bash
  node deploy-commands.js
  ```

---

## 📱 Chạy Trên Termux (Android)
```bash
termux-setup-storage
pkg install nodejs python make gcc build-essential git libsqlite
bash setup-termux.sh
```
Xem chi tiết hơn tại [README_TERMUX.md](./README_TERMUX.md).

---

## 📁 Cấu Trúc Dự Án
```text
AllIn-Bot-Discord/
├── index.js                 # Điểm khởi chạy chính (Discord client, cron, Smee/polling, graceful shutdown)
├── deploy-commands.js       # Khai báo & đăng ký 31 slash commands
├── webhook-pusher.js        # Thu thập RSS tin tức (kèm thumbnail), Petrolimex API, Crypto, Tỷ giá
├── health-check.js          # Kiểm tra sức khỏe endpoint /health
├── ecosystem.config.js      # Cấu hình chạy PM2
├── prompts/
│   └── saeed-system.txt     # System prompt cho trợ lý AI /saeed
├── src/
│   ├── config.js            # Cấu hình ID kênh, Guild ID, thời gian lượt
│   ├── database.js          # SQLite (WAL mode, indexes, giao dịch điểm ảo, kho đồ, nhắc nhở)
│   ├── api.js               # Tra cứu từ điển dictionary.db (OPEN_READONLY + LRU cache)
│   ├── data-store.js        # Lưu trạng thái & tính biến động thị trường
│   ├── slash.js             # Xử lý toàn bộ Slash Commands & tương tác nút bấm
│   ├── webhook-server.js    # HTTP server nhận webhook (/health, /webhook/*)
│   ├── scavenge.js          # Logic game Lụm Rác Delta Force
│   ├── ai.js                # Tích hợp Google Gemini AI
│   ├── lookup.js            # Tra cứu Wikipedia, DictionaryAPI, DuckDuckGo
│   ├── reminders.js         # Phân tích thời gian & gửi nhắc nhở định kỳ
│   ├── github-config.js     # Tự cấu hình GitHub Webhook
│   ├── github-notifier.js   # Gửi thông báo push + code diff lên Discord
│   ├── polling-update.js    # Kiểm tra cập nhật GitHub định kỳ bất đồng bộ
│   ├── logger.js            # Ghi log ra logs/bot-updates.log
│   ├── restart.js           # Quản lý cleanup & graceful shutdown
│   └── games/
│       ├── noitu.js         # Game Nối Từ
│       ├── overUnder.js     # Game Tìu Xải (xúc xắc điểm ảo)
│       ├── slot.js          # Game Slot Machine
│       └── fishing.js       # Game Câu Cá
├── dictionary.db.partaa     # Phần 1 từ điển tiếng Việt
└── dictionary.db.partab     # Phần 2 từ điển tiếng Việt
```

---
*Phát triển và duy trì bởi **Longg249**.*
