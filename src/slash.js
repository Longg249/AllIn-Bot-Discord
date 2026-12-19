const { subscribeNews, unsubscribeNews } = require('./database');
const dataStore = require('./data-store');
const ai = require('./ai');
const lookup = require('./lookup');
const reminders = require('./reminders');
const { CHANNELS, formatDateTime } = require('./config');
const { fetchNews, buildNewsPayload } = require('../webhook-pusher');
const { collectMacroAndIntel } = require('./intel-sources');
const { getGlossaryText, getActionButtons, buildAiSummaryPrompt, scoreIndicators, buildMacroEmbed, buildIntelEmbeds } = require('./intel-interpreter');
const { getLang, getUserLang, setUserLang } = require('./i18n');

function truncate(text, maxLen = 1950) {
  return text.length > maxLen ? text.slice(0, maxLen) + '...' : text;
}

async function requireChannel(interaction, channelId, msg) {
  if (interaction.channelId !== channelId) {
    await interaction.reply({ content: msg, ephemeral: true });
    return false;
  }
  return true;
}

const FINANCE_CONFIG = {
  crypto:  { getter: 'getCrypto', label: 'crypto' },
  xang:    { getter: 'getFuel', label: 'giá xăng' },
  tygia:   { getter: 'getExchange', label: 'tỷ giá' },
  gold:    { getter: 'getGold', label: 'giá vàng' },
  vnindex: { getter: 'getStock', label: 'VN-Index' },
};

async function handleFinanceData(interaction, commandName) {
  const cfg = FINANCE_CONFIG[commandName];
  const { content, updatedAt, change } = dataStore[cfg.getter]();
  if (!content) {
    await interaction.editReply(`⏳ Chưa có dữ liệu ${cfg.label}. Hãy đợi webhook cập nhật.`);
    return;
  }
  await interaction.editReply(truncate(`${content}${change}\n⏰ *Cập nhật: ${formatDateTime(updatedAt)}*`));
}

const slashHandler = async (interaction) => {
  const { commandName } = interaction;

  try {
    switch (commandName) {
      case 'help':
        await handleHelp(interaction);
        break;

      case 'macro':
      case 'intel':
        await handleMacroOrIntel(interaction, commandName);
        break;

      case 'news':
        await handleNews(interaction);
        break;

      case 'crypto':
      case 'xang':
      case 'tygia':
      case 'gold':
      case 'vnindex':
        if (!(await requireChannel(interaction, CHANNELS.FINANCE_CMD, '❌ Lệnh này chỉ sử dụng được trong kênh Tài chính.'))) return;
        await interaction.deferReply();
        await handleFinanceData(interaction, commandName);
        break;

      case 'webhook-status':
        await handleWebhookStatus(interaction);
        break;

      case 'lang': {
        const chosen = interaction.options.getString('language');
        const next = await setUserLang(interaction.user.id, chosen);
        await interaction.reply({
          content: next === 'en'
            ? '🌐 Your personal language is now **English (`en`)** (applies to your AI summaries, glossary, `/intel`, `/macro`, `/ask`).'
            : '🌐 Ngôn ngữ riêng của bạn đã chuyển sang **Tiếng Việt (`vi`)** (áp dụng cho tóm tắt AI, từ điển, `/intel`, `/macro`, `/ask`).',
          ephemeral: true,
        });
        break;
      }

      case 'ask':
        await handleAsk(interaction);
        break;

      case 'saeed':
        await handleSaeed(interaction);
        break;

      case 'remind':
        await handleRemind(interaction);
        break;

      case 'wiki':
        await handleWiki(interaction);
        break;

      case 'define':
        await handleDefine(interaction);
        break;

      case 'search':
        await handleSearch(interaction);
        break;
    }
  } catch (err) {
    console.error(`Slash command ${commandName} error:`, err.message);
    if (interaction.replied || interaction.deferred) {
      try { await interaction.editReply('❌ Đã xảy ra lỗi khi xử lý lệnh.'); } catch (_) {}
    } else {
      try { await interaction.reply({ content: '❌ Đã xảy ra lỗi khi xử lý lệnh.', ephemeral: true }); } catch (_) {}
    }
  }
};

