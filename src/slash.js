const { startGame, stopGame, getUserProfile, getTopPlayers, deposit, withdraw, takeLoan, payback, claimReward, subscribeNews, unsubscribeNews, addPoints, CURRENCY_NAME, CURRENCY_ICON, initStorage, getStorage, getStorageItems, getSoldItemsCount, sellItem, sellAllItems, upgradeStorage, applyUpgradeStorage } = require('./database');
const overUnderGame = require('./games/overUnder');
const dataStore = require('./data-store');
const scavengeGame = require('./scavenge');
const fishingGame = require('./games/fishing');
const ai = require('./ai');
const lookup = require('./lookup');
const reminders = require('./reminders');
const { CHANNELS, formatDateTime } = require('./config');
const { fetchNews, buildNewsPayload } = require('../webhook-pusher');

const slotGame = require('./games/slot');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');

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

async function requireChannelInList(interaction, channels, msg) {
  if (!channels.includes(interaction.channelId)) {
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

const STORAGE_TIER_EMOJI = {
  trash: '🗑️',
  common: '⬜',
  uncommon: '🟢',
  rare: '🔵',
  epic: '🟣',
  legendary: '🟡',
  mythic: '🔴',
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

const slashHandler = async (interaction, { clearTimer }) => {
  const { commandName, options } = interaction;

  try {
    switch (commandName) {
      case 'terminal':
        await interaction.reply({ content: '💻 Terminal UI chưa được tải. Vui lòng kiểm tra lại.', ephemeral: true });
        break;

      case 'help':
        await handleHelp(interaction);
        break;

      case 'noitu':
        await handleStart(interaction, 'noitu', { clearTimer });
        break;

      case 'tiuxai':
      case 'taixiu':
        await handleStart(interaction, 'over-under', { clearTimer });
        break;

      case 'slot':
        await handleSlot(interaction);
        break;

      case 'start': {
        const gameType = options.getString('game') || options.getString('name'); // compatible with old and /game
        await handleStart(interaction, gameType, { clearTimer });
        break;
      }

      case 'stop':
        await handleStop(interaction, { clearTimer });
        break;

      case 'leaderboard':
        await handleLeaderboard(interaction);
        break;

      case 'reward':
        await handleReward(interaction);
        break;

      case 'profile':
        await handleProfile(interaction);
        break;

      case 'bal':
        await handleBalance(interaction);
        break;

      case 'deposit':
        await handleDeposit(interaction);
        break;

      case 'withdraw':
        await handleWithdraw(interaction);
        break;

      case 'loan':
        await handleLoan(interaction);
        break;

      case 'payback':
        await handlePayback(interaction);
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

      case 'over':
        if (!(await requireChannelInList(interaction, CHANNELS.OU_DEDICATED, '❌ Lệnh Tìu Xải chỉ sử dụng được trong kênh chuyên dụng.'))) return;
        await overUnderGame.handleSlashBet(interaction, '!over');
        break;

      case 'under':
        if (!(await requireChannelInList(interaction, CHANNELS.OU_DEDICATED, '❌ Lệnh Tìu Xải chỉ sử dụng được trong kênh chuyên dụng.'))) return;
        await overUnderGame.handleSlashBet(interaction, '!under');
        break;

      case 'scavenge':
        await handleScavenge(interaction);
        break;

      case 'storage':
        await handleStorage(interaction);
        break;

      case 'webhook-status':
        await handleWebhookStatus(interaction);
        break;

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

      case 'fishing':
        await handleFishing(interaction);
        break;
    }
  } catch (err) {
    console.error(`Slash command ${commandName} error:`, err.message);
    if (interaction.replied || interaction.deferred) {
      try { await interaction.editReply('❌ Đã xảy ra lỗi khi xử lý lệnh.'); } catch (_) {}
    } else {
      try { await interaction.reply('❌ Đã xảy ra lỗi khi xử lý lệnh.'); } catch (_) {}
    }
  }
};

async function handleHelp(interaction) {
  const helpMsg =
    `📖 **DANH SÁCH LỆNH CỦA BOT**\n\n` +
    `🎮 **Trò Chơi:**\n` +
    `- \`/noitu\`: Bắt đầu chơi Nối Từ.\n` +
    `- \`/tiuxai\`: Bắt đầu chơi Tìu Xải.\n` +
    `- \`/slot <cược>\`: Quay máy Slot Machine.\n` +
    `- \`/stop\`: Dừng trò chơi hiện tại.\n\n` +
    `💰 **Kinh Tế & Cá Nhân:**\n` +
    `- \`/reward\`: Nhận quà điểm miễn phí mỗi 4 giờ.\n` +
    `- \`/profile\`: Xem số dư và hồ sơ cá nhân.\n` +
    `- \`/leaderboard\`: Xem bảng xếp hạng đại gia.\n` +
    `- \`/deposit <số tiền>\`: Gửi tiền vào ngân hàng.\n` +
    `- \`/withdraw <số tiền>\`: Rút tiền từ ngân hàng.\n` +
    `- \`/loan <số tiền>\`: Vay tiền (tối đa 5000).\n` +
    `- \`/payback <số tiền/all>\`: Trả nợ.\n\n` +
    `🤖 **Trợ Lý Ảo & Tiện Ích:**\n` +
    `- \`/ask <câu hỏi>\`: Hỏi trợ lý AI bất kỳ điều gì.\n` +
    `- \`/saeed <nội dung>\`: Trò chuyện với Saeed Ziaten (Fiery Owl).\n` +
    `- \`/remind <time> <message>\`: Đặt nhắc nhở (VD: \`30m\`, \`1h\`, \`14:30\`).\n` +
    `- \`/wiki <từ khóa>\`: Tra cứu Wikipedia.\n` +
    `- \`/define <từ>\`: Tra từ điển tiếng Anh.\n` +
    `- \`/search <từ khóa>\`: Tìm kiếm thông tin trên web.\n\n` +
    `📊 **Tin Tức & Thị Trường:**\n` +
    `- \`/news [now/on/off]\`: Xem tin mới nhất hoặc bật/tắt nhận tin hàng giờ.\n` +
    `- \`/crypto\`: Xem giá tiền điện tử.\n` +
    `- \`/gold\`: Xem giá vàng các loại.\n` +
    `- \`/vnindex\`: Xem VN-Index & các mã biến động trong ngày.\n` +
    `- \`/xang\`: Xem giá xăng dầu Petrolimex.\n` +
    `- \`/tygia\`: Xem tỷ giá ngoại tệ.\n` +
    `- \`/webhook-status\`: Xem trạng thái webhook còn sống hay chết.\n\n` +
     `🎒 **Lụm Rác Delta Force:**\n` +
     `- \`/scavenge start map:<map>\`: Vào map lụm rác (5 phút, balo 20 ô).\n` +
     `- \`/scavenge loot\`: Lụm món đồ tiếp theo.\n` +
     `- \`/scavenge backpack\`: Xem balo.\n` +
     `- \`/scavenge end\`: Kết thúc, đồ vào kho.\n\n` +
     `🎣 **Câu Cá:**\n` +
     `- \`/fishing cast <spot>\`: Thả câu tại địa điểm.\n` +
     `- \`/fishing inventory\`: Xem giỏ cá.\n` +
     `- \`/fishing sell <item/all>\`: Bán cá.\n` +
     `- \`/fishing stats\`: Thông tin câu cá.\n` +
     `- \`/fishing shop\`: Cửa hàng dụng cụ.\n` +
     `- \`/fishing buyrod <tên>\`: Mua cần câu.\n` +
     `- \`/fishing buybait <tên>\`: Mua mồi câu.\n\n` +
     `💡 *Mẹo: Slash commands có gợi ý tự động, gõ \`/\` để bắt đầu!*`;
  await interaction.reply(helpMsg);
}

async function handleStart(interaction, gameType, { clearTimer }) {
  if (gameType === 'noitu') {
    if (!(await requireChannelInList(interaction, CHANNELS.NOITU, '❌ Trò chơi Nối Từ chỉ được phép chơi trong kênh chuyên dụng.'))) return;
    await startGame(interaction.channelId, 'noitu');
    clearTimer(interaction.channelId);
    await interaction.reply('🎮 Trò chơi Nối Từ đã bắt đầu! Hãy nhập từ đầu tiên.');
  } else if (gameType === 'over-under' || gameType === 'tiuxai' || gameType === 'taixiu') {
    if (!(await requireChannelInList(interaction, CHANNELS.OU_DEDICATED, '❌ Trò chơi Tìu Xải chỉ được phép chơi trong kênh chuyên dụng.'))) return;
    await startGame(interaction.channelId, 'over-under');
    clearTimer(interaction.channelId);
    const disclaimer =
      `🎲 **Bắt đầu chơi Tìu Xải giải trí, chúc bạn may mắn!**\n\n` +
      `⚠️ **TUYÊN BỐ MIỄN TRỪ TRÁCH NHIỆM (DISCLAIMER):**\n` +
      `1. Trò chơi chỉ mang tính chất **giải trí thuần túy** trên nền tảng Discord.\n` +
      `2. Điểm trong game (${CURRENCY_NAME}) là **điểm ảo**, không có giá trị quy đổi thành tiền thật, thẻ cào, hay bất kỳ hiện vật nào có giá trị.\n` +
      `3. Hệ thống **không cổ xúy, không tổ chức** bất kỳ hoạt động đổi thưởng thật nào.\n` +
      `4. Người chơi tự chịu trách nhiệm về hành vi. Hãy chơi game văn minh.\n\n` +
      `🎮 **Cách chơi:** Gõ \`/over <số điểm>\` hoặc \`/under <số điểm>\` để chọn.\n` +
      `🖲️ Hoặc bấm nút bên dưới để chọn nhanh.`;
    await interaction.reply({ content: disclaimer, components: overUnderGame.getBetButtons() });
  } else {
    await interaction.reply({ content: '❌ Trò chơi không hợp lệ.', ephemeral: true });
  }
}

async function handleStop(interaction, { clearTimer }) {
  await stopGame(interaction.channelId);
  clearTimer(interaction.channelId);
  await interaction.reply('🏳️ Trò chơi đã kết thúc.');
}

function getSlotResponse(username, userId, result, win, multiplier, title, color, bet, currentPoints) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(color)
    .setDescription(
      `👤 Người chơi: **${username}**\n` +
      `🎰 Kết quả: **[ ${result.join(' | ')} ]**\n\n` +
      (multiplier > 0 
        ? `🎉 Bạn trúng **x${multiplier}** và nhận được \`${win.toLocaleString()} ${CURRENCY_NAME}\`!` 
        : `😞 Bạn đã mất \`${bet.toLocaleString()} ${CURRENCY_NAME}\`.`) +
      `\n💰 Số dư hiện tại: \`${currentPoints.toLocaleString()} ${CURRENCY_NAME}\``
    )
    .setThumbnail(CURRENCY_ICON)
    .setTimestamp();

  const row = new ActionRowBuilder()
    .addComponents(
      new ButtonBuilder()
        .setCustomId(`slot_spin_${bet}`)
        .setLabel('Quay tiếp 🎰')
        .setStyle(ButtonStyle.Primary)
    );

  return { embeds: [embed], components: [row] };
}

async function executeSlotSpin(interaction, bet, isUpdate) {
  if (isNaN(bet) || bet < 100 || bet % 100 !== 0) {
    await interaction.reply({ content: `❌ Mức cược tối thiểu là 100 ${CURRENCY_NAME} và phải là bội số của 100.`, ephemeral: true });
    return;
  }

  const p = await getUserProfile(interaction.user.id);
  if (!p || p.points < bet) {
    await interaction.reply({
      content: `❌ Bạn không đủ tiền mặt để ${isUpdate ? 'tiếp tục quay mức cược này' : 'chơi'}. (Hiện có: ${p ? p.points.toLocaleString() : 0} ${CURRENCY_NAME})`,
      ephemeral: true,
    });
    return;
  }

  const { result, win, multiplier, title, color } = slotGame.play(bet);
  await addPoints(interaction.user.id, interaction.user.username, win - bet);
  const newPoints = p.points + win - bet;

  const response = getSlotResponse(interaction.user.username, interaction.user.id, result, win, multiplier, title, color, bet, newPoints);
  if (isUpdate) {
    await interaction.update(response);
  } else {
    await interaction.reply(response);
  }
}

async function handleSlot(interaction) {
  const bet = interaction.options.getInteger('bet');
  await executeSlotSpin(interaction, bet, false);
}

async function handleSlotInteraction(interaction, data) {
  if (data.startsWith('spin_')) {
    const bet = parseInt(data.replace('spin_', ''), 10);
    await executeSlotSpin(interaction, bet, true);
  }
}

async function handleLeaderboard(interaction) {
  const top = await getTopPlayers();
  let reply = `🏆 **BẢNG XẾP HẠNG ĐẠI GIA**\n\n`;
  top.forEach((p, i) => {
    reply += `${i + 1}. **${p.username}**: \`${p.points.toLocaleString()}\` ${CURRENCY_NAME}\n`;
  });
  await interaction.reply(reply);
}

async function handleReward(interaction) {
  const REWARD_COOLDOWN = 14400000;
  const p = await getUserProfile(interaction.user.id);
  const now = Date.now();

  if (p && now - p.last_reward_at < REWARD_COOLDOWN) {
    const remainingMs = REWARD_COOLDOWN - (now - p.last_reward_at);
    const hours = Math.floor(remainingMs / 3600000);
    const minutes = Math.floor((remainingMs % 3600000) / 60000);
    await interaction.reply({ content: `⏳ Bạn đã nhận quà rồi. Hãy quay lại sau \`${hours}h ${minutes}m\`.`, ephemeral: true });
    return;
  }

  const randomAmount = (Math.floor(Math.random() * 10) + 1) * 100;
  await claimReward(interaction.user.id, interaction.user.username, randomAmount);

  const giftMessages = [
    `🎁 Bạn mở hộp quà và thấy \`${randomAmount} ${CURRENCY_NAME}\`!`,
    `💰 Một đại gia đi ngang qua và đánh rơi \`${randomAmount} ${CURRENCY_NAME}\` vào túi bạn!`,
    `🍀 Hôm nay bạn thật may mắn, nhận ngay \`${randomAmount} ${CURRENCY_NAME}\`!`,
    `🏦 Ngân hàng trung ương phát chẩn cho bạn \`${randomAmount} ${CURRENCY_NAME}\`!`
  ];
  const randomMsg = giftMessages[Math.floor(Math.random() * giftMessages.length)] +
    ` (Dùng \`/profile\` để xem ví) ${CURRENCY_ICON}`;
  await interaction.reply(randomMsg);
}

async function handleProfile(interaction) {
  const p = await getUserProfile(interaction.user.id);
  if (!p) {
    await interaction.reply({ content: '👤 Bạn chưa có dữ liệu. Hãy tham gia game để bắt đầu!', ephemeral: true });
    return;
  }
  const reply = `👤 **Hồ sơ của ${interaction.user.username}**\n` +
    `💵 Tiền mặt: \`${p.points.toLocaleString()} ${CURRENCY_NAME}\`\n` +
    `🏦 Ngân hàng: \`${p.bank.toLocaleString()} ${CURRENCY_NAME}\`\n` +
    `💸 Đang nợ: \`${p.loan.toLocaleString()} ${CURRENCY_NAME}\`\n` +
    `--- ${CURRENCY_ICON}`;
  await interaction.reply(reply);
}

async function handleBalance(interaction) {
  const p = await getUserProfile(interaction.user.id);
  if (!p) {
    await interaction.reply({ content: '👤 Bạn chưa có dữ liệu. Hãy tham gia game để bắt đầu!', ephemeral: true });
    return;
  }
  await interaction.reply(`💰 **Số dư của ${interaction.user.username}**\n💵 Tiền mặt: \`${p.points.toLocaleString()} ${CURRENCY_NAME}\`\n🏦 Ngân hàng: \`${p.bank.toLocaleString()} ${CURRENCY_NAME}\``);
}

async function handleDeposit(interaction) {
  if (!(await requireChannel(interaction, CHANNELS.BANK, '❌ Lệnh này chỉ được sử dụng trong kênh Ngân hàng.'))) return;
  const amount = interaction.options.getInteger('amount');
  if (amount < 100 || amount % 100 !== 0) {
    await interaction.reply({ content: `❌ Số tiền gửi phải là bội số của 100 ${CURRENCY_NAME}.`, ephemeral: true });
    return;
  }
  await getUserProfile(interaction.user.id);
  const ok = await deposit(interaction.user.id, amount);
  if (!ok) {
    await interaction.reply({ content: '❌ Bạn không đủ tiền mặt để gửi.', ephemeral: true });
    return;
  }
  await interaction.reply(`✅ Đã gửi \`${amount.toLocaleString()} ${CURRENCY_NAME}\` vào ngân hàng.`);
}

async function handleWithdraw(interaction) {
  if (!(await requireChannel(interaction, CHANNELS.BANK, '❌ Lệnh này chỉ được sử dụng trong kênh Ngân hàng.'))) return;
  const amount = interaction.options.getInteger('amount');
  if (amount < 100 || amount % 100 !== 0) {
    await interaction.reply({ content: `❌ Số tiền rút phải là bội số của 100 ${CURRENCY_NAME}.`, ephemeral: true });
    return;
  }
  await getUserProfile(interaction.user.id);
  const ok = await withdraw(interaction.user.id, amount);
  if (!ok) {
    await interaction.reply({ content: '❌ Bạn không đủ tiền trong ngân hàng để rút.', ephemeral: true });
    return;
  }
  await interaction.reply(`✅ Đã rút \`${amount.toLocaleString()} ${CURRENCY_NAME}\` về tiền mặt.`);
}

async function handleLoan(interaction) {
  if (!(await requireChannel(interaction, CHANNELS.BANK, '❌ Lệnh này chỉ được sử dụng trong kênh Ngân hàng.'))) return;
  const amount = interaction.options.getInteger('amount');
  const LOAN_LIMIT = 5000;
  const LOAN_COOLDOWN = 3600000;

  if (amount < 100 || amount % 100 !== 0 || amount > LOAN_LIMIT) {
    await interaction.reply({ content: `❌ Bạn có thể vay từ 100 đến \`${LOAN_LIMIT.toLocaleString()} ${CURRENCY_NAME}\` (bội số của 100).`, ephemeral: true });
    return;
  }

  const p = await getUserProfile(interaction.user.id);
  const now = Date.now();

  if (p) {
    if (p.loan > 0) {
      await interaction.reply({ content: `❌ Bạn vẫn còn nợ \`${p.loan.toLocaleString()} ${CURRENCY_NAME}\`. Hãy trả hết trước khi vay thêm.`, ephemeral: true });
      return;
    }
    if (now - p.last_loan_at < LOAN_COOLDOWN) {
      const remaining = Math.ceil((LOAN_COOLDOWN - (now - p.last_loan_at)) / 60000);
      await interaction.reply({ content: `❌ Bạn vừa vay xong. Hãy đợi thêm \`${remaining}\` phút nữa.`, ephemeral: true });
      return;
    }
  }

  await takeLoan(interaction.user.id, interaction.user.username, amount);
  await interaction.reply(`💸 Bạn đã vay thành công \`${amount.toLocaleString()} ${CURRENCY_NAME}\`. Nhớ trả nợ sớm!`);
}

async function handlePayback(interaction) {
  if (!(await requireChannel(interaction, CHANNELS.BANK, '❌ Lệnh này chỉ được sử dụng trong kênh Ngân hàng.'))) return;
  const p = await getUserProfile(interaction.user.id);
  if (!p || p.loan <= 0) {
    await interaction.reply({ content: '❌ Bạn không có khoản nợ nào cần trả.', ephemeral: true });
    return;
  }

  const amountStr = interaction.options.getString('amount');
  const amount = amountStr === 'all' ? p.loan : parseInt(amountStr, 10);
  if (isNaN(amount) || amount < 100 || (amount % 100 !== 0 && amount !== p.loan)) {
    await interaction.reply({ content: `❌ Số tiền trả phải là bội số của 100 ${CURRENCY_NAME} hoặc "all".`, ephemeral: true });
    return;
  }
  const actualPay = Math.min(amount, p.loan);
  const ok = await payback(interaction.user.id, actualPay);
  if (!ok) {
    await interaction.reply({ content: '❌ Bạn không đủ tiền mặt để trả nợ (hoặc khoản nợ đã thay đổi).', ephemeral: true });
    return;
  }
  await interaction.reply(`✅ Bạn đã trả \`${actualPay.toLocaleString()} ${CURRENCY_NAME}\`. Nợ còn lại: \`${(p.loan - actualPay).toLocaleString()} ${CURRENCY_NAME}\`.`);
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

async function handleScavenge(interaction) {
  if (interaction.channel?.parentId !== CHANNELS.OU_DEDICATED[0]) {
    await interaction.reply({ content: '❌ Lệnh này chỉ sử dụng được trong khu vực Scavenger.', ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();
  const isEphemeral = sub !== 'start';
  await interaction.deferReply({ ephemeral: isEphemeral });

  if (sub === 'start') {
    const mapId = interaction.options.getString('map');
    const timeOpt = interaction.options.getInteger('time') || 5;
    const map = scavengeGame.MAPS[mapId];
    if (!map) {
      await interaction.editReply({ content: `❌ Map không tồn tại.` });
      return;
    }

    const p = await getUserProfile(interaction.user.id);
    if (!p || p.points < map.entryFee) {
      await interaction.editReply({ content: `❌ Bạn cần \`${map.entryFee.toLocaleString()} ${CURRENCY_NAME}\` để vào ${map.name}. Bạn có \`${(p?.points || 0).toLocaleString()}\`.` });
      return;
    }

    await addPoints(interaction.user.id, interaction.user.username, -map.entryFee);

    let sessionMsg = null;
    const onAutoLoot = (data) => {
      if (data.full) {
        interaction.editReply({ content:
          `${map.emoji} **${map.name}** — Balo đã đầy!\n` +
          `🎒 **${data.used}/${data.maxSlots} ô** — Không thể loot thêm.\n` +
          `Dùng \`/scavenge end\` để kết thúc.`
        }).catch(() => {});
        return;
      }
      const item = data.item;
      const rareTag = item.rareEmoji ? ` ${item.rareEmoji} ${item.rareLabel}` : '';
      sessionMsg = `${map.emoji} **${map.name}** — Đang lụm rác...\n` +
        `🆕 ${item.emoji} **${item.name}**${rareTag}\n` +
        `└ ${item.rarityName} (${item.rarityColor}) | ${item.slots}ô | \`${item.value.toLocaleString()} ${CURRENCY_NAME}\`\n` +
        `🎒 **${data.used}/${data.maxSlots} ô** ⏱️ Còn ${data.timeLeft}s\n` +
        `_Bot đang auto-loot... Dùng \`/scavenge backpack\` để xem balo._`;
      interaction.editReply({ content: sessionMsg }).catch(() => {});
    };

    const result = await scavengeGame.startSession(interaction.user.id, interaction.user.username, mapId, timeOpt, { onLoot: onAutoLoot });
    if (result.error) {
      await addPoints(interaction.user.id, interaction.user.username, map.entryFee);
      await interaction.editReply({ content: `❌ ${result.error}` });
      return;
    }
    const durLabel = scavengeGame.DURATION_OPTIONS[timeOpt]?.label || `${timeOpt} phút`;

    if (result.firstLoot?.died) {
      await interaction.editReply({ content:
        `💀 **Vừa vào ${map.emoji} ${map.name} đã bị giết bởi ${result.firstLoot.enemy.emoji} ${result.firstLoot.enemy.name}!**\n` +
        `${result.firstLoot.enemy.desc} đã hạ gục bạn ngay lượt lụm đầu tiên.\n` +
        `💸 Phí vào: \`${map.entryFee.toLocaleString()} ${CURRENCY_NAME}\` — Chúc may mắn lần sau!`
      });
      return;
    }

    let lootMsg = '';
    let usedSlots = 0;
    if (result.firstLoot && !result.firstLoot.error && result.firstLoot.item) {
      const item = result.firstLoot.item;
      usedSlots = result.firstLoot.slot || item.slots || 0;
      const rareTag = item.rareLabel ? ` ${item.rareLabel}` : '';
      lootMsg = `\n${item.rareEmoji || ''} **${item.name}**${rareTag}\n└ ${item.emoji} ${item.rarityName} (${item.rarityColor}) | ${item.slots}ô | \`${item.value.toLocaleString()} ${CURRENCY_NAME}\`\n`;
    }

    sessionMsg = `${map.emoji} **${map.name}** — Bắt đầu lụm rác!\n` +
      `⏱️ Thời gian: ${durLabel}\n` +
      `🎒 Balo: ${usedSlots}/${result.session.maxSlots} ô\n` +
      `💸 Phí vào: \`${map.entryFee.toLocaleString()} ${CURRENCY_NAME}\`\n` +
      `${lootMsg}` +
      `_Bot đang auto-loot... Dùng \`/scavenge backpack\` để xem balo._`;
    await interaction.editReply({ content: sessionMsg });
    return;
  }

  if (sub === 'loot') {
    const result = await scavengeGame.loot(interaction.user.id);
    if (result.error) {
      await interaction.editReply({ content: `❌ ${result.error}` });
      return;
    }

    if (result.died) {
      await interaction.editReply({ content:
        `💀 **Bạn đã bị giết bởi ${result.enemy.emoji} ${result.enemy.name}**\n` +
        `${result.enemy.desc} đã hạ gục bạn khi đang lục đồ ở **${result.mapEmoji} ${result.mapName}**\n` +
        `📦 Mất **${result.itemCount} món** (trị giá \`${result.lostValue.toLocaleString()} ${CURRENCY_NAME}\`)\n` +
        `🏳️ Tất cả đồ đã rơi hết. Xin vui lòng đợi hồi sinh!`,
      });
      return;
    }

    const rareLabel = result.item.rareLabel ? ` ${result.item.rareLabel}` : '';
    await interaction.editReply({ content:
      `${result.item.emoji} **${result.item.name}**${rareLabel}\n` +
      `${result.item.emoji} ${result.item.rarityName} (${result.item.rarityColor}) | 📦 ${result.item.slots}ô | 💵 \`${result.item.value.toLocaleString()} ${CURRENCY_NAME}\`\n` +
      `🎒 Balo: ${result.used + result.item.slots}/${result.maxSlots} ô ⏱️ Còn ${result.timeLeft}s\n` +
      `_Bot đang auto-loot mỗi 12 giây..._`,
    });
    return;
  }

  if (sub === 'buyslots') {
    const numSlots = interaction.options.getInteger('so_luong');
    const buyInfo = scavengeGame.buyBackpackSlots(interaction.user.id, numSlots);
    if (buyInfo.error) {
      await interaction.editReply({ content: `❌ ${buyInfo.error}` });
      return;
    }
    const p = await getUserProfile(interaction.user.id);
    if (!p || p.points < buyInfo.cost) {
      await interaction.editReply({ content: `❌ Cần \`${buyInfo.cost.toLocaleString()} ${CURRENCY_NAME}\` để mua thêm ${numSlots} ô (${buyInfo.currentMax} → ${buyInfo.newMax}). Bạn có \`${(p?.points || 0).toLocaleString()}\`.` });
      return;
    }
    await addPoints(interaction.user.id, interaction.user.username, -buyInfo.cost);
    const result = scavengeGame.applyBackpackUpgrade(interaction.user.id, numSlots);
    if (result.error) {
      await addPoints(interaction.user.id, interaction.user.username, buyInfo.cost);
      await interaction.editReply({ content: `❌ ${result.error}` });
      return;
    }
    await interaction.editReply({ content: `✅ Đã mua **+${numSlots} ô balo** (${buyInfo.currentMax} → ${result.maxSlots}) — \`${buyInfo.cost.toLocaleString()} ${CURRENCY_NAME}\`` });
    return;
  }

  if (sub === 'backpack') {
    const bp = scavengeGame.getBackpack(interaction.user.id);
    if (!bp) {
      await interaction.editReply({ content: '🎒 Bạn chưa vào map nào. Dùng `/scavenge start` để bắt đầu.' });
      return;
    }

    if (bp.items.length === 0) {
      await interaction.editReply({ content: `🎒 **${bp.mapEmoji} ${bp.mapName}** — Balo trống (0/${bp.maxSlots} ô) ⏱️ Còn ${bp.timeLeft}s\n_Bot đang auto-loot..._` });
      return;
    }

    let msg = `🎒 **${bp.mapEmoji} ${bp.mapName} — Balo** (${bp.used}/${bp.maxSlots} ô) ⏱️ Còn ${bp.timeLeft}s\n\n`;
    let total = 0;
    bp.items.forEach((item, i) => {
      const rareTag = item.rareEmoji || '';
      msg += `${i + 1}. ${item.emoji} ${item.name} ${rareTag}\n└ ${item.rarityName}(${item.rarityColor}) | ${item.slots}ô | \`${item.value.toLocaleString()}đ\`\n`;
      total += item.value;
    });
    msg += `\n💵 **Tổng giá trị:** \`${total.toLocaleString()} ${CURRENCY_NAME}\``;
    await interaction.editReply({ content: truncate(msg) });
    return;
  }

  if (sub === 'end') {
    const result = await scavengeGame.endSession(interaction.user.id);
    if (result.error) {
      await interaction.editReply({ content: `❌ ${result.error}` });
      return;
    }

    let msg = `${result.mapEmoji} **${result.mapName} — Kết thúc lụm rác**\n\n`;
    if (result.itemCount === 0) {
      msg += `Bạn không lụm được gì cả.\n`;
    } else {
      result.backpack.forEach((item, i) => {
        msg += `${i + 1}. ${item.emoji} ${item.name} — ${item.rarityName}(${item.rarityColor}) \`${item.value.toLocaleString()}đ\`\n`;
      });
    }
    msg += `\n📦 **Đã cất ${result.stored}/${result.itemCount} món vào kho**\n`;
    if (result.full) msg += `⚠️ Kho đầy! Một số món đã bị bỏ lại.\n`;
    msg += `⏱️ ${Math.floor(result.duration / 60)}p${result.duration % 60}s\n`;
    msg += `💡 Dùng \`/storage view\` để xem kho và bán đồ.`;
    await interaction.editReply({ content: truncate(msg) });
    return;
  }
}

async function handleStorage(interaction) {
  await initStorage(interaction.user.id);

  const sub = interaction.options.getSubcommand();

  if (sub === 'upgrade') {
    const info = await upgradeStorage(interaction.user.id);
    if (info.error) { await interaction.reply({ content: `❌ ${info.error}`, ephemeral: true }); return; }
    const p = await getUserProfile(interaction.user.id);
    if (!p || p.points < info.cost) {
      await interaction.reply({ content: `❌ Cần \`${info.cost.toLocaleString()} ${CURRENCY_NAME}\` để nâng cấp (${info.capacity} → ${info.nextCapacity} ô). Bạn có \`${(p?.points || 0).toLocaleString()}\`.`, ephemeral: true });
      return;
    }
    await addPoints(interaction.user.id, interaction.user.username, -info.cost);
    const result = await applyUpgradeStorage(interaction.user.id);
    if (result.error) {
      await addPoints(interaction.user.id, interaction.user.username, info.cost);
      await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true });
      return;
    }
    await interaction.reply({ content: `✅ Đã nâng cấp kho lên **${result.capacity} ô** (${info.cost.toLocaleString()} ${CURRENCY_NAME}).`, ephemeral: true });
    return;
  }

  if (sub === 'sell') {
    const itemOpt = interaction.options.getString('item');
    if (itemOpt === 'all') {
      const result = await sellAllItems(interaction.user.id);
      if (result.error) { await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true }); return; }
      await addPoints(interaction.user.id, interaction.user.username, result.total);
      await interaction.reply({ content: `💰 Đã bán **${result.count} món** được \`${result.total.toLocaleString()} ${CURRENCY_NAME}\`.`, ephemeral: true });
      return;
    }
    const itemId = parseInt(itemOpt, 10);
    if (isNaN(itemId)) { await interaction.reply({ content: '❌ ID không hợp lệ. Dùng `/storage view` xem ID.', ephemeral: true }); return; }
    const result = await sellItem(itemId, interaction.user.id);
    if (result.error) { await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true }); return; }
    await addPoints(interaction.user.id, interaction.user.username, result.value);
    await interaction.reply({ content: `💰 Đã bán món #${itemId} được \`${result.value.toLocaleString()} ${CURRENCY_NAME}\`.`, ephemeral: true });
    return;
  }

  // view
  const [storage, items, soldCount] = await Promise.all([
    getStorage(interaction.user.id),
    getStorageItems(interaction.user.id),
    getSoldItemsCount(interaction.user.id),
  ]);
  const totalValue = items.reduce((sum, item) => sum + item.value, 0);

  let msg = `📦 **KHO ĐỒ** — ${storage.capacity} ô (đã dùng ${items.length}/${storage.capacity})\n`;
  if (items.length > 0) {
    msg += `\n`;
    items.slice(0, 20).forEach((item, i) => {
      msg += `${i + 1}. #${item.id} ${STORAGE_TIER_EMOJI[item.tier] || '❓'} ${item.name} — \`${item.value.toLocaleString()}đ\`\n`;
    });
    if (items.length > 20) msg += `... và ${items.length - 20} món nữa\n`;
    msg += `\n💰 **Tổng giá trị kho:** \`${totalValue.toLocaleString()} ${CURRENCY_NAME}\`\n`;
  } else {
    msg += `\nKho trống. Đi lụm rác để có đồ!\n`;
  }
  msg += `\n📋 **Các lệnh:**\n`;
  msg += `- \`/storage sell <id | all>\`: Bán 1 món hoặc tất cả\n`;
  msg += `- \`/storage upgrade\`: Nâng cấp kho (100→150: 5.000$, 150→200: 15.000$)`;
  if (soldCount > 0) msg += `\n📜 Đã bán: ${soldCount} món`;
  await interaction.reply({ content: truncate(msg), ephemeral: true });
}

