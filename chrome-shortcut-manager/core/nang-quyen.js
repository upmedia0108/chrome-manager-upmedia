// ── Tự chạy dưới quyền Administrator (khắc phục lỗi thỉnh thoảng không bắt được Unikey) ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0), không đổi logic.
// Windows chỉ cho tiến trình gõ tiếng Việt vào cửa sổ CÙNG hoặc THẤP hơn mức toàn vẹn (UAC).
// Chạy app ở mức Administrator giúp nó nhận được ký tự Unikey ổn định hơn.
const { exec, execFile } = require('child_process');

function isElevated() {
  return new Promise(resolve => {
    // "net session" chỉ chạy được khi có quyền Administrator → mã lỗi khác 0 nghĩa là chưa nâng quyền
    exec('net session', { windowsHide: true }, err => resolve(!err));
  });
}

// Trả về true nếu được phép tiếp tục chạy tiến trình hiện tại; false nếu đã relaunch bản nâng quyền và cần thoát.
async function ensureElevated({ app, configStore }) {
  if (process.platform !== 'win32') return true;
  if (!app.isPackaged) return true;              // môi trường dev: bỏ qua để không lặp UAC
  if (process.argv.includes('--elevated')) return true; // đã là bản được relaunch
  // Cho phép người dùng tắt tính năng trong Cài đặt
  const settings = configStore.getConfig().settings || {};
  if (settings.autoElevate === false) return true;
  if (await isElevated()) return true;

  return new Promise(resolve => {
    const exe = process.execPath.replace(/'/g, "''");
    const psCmd = `Start-Process -FilePath '${exe}' -ArgumentList '--elevated' -Verb RunAs`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psCmd], err => {
      if (err) {
        // Người dùng bấm "No" ở UAC (hoặc lỗi) → vẫn chạy tiếp bản thường để không mất phần mềm
        resolve(true);
      } else {
        // Đã mở bản nâng quyền → đóng bản thường này
        app.quit();
        resolve(false);
      }
    });
  });
}

module.exports = { isElevated, ensureElevated };
