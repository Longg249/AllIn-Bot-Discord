const { getFinanceSnapshot, saveFinanceSnapshot } = require('./database');

let currentLang = (process.env.BOT_LANG || 'vi').toLowerCase() === 'en' ? 'en' : 'vi';

async function initLang() {
  try {
    const saved = await getFinanceSnapshot('bot:lang');
    if (saved?.lang === 'en' || saved?.lang === 'vi') {
      currentLang = saved.lang;
    }
  } catch (_) {}
  return currentLang;
}

function getLang() {
  return currentLang;
}

async function setLang(lang) {
  const next = String(lang || '').toLowerCase() === 'en' ? 'en' : 'vi';
  currentLang = next;
  await saveFinanceSnapshot('bot:lang', { lang: next }).catch(() => {});
  return next;
}

function t(vi, en, langOverride = null) {
  const lang = langOverride || currentLang;
  return lang === 'en' ? en : vi;
}

module.exports = {
  initLang,
  getLang,
  setLang,
  t,
};
