process.env.TZ = process.env.BOT_TIMEZONE || 'Asia/Ho_Chi_Minh';

const axios = require('axios');
const axiosRetry = require('axios-retry');
const Parser = require('rss-parser');
const { EmbedBuilder } = require('discord.js');
require('dotenv').config();
const { CHANNELS, formatDateTime, formatDate } = require('./src/config');

const parser = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
    ],
  },
});

const SOURCE_COLORS = {
  'Tuổi Trẻ': 0x0068b7,
  'Thanh Niên': 0x0098da,
  'Dân Trí': 0x0d8a4e,
  'VietNamNet': 0xd9232e,
  'GenK': 0xff6600,
  'CafeF': 0x1e4e8c,
};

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

function sanitizeText(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeTitle(title) {
  return sanitizeText(title)
    .replace(/\[/g, '(')
    .replace(/\]/g, ')');
}

function extractImageUrl(item) {
  if (item.enclosure?.url && /^https?:\/\//i.test(item.enclosure.url)) {
    return item.enclosure.url.trim();
  }
  const media = item.mediaContent?.$?.url || item.mediaThumbnail?.$?.url;
  if (media && /^https?:\/\//i.test(media)) return media.trim();
  const html = item.content || item['content:encoded'] || item.summary || '';
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (match) {
    const src = match[1].trim();
    if (/^https?:\/\//i.test(src)) return src;
    if (src.startsWith('//')) return 'https:' + src;
  }
  return null;
}

function extractSummary(item) {
  const raw = sanitizeText(item.contentSnippet || item.summary || item.content || '')
    .replace(/^\([^)]+\)\s*[-–—]\s*/, '');
  if (!raw) return '';
  return raw.length > 180 ? raw.slice(0, 177) + '...' : raw;
}

function parsePubDate(raw) {
  if (!raw) return null;
  const cleaned = String(raw).replace(/\u202f/g, ' ').trim();
  // Normalize +07 -> +0700
  const normalized = cleaned.replace(/([+-]\d{2})$/, '$100');
  const direct = new Date(normalized);
  if (!isNaN(direct.getTime())) return direct;

  // Tuoi Tre format: DD/MM/YYYY H:MM:SS AM/PM (VN time)
  const vnMatch = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (vnMatch) {
    const day = parseInt(vnMatch[1], 10);
    const month = parseInt(vnMatch[2], 10) - 1;
    const year = parseInt(vnMatch[3], 10);
    let hour = parseInt(vnMatch[4], 10);
    const minute = parseInt(vnMatch[5], 10);
    const second = parseInt(vnMatch[6] || '0', 10);
    const ampm = (vnMatch[7] || '').toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;
    const utcMs = Date.UTC(year, month, day, hour - 7, minute, second);
    const d = new Date(utcMs);
    if (!isNaN(d.getTime())) return d;
  }
  return null;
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

function buildNewsPayload(items, opts = {}) {
  const list = (items || []).filter(i => i?.title && /^https?:\/\//i.test(i.link || '')).slice(0, 10);
  const embeds = list.map(item => {
    const title = sanitizeText(item.title).slice(0, 256);
    const embed = new EmbedBuilder()
      .setColor(SOURCE_COLORS[item.source] || 0x2b6cb0)
      .setTitle(title)
      .setURL(item.link)
      .setFooter({ text: item.source || 'Tin tức' });

    if (item.summary) {
      embed.setDescription(item.summary.slice(0, 220));
    }
    if (item.image && /^https?:\/\//i.test(item.image)) {
      embed.setThumbnail(item.image);
    }
    const pubDate = parsePubDate(item.pubDate);
    if (pubDate) {
      embed.setTimestamp(pubDate);
    }
    return embed;
  });

  const header = opts.updatedAt
    ? `📰 **TIN TỨC MỚI CẬP NHẬT** — ⏰ *${formatDateTime(opts.updatedAt)}*`
    : '📰 **TIN TỨC MỚI CẬP NHẬT**';

  return { content: header, embeds };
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
          title: sanitizeText(item.title),
          link: (item.link || '').trim(),
          source: source.name,
          image: extractImageUrl(item),
          summary: extractSummary(item),
          pubDate: item.isoDate || item.pubDate || null,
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

// ─── Xăng dầu (API chính thức Petrolimex + dự phòng WebGia) ───
const PETROLIMEX_QUERY = Buffer.from(JSON.stringify({
  FilterBy: {
    And: [
      { SystemID: { Equals: '6783dc1271ff449e95b74a9520964169' } },
      { RepositoryID: { Equals: 'a95451e23b474fe5886bfb7cf843f53c' } },
      { RepositoryEntityID: { Equals: '3801378fe1e045b1afa10de7c5776124' } },
      { Status: { Equals: 'Published' } },
    ],
  },
  SortBy: { LastModified: 'Descending' },
  Pagination: { TotalRecords: -1, TotalPages: 0, PageSize: 0, PageNumber: 0 },
})).toString('base64url');

const PETROLIMEX_API_URL = `https://portals.petrolimex.com.vn/~apis/portals/cms.item/search?x-request=${encodeURIComponent(PETROLIMEX_QUERY)}`;

function formatVnd(price) {
  return `${Math.round(Number(price)).toLocaleString('vi-VN')}đ`;
}

function formatFuelMessage(items, updatedDate) {
  const lines = items.map(item => {
    const z1 = typeof item.zone1 === 'number' ? formatVnd(item.zone1) : `${item.zone1}đ`;
    const z2 = item.zone2
      ? ` *(V2: ${typeof item.zone2 === 'number' ? formatVnd(item.zone2) : `${item.zone2}đ`})*`
      : '';
    return `🔹 ${item.name}: \`${z1}\`${z2}`;
  });
  const dateSuffix = updatedDate ? ` — *Kỳ ${updatedDate}*` : '';
  return `⛽ **GIÁ XĂNG DẦU (Petrolimex)**${dateSuffix}\n---\n${lines.join('\n')}`;
}

async function fetchFuelFromPetrolimex() {
  const res = await http.get(PETROLIMEX_API_URL, {
    timeout: 8000,
    headers: {
      'User-Agent': RSS_HEADERS['User-Agent'],
      Origin: 'https://www.petrolimex.com.vn',
      Referer: 'https://www.petrolimex.com.vn/',
    },
  });
  const objects = res.data?.Objects;
  if (!Array.isArray(objects) || objects.length === 0) {
    throw new Error('Petrolimex trả về danh sách trống');
  }

  const items = objects
    .filter(o => o?.Title && Number(o.Zone1Price) > 0)
    .map(o => ({
      name: String(o.Title).trim(),
      zone1: Number(o.Zone1Price),
      zone2: Number(o.Zone2Price) || null,
      order: Number(o.DIsplayOrder ?? o.OrderIndex ?? 999),
      modified: o.LastModified ? new Date(o.LastModified) : null,
    }))
    .sort((a, b) => a.order - b.order);

  if (items.length === 0) throw new Error('Không đọc được giá từ Petrolimex');

  const latestMod = items
    .map(i => i.modified)
    .filter(d => d && !isNaN(d.getTime()))
    .sort((a, b) => b - a)[0];
  const updatedDate = latestMod ? formatDate(latestMod) : '';

  return formatFuelMessage(items, updatedDate);
}

async function fetchFuelFromWebGia() {
  const res = await http.get('https://webgia.com/gia-xang-dau/petrolimex/', {
    timeout: 8000,
    responseType: 'text',
    headers: { 'User-Agent': RSS_HEADERS['User-Agent'] },
  });
  const tbodyMatch = String(res.data || '').match(/<tbody>([\s\S]*?)<\/tbody>/i);
  if (!tbodyMatch) throw new Error('Không tìm thấy bảng giá WebGia');

  const items = [];
  const rowRegex = /<tr>\s*<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\d.,]+)<\/td>\s*<td[^>]*>([\d.,]+)<\/td>/gi;
  let match;
  while ((match = rowRegex.exec(tbodyMatch[1])) !== null) {
    const name = match[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    const zone1 = parseInt(match[2].replace(/\D/g, ''), 10);
    const zone2 = parseInt(match[3].replace(/\D/g, ''), 10);
    if (name && zone1 > 0) {
      items.push({ name, zone1, zone2: zone2 > 0 ? zone2 : null });
    }
  }
  if (items.length === 0) throw new Error('Bảng giá WebGia trống');
  return formatFuelMessage(items);
}

async function fetchFuel() {
  try {
    console.log('📡 Đang lấy giá xăng dầu Petrolimex...');
    const msg = await fetchFuelFromPetrolimex();
    console.log('✅ Đã lấy giá xăng dầu Petrolimex thành công.');
    return msg;
  } catch (e) {
    console.error('⚠️ Lỗi API Petrolimex (' + e.message + '), thử nguồn dự phòng WebGia...');
    try {
      const fallbackMsg = await fetchFuelFromWebGia();
      console.log('✅ Đã lấy giá xăng dầu từ nguồn dự phòng WebGia.');
      return fallbackMsg;
    } catch (e2) {
      console.error('⚠️ Lỗi nguồn dự phòng WebGia: ' + e2.message);
      return null;
    }
  }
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
  console.log(`\n🔄 Bắt đầu chu kỳ cập nhật: ${formatDateTime()}`);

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

module.exports = { pushAll, push, fetchNews, formatNewsMessage, buildNewsPayload, fetchExchangeRate, fetchCrypto, fetchFuel };
