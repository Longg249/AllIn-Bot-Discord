process.env.TZ = process.env.BOT_TIMEZONE || 'Asia/Ho_Chi_Minh';

const axios = require('axios');
const axiosRetry = require('axios-retry');
const Parser = require('rss-parser');
const { EmbedBuilder } = require('discord.js');
require('dotenv').config();
const { CHANNELS, formatDateTime, formatDate } = require('./src/config');
const { getFinanceSnapshot, saveFinanceSnapshot } = require('./src/database');
const { collectMacroAndIntel } = require('./src/intel-sources');
const { printCycleDashboard } = require('./src/console-dashboard');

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

function formatDelta(cur, prev, { decimals = 2, suffix = '', vndInt = false } = {}) {
  if (typeof cur !== 'number' || typeof prev !== 'number' || prev === 0) return '';
  const diff = cur - prev;
  if (Math.abs(diff) < 1e-9) {
    return vndInt ? ' — ⚪ `0đ`' : ' *(⚪ 0%)*';
  }
  const pct = ((diff / prev) * 100).toFixed(2);
  const icon = diff > 0 ? '🟢' : '🔴';
  const sign = diff > 0 ? '+' : '-';
  const absDiff = Math.abs(diff);
  if (vndInt) {
    return ` — ${icon} \`${sign}${formatVnd(absDiff)} (${diff > 0 ? '+' : ''}${pct}%)\``;
  }
  const diffText = Number(absDiff.toFixed(decimals)).toLocaleString('en-US') + suffix;
  return ` *(${icon} ${sign}${diffText} / ${diff > 0 ? '+' : ''}${pct}%)*`;
}

function normalizeFuelKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^dầu\s+(?=do\b)/i, '')
    .replace(/\s*mức\s*5\b/g, '-v')
    .replace(/\s*mức\s*3\b/g, '-iii')
    .replace(/\s*mức\s*2\b/g, '-ii')
    .replace(/\s+/g, ' ')
    .trim();
}

async function readSnapshotSafe(key) {
  try { return await getFinanceSnapshot(key); } catch (_) { return null; }
}

async function writeSnapshotSafe(key, data) {
  try { await saveFinanceSnapshot(key, data); } catch (_) {}
}

// ─── Tỷ giá (USD + DXY) ───
async function fetchDXY() {
  try {
    const res = await http.get('https://query1.finance.yahoo.com/v8/finance/chart/DX-Y.NYB?range=5d&interval=1d', {
      timeout: 8000,
      headers: { 'User-Agent': RSS_HEADERS['User-Agent'] },
    });
    const price = res.data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    return typeof price === 'number' ? Number(price.toFixed(2)) : null;
  } catch (_) {
    return null;
  }
}

async function fetchExchangeRate() {
  try {
    console.log('📡 Đang lấy tỷ giá...');
    const [res, dxy] = await Promise.all([
      http.get('https://api.exchangerate-api.com/v4/latest/USD', { timeout: 8000 }),
      fetchDXY(),
    ]);
    const r = res.data?.rates;
    if (!r?.VND) throw new Error('Dữ liệu tỷ giá không hợp lệ');
    console.log('✅ Đã lấy tỷ giá thành công.');

    const prev = await readSnapshotSafe('exchange');
    const current = { VND: Number(r.VND), EUR: Number(r.EUR), JPY: Number(r.JPY), ...(dxy !== null ? { DXY: dxy } : {}) };
    await writeSnapshotSafe('exchange', current);

    const lines = [
      `🇻🇳 VND: \`${current.VND.toLocaleString()}đ\`${formatDelta(current.VND, prev?.VND, { decimals: 2, suffix: 'đ' })}`,
      `🇪🇺 EUR: \`${current.EUR}\`${formatDelta(current.EUR, prev?.EUR, { decimals: 4 })}`,
      `🇯🇵 JPY: \`${current.JPY}\`${formatDelta(current.JPY, prev?.JPY, { decimals: 2 })}`,
    ];
    if (dxy !== null) {
      lines.push(`🇺🇸 DXY: \`${dxy}\`${formatDelta(dxy, prev?.DXY, { decimals: 2 })}`);
    }
    return `💸 **TỶ GIÁ NGOẠI TỆ (1 USD)**\n---\n${lines.join('\n')}`;
  } catch (e) {
    console.error('⚠️ Lỗi lấy tỷ giá: ' + e.message);
    return null;
  }
}

