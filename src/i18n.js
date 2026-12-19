const { getFinanceSnapshot, saveFinanceSnapshot } = require('./database');

let currentLang = (process.env.BOT_LANG || 'vi').toLowerCase() === 'en' ? 'en' : 'vi';
const userLangCache = new Map();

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

async function getUserLang(userId) {
  if (!userId) return currentLang;
  const id = String(userId);
  if (userLangCache.has(id)) return userLangCache.get(id);
  try {
    const saved = await getFinanceSnapshot(`user_lang:${id}`);
    if (saved?.lang === 'en' || saved?.lang === 'vi') {
      userLangCache.set(id, saved.lang);
      return saved.lang;
    }
  } catch (_) {}
  return currentLang;
}

async function setUserLang(userId, lang) {
  const next = String(lang || '').toLowerCase() === 'en' ? 'en' : 'vi';
  if (!userId) return setLang(next);
  const id = String(userId);
  userLangCache.set(id, next);
  await saveFinanceSnapshot(`user_lang:${id}`, { lang: next }).catch(() => {});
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
  getUserLang,
  setUserLang,
  t,
};
