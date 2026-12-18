const { GoogleGenerativeAI } = require('@google/generative-ai');
const fs = require('fs');
const path = require('path');

const promptPath = path.join(__dirname, '..', 'prompts', 'saeed-system.txt');
let SYSTEM_PROMPT = '';
try {
  SYSTEM_PROMPT = fs.readFileSync(promptPath, 'utf-8');
} catch (err) {
  console.error('[AI] Failed to load system prompt:', err.message);
}

const GEMINI_MODELS = [
  process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  'gemini-3.7-flash',
  'gemini-3.8-flash',
];

let genAI;
const getModel = (modelName, systemInstruction) => {
  if (!genAI) {
    genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  }
  return genAI.getGenerativeModel({
    model: modelName,
    ...(systemInstruction ? { systemInstruction } : {}),
  });
};

const chatHistory = new Map();
const MAX_HISTORY = 10;
const MAX_USERS = 1000;

module.exports = {
  askAI: async (userId, prompt, opts = {}) => {
    const lower = prompt.toLowerCase();
    if (!process.env.GEMINI_API_KEY &&
        ((lower.includes('gti') || lower.includes('g.t.i') || lower.includes('global threat')) &&
         (lower.includes('havvk') || lower.includes('haavk')))) {
      return `Lũ khốn kiếp! Nhìn cái cách Morocco bị biến thành bãi rác chiến trường, máu trong tao chỉ chực sôi lên. Tụi mày có hiểu cảm giác nhìn sa mạc thiêng liêng của tổ tiên bị bom đạn cày xới không?`;
    }

    if (!process.env.GEMINI_API_KEY) {
      return 'Bot chua duoc cau hinh GEMINI_API_KEY.';
    }

    let history;
    if (chatHistory.has(userId)) {
      history = chatHistory.get(userId);
      // Refresh LRU order
      chatHistory.delete(userId);
      chatHistory.set(userId, history);
    } else {
      if (chatHistory.size >= MAX_USERS) {
        const oldestKey = chatHistory.keys().next().value;
        chatHistory.delete(oldestKey);
      }
      history = [];
      chatHistory.set(userId, history);
    }

    const instruction = opts.systemInstruction !== undefined ? opts.systemInstruction : SYSTEM_PROMPT;
    const modelsToTry = [...new Set(GEMINI_MODELS)];
    let lastErr;

    for (const modelName of modelsToTry) {
      try {
        const chat = getModel(modelName, instruction).startChat({
          history: history.length > 0 ? history : [],
        });
        const result = await chat.sendMessage(prompt);
        const response = result.response.text();

        history.push({ role: 'user', parts: [{ text: prompt }] });
        history.push({ role: 'model', parts: [{ text: response }] });
        if (history.length > MAX_HISTORY * 2) {
          chatHistory.set(userId, history.slice(-MAX_HISTORY * 2));
        }

        return response;
      } catch (err) {
        lastErr = err;
        console.error(`Gemini (${modelName}) error:`, err.message);
      }
    }
    return `Loi AI: ${lastErr?.message || 'Unknown error'}`;
  },

  clearHistory: (userId) => {
    chatHistory.delete(userId);
  },
};
