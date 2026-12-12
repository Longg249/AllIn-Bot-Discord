const fs = require('fs');
const path = require('path');
const { onCleanup } = require('./restart');
const { formatDateTime } = require('./config');

const logDir = path.join(__dirname, '../logs');
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

const stream = fs.createWriteStream(path.join(logDir, 'bot-updates.log'), { flags: 'a' });
stream.on('error', (err) => {
  console.error('[Logger] Write stream error:', err.message);
});

onCleanup(() => new Promise((resolve) => {
  if (stream.closed || stream.destroyed) return resolve();
  stream.end(resolve);
}));

function logUpdate(message) {
  const timestamp = formatDateTime();
  if (!stream.destroyed && stream.writable) {
    stream.write(`[${timestamp}] ${message}\n`);
  }
  console.log(`[${timestamp}] ${message}`);
}

module.exports = { logUpdate };
