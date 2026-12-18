const store = {
  news: { items: [], updatedAt: null },
  crypto: { content: null, prevContent: null, updatedAt: null },
  exchange: { content: null, prevContent: null, updatedAt: null },
  fuel: { content: null, prevContent: null, updatedAt: null },
  gold: { content: null, prevContent: null, updatedAt: null },
  stock: { content: null, prevContent: null, updatedAt: null },
  macro: { content: null, embeds: null, raw: null, updatedAt: null },
  intel: { content: null, embeds: null, raw: null, updatedAt: null },
};

function parseFormattedNumber(raw) {
  if (!raw) return null;
  let normalized = raw.trim();
  // Vietnamese dot thousands format (e.g. 20.510 or 1.234.567)
  if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '');
  } else {
    normalized = normalized.replace(/,/g, '');
  }
  const num = parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

// Prefer backtick-wrapped prices (`$95,000`, `25,400đ`, `20.510đ`), fallback to generic price token
const extractPrice = (text) => {
  if (!text) return null;
  const backtickMatch = text.match(/`\$?(\d[\d.,]*)/);
  if (backtickMatch) return parseFormattedNumber(backtickMatch[1]);
  const fallbackMatch = text.match(/(\d{1,3}(?:[,.]\d{3})+(?:\.\d+)?|\d+\.\d+)/);
  if (!fallbackMatch) return null;
  return parseFormattedNumber(fallbackMatch[1]);
};

const formatChange = (current, previous) => {
  const curPrice = extractPrice(current);
  const prevPrice = extractPrice(previous);
  if (curPrice === null || prevPrice === null || prevPrice === 0) return '';
  const diff = curPrice - prevPrice;
  if (diff === 0) {
    return `\n⚪ ➖ **0 (0.00%)** so với lần cập nhật trước`;
  }
  const pct = ((diff / prevPrice) * 100).toFixed(2);
  const arrow = diff > 0 ? '📈' : '📉';
  const color = diff > 0 ? '🟢' : '🔴';
  const sign = diff > 0 ? '+' : '';
  return `\n${color} ${arrow} **${sign}${diff.toLocaleString()} (${sign}${pct}%)** so với lần cập nhật trước`;
};

function setSeries(key, content) {
  const old = store[key].content;
  store[key] = { content, prevContent: old, updatedAt: new Date() };
}

function getSeries(key, withChange = true) {
  const data = store[key];
  return {
    content: data.content,
    updatedAt: data.updatedAt,
    change: withChange ? formatChange(data.content, data.prevContent) : '',
  };
}

module.exports = {
  setNews(data) {
    store.news = { items: data, updatedAt: new Date() };
  },
  getNews() {
    return store.news;
  },

  setCrypto: (content) => setSeries('crypto', content),
  getCrypto: () => getSeries('crypto'),

  setExchange: (content) => setSeries('exchange', content),
  getExchange: () => getSeries('exchange', false),

  setFuel: (content) => setSeries('fuel', content),
  getFuel: () => getSeries('fuel', false),

  setGold: (content) => setSeries('gold', content),
  getGold: () => getSeries('gold', false),

  setStock: (content) => setSeries('stock', content),
  getStock: () => getSeries('stock', false),

  setMacro(content, raw = null, embeds = null) {
    store.macro = { content, embeds, raw, updatedAt: new Date() };
  },
  getMacro() {
    return store.macro;
  },

  setIntel(content, raw = null, embeds = null) {
    store.intel = { content, embeds, raw, updatedAt: new Date() };
  },
  getIntel() {
    return store.intel;
  },

  getSnapshotSummary() {
    return {
      updatedAt: store.intel.updatedAt || store.macro.updatedAt || store.exchange.updatedAt,
      macro: store.macro.raw || store.macro.content,
      intel: store.intel.raw || store.intel.content,
      exchange: store.exchange.content,
      crypto: store.crypto.content,
      gold: store.gold.content,
      fuel: store.fuel.content,
      stock: store.stock.content,
    };
  },
};