async function handleWebhookStatus(interaction) {
  const sources = [
    { key: 'news', label: '📰 Tin tức', getter: 'getNews' },
    { key: 'crypto', label: '🪙 Crypto', getter: 'getCrypto' },
    { key: 'fuel', label: '⛽ Xăng dầu', getter: 'getFuel' },
    { key: 'exchange', label: '💸 Tỷ giá', getter: 'getExchange' },
  ];

  let msg = '🌐 **TRẠNG THÁI WEBHOOK**\n\n';
  for (const s of sources) {
    const data = dataStore[s.getter]();
    const alive = data.updatedAt ? true : false;
    const statusIcon = alive ? '✅' : '❌';
    const time = data.updatedAt
      ? `<t:${Math.floor(data.updatedAt.getTime() / 1000)}:R>`
      : 'Chưa từng cập nhật';
    msg += `${statusIcon} **${s.label}**: ${time}\n`;
  }
  msg += `\n🟢 **Server**: Uptime \`${Math.floor(process.uptime() / 60)}p\``;
  await interaction.reply(msg);
}

async function handleAsk(interaction) {
  await interaction.deferReply();
  const question = interaction.options.getString('question');
  const response = await ai.askAI(interaction.user.id, question);
  await replyWithTruncation(interaction, response);
}