// ─── Crypto + Fear & Greed Index ───
async function fetchCrypto() {
  try {
    console.log('📡 Đang lấy giá Crypto...');
    const [res, fngRes] = await Promise.all([
      http.get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd', { timeout: 10000 }),
      http.get('https://api.alternative.me/fng/?limit=1', { timeout: 6000 }).catch(() => null),
    ]);
    const d = res.data;
    if (!d?.bitcoin?.usd || !d?.ethereum?.usd || !d?.solana?.usd) {
      throw new Error('Dữ liệu Crypto không đầy đủ');
    }
    console.log('✅ Đã lấy giá Crypto thành công.');

    const prev = await readSnapshotSafe('crypto');
    const btc = Number(d.bitcoin.usd);
    await writeSnapshotSafe('crypto', { btc });

    const alerts = [];
    if (prev?.btc > 0) {
      const pct = ((btc - prev.btc) / prev.btc) * 100;
      if (Math.abs(pct) >= 3) {
        const dayKey = new Date().toISOString().slice(0, 10);
        alerts.push({
          key: `btc-shock:${dayKey}:${pct > 0 ? 'up' : 'down'}:${Math.floor(Math.abs(pct))}`,
          text: `🪙 **BTC biến động mạnh (${pct > 0 ? '+' : ''}${pct.toFixed(2)}%):** Hiện \`$${btc.toLocaleString()}\``,
        });
      }
    }

    const fng = fngRes?.data?.data?.[0];
    const fngLine = fng?.value
      ? `\n🧭 Tâm lý: \`${fng.value}/100\` (*${fng.value_classification || 'N/A'}*)`
      : '';
    return {
      text: `🪙 **GIÁ CRYPTO**\n₿ BTC: \`$${btc.toLocaleString()}\` | 💎 ETH: \`$${d.ethereum.usd.toLocaleString()}\` | ☀️ SOL: \`$${d.solana.usd.toLocaleString()}\`${fngLine}`,
      alerts,
    };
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

function formatFuelMessage(items, updatedDate, prevMap) {
  const lines = items.map(item => {
    const z1 = typeof item.zone1 === 'number' ? formatVnd(item.zone1) : `${item.zone1}đ`;
    const z2 = item.zone2
      ? ` *(V2: ${typeof item.zone2 === 'number' ? formatVnd(item.zone2) : `${item.zone2}đ`})*`
      : '';
    const key = normalizeFuelKey(item.name);
    const delta = prevMap ? formatDelta(item.zone1, prevMap[key], { vndInt: true }) : '';
    return `🔹 ${item.name}: \`${z1}\`${z2}${delta}`;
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

  return { items, updatedDate };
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
  return { items, updatedDate: '' };
}

async function fetchYahooQuote(symbol) {
  try {
    const res = await http.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`, {
      timeout: 8000,
      headers: { 'User-Agent': RSS_HEADERS['User-Agent'] },
    });
    const meta = res.data?.chart?.result?.[0]?.meta;
    if (typeof meta?.regularMarketPrice !== 'number') return null;
    const price = meta.regularMarketPrice;
    const prev = Number(meta.chartPreviousClose ?? price);
    const pct = prev ? ((price - prev) / prev) * 100 : 0;
    return { price, prev, pct };
  } catch (_) {
    return null;
  }
}

async function fetchFuel() {
  const [fuelRes, wti, brent] = await Promise.all([
    fetchFuelFromPetrolimex().catch(async (e) => {
      console.error('⚠️ Lỗi API Petrolimex (' + e.message + '), thử nguồn dự phòng WebGia...');
      try {
        const fb = await fetchFuelFromWebGia();
        console.log('✅ Đã lấy giá xăng dầu từ nguồn dự phòng WebGia.');
        return fb;
      } catch (e2) {
        console.error('⚠️ Lỗi nguồn dự phòng WebGia: ' + e2.message);
        return null;
      }
    }),
    fetchYahooQuote('CL=F'),
    fetchYahooQuote('BZ=F'),
  ]);

  if (!fuelRes) return null;
  console.log('✅ Đã lấy giá xăng dầu Petrolimex thành công.');

  const prev = await readSnapshotSafe('fuel');
  const currentMap = Object.fromEntries(fuelRes.items.map(i => [normalizeFuelKey(i.name), i.zone1]));
  await writeSnapshotSafe('fuel', currentMap);

  let msg = formatFuelMessage(fuelRes.items, fuelRes.updatedDate, prev);
  const oilParts = [];
  if (wti) oilParts.push(`WTI \`$${wti.price.toFixed(2)}\` (${wti.pct >= 0 ? '+' : ''}${wti.pct.toFixed(2)}%)`);
  if (brent) oilParts.push(`Brent \`$${brent.price.toFixed(2)}\` (${brent.pct >= 0 ? '+' : ''}${brent.pct.toFixed(2)}%)`);
  if (oilParts.length > 0) {
    msg += `\n🛢️ Dầu thế giới: ${oilParts.join(' | ')}`;
  }

  const alerts = [];
  const dayKey = new Date().toISOString().slice(0, 10);
  if (wti && Math.abs(wti.pct) >= 3) {
    alerts.push({
      key: `wti-shock:${dayKey}:${wti.pct > 0 ? 'up' : 'down'}:${Math.floor(Math.abs(wti.pct))}`,
      text: `🛢️ **Dầu WTI biến động mạnh (${wti.pct > 0 ? '+' : ''}${wti.pct.toFixed(2)}%):** \`$${wti.price.toFixed(2)}/thùng\``,
    });
  }
  return { text: msg, alerts };
}

// ─── Giá vàng (WebGia TP.HCM: SJC, PNJ, DOJI, Mi Hồng) ───
async function fetchGold() {
  try {
    console.log('📡 Đang lấy giá vàng...');
    const res = await http.get('https://webgia.com/gia-vang/', {
      timeout: 8000,
      responseType: 'text',
      headers: { 'User-Agent': RSS_HEADERS['User-Agent'] },
    });
    const tableMatch = String(res.data || '').match(/<table[\s\S]*?<\/table>/i);
    if (!tableMatch) throw new Error('Không tìm thấy bảng giá vàng');

    const rows = [];
    const rowRegex = /<td><a[^>]*><strong>([^<]+)<\/strong><\/a><\/td><td[^>]*>([\d.]+)<\/td><td[^>]*>([\d.]+)<\/td>/gi;
    let match;
    while ((match = rowRegex.exec(tableMatch[0])) !== null) {
      const brand = sanitizeText(match[1]);
      const buy = parseInt(match[2].replace(/\D/g, ''), 10);
      const sell = parseInt(match[3].replace(/\D/g, ''), 10);
      if (brand && buy > 0 && sell > 0) {
        rows.push({ brand, buy, sell });
      }
      if (rows.length >= 4) break;
    }
    if (rows.length === 0) throw new Error('Bảng giá vàng trống');

    const prev = await readSnapshotSafe('gold');
    const currentMap = Object.fromEntries(rows.map(r => [r.brand.toLowerCase(), r.sell]));
    await writeSnapshotSafe('gold', currentMap);

    const lines = rows.map(r => {
      const delta = prev ? formatDelta(r.sell, prev[r.brand.toLowerCase()], { vndInt: true }) : '';
      return `🔸 **${r.brand}**: Mua \`${formatVnd(r.buy)}\` | Bán \`${formatVnd(r.sell)}\`${delta}`;
    });
    console.log('✅ Đã lấy giá vàng thành công.');
    return `🥇 **GIÁ VÀNG HÔM NAY** *(đồng/chỉ)*\n---\n${lines.join('\n')}`;
  } catch (e) {
    console.error('⚠️ Lỗi lấy giá vàng: ' + e.message);
    return null;
  }
}

// ─── Chứng khoán VN-Index & Top biến động trong ngày (CafeF) ───
async function fetchStocks() {
  try {
    console.log('📡 Đang lấy VN-Index & cổ phiếu...');
    const [idxRes, hoseRes] = await Promise.all([
      http.get('https://banggia.cafef.vn/stockhandler.ashx?index=true', { timeout: 8000, headers: { 'User-Agent': RSS_HEADERS['User-Agent'] } }),
      http.get('https://banggia.cafef.vn/stockhandler.ashx?center=1', { timeout: 8000, headers: { 'User-Agent': RSS_HEADERS['User-Agent'] } }),
    ]);

    const indexes = Array.isArray(idxRes.data) ? idxRes.data : [];
    const vni = indexes.find(i => i.name === 'VNINDEX');
    const vn30 = indexes.find(i => i.name === 'VN30');
    const hnx = indexes.find(i => i.name === 'HNXINDEX');
    if (!vni) throw new Error('Không có dữ liệu VNINDEX');

    const fmtIdx = (item, label) => {
      const pct = parseFloat(item.percent);
      const icon = pct > 0 ? '🟢' : pct < 0 ? '🔴' : '⚪';
      const sign = pct > 0 ? '+' : '';
      return `${icon} **${label}**: \`${item.index}\` (${sign}${item.change} / ${sign}${item.percent}%)`;
    };

    const idxLines = [fmtIdx(vni, 'VN-Index')];
    if (vn30) idxLines.push(fmtIdx(vn30, 'VN30'));
    if (hnx) idxLines.push(fmtIdx(hnx, 'HNX'));
    if (vni.value) idxLines.push(`💰 Thanh khoản HOSE: \`${vni.value} tỷ\``);

    const hose = Array.isArray(hoseRes.data) ? hoseRes.data : [];
    const movers = hose
      .filter(s => s.a && Number(s.b) > 0 && Number(s.l) > 0 && Number(s.n) >= 100000)
      .map(s => ({
        sym: String(s.a).trim(),
        price: Number(s.l),
        pct: ((Number(s.l) - Number(s.b)) / Number(s.b)) * 100,
      }));

    const topUp = [...movers].filter(m => m.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, 3);
    const topDown = [...movers].filter(m => m.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, 3);

    const fmtMover = (m) => `\`${m.sym}\` ${m.price.toFixed(2)} (${m.pct >= 0 ? '+' : ''}${m.pct.toFixed(2)}%)`;
    const moverLines = [];
    if (topUp.length > 0) moverLines.push(`📈 Tăng mạnh: ${topUp.map(fmtMover).join(' | ')}`);
    if (topDown.length > 0) moverLines.push(`📉 Giảm mạnh: ${topDown.map(fmtMover).join(' | ')}`);

    console.log('✅ Đã lấy VN-Index thành công.');
    return `📊 **CHỨNG KHOÁN VN**\n---\n${idxLines.join('\n')}${moverLines.length ? '\n' + moverLines.join('\n') : ''}`;
  } catch (e) {
    console.error('⚠️ Lỗi lấy VN-Index: ' + e.message);
    return null;
  }
}

// ─── Push webhook ───
async function push(endpoint, body) {
  try {
    await http.post(WEBHOOK_BASE + endpoint, body, {
      headers: authHeader(),
      timeout: 15000
    });
    return true;
  } catch (e) {
    const errorMsg = e.response?.data?.error || e.message;
    console.error(`❌ ${endpoint}: ${errorMsg}`);
    return false;
  }
}

async function pushAll(opts = {}) {
  const startedAt = Date.now();
  const intervalMs = opts.intervalMs ?? null;

  const [news, exchange, crypto, fuel, gold, stocks, macroIntel] = await Promise.all([
    fetchNews(),
    fetchExchangeRate(),
    fetchCrypto(),
    fetchFuel(),
    fetchGold(),
    fetchStocks(),
    collectMacroAndIntel().catch(e => {
      console.error('⚠️ Lỗi thu thập Macro/Intel:', e.message);
      return null;
    }),
  ]);

  const tasks = [];

  if (news.length > 0) {
    tasks.push(push('/webhook/news', {
      items: news,
    }));
  }

  if (exchange) tasks.push(push('/webhook/tygia', { content: exchange }));
  if (crypto?.text) tasks.push(push('/webhook/crypto', { content: crypto.text }));
  if (fuel?.text)   tasks.push(push('/webhook/xang',   { content: fuel.text }));
  if (gold)     tasks.push(push('/webhook/gold',   { content: gold, silent: true }));
  if (stocks)   tasks.push(push('/webhook/stock',  { content: stocks }));
  if (macroIntel?.macroText) {
    tasks.push(push('/webhook/macro', {
      channel: CHANNELS.MACRO_PUSH,
      content: macroIntel.macroText,
      embeds: macroIntel.macroEmbeds.map(e => e.toJSON()),
      raw: macroIntel.raw,
    }));
  }
  const allAlerts = [
    ...(macroIntel?.alerts || []),
    ...(crypto?.alerts || []),
    ...(fuel?.alerts || []),
  ];
  if (macroIntel?.intelText) {
    tasks.push(push('/webhook/intel', {
      channel: CHANNELS.INTEL_PUSH,
      content: macroIntel.intelText,
      embeds: macroIntel.intelEmbeds.map(e => e.toJSON()),
      alerts: allAlerts,
      raw: macroIntel.raw,
    }));
  }

  const combined = [exchange, crypto?.text, gold, fuel?.text, stocks].filter(Boolean).join('\n\n');
  if (combined) {
    const footer = `\n\n*🔔 Cập nhật lúc ${formatDateTime()}*`;
    const maxBody = 1980 - footer.length;
    const finalMsg = (combined.length > maxBody ? combined.slice(0, maxBody - 3) + '...' : combined) + footer;
    tasks.push(push('/webhook/finance', {
      channel: CHANNELS.FINANCE_PUSH,
      content: finalMsg,
    }));
  }

  const results = await Promise.all(tasks);
  const okCount = results.filter(Boolean).length;
  const failCount = results.length - okCount;
  printCycleDashboard({
    raw: macroIntel?.raw,
    assessment: macroIntel?.assessment,
    newsCount: news.length,
    alertsCount: allAlerts.length,
    okCount,
    failCount,
    durationMs: Date.now() - startedAt,
    nextRunAt: intervalMs ? Date.now() + intervalMs : null,
  });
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
    setTimeout(() => pushAll({ intervalMs: interval }), 5000);
    setInterval(() => pushAll({ intervalMs: interval }), interval);
  }
}

module.exports = { pushAll, push, fetchNews, formatNewsMessage, buildNewsPayload, fetchExchangeRate, fetchCrypto, fetchFuel, fetchGold, fetchStocks };
