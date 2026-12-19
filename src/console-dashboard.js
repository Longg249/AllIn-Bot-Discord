const { formatDateTime } = require('./config');

const WIDTH = 74;

function padLine(text = '') {
  const clean = String(text);
  const pad = Math.max(0, WIDTH - 2 - clean.length);
  return `║ ${clean}${' '.repeat(pad)} ║`;
}

function topBorder() {
  return `╔${'═'.repeat(WIDTH)}╗`;
}

function midBorder() {
  return `╠${'═'.repeat(WIDTH)}╣`;
}

function botBorder() {
  return `╚${'═'.repeat(WIDTH)}╝`;
}

function flag(envName) {
  return process.env[envName] ? 'ON' : 'OFF';
}

function printStartupDashboard({ tag, publicIp, commandCount, port, intervalMin }) {
  const lines = [
    topBorder(),
    padLine(`HUMANITY-WATCH • SYSTEM STARTUP     │ ${formatDateTime()} (GMT+7)`),
    midBorder(),
    padLine(`Bot      : ${tag} | Slash: ${commandCount} | Port: ${port}`),
    padLine(`Public IP: ${publicIp} | Chu ky push: ${intervalMin} phut`),
    padLine(`API Keys : Gemini[${flag('GEMINI_API_KEY')}] FRED[${flag('FRED_API_KEY')}] Radar[${flag('CLOUDFLARE_RADAR_TOKEN')}] FIRMS[${flag('FIRMS_MAP_KEY')}] OpenSky[${flag('OPENSKY_CLIENT_ID')}]`),
    botBorder(),
  ];
  console.log('\n' + lines.join('\n'));
}

function printCycleDashboard({ raw, assessment, newsCount, alertsCount, okCount, failCount, durationMs, nextRunAt }) {
  const r = raw || {};
  const vix = r.vix?.price !== undefined ? r.vix.price.toFixed(2) : 'N/A';
  const cpi = r.fred?.cpiYoY !== undefined ? `${r.fred.cpiYoY.toFixed(2)}%` : 'N/A';
  const nfp = r.fred?.nfpChangeK !== undefined ? `${r.fred.nfpChangeK >= 0 ? '+' : ''}${r.fred.nfpChangeK}K` : 'N/A';
  const e4b = r.e4b ? `${r.e4b.count}/4` : 'N/A';
  const defcon = r.defcon ? `D${r.defcon.level}` : 'N/A';
  const e6b = r.milAir ? r.milAir.e6b : 'N/A';
  const cb = r.milAir ? r.milAir.cobraBall : 'N/A';
  const mil = r.milAir ? r.milAir.total : 'N/A';
  const csg = r.csg ? r.csg.count : 'N/A';
  const sqk = r.opensky ? (r.opensky.squawkAlerts?.length || 0) : 'N/A';
  const gps = r.gpsjam ? r.gpsjam.count : 'N/A';
  const kev = r.cisaKev ? r.cisaKev.recent7d : 'N/A';
  const usgs = r.usgs ? `${r.usgs.count24h}/24h` : 'N/A';
  const kp = r.kp ? r.kp.value : 'N/A';
  const gdacs = r.gdacs ? `${r.gdacs.redCount}R/${r.gdacs.orangeCount}O` : 'N/A';
  const radar = r.outages ? `${r.outages.count}G/${r.outages.vnCount7d ?? 0}VN` : 'N/A';
  const firms = r.firms ? r.firms.count24h : 'N/A';
  const riskTxt = assessment ? `${assessment.level} (${assessment.score}d)` : 'N/A';
  const sec = (durationMs / 1000).toFixed(1);
  const nextTxt = nextRunAt ? formatDateTime(nextRunAt) : 'Manual (--once)';

  const lines = [
    topBorder(),
    padLine(`HUMANITY-WATCH • LIVE DASHBOARD     │ ${formatDateTime()} (${sec}s)`),
    midBorder(),
    padLine(`RUI RO   : ${riskTxt}`),
    padLine(`PUSH     : OK ${okCount} | Loi ${failCount} | Tin tuc: ${newsCount} bai | Alerts: ${alertsCount}`),
    padLine(`VI MO    : VIX ${vix} | CPI ${cpi} | NFP ${nfp}`),
    padLine(`QUAN SU  : DEFCON ${defcon} | E-4B ${e4b} | E-6B ${e6b} | CobraBall ${cb} | CSG ${csg}`),
    padLine(`AN NINH  : KEV(7d) ${kev} | Squawk ${sqk} | GPSJam ${gps} | Radar ${radar}`),
    padLine(`DIA CHAT : USGS ${usgs} | Kp ${kp} | GDACS ${gdacs} | FIRMS ${firms}`),
    padLine(`KE TIEP  : ${nextTxt}`),
    botBorder(),
  ];
  console.log('\n' + lines.join('\n') + '\n');
}

module.exports = {
  printStartupDashboard,
  printCycleDashboard,
};
