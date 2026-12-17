const sqlite3 = require('sqlite3');
const path = require('path');
const { onCleanup } = require('./restart');

const DB_PATH = path.join(__dirname, '..', 'game.db');
const db = new sqlite3.Database(DB_PATH);

db.serialize(() => {
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA synchronous = NORMAL');
  db.run('PRAGMA busy_timeout = 5000');
});

const CURRENCY_NAME = 'Tekniq Alloy';
const CURRENCY_ICON = 'https://assetsdelivery.eldorado.gg/v7/_assets_/predefined-offers/v8/233/delta-force-ta.png';
const STARTING_BALANCE = 10000;
const STORAGE_UPGRADES = {
  100: { next: 150, cost: 5000 },
  150: { next: 200, cost: 15000 },
};

const sellLocks = new Set();

const run = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) reject(err);
      else resolve({ changes: this.changes, lastID: this.lastID });
    });
  });
};

const get = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
};

const all = (sql, params = []) => {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS game_state (
    channel_id TEXT PRIMARY KEY,
    game_type TEXT,
    last_word TEXT,
    last_user_id TEXT,
    is_active INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS used_words (
    channel_id TEXT, word TEXT, PRIMARY KEY (channel_id, word)
  )`,
  `CREATE TABLE IF NOT EXISTS user_scores (
    user_id TEXT PRIMARY KEY, points INTEGER DEFAULT 0,
    bank INTEGER DEFAULT 0, loan INTEGER DEFAULT 0,
    last_loan_at INTEGER DEFAULT 0, last_reward_at INTEGER DEFAULT 0, username TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS news_subscriptions (channel_id TEXT PRIMARY KEY)`,
  `CREATE TABLE IF NOT EXISTS user_storage (
    user_id TEXT PRIMARY KEY, capacity INTEGER DEFAULT 100
  )`,
  `CREATE TABLE IF NOT EXISTS storage_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL, name TEXT NOT NULL, tier TEXT NOT NULL,
    value INTEGER NOT NULL, acquired_at INTEGER NOT NULL, sold INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS df_items (
    item_id TEXT PRIMARY KEY, name TEXT NOT NULL, icon_url TEXT DEFAULT '',
    base_price INTEGER DEFAULT 0, price_updated_at INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    channel_id TEXT, message TEXT NOT NULL,
    remind_at INTEGER NOT NULL, created_at INTEGER NOT NULL, notified INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS finance_snapshots (
    key TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_storage_items_user_sold ON storage_items (user_id, sold, acquired_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_reminders_pending ON reminders (notified, remind_at)`,
  `CREATE INDEX IF NOT EXISTS idx_user_scores_points ON user_scores (points DESC)`,
];

const init = (async () => {
  for (const sql of SCHEMA) {
    await run(sql);
  }
})().catch((err) => {
  console.error('[Database] Schema init failed:', err.message);
});

onCleanup(() => new Promise((resolve) => {
  db.close(() => resolve());
}));

module.exports = {
  getGameState: (channelId) => {
    return get('SELECT * FROM game_state WHERE channel_id = ?', [channelId]);
  },
  subscribeNews: (channelId) => {
    return run('INSERT OR IGNORE INTO news_subscriptions (channel_id) VALUES (?)', [channelId]);
  },
  unsubscribeNews: (channelId) => {
    return run('DELETE FROM news_subscriptions WHERE channel_id = ?', [channelId]);
  },
  getNewsSubscriptions: () => {
    return all('SELECT channel_id FROM news_subscriptions');
  },
  startGame: async (channelId, gameType = 'noitu') => {
    await run('INSERT OR REPLACE INTO game_state (channel_id, game_type, is_active, last_word, last_user_id) VALUES (?, ?, 1, NULL, NULL)', [channelId, gameType]);
    if (gameType === 'noitu') {
      await run('DELETE FROM used_words WHERE channel_id = ?', [channelId]);
    }
  },
  stopGame: (channelId) => {
    return run('UPDATE game_state SET is_active = 0 WHERE channel_id = ?', [channelId]);
  },
  updateGameState: async (channelId, lastWord, lastUserId) => {
    await run('UPDATE game_state SET last_word = ?, last_user_id = ? WHERE channel_id = ?', [lastWord, lastUserId, channelId]);
    await run('INSERT OR IGNORE INTO used_words (channel_id, word) VALUES (?, ?)', [channelId, lastWord.toLowerCase()]);
  },
  isWordUsed: async (channelId, word) => {
    const row = await get('SELECT 1 FROM used_words WHERE channel_id = ? AND word = ?', [channelId, word.toLowerCase()]);
    return !!row;
  },
  addPoints: (userId, username, points) => {
    return run(`
      INSERT INTO user_scores (user_id, username, points) 
      VALUES (?, ?, ?) 
      ON CONFLICT(user_id) DO UPDATE SET 
        points = user_scores.points + ?,
        username = ?
    `, [userId, username, points, points, username]);
  },
  getUserProfile: async (userId) => {
    await run('INSERT OR IGNORE INTO user_scores (user_id, username, points) VALUES (?, ?, ?)', [userId, 'Unknown', STARTING_BALANCE]);
    return get('SELECT * FROM user_scores WHERE user_id = ?', [userId]);
  },
  claimReward: async (userId, username, amount) => {
    const now = Date.now();
    await run(`
      INSERT INTO user_scores (user_id, username, points, last_reward_at) 
      VALUES (?, ?, ?, ?) 
      ON CONFLICT(user_id) DO UPDATE SET 
        points = user_scores.points + ?,
        last_reward_at = ?,
        username = ?
    `, [userId, username, amount, now, amount, now, username]);
  },
  deposit: async (userId, amount) => {
    const res = await run('UPDATE user_scores SET points = points - ?, bank = bank + ? WHERE user_id = ? AND points >= ?', [amount, amount, userId, amount]);
    return res.changes > 0;
  },
  withdraw: async (userId, amount) => {
    const res = await run('UPDATE user_scores SET points = points + ?, bank = bank - ? WHERE user_id = ? AND bank >= ?', [amount, amount, userId, amount]);
    return res.changes > 0;
  },
  takeLoan: async (userId, username, amount) => {
    const now = Date.now();
    await run(`
      INSERT INTO user_scores (user_id, username, points, loan, last_loan_at) 
      VALUES (?, ?, ?, ?, ?) 
      ON CONFLICT(user_id) DO UPDATE SET 
        points = user_scores.points + ?,
        loan = user_scores.loan + ?,
        last_loan_at = ?
    `, [userId, username, amount, amount, now, amount, amount, now]);
  },
  payback: async (userId, amount) => {
    const res = await run('UPDATE user_scores SET points = points - ?, loan = loan - ? WHERE user_id = ? AND points >= ? AND loan >= ?', [amount, amount, userId, amount, amount]);
    return res.changes > 0;
  },
  getUserScore: (userId) => {
    return get('SELECT points FROM user_scores WHERE user_id = ?', [userId]);
  },
  hasEnoughPoints: async (userId, amount) => {
    const row = await get('SELECT points FROM user_scores WHERE user_id = ?', [userId]);
    return row && row.points >= amount;
  },
  getTopPlayers: (limit = 10) => {
    return all('SELECT username, points FROM user_scores ORDER BY points DESC LIMIT ?', [limit]);
  },
  getActiveGamesCount: async () => {
    const row = await get('SELECT COUNT(*) as count FROM game_state WHERE is_active = 1');
    return row ? row.count : 0;
  },
  initStorage: async (userId) => {
    await run('INSERT OR IGNORE INTO user_storage (user_id, capacity) VALUES (?, 100)', [userId]);
  },
  getStorage: async (userId) => {
    await run('INSERT OR IGNORE INTO user_storage (user_id, capacity) VALUES (?, 100)', [userId]);
    return get('SELECT * FROM user_storage WHERE user_id = ?', [userId]);
  },
  getStorageItems: async (userId, sold = 0) => {
    return all('SELECT * FROM storage_items WHERE user_id = ? AND sold = ? ORDER BY acquired_at DESC', [userId, sold]);
  },
  getSoldItemsCount: async (userId) => {
    const row = await get('SELECT COUNT(*) as cnt FROM storage_items WHERE user_id = ? AND sold = 1', [userId]);
    return row ? row.cnt : 0;
  },
  getStorageItem: async (itemId, userId) => {
    return get('SELECT * FROM storage_items WHERE id = ? AND user_id = ?', [itemId, userId]);
  },
  addItemToStorage: async (userId, name, tier, value) => {
    await run('INSERT OR IGNORE INTO user_storage (user_id, capacity) VALUES (?, 100)', [userId]);
    const info = await get('SELECT capacity FROM user_storage WHERE user_id = ?', [userId]);
    const capacity = info?.capacity || 100;
    const count = await get('SELECT COUNT(*) as cnt FROM storage_items WHERE user_id = ? AND sold = 0', [userId]);
    if (count && count.cnt >= capacity) {
      return { error: 'Kho đã đầy!', capacity };
    }
    await run('INSERT INTO storage_items (user_id, name, tier, value, acquired_at) VALUES (?, ?, ?, ?, ?)', [userId, name, tier, value, Date.now()]);
    return { ok: true };
  },
  addItemsToStorage: async (userId, items) => {
    if (!items || items.length === 0) return { stored: 0, full: false };
    await run('INSERT OR IGNORE INTO user_storage (user_id, capacity) VALUES (?, 100)', [userId]);
    const [info, count] = await Promise.all([
      get('SELECT capacity FROM user_storage WHERE user_id = ?', [userId]),
      get('SELECT COUNT(*) as cnt FROM storage_items WHERE user_id = ? AND sold = 0', [userId]),
    ]);
    const capacity = info?.capacity || 100;
    const available = Math.max(0, capacity - (count?.cnt || 0));
    const toStore = items.slice(0, available);
    const now = Date.now();
    for (const item of toStore) {
      await run(
        'INSERT INTO storage_items (user_id, name, tier, value, acquired_at) VALUES (?, ?, ?, ?, ?)',
        [userId, item.name, item.tier, item.value, now]
      );
    }
    return { stored: toStore.length, full: toStore.length < items.length };
  },
  sellItem: async (itemId, userId) => {
    const item = await get('SELECT id, value FROM storage_items WHERE id = ? AND user_id = ? AND sold = 0', [itemId, userId]);
    if (!item) return { error: 'Không tìm thấy vật phẩm.' };
    const res = await run('UPDATE storage_items SET sold = 1 WHERE id = ? AND user_id = ? AND sold = 0', [itemId, userId]);
    if (res.changes === 0) return { error: 'Vật phẩm này đã được bán.' };
    return { value: item.value };
  },
  sellAllItems: async (userId) => {
    if (sellLocks.has(userId)) return { error: 'Đang xử lý giao dịch bán đồ trước đó, vui lòng thử lại.' };
    sellLocks.add(userId);
    try {
      const row = await get('SELECT COALESCE(SUM(value), 0) as total, COUNT(*) as count FROM storage_items WHERE user_id = ? AND sold = 0', [userId]);
      if (!row || row.count === 0) return { error: 'Kho trống, không có gì để bán.' };
      await run('UPDATE storage_items SET sold = 1 WHERE user_id = ? AND sold = 0', [userId]);
      return { total: row.total, count: row.count };
    } finally {
      sellLocks.delete(userId);
    }
  },
  upgradeStorage: async (userId) => {
    await run('INSERT OR IGNORE INTO user_storage (user_id, capacity) VALUES (?, 100)', [userId]);
    const info = await get('SELECT capacity FROM user_storage WHERE user_id = ?', [userId]);
    const current = info?.capacity || 100;
    if (current >= 200) return { error: 'Kho đã đạt cấp tối đa (200 ô).' };
    const upgrade = STORAGE_UPGRADES[current];
    if (!upgrade) return { error: 'Cấp độ không hợp lệ.' };
    return { capacity: current, nextCapacity: upgrade.next, cost: upgrade.cost };
  },
  applyUpgradeStorage: async (userId) => {
    const info = await get('SELECT capacity FROM user_storage WHERE user_id = ?', [userId]);
    const current = info?.capacity || 100;
    const upgrade = STORAGE_UPGRADES[current];
    if (!upgrade) return { error: 'Không thể nâng cấp thêm.' };
    const res = await run('UPDATE user_storage SET capacity = ? WHERE user_id = ? AND capacity = ?', [upgrade.next, userId, current]);
    if (res.changes === 0) return { error: 'Kho đã được nâng cấp trước đó.' };
    return { capacity: upgrade.next, cost: upgrade.cost };
  },
  getStorageValue: async (userId) => {
    const row = await get('SELECT COALESCE(SUM(value), 0) as total, COUNT(*) as count FROM storage_items WHERE user_id = ? AND sold = 0', [userId]);
    return row || { total: 0, count: 0 };
  },
  getDFItemCount: async () => {
    const row = await get('SELECT COUNT(*) as count FROM df_items');
    return row ? row.count : 0;
  },
  getRandomDFItem: async () => {
    return get('SELECT * FROM df_items LIMIT 1 OFFSET (ABS(RANDOM()) % MAX((SELECT COUNT(*) FROM df_items), 1))');
  },
  getFinanceSnapshot: async (key) => {
    await init;
    const row = await get('SELECT data FROM finance_snapshots WHERE key = ?', [key]);
    if (!row) return null;
    try { return JSON.parse(row.data); } catch (_) { return null; }
  },
  saveFinanceSnapshot: async (key, data) => {
    await init;
    await run(
      'INSERT OR REPLACE INTO finance_snapshots (key, data, updated_at) VALUES (?, ?, ?)',
      [key, JSON.stringify(data), Date.now()]
    );
  },
  CURRENCY_NAME,
  CURRENCY_ICON,
  ready: init,
  run,
  all,
  get,
};
