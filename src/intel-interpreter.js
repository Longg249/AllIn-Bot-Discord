const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

const GLOSSARY_TEXT =
  `📖 **TỪ ĐIỂN NHANH CHỈ SỐ VĨ MÔ & OSINT**\n\n` +
  `• **VIX (Chỉ số Sợ hãi):** Đo biến động kỳ vọng S&P 500. \`<15\` êm ả, \`15–25\` thận trọng, \`>25\` hoảng loạn (USD/Vàng thường tăng, Crypto/CK dễ giảm).\n` +
  `• **NFP (Bảng lương phi nông nghiệp Mỹ):** Việc làm mới tháng trước. Cao hơn dự báo nhiều → Fed khó hạ lãi suất → USD tăng, Vàng/Crypto chịu áp lực.\n` +
  `• **CPI (Lạm phát Mỹ YoY):** \`>=3.0%\` là nóng (giữ lãi suất cao); \`<3.0%\` và giảm là hạ nhiệt (tích cực cho tài sản rủi ro).\n` +
  `• **E-4B Nightwatch:** 4 máy bay chỉ huy hạt nhân ("Doomsday Plane") của Mỹ. \`>=2\` chiếc bay hoặc callsign bất thường là tín hiệu cảnh giác quân sự.\n` +
  `• **Kp-index (Bão từ NOAA):** Thang \`0–9\`. \`>=5\` là bão từ, có thể nhiễu GPS, vệ tinh và lưới điện.\n` +
  `• **USGS >=6.0M:** Động đất mạnh toàn cầu trong 24h có nguy cơ ảnh hưởng chuỗi cung ứng hoặc cáp quang biển.\n` +
  `• **Doomsday Clock:** Đồng hồ Tận thế của BAS (mức 2026: **85 giây** trước nửa đêm).`;

function scoreIndicators(data) {
  let score = 0;
  const signals = [];

  if (typeof data.vix?.price === 'number') {
    const v = data.vix.price;
    if (v > 25) {
      score += 2;
      signals.push({ name: 'VIX', status: '🔴', pts: 2, note: `${v.toFixed(2)} (>25: Hoảng loạn — USD/Vàng ↑, Crypto/CK ↓)` });
    } else if (v >= 15) {
      score += 1;
      signals.push({ name: 'VIX', status: '🟡', pts: 1, note: `${v.toFixed(2)} (15–25: Thận trọng)` });
    } else {
      signals.push({ name: 'VIX', status: '🟢', pts: 0, note: `${v.toFixed(2)} (<15: Ổn định)` });
    }
  }

  if (typeof data.fred?.cpiYoY === 'number') {
    const cpi = data.fred.cpiYoY;
    if (cpi >= 3.0) {
      score += 1;
      signals.push({ name: 'CPI', status: '🔴', pts: 1, note: `${cpi.toFixed(2)}% (>=3%: Lạm phát dai dẳng, Fed khó hạ lãi suất)` });
    } else {
      signals.push({ name: 'CPI', status: '🟢', pts: 0, note: `${cpi.toFixed(2)}% (<3%: Hạ nhiệt)` });
    }
  }

  if (typeof data.fred?.nfpChangeK === 'number') {
    const nfp = data.fred.nfpChangeK;
    if (nfp > 200) {
      score += 1;
      signals.push({ name: 'NFP', status: '🔴', pts: 1, note: `+${nfp}K (Nóng — USD ↑, Vàng/Crypto chịu áp lực)` });
    } else {
      signals.push({ name: 'NFP', status: '🟢', pts: 0, note: `${nfp >= 0 ? '+' : ''}${nfp}K (Ổn định/Mát)` });
    }
  }

  if (typeof data.e4b?.count === 'number') {
    const c = data.e4b.count;
    if (c >= 2) {
      score += 2;
      signals.push({ name: 'E-4B', status: '🔴', pts: 2, note: `${c}/4 chiếc đang bay (Cảnh giác cao)` });
    } else if (c === 1) {
      score += 1;
      signals.push({ name: 'E-4B', status: '🟡', pts: 1, note: `1/4 chiếc đang bay (Theo dõi)` });
    } else {
      signals.push({ name: 'E-4B', status: '🟢', pts: 0, note: `0/4 chiếc trên không` });
    }
  }

  if (typeof data.usgs?.count24h === 'number') {
    if (data.usgs.count24h >= 1) {
      score += 1;
      signals.push({ name: 'USGS', status: '🔴', pts: 1, note: `${data.usgs.count24h} trận >=6.0M trong 24h` });
    } else {
      signals.push({ name: 'USGS', status: '🟢', pts: 0, note: `Không có động đất >=6.0M trong 24h` });
    }
  }

  if (typeof data.kp?.value === 'number') {
    const kp = data.kp.value;
    if (kp >= 5) {
      score += 1;
      signals.push({ name: 'Bão từ', status: '🔴', pts: 1, note: `Kp ${kp} (>=5: Bão từ — rủi ro GPS/vệ tinh)` });
    } else if (kp >= 4) {
      score += 1;
      signals.push({ name: 'Bão từ', status: '🟡', pts: 1, note: `Kp ${kp} (4.0–4.9: Nhiễu nhẹ)` });
    } else {
      signals.push({ name: 'Bão từ', status: '🟢', pts: 0, note: `Kp ${kp} (<4: Yên tĩnh)` });
    }
  }

  if (typeof data.outages?.count === 'number') {
    if (data.outages.count >= 1) {
      score += 1;
      signals.push({ name: 'Radar', status: '🔴', pts: 1, note: `${data.outages.count} sự cố mạng lớn` });
    } else {
      signals.push({ name: 'Radar', status: '🟢', pts: 0, note: `Hạ tầng mạng ổn định` });
    }
  }

  let level = '🟢 BÌNH THƯỜNG';
  let impact = 'Rủi ro hệ thống thấp — thị trường vận động theo cung cầu bình thường.';
  if (score >= 6) {
    level = '🔴 BÁO ĐỘNG ĐỎ';
    impact = 'Nhiều tín hiệu căng thẳng đồng thời — ưu tiên phòng thủ (USD, Vàng), thận trọng tài sản rủi ro.';
  } else if (score >= 3) {
    level = '🟡 CẢNH GIÁC';
    impact = 'Biến động gia tăng — theo dõi sát tỷ giá USD/VND, Vàng và Crypto.';
  }

  return { score, level, impact, signals };
}

