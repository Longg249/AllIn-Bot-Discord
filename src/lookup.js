const axios = require('axios');

const http = axios.create({
  timeout: 8000,
  headers: { 'User-Agent': 'AllIn-Bot-Discord/1.0 (Discord Bot)' },
});

module.exports = {
  wiki: async (query) => {
    try {
      const { data } = await http.get(`https://vi.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(query)}`);
      if (data.type === 'disambiguation') {
        return `📚 **${query}** có nhiều nghĩa:\n${data.extract || 'Xem chi tiết tại trang Wikipedia.'}`;
      }
      if (data.extract) {
        const ext = data.extract.length > 1500 ? data.extract.slice(0, 1500) + '...' : data.extract;
        return `📖 **${data.title}**\n${ext}\n🔗 ${data.content_urls?.desktop?.page || `https://vi.wikipedia.org/wiki/${encodeURIComponent(query)}`}`;
      }
      return `❌ Không tìm thấy kết quả cho "${query}".`;
    } catch (err) {
      if (err.response?.status === 404) {
        return `❌ Không tìm thấy bài viết Wikipedia cho "${query}".`;
      }
      return `❌ Lỗi tra cứu Wikipedia: ${err.message}`;
    }
  },

  define: async (word) => {
    try {
      const { data } = await http.get(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
      if (!Array.isArray(data) || data.length === 0) {
        return `❌ Không tìm thấy từ "${word}".`;
      }
      const entry = data[0];
      let msg = `📖 **${entry.word}**`;
      if (entry.phonetic) msg += ` (${entry.phonetic})`;

      for (const meaning of (entry.meanings || []).slice(0, 3)) {
        const defs = (meaning.definitions || []).slice(0, 2);
        for (const d of defs) {
          msg += `\n• *${meaning.partOfSpeech}*: ${d.definition}`;
          if (d.example) msg += `\n  _VD: ${d.example}_`;
        }
      }
      return msg;
    } catch (err) {
      if (err.response?.status === 404) {
        return `❌ Không tìm thấy từ "${word}".`;
      }
      return `❌ Lỗi tra từ điển: ${err.message}`;
    }
  },

  search: async (query) => {
    try {
      const { data } = await http.get(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`);

      let msg = `🔍 **Kết quả tìm kiếm cho:** ${query}\n`;

      if (data.AbstractText) {
        msg += `\n${data.AbstractText.slice(0, 1000)}`;
        if (data.AbstractURL) msg += `\n🔗 ${data.AbstractURL}`;
      }

      const topics = (data.RelatedTopics || []).flatMap(t => (t.Text ? [t] : (t.Topics || []).filter(sub => sub.Text)));
      if (topics.length > 0) {
        const count = data.AbstractText ? 3 : 5;
        msg += `\n\n**Liên quan:**`;
        for (const topic of topics.slice(0, count)) {
          const text = topic.Text.length > 200 ? topic.Text.slice(0, 200) + '...' : topic.Text;
          msg += `\n• ${text}`;
        }
      }

      if (!data.AbstractText && topics.length === 0) {
        msg += '\n*(Không có kết quả nổi bật)*';
      }

      return msg;
    } catch (err) {
      return `❌ Lỗi tìm kiếm: ${err.message}`;
    }
  },
};
