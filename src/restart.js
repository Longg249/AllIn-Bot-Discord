let cleanup = [];
let isShuttingDown = false;

function onCleanup(fn) {
  cleanup.push(fn);
}

async function gracefulShutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log('Shutting down gracefully...');

  const forceExit = setTimeout(() => {
    console.error('Graceful shutdown timed out, forcing exit.');
    process.exit(0);
  }, 10000);
  forceExit.unref();

  for (const fn of cleanup) {
    try { await fn(); } catch (e) { console.error('Cleanup error:', e); }
  }
  cleanup = [];
  clearTimeout(forceExit);
  process.exit(0);
}

function restartBot() {
  console.log('Restarting...');
  gracefulShutdown();
}

process.on('SIGTERM', gracefulShutdown);
process.on('SIGINT', gracefulShutdown);

module.exports = { restartBot, onCleanup, gracefulShutdown };