function getActionButtons() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('intel_glossary')
        .setLabel('📖 Từ điển nhanh')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('intel_ai_summary')
        .setLabel('🤖 AI Tóm tắt tác động')
        .setStyle(ButtonStyle.Primary),
    ),
  ];
}

function formatMacroMessage(data, assessment) {
  const lines = ['🌐 **KINH TẾ VĨ MÔ (#macro-economy)**', '---'];

  if (data.vix) {
    const diff = data.vix.price - data.vix.prevClose;
    const pct = data.vix.prevClose ? (diff / data.vix.prevClose) * 100 : 0;
    const sign = diff >= 0 ? '+' : '';
    const icon = data.vix.price > 25 ? '🔴' : data.vix.price >= 15 ? '🟡' : '🟢';
    const state = data.vix.price > 25
      ? 'Hoảng loạn (>25) → USD/Vàng ↑, Crypto/CK ↓'
      : data.vix.price >= 15
        ? 'Thận trọng (15–25) → Dòng tiền phòng thủ nhẹ'
        : 'Êm ả (<15) → Ưu tiên tài sản rủi ro';
    lines.push(`${icon} **VIX (Chỉ số Sợ hãi):** \`${data.vix.price.toFixed(2)}\` (${sign}${diff.toFixed(2)} / ${sign}${pct.toFixed(2)}%)`);
    lines.push(`└ *Trạng thái:* ${state}`);
  } else {
    lines.push('⚪ **VIX (Chỉ số Sợ hãi):** *Chưa có dữ liệu*');
  }

  if (data.fred) {
    const cpiIcon = data.fred.cpiYoY >= 3.0 ? '🔴' : '🟢';
    const nfpIcon = data.fred.nfpChangeK > 200 ? '🔴' : '🟢';
    lines.push(`${nfpIcon} **NFP (Việc làm Mỹ):** \`${data.fred.nfpTotalK.toLocaleString()}K\` (${data.fred.nfpChangeK >= 0 ? '+' : ''}${data.fred.nfpChangeK}K/tháng)`);
    lines.push(`${cpiIcon} **CPI (Lạm phát YoY):** \`${data.fred.cpiYoY.toFixed(2)}%\` *(ngưỡng nóng >=3.0%)* | **Thất nghiệp:** \`${data.fred.unrate}%\``);
  } else {
    lines.push('💼 **NFP / CPI / Thất nghiệp (FRED):** *Chưa cấu hình `FRED_API_KEY`*');
    lines.push('└ *Ngưỡng:* NFP nóng (>+200K) hoặc CPI >=3.0% → Fed giữ lãi suất cao, USD ↑');
  }

  lines.push('');
  lines.push(`🎯 **Điểm rủi ro tổng hợp:** **${assessment.level}** (\`${assessment.score}\` điểm)`);
  lines.push(`💡 *Tác động thị trường:* ${assessment.impact}`);
  return lines.join('\n');
}

