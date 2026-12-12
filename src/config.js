const CHANNELS = {
  NOITU: ['1512801317586866186', '1512855412100300900'],
  OU_DEDICATED: ['1513076471797776435', '1513076573954117632', '1513076691839488030'],
  BANK: '1513092507804635136',
  FINANCE_CMD: '1513082616444616754',
  FINANCE_PUSH: '1513083153374249021',
  NEWS: '1513064877231702016',
  ANNOUNCE: '1513126892587192370',
};

const GUILD_ID = '1512793735193231361';
const REGION = 'vi-VN';
const TIMEZONE = process.env.BOT_TIMEZONE || 'Asia/Ho_Chi_Minh';
const TURN_TIME_MS = 15000;

function formatDateTime(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleString(REGION, { timeZone: TIMEZONE });
}

function formatDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return d.toLocaleDateString(REGION, { timeZone: TIMEZONE });
}

module.exports = {
  CHANNELS,
  GUILD_ID,
  REGION,
  TIMEZONE,
  TURN_TIME_MS,
  SCAVENGE_CATEGORY: CHANNELS.OU_DEDICATED[0],
  formatDateTime,
  formatDate,
};
