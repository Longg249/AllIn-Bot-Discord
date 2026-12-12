const { execFile } = require('child_process');
const { promisify } = require('util');
const { restartBot } = require('./restart');
const { logUpdate } = require('./logger');

const execFileAsync = promisify(execFile);
let isUpdating = false;

/**
 * Kiểm tra cập nhật và khởi động lại nếu có
 */
async function checkForUpdatesAndRestart() {
  if (isUpdating) return;
  isUpdating = true;
  logUpdate('🔄 [Polling] Kiểm tra cập nhật mới...');
  try {
    // 1. Fetch từ remote (non-blocking)
    await execFileAsync('git', ['fetch', 'origin', 'main'], { timeout: 30000 });

    // 2. So sánh local với remote
    const [{ stdout: localOut }, { stdout: remoteOut }] = await Promise.all([
      execFileAsync('git', ['rev-parse', 'HEAD'], { timeout: 5000 }),
      execFileAsync('git', ['rev-parse', 'origin/main'], { timeout: 5000 }),
    ]);

    if (localOut.trim() !== remoteOut.trim()) {
      logUpdate('✨ [Polling] Phát hiện cập nhật mới! Đang tiến hành update...');

      // 3. Update
      await execFileAsync('git', ['pull', 'origin', 'main'], { timeout: 60000 });

      // 4. Restart
      logUpdate('✅ [Polling] Cập nhật thành công. Khởi động lại bot sau 5 giây...');
      setTimeout(() => restartBot(), 5000);
    } else {
      logUpdate('✅ [Polling] Bot đã ở phiên bản mới nhất.');
    }
  } catch (e) {
    logUpdate('❌ [Polling] Lỗi khi kiểm tra cập nhật: ' + e.message);
  } finally {
    isUpdating = false;
  }
}

module.exports = { checkForUpdatesAndRestart };