function formatIntelMessage(data, assessment) {
  const lines = ['🛰️ **GIÁM SÁT NHÂN LOẠI (#global-intel)**', '---'];

  lines.push('**👥 Nhân Khẩu & Lương Thực**');
  if (data.population) {
    const perDay = Math.round(Number(data.population.perSec) * 86400).toLocaleString('en-US');
    lines.push(`• **Dân số thế giới:** \`${data.population.count.toLocaleString('en-US')}\` *(+${data.population.perSec}/giây · ~+${perDay}/ngày)*`);
  }
  const h = data.baselines.hunger;
  lines.push(`• **An ninh lương thực (FAO/GHI 2026):** \`${h.hungry}\` thiếu đói (\`${h.pct}\`) | \`${h.insecure}\` mất an ninh lương thực | GHI \`${h.ghi}\``);
  lines.push(`└ *Điểm nóng:* ${h.hotspots}`);

  lines.push('');
  lines.push('**☢️ An Ninh Chiến Lược & AI**');
  if (data.e4b) {
    const eIcon = data.e4b.count >= 2 ? '🔴' : data.e4b.count === 1 ? '🟡' : '🟢';
    const eNote = data.e4b.count >= 2
      ? 'Cảnh giác quân sự cao'
      : data.e4b.count === 1
        ? '1 chiếc đang hoạt động'
        : 'Bình thường (ngưỡng cảnh báo >=2 chiếc)';
    lines.push(`${eIcon} **E-4B Nightwatch:** \`${data.e4b.count}/4\` đang bay${data.e4b.callsigns.length ? ` (${data.e4b.callsigns.join(', ')})` : ''} — *${eNote}*`);
  } else {
    lines.push('⚪ **E-4B Nightwatch:** *Không lấy được dữ liệu*');
  }
  lines.push(`☢️ **Doomsday Clock:** \`${data.baselines.doomsdayClock}\``);
  lines.push(`🤖 **AI / AGI Watch:** ${data.baselines.aiWatch}`);

  lines.push('');
  lines.push('**🌍 Địa Chất, Không Gian & Hạ Tầng**');
  if (data.usgs) {
    const uIcon = data.usgs.count24h >= 1 ? '🔴' : '🟢';
    let detail = 'Không có trận >=6.0M gần đây';
    if (data.usgs.latest) {
      const l = data.usgs.latest;
      const meta = [
        l.depthKm !== null ? `sâu ${l.depthKm} km` : null,
        l.timeText || null,
        l.tsunami ? '⚠️ Có cảnh báo sóng thần' : null,
      ].filter(Boolean).join(' · ');
      detail = `Mới nhất \`M${l.mag}\` tại *${l.place}*${meta ? ` (${meta})` : ''}`;
    }
    lines.push(`${uIcon} **Động đất USGS (>=6.0M):** \`${data.usgs.count24h}\` trận/24h · \`${data.usgs.count7d}\` trận/7 ngày`);
    lines.push(`└ ${detail}`);
  }
  if (data.kp) {
    const kIcon = data.kp.value >= 5 ? '🔴' : data.kp.value >= 4 ? '🟡' : '🟢';
    const kState = data.kp.value >= 5
      ? 'Bão từ (>=5) — rủi ro GPS, vệ tinh, lưới điện'
      : data.kp.value >= 4
        ? 'Nhiễu từ nhẹ (4.0–4.9)'
        : 'Yên tĩnh (<4) — tín hiệu vệ tinh/GPS ổn định';
    lines.push(`${kIcon} **Bão từ NOAA:** \`Kp ${data.kp.value}\` — *${kState}*`);
  }
  if (data.iss) {
    lines.push(`🛸 **Trạm ISS:** \`${data.iss.lat.toFixed(2)}°, ${data.iss.lon.toFixed(2)}°\` | Cao \`${Math.round(data.iss.alt)} km\` | \`${Math.round(data.iss.vel).toLocaleString()} km/h\` · ${data.iss.visibility}`);
  }
  if (data.outages) {
    lines.push(`${data.outages.count > 0 ? '🔴' : '🟢'} **Cloudflare Radar (Outages):** \`${data.outages.count}\` sự cố mạng lớn`);
  }

  lines.push('');
  lines.push(`🎯 **Cảnh báo hệ thống:** **${assessment.level}** (\`${assessment.score}\` điểm)`);
  lines.push(`💡 *Tác động:* ${assessment.impact}`);
  if (assessment.signals.length > 0) {
    lines.push(`📋 *Chi tiết chấm điểm:* ${assessment.signals.map(s => `${s.status} ${s.name} (+${s.pts})`).join(' · ')}`);
  }

  return lines.join('\n');
}

module.exports = {
  GLOSSARY_TEXT,
  scoreIndicators,
  getActionButtons,
  formatMacroMessage,
  formatIntelMessage,
};