async function handleSaeed(interaction) {
  await interaction.deferReply();
  const question = interaction.options.getString('noidung');
  const response = await ai.askAI(interaction.user.id, question);
  await replyWithTruncation(interaction, response);
}

async function replyWithTruncation(interaction, text, maxLen = 1900) {
  await interaction.editReply(truncate(text, maxLen));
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

async function handleFishing(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'cast') {
    const spotId = interaction.options.getString('spot');
    const spot = fishingGame.FISHING_SPOTS[spotId];
    if (!spot) {
      await interaction.reply({ content: '❌ Địa điểm không hợp lệ.', ephemeral: true });
      return;
    }

    const p = await getUserProfile(interaction.user.id);
    if (!p || p.points < spot.entryFee) {
      await interaction.reply({ content: `❌ Bạn cần \`${spot.entryFee.toLocaleString()} ${CURRENCY_NAME}\` để vào ${spot.emoji} ${spot.name}. Bạn có \`${(p?.points || 0).toLocaleString()}\`.`, ephemeral: true });
      return;
    }
    if (spot.entryFee > 0) {
      await addPoints(interaction.user.id, interaction.user.username, -spot.entryFee);
    }

    await interaction.deferReply();

    fishingGame.initFishing(interaction.user.id);

    const result = await fishingGame.cast(interaction.user.id, spotId);
    if (result.error) {
      if (spot.entryFee > 0) {
        await addPoints(interaction.user.id, interaction.user.username, spot.entryFee);
      }
      await interaction.editReply({ content: `❌ ${result.error}` });
      return;
    }

    if (result.escaped) {
      await interaction.editReply({ content: `${spot.emoji} **${spot.name}**\n${result.message}\n⚡ ${'█'.repeat(result.stamina)}${'░'.repeat(result.maxStamina - result.stamina)} ${result.stamina}/${result.maxStamina}` });
      return;
    }

    const staminaBar = '█'.repeat(result.stamina) + '░'.repeat(result.maxStamina - result.stamina);
    await interaction.editReply({ content:
      `${spot.emoji} **${spot.name}** — 🎣 **Cắn câu!**\n` +
      `${result.message}\n` +
      `⚡ ${staminaBar} ${result.stamina}/${result.maxStamina}\n` +
      `💡 \`/fishing inventory\` để xem giỏ cá.`
    });
    return;
  }

  if (sub === 'inventory') {
    const inv = fishingGame.formatInventory(interaction.user.id);
    if (!inv) {
      await interaction.reply({ content: '🎒 Giỏ cá trống. Dùng `/fishing cast` để đi câu!', ephemeral: true });
      return;
    }
    await interaction.reply({ content: truncate(inv), ephemeral: true });
    return;
  }

  if (sub === 'sell') {
    const itemOpt = interaction.options.getString('item') || 'all';
    if (itemOpt === 'all') {
      const result = await fishingGame.sellAll(interaction.user.id, interaction.user.username);
      if (result.error) {
        await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true });
        return;
      }
      const valueStr = result.total > 0 ? `\`${result.total.toLocaleString()} ${CURRENCY_NAME}\`` : '`0đ` (toàn rác)';
      await interaction.reply({ content: `💰 Đã bán **${result.count} con** được ${valueStr}.`, ephemeral: true });
      return;
    }
    const index = parseInt(itemOpt, 10) - 1;
    if (isNaN(index)) {
      await interaction.reply({ content: '❌ Chỉ số không hợp lệ. Dùng `/fishing inventory` xem số.', ephemeral: true });
      return;
    }
    const result = fishingGame.sellOne(interaction.user.id, index);
    if (result.error) {
      await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true });
      return;
    }
    if (result.value > 0) {
      await addPoints(interaction.user.id, interaction.user.username, result.value);
    }
    await interaction.reply({ content: `💰 Đã bán **${result.fish.emoji} ${result.fish.name}** được \`${result.value.toLocaleString()} ${CURRENCY_NAME}\`.`, ephemeral: true });
    return;
  }

  if (sub === 'stats') {
    fishingGame.initFishing(interaction.user.id);
    const msg = fishingGame.formatStats(interaction.user.id);
    await interaction.reply({ content: msg, ephemeral: true });
    return;
  }

  if (sub === 'shop') {
    const shop = fishingGame.getShop();
    let msg = `🏪 **CỬA HÀNG DỤNG CỤ CÂU CÁ**\n\n`;
    msg += `**🎋 CẦN CÂU:**\n`;
    shop.rods.forEach(([, rod]) => {
      const costStr = rod.cost === 0 ? 'Miễn phí' : `\`${rod.cost.toLocaleString()} ${CURRENCY_NAME}\``;
      msg += `${rod.emoji} **${rod.name}** — ${costStr}\n└ Tỉ lệ: x${rod.mult} | Tỉ lệ bắt: ${Math.floor(rod.catchRate * 100)}%\n`;
    });
    msg += `\n**🪱 MỒI CÂU:**\n`;
    shop.baits.forEach(([, bait]) => {
      const costStr = bait.cost === 0 ? 'Miễn phí' : `\`${bait.cost.toLocaleString()} ${CURRENCY_NAME}\``;
      msg += `${bait.emoji} **${bait.name}** — ${costStr}\n└ Hệ số: x${bait.mult}\n`;
    });
    msg += `\n💡 \`/fishing buyrod <tên>\` — Mua cần câu\n💡 \`/fishing buybait <tên>\` — Mua mồi câu`;
    await interaction.reply({ content: msg, ephemeral: true });
    return;
  }

  if (sub === 'buyrod') {
    const rodId = interaction.options.getString('rod');
    const result = await fishingGame.buyRod(interaction.user.id, rodId, interaction.user.username);
    if (result.error) {
      await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true });
      return;
    }
    await interaction.reply({ content: `✅ Đã mua ${result.rod.emoji} **${result.rod.name}**${result.cost > 0 ? ` — \`${result.cost.toLocaleString()} ${CURRENCY_NAME}\`` : ''}!`, ephemeral: true });
    return;
  }

  if (sub === 'buybait') {
    const baitId = interaction.options.getString('bait');
    const result = await fishingGame.buyBait(interaction.user.id, baitId, interaction.user.username);
    if (result.error) {
      await interaction.reply({ content: `❌ ${result.error}`, ephemeral: true });
      return;
    }
    await interaction.reply({ content: `✅ Đã mua ${result.bait.emoji} **${result.bait.name}**${result.cost > 0 ? ` — \`${result.cost.toLocaleString()} ${CURRENCY_NAME}\`` : ''}!`, ephemeral: true });
    return;
  }
}

module.exports = {
  slashHandler,
  handleSlotInteraction
};
