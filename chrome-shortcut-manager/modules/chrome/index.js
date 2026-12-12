// ── Mô-đun Chrome (ucp v2.1.0): quản lý hồ sơ Chrome — toàn bộ chức năng có từ bản 2.0 ──
// Lõi gọi activate(ctx) sau khi tự nâng quyền (ensureElevated) và trước khi tạo cửa sổ chính, nên mọi kênh IPC
// có sẵn trước khi giao diện chạy (như main.js cũ đăng ký kênh ngay khi nạp).
// Thứ tự giữ như main.js cũ: dịch vụ khóa khởi tạo trước, máy chủ nội bộ extHost khởi động sau (chạy nền).
const chung = require('./chung');

const NHOM_KENH = [
  require('./ho-so'),
  require('./tien-ich'),
  require('./goi-thu'),
  require('./excel'),
  require('./cookie'),
  require('./mang-xa-hoi'),
  require('./khoa'),
];

async function activate(ctx) {
  chung.ctx = ctx;
  chung.initLockService();
  const handle = (kenh, fn) => ctx.ipc.handle(kenh, fn);
  for (const dangKy of NHOM_KENH) dangKy(handle);
  // Khởi động localhost host cho tiện ích tự đóng gói (main.js cũ chạy sau khi tạo cửa sổ; lỗi được nuốt bên trong)
  setImmediate(() => { chung.khoiDongExtHost(); });
}

module.exports = { activate };
