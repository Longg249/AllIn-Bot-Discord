const { spawn } = require('child_process');

const bot = spawn('node', ['index.js'], { stdio: 'inherit', shell: true });
const pusher = spawn('node', ['webhook-pusher.js'], { stdio: 'inherit', shell: true });

function shutdown() {
  bot.kill();
  pusher.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
