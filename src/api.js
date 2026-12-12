const sqlite3 = require('sqlite3');
const fs = require('fs');
const path = require('path');
const { onCleanup } = require('./restart');

const dbPath = path.resolve(__dirname, '../dictionary.db');
const WORD_CACHE_MAX = 2000;
const wordCache = new Map();

let db = null;
let dbOpenPromise;

if (fs.existsSync(dbPath)) {
  dbOpenPromise = new Promise((resolve) => {
    const instance = new sqlite3.Database(dbPath, sqlite3.OPEN_READONLY, (err) => {
      if (err) {
        console.error('[Dictionary] Cannot open dictionary.db:', err.message);
        resolve(false);
      } else {
        db = instance;
        resolve(true);
      }
    });
  });
} else {
  console.warn('[Dictionary] dictionary.db not found. Word validation disabled.');
  dbOpenPromise = Promise.resolve(false);
}

onCleanup(() => new Promise((resolve) => {
  if (!db) return resolve();
  db.close(() => resolve());
}));

function setCache(key, value) {
  if (wordCache.size >= WORD_CACHE_MAX) {
    wordCache.delete(wordCache.keys().next().value);
  }
  wordCache.set(key, value);
}

module.exports = {
  isValidWord: async (word) => {
    const key = word.trim().toLowerCase();
    if (!key) return false;

    const ready = await dbOpenPromise;
    if (!ready || !db) return false;

    if (wordCache.has(key)) {
      const cached = wordCache.get(key);
      wordCache.delete(key);
      wordCache.set(key, cached);
      return cached;
    }

    return new Promise((resolve) => {
      db.get(`SELECT 1 FROM words WHERE word = ? AND lang_code = 'vi' LIMIT 1`, [key], (err, row) => {
        if (err) {
          console.error('[Dictionary] Query error:', err.message);
          resolve(false);
        } else {
          const valid = !!row;
          setCache(key, valid);
          resolve(valid);
        }
      });
    });
  },
};
