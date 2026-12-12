const { isValidWord } = require('../api');
const { updateGameState, isWordUsed, addPoints, CURRENCY_NAME } = require('../database');

const inFlightChannels = new Set();

const getSyllables = (word) => word.trim().toLowerCase().split(/\s+/);

const isValidChain = (prevWord, nextWord) => {
  if (!prevWord) return true;
  const prevSyllables = getSyllables(prevWord);
  const nextSyllables = getSyllables(nextWord);
  return prevSyllables[prevSyllables.length - 1] === nextSyllables[0];
};

module.exports = {
  handleMessage: async (message, state, tools) => {
    const { content, setTimer } = tools;

    // Ignore global bot commands
    if (content.startsWith('!')) return;

    const channelId = message.channel.id;
    if (inFlightChannels.has(channelId)) return;
    inFlightChannels.add(channelId);

    try {
      const word = content.replace(/\s+/g, ' ').trim();
      const isFirstWord = state.last_word === null;

      if (!isFirstWord) {
        if (!isValidChain(state.last_word, word)) {
          const prevSyllables = getSyllables(state.last_word);
          const lastSyllable = prevSyllables[prevSyllables.length - 1];
          await message.reply(`❌ "${word}" không nối được với "${state.last_word}". Từ phải bắt đầu bằng "${lastSyllable}". Hãy thử lại!`);
          return;
        }
        if (await isWordUsed(channelId, word)) {
          await message.reply(`❌ "${word}" đã được sử dụng rồi.`);
          return;
        }
      }

      const valid = await isValidWord(word);
      if (!valid) {
        await message.reply(`❌ "${word}" không phải là một từ tiếng Việt hợp lệ.`);
        return;
      }

      await updateGameState(channelId, word, message.author.id);
      if (!isFirstWord) {
        await addPoints(message.author.id, message.author.username, 100);
      }

      setTimer(channelId);

      const nextSyllable = word.split(/\s+/).pop();
      const rewardText = isFirstWord ? '' : ` +100 ${CURRENCY_NAME}.`;
      await message.reply(`✅ "${word}" hợp lệ!${rewardText} Tiếp theo: bắt đầu bằng "${nextSyllable}". Bạn có 15s.`);
    } finally {
      inFlightChannels.delete(channelId);
    }
  }
};
