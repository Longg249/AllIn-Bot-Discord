const axios = require('axios');
const { formatDateTime } = require('./config');
const { scoreIndicators, buildMacroEmbed, buildIntelEmbed, formatMacroMessage, formatIntelMessage } = require('./intel-interpreter');

const http = axios.create({
  timeout: 8000,
  headers: { 'User-Agent': 'HumanityWatch/2.0 (Discord OSINT Bot)' },
});

const BASELINES = {
  doomsdayClock: '85 giây trước nửa đêm (BAS 2026)',
  hunger: {
    hungry: '645 triệu',
    pct: '7.8%',
    insecure: '2.1 tỷ (25.8%)',
    ghi: '18.1',
    hotspots: 'Nigeria (30.6M), DRC (27.7M), Sudan (24.6M)',
  },
  aiWatch: 'Theo dõi AGI & P(doom) (Metaculus / FLI AI Safety 2026)',
};

const POP_START_2026 = 8266245291;
const POP_END_2026 = 8335111500;

function getWorldPopulation() {
  const start = Date.UTC(2026, 0, 1, 0, 0, 0);
  const end = Date.UTC(2026, 11, 31, 23, 59, 59);
  const now = Date.now();
  const ratePerMs = (POP_END_2026 - POP_START_2026) / (end - start);
  const count = Math.round(POP_START_2026 + (now - start) * ratePerMs);
  return { count, perSec: (ratePerMs * 1000).toFixed(2) };
}

async function fetchVIX() {
  try {
    const res = await http.get('https://query1.finance.yahoo.com/v8/finance/chart/%5EVIX?range=5d&interval=1d');
    const meta = res.data?.chart?.result?.[0]?.meta;
    if (typeof meta?.regularMarketPrice !== 'number') return null;
    return {
      price: meta.regularMarketPrice,
      prevClose: Number(meta.chartPreviousClose ?? meta.regularMarketPrice),
    };
  } catch (e) {
    console.error('⚠️ Lỗi lấy VIX:', e.message);
    return null;
  }
}

async function fetchUSGS() {
  try {
    const res = await http.get('https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=6.0&limit=10');
    const features = res.data?.features || [];
    const now = Date.now();
    const count24h = features.filter(f => (f.properties?.time || 0) >= now - 86400000).length;
    const count7d = features.filter(f => (f.properties?.time || 0) >= now - 7 * 86400000).length;
    const first = features[0];
    const props = first?.properties;
    const depthKm = first?.geometry?.coordinates?.[2];
    return {
      count24h,
      count7d,
      latest: props ? {
        mag: Number(props.mag).toFixed(1),
        place: props.place || 'Unknown',
        timeText: props.time ? formatDateTime(props.time) : null,
        depthKm: typeof depthKm === 'number' ? Math.round(depthKm) : null,
        tsunami: Boolean(props.tsunami),
      } : null,
    };
  } catch (e) {
    console.error('⚠️ Lỗi lấy USGS:', e.message);
    return null;
  }
}

async function fetchNOAAKp() {
  try {
    const res = await http.get('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json');
    const rows = Array.isArray(res.data) ? res.data : [];
    const latest = rows[rows.length - 1];
    if (!latest || latest.Kp === undefined) return null;
    return { value: Number(latest.Kp), timeTag: latest.time_tag };
  } catch (e) {
    console.error('⚠️ Lỗi lấy NOAA Kp:', e.message);
    return null;
  }
}

async function fetchISS() {
  try {
    const res = await http.get('https://api.wheretheiss.at/v1/satellites/25544');
    const d = res.data;
    if (typeof d?.latitude !== 'number') return null;
    return {
      lat: d.latitude,
      lon: d.longitude,
      alt: Number(d.altitude || 420),
      vel: Number(d.velocity || 27600),
      visibility: d.visibility === 'daylight' ? 'Ban ngày ☀️' : 'Vùng tối 🌑',
    };
  } catch (e) {
    console.error('⚠️ Lỗi lấy ISS:', e.message);
    return null;
  }
}

async function fetchE4B() {
  try {
    const res = await http.get('https://api.adsb.lol/v2/hex/adfeb3,adfeb4,adfeb5,adfeb6');
    const ac = Array.isArray(res.data?.ac) ? res.data.ac : [];
    const callsigns = ac.map(a => (a.flight || a.hex || '').trim()).filter(Boolean);
    return { count: ac.length, callsigns };
  } catch (e) {
    console.error('⚠️ Lỗi lấy E-4B Nightwatch:', e.message);
    return null;
  }
}

async function fetchFRED() {
  const key = process.env.FRED_API_KEY;
  if (!key) return null;
  try {
    const getSeries = (id, limit = 2) =>
      http.get(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${key}&file_type=json&sort_order=desc&limit=${limit}`);
    const [nfpRes, cpiRes, unrateRes] = await Promise.all([
      getSeries('PAYEMS', 2),
      getSeries('CPIAUCSL', 13),
      getSeries('UNRATE', 1),
    ]);
    const nfpObs = nfpRes.data?.observations || [];
    const cpiObs = cpiRes.data?.observations || [];
    const unrateObs = unrateRes.data?.observations || [];
    if (nfpObs.length < 2 || cpiObs.length < 13 || unrateObs.length < 1) return null;

    const nfpNow = parseFloat(nfpObs[0].value);
    const nfpPrev = parseFloat(nfpObs[1].value);
    const cpiNow = parseFloat(cpiObs[0].value);
    const cpiYearAgo = parseFloat(cpiObs[12].value);
    const unrate = parseFloat(unrateObs[0].value);

    return {
      nfpTotalK: Math.round(nfpNow),
      nfpChangeK: Math.round(nfpNow - nfpPrev),
      cpiYoY: ((cpiNow - cpiYearAgo) / cpiYearAgo) * 100,
      unrate: Number(unrate.toFixed(1)),
    };
  } catch (e) {
    console.error('⚠️ Lỗi lấy FRED:', e.message);
    return null;
  }
}

async function fetchCloudflareOutages() {
  const token = process.env.CLOUDFLARE_RADAR_TOKEN;
  if (!token) return null;
  try {
    const res = await http.get('https://api.cloudflare.com/client/v4/radar/annotations/outages?dateRange=1d&limit=5', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const list = res.data?.result?.annotations || [];
    return { count: list.length };
  } catch (e) {
    console.error('⚠️ Lỗi lấy Cloudflare Radar:', e.message);
    return null;
  }
}

async function collectMacroAndIntel() {
  const [vix, usgs, kp, iss, e4b, fred, outages] = await Promise.all([
    fetchVIX(),
    fetchUSGS(),
    fetchNOAAKp(),
    fetchISS(),
    fetchE4B(),
    fetchFRED(),
    fetchCloudflareOutages(),
  ]);

  const raw = {
    population: getWorldPopulation(),
    baselines: BASELINES,
    vix,
    usgs,
    kp,
    iss,
    e4b,
    fred,
    outages,
  };

  const assessment = scoreIndicators(raw);
  return {
    macroText: formatMacroMessage(raw, assessment),
    intelText: formatIntelMessage(raw, assessment),
    macroEmbeds: [buildMacroEmbed(raw, assessment)],
    intelEmbeds: [buildIntelEmbed(raw, assessment)],
    raw,
    assessment,
  };
}

module.exports = {
  getWorldPopulation,
  fetchVIX,
  fetchUSGS,
  fetchNOAAKp,
  fetchISS,
  fetchE4B,
  fetchFRED,
  fetchCloudflareOutages,
  collectMacroAndIntel,
};
