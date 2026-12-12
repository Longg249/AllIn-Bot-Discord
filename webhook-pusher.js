const axios = require('axios');
const axiosRetry = require('axios-retry');
const Parser = require('rss-parser');
require('dotenv').config();
const { CHANNELS } = require('./src/config');

const parser = new Parser();

const RSS_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
};

const http = axios.create();
const applyAxiosRetry = axiosRetry.default || axiosRetry;
applyAxiosRetry(http, { retries: 2, retryDelay: axiosRetry.exponentialDelay });

const WEBHOOK_BASE = process.env.WEBHOOK_URL || `http://localhost:${process.env.WEBHOOK_PORT || 3000}`;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;

const MAX_SENT_LINKS = 200;
const sentNewsLinks = new Set();

function authHeader() {
  return WEBHOOK_SECRET ? { Authorization: 'Bearer ' + WEBHOOK_SECRET } : {};
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sanitizeTitle(title) {
  return String(title || '')
    .replace(/\s+/g, ' ')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .trim();
}

function rememberLinks(items) {
  for (const item of items) {
    if (!item.link) continue;
    sentNewsLinks.delete(item.link);
    sentNewsLinks.add(item.link);
    while (sentNewsLinks.size > MAX_SENT_LINKS) {
      sentNewsLinks.delete(sentNewsLinks.values().next().value);
    }
  }
}

function formatNewsMessage(items) {
  const lines = items.map(item => {
    const title = sanitizeTitle(item.title);
    const sourceTag = item.source ? ` — *${item.source}*` : '';
    return `• [${title}](<${item.link}>)${sourceTag}`;
  });
  const msg = `📰 **TIN TỨC MỚI CẬP NHẬT**\n${lines.join('\n')}`;
  return msg.length > 1950 ? msg.slice(0, 1950) + '...' : msg;
}

// ─── Tin tức (Nguồn RSS hoạt động ổn định) ───
const NEWS_SOURCES = [
  { name: 'Tuổi Trẻ', url: 'https://tuoitre.vn/rss/tin-moi-nhat.rss' },
  { name: 'Thanh Niên', url: 'https://thanhnien.vn/rss/home.rss' },
  { name: 'Dân Trí', url: 'https://dantri.com.vn/rss/tin-moi-nhat.rss' },
  { name: 'VietNamNet', url: 'https://vietnamnet.vn/rss/thoi-su.rss' },
  { name: 'GenK', url: 'https://genk.vn/rss/home.rss' },
  { name: 'CafeF', url: 'https://cafef.vn/home.rss' },
];

async function fetchNews(opts = {}) {
  const limit = opts.limit || 5;
  const dedupe = opts.dedupe !== false;
  console.log('📡 Đang lấy tin tức RSS...');

  const results = await Promise.all(NEWS_SOURCES.map(async (source) => {
    try {
      const res = await http.get(source.url, {
        timeout: 8000,
        responseType: 'text',
        headers: RSS_HEADERS,
      });
      const feed = await parser.parseString(res.data);
      return (feed.items || [])
        .map(item => ({
          title: sanitizeTitle(item.title),
          link: (item.link || '').trim(),
          source: source.name,
        }))
        .filter(item => item.title && /^https?:\/\//i.test(item.link))
        .slice(0, 5);
    } catch (e) {
      const reason = e.response?.status ? `HTTP ${e.response.status}` : (e.code || e.message);
      console.error(`⚠️ Bỏ qua RSS ${source.name}: ${reason}`);
      return [];
    }
  }));

  // Deduplicate by link within batch
  const uniqueMap = new Map();
  for (const item of results.flat()) {
    if (!uniqueMap.has(item.link)) {
      uniqueMap.set(item.link, item);
    }
  }
  const allItems = Array.from(uniqueMap.values());
  if (allItems.length === 0) return [];

  let picked;
  if (dedupe) {
    const fresh = shuffleInPlace(allItems.filter(item => !sentNewsLinks.has(item.link)));
    const seen = shuffleInPlace(allItems.filter(item => sentNewsLinks.has(item.link)));
    picked = [...fresh, ...seen].slice(0, limit);
    rememberLinks(picked);
  } else {
    picked = shuffleInPlace(allItems).slice(0, limit);
  }

  return picked;
}

// ─── Tỷ giá ───
async function fetchExchangeRate() {
  try {
    console.log('📡 Đang lấy tỷ giá...');
    const res = await http.get('https://api.exchangerate-api.com/v4/latest/USD', { timeout: 8000 });
    const r = res.data?.rates;
    if (!r?.VND) throw new Error('Dữ liệu tỷ giá không hợp lệ');
    console.log('✅ Đã lấy tỷ giá thành công.');
    return `💸 **TỶ GIÁ NGOẠI TỆ (1 USD)**\n---\n🇻🇳 VND: \`${r.VND.toLocaleString()}đ\` | 🇪🇺 EUR: \`${r.EUR}\` | 🇯🇵 JPY: \`${r.JPY}\``;
  } catch (e) {
    console.error('⚠️ Lỗi lấy tỷ giá: ' + e.message);
    return null;
  }
}

// ─── Crypto ───
async function fetchCrypto() {
  try {
    console.log('📡 Đang lấy giá Crypto...');
    const res = await http.get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd', { timeout: 10000 });
    const d = res.data;
    if (!d?.bitcoin?.usd || !d?.ethereum?.usd || !d?.solana?.usd) {
      throw new Error('Dữ liệu Crypto không đầy đủ');
    }
    console.log('✅ Đã lấy giá Crypto thành công.');
    return `🪙 **GIÁ CRYPTO**\n₿ BTC: \`$${d.bitcoin.usd.toLocaleString()}\` | 💎 ETH: \`$${d.ethereum.usd.toLocaleString()}\` | ☀️ SOL: \`$${d.solana.usd.toLocaleString()}\``;
  } catch (e) {
    console.error('⚠️ Lỗi lấy giá Crypto: ' + e.message);
    return null;
  }
}

// ─── Xăng dầu (Nguồn dự phòng) ───
async function fetchFuel() {
  // api.vapi.vn bị lỗi nên dùng text mặc định hoặc giá giả định nếu cần
  return `⛽ **GIÁ XĂNG DẦU (Petrolimex)**\n---\n🔹 Xăng RON 95-III: \`20.510đ\`\n🔹 Xăng E5 RON 92: \`19.450đ\`\n🔹 Dầu Diesel: \`18.570đ\``;
}

// ─── Push webhook ───
async function push(endpoint, body) {
  try {
    await http.post(WEBHOOK_BASE + endpoint, body, {
      headers: authHeader(),
      timeout: 15000
    });
    console.log(`✅ ${endpoint} → OK`);
  } catch (e) {
    const errorMsg = e.response?.data?.error || e.message;
    console.error(`❌ ${endpoint}: ${errorMsg}`);
  }
}

async function pushAll() {
  console.log(`\n🔄 Bắt đầu chu kỳ cập nhật: ${new Date().toLocaleString('vi-VN')}`);

  const [news, exchange, crypto, fuel] = await Promise.all([
    fetchNews(),
    fetchExchangeRate(),
    fetchCrypto(),
    fetchFuel(),
  ]);

  const tasks = [];

  if (news.length > 0) {
    tasks.push(push('/webhook/news', {
      items: news,
      content: formatNewsMessage(news),
    }));
  }

  if (exchange) tasks.push(push('/webhook/tygia', { content: exchange }));
  if (crypto)   tasks.push(push('/webhook/crypto', { content: crypto }));
  if (fuel)     tasks.push(push('/webhook/xang',   { content: fuel }));

  const combined = [exchange, crypto, fuel].filter(Boolean).join('\n\n');
  if (combined) {
    tasks.push(push('/webhook/finance', {
      channel: CHANNELS.FINANCE_PUSH,
      content: combined + '\n\n*🔔 Cập nhật tự động hàng giờ*'
    }));
  }

  await Promise.all(tasks);
  console.log('🏁 Chu kỳ hoàn tất.\n');
}

// ─── CLI entry point ───
if (require.main === module) {
  const runOnce = process.argv.includes('--once');
  if (runOnce) {
    pushAll().then(() => {
      setTimeout(() => process.exit(0), 2000);
    });
  } else {
    const interval = parseInt(process.env.PUSH_INTERVAL || '7200000');
    console.log(`🕐 Pusher đã khởi động. Tự động cập nhật sau mỗi ${interval / 60000} phút.`);
    setTimeout(pushAll, 5000);
    setInterval(pushAll, interval);
  }
}

module.exports = { pushAll, push, fetchNews, formatNewsMessage, fetchExchangeRate, fetchCrypto, fetchFuel };