async function handleHelp(interaction) {
  const helpMsg =
    `🛰️ **HUMANITY-WATCH — DANH SÁCH LỆNH**\n\n` +
    `🌐 **Vĩ Mô & Giám Sát Toàn Cầu:**\n` +
    `- \`/macro\`: Xem chỉ số kinh tế vĩ mô (VIX, NFP, CPI) & điểm rủi ro.\n` +
    `- \`/intel\`: Xem giám sát nhân loại (E-4B, động đất, bão từ, dân số, ISS).\n\n` +
    `📊 **Tin Tức & Thị Trường:**\n` +
    `- \`/news [now/on/off]\`: Xem tin mới nhất hoặc bật/tắt nhận tin hàng giờ.\n` +
    `- \`/crypto\`: Xem giá tiền điện tử.\n` +
    `- \`/gold\`: Xem giá vàng các loại.\n` +
    `- \`/xang\`: Xem giá xăng dầu Petrolimex.\n` +
    `- \`/tygia\`: Xem tỷ giá ngoại tệ.\n` +
    `- \`/vnindex\`: Xem VN-Index & các mã biến động trong ngày.\n` +
    `- \`/webhook-status\`: Xem trạng thái các nguồn dữ liệu.\n\n` +
    `🤖 **Trợ Lý AI & Tiện Ích:**\n` +
    `- \`/ask <câu hỏi>\`: Hỏi trợ lý AI bất kỳ điều gì.\n` +
    `- \`/saeed <nội dung>\`: Trò chuyện với Saeed Ziaten.\n` +
    `- \`/remind <time> <message>\`: Đặt nhắc nhở (VD: \`30m\`, \`1h\`, \`14:30\`).\n` +
    `- \`/wiki <từ khóa>\`, \`/define <từ>\`, \`/search <từ khóa>\`: Tra cứu nhanh.`;
  await interaction.reply(helpMsg);
}

async function handleMacroOrIntel(interaction, type) {
  await interaction.deferReply();
  const isMacro = type === 'macro';
  let cached = isMacro ? dataStore.getMacro() : dataStore.getIntel();
  const isStale = !cached.updatedAt || (Date.now() - cached.updatedAt.getTime() > 15 * 60 * 1000);

  if (!cached.content && !cached.embeds?.length || isStale) {
    const res = await collectMacroAndIntel();
    dataStore.setMacro(res.macroText, res.raw, res.macroEmbeds);
    dataStore.setIntel(res.intelText, res.raw, res.intelEmbeds);
    cached = isMacro ? dataStore.getMacro() : dataStore.getIntel();
  }

  if (cached.raw) {
    const userLang = await getUserLang(interaction.user.id);
    const assess = scoreIndicators(cached.raw, userLang);
    const embeds = isMacro ? [buildMacroEmbed(cached.raw, assess, userLang)] : buildIntelEmbeds(cached.raw, assess, userLang);
    await interaction.editReply({ content: '', embeds, components: getActionButtons(isMacro ? 'macro' : 'summary', userLang) });
  } else if (cached.embeds?.length) {
    await interaction.editReply({ content: '', embeds: cached.embeds, components: getActionButtons() });
  } else {
    const body = truncate(`${cached.content}\n⏰ *Cập nhật: ${formatDateTime(cached.updatedAt)}*`, 1900);
    await interaction.editReply({ content: body, components: getActionButtons() });
  }
}

async function handleIntelButton(interaction) {
  if (interaction.customId === 'intel_glossary') {
    const userLang = await getUserLang(interaction.user.id);
    await interaction.reply({ content: getGlossaryText(userLang), ephemeral: true });
    return;
  }

  if (interaction.customId === 'intel_lang_toggle') {
    const cur = await getUserLang(interaction.user.id);
    const next = await setUserLang(interaction.user.id, cur === 'en' ? 'vi' : 'en');
    await interaction.reply({
      content: next === 'en'
        ? '🌐 Your personal language is now **English (`en`)**. Press **🤖 AI Impact Summary** / **📖 Quick Glossary** or run `/intel` to view in English.'
        : '🌐 Ngôn ngữ riêng của bạn đã chuyển sang **Tiếng Việt (`vi`)**. Bấm **🤖 AI Tóm tắt tác động** / **📖 Từ điển nhanh** hoặc gõ `/intel` để xem bằng Tiếng Việt.',
      ephemeral: true,
    });
    return;
  }

  if (interaction.customId.startsWith('intel_ai_summary')) {
    await interaction.deferReply({ ephemeral: true });
    const lang = await getUserLang(interaction.user.id);
    const scope = interaction.customId.split(':')[1] || 'summary';
    const snap = dataStore.getSnapshotSummary();
    if (!process.env.GEMINI_API_KEY) {
      await interaction.editReply(lang === 'en' ? '🤖 `GEMINI_API_KEY` is not configured.' : '🤖 Chưa cấu hình `GEMINI_API_KEY` để tạo tóm tắt AI.');
      return;
    }
    const prompt = buildAiSummaryPrompt(scope, snap, lang);
    const sysInst = lang === 'en'
      ? 'You are a macroeconomics & OSINT analyst for HUMANITY-WATCH. Reply concisely and objectively in English.'
      : 'Bạn là chuyên gia phân tích tài chính vĩ mô & OSINT của HUMANITY-WATCH. Trả lời tiếng Việt súc tích, khách quan, dễ hiểu.';
    const response = await ai.askAI(interaction.user.id, prompt, { systemInstruction: sysInst });
    await interaction.editReply(truncate(response, 1900));
  }
}

async function handleNews(interaction) {
  const status = interaction.options.getString('status') || 'now';
  if (status === 'on') {
    await subscribeNews(interaction.channelId);
    await interaction.reply('🔔 Đã đăng ký nhận tin tức hàng giờ tại kênh này!');
    return;
  }
  if (status === 'off') {
    await unsubscribeNews(interaction.channelId);
    await interaction.reply('🔕 Đã hủy đăng ký nhận tin tức tại kênh này.');
    return;
  }

  await interaction.deferReply();
  let { items, updatedAt } = dataStore.getNews();
  const hasRealItems = Array.isArray(items) && items.length > 0 && items[0].link && items[0].link !== '#';
  const isStale = !updatedAt || (Date.now() - updatedAt.getTime() > 30 * 60 * 1000);

  if (!hasRealItems || isStale) {
    const fresh = await fetchNews({ dedupe: false });
    if (fresh.length > 0) {
      dataStore.setNews(fresh);
      items = fresh;
      updatedAt = dataStore.getNews().updatedAt;
    }
  }

  if (!items || items.length === 0 || !items[0].link || items[0].link === '#') {
    await interaction.editReply('⏳ Hiện không lấy được tin tức từ các nguồn RSS. Vui lòng thử lại sau.');
    return;
  }

  const payload = buildNewsPayload(items, { updatedAt });
  await interaction.editReply(payload);
}

async function handleWebhookStatus(interaction) {
  const sources = [
    { label: '📰 Tin tức', getter: 'getNews' },
    { label: '🪙 Crypto', getter: 'getCrypto' },
    { label: '⛽ Xăng dầu', getter: 'getFuel' },
    { label: '💸 Tỷ giá', getter: 'getExchange' },
    { label: '🥇 Giá vàng', getter: 'getGold' },
    { label: '📊 VN-Index', getter: 'getStock' },
    { label: '🌐 Vĩ mô', getter: 'getMacro' },
    { label: '🛰️ Global Intel', getter: 'getIntel' },
  ];

  let msg = '🌐 **TRẠNG THÁI NGUỒN DỮ LIỆU**\n\n';
  for (const s of sources) {
    const data = dataStore[s.getter]();
    const statusIcon = data.updatedAt ? '✅' : '❌';
    const time = data.updatedAt
      ? `<t:${Math.floor(data.updatedAt.getTime() / 1000)}:R>`
      : 'Chưa từng cập nhật';
    msg += `${statusIcon} **${s.label}**: ${time}\n`;
  }
  msg += `\n🟢 **Server**: Uptime \`${Math.floor(process.uptime() / 60)}p\``;
  await interaction.reply(msg);
}

async function replyWithTruncation(interaction, text, maxLen = 1900) {
  await interaction.editReply(truncate(text, maxLen));
}

async function handleAsk(interaction) {
  await interaction.deferReply();
  const question = interaction.options.getString('question');
  const response = await ai.askAI(interaction.user.id, question, {
    systemInstruction: 'Bạn là trợ lý AI của HUMANITY-WATCH trên Discord. Trả lời tiếng Việt rõ ràng, chính xác và ngắn gọn.',
  });
  await replyWithTruncation(interaction, response);
}

async function handleSaeed(interaction) {
  await interaction.deferReply();
  const question = interaction.options.getString('noidung');
  const response = await ai.askAI(interaction.user.id, question);
  await replyWithTruncation(interaction, response);
}

async function handleRemind(interaction) {
  const time = interaction.options.getString('time');
  const message = interaction.options.getString('message');
  const result = await reminders.setReminder(interaction.user.id, interaction.channelId, time, message);
  if (result.error) {
    await interaction.reply({ content: result.error, ephemeral: true });
    return;
  }
  await interaction.reply(`⏰ Đã đặt nhắc nhở sau **${result.display}**: ${message}`);
}

async function handleWiki(interaction) {
  await interaction.deferReply();
  const query = interaction.options.getString('query');
  const result = await lookup.wiki(query);
  await replyWithTruncation(interaction, result);
}

async function handleDefine(interaction) {
  await interaction.deferReply();
  const word = interaction.options.getString('word');
  const result = await lookup.define(word);
  await replyWithTruncation(interaction, result);
}

async function handleSearch(interaction) {
  await interaction.deferReply();
  const query = interaction.options.getString('query');
  const result = await lookup.search(query);
  await replyWithTruncation(interaction, result);
}

module.exports = {
  slashHandler,
  handleIntelButton,
};
