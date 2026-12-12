// ── Kênh IPC của lõi (ucp v2.1.0) ──
// Tách khỏi main.js để test gọi được (main.js tự chạy app khi require).
// Kênh cũ chuyển nguyên văn: check-for-updates, get-version, get-system-info, open-external, get-settings,
// get-auto-launch, set-auto-launch, get-auto-elevate, set-auto-elevate.
// Kênh mới: core-trang-thai-mo-dun, kho-doc, kho-ghi.
const os = require('os');

// Không gian trạng thái renderer được đọc, ghi qua kho-doc / kho-ghi
const KHONG_GIAN_RENDERER = ['chrome-giao-dien'];

const KENH_LOI = [
  'check-for-updates', 'get-version', 'get-system-info', 'open-external', 'get-settings',
  'get-auto-launch', 'set-auto-launch', 'get-auto-elevate', 'set-auto-elevate',
  'core-trang-thai-mo-dun', 'kho-doc', 'kho-ghi',
];

function kiemKhongGianRenderer(khongGian) {
  if (!KHONG_GIAN_RENDERER.includes(khongGian)) throw new Error(`Giao diện không được dùng không gian trạng thái "${khongGian}".`);
}

// handle(kenh, fn): hàm đăng ký (bộ nạp mô-đun → handleLoi, để mô-đun không đăng ký trùng kênh lõi)
function dangKyKenhLoi({ handle, app, shell, configStore, autoUpdater, layTrangThaiCapNhat = () => null, trangThaiMoDun = () => [], kho }) {
  // Kiểm tra cập nhật thủ công (nút trong Cài đặt)
  handle('check-for-updates', async () => {
    if (!app.isPackaged) return { ok: false, dev: true, current: app.getVersion() };
    try {
      const r = await autoUpdater.checkForUpdates();
      const latest = r && r.updateInfo ? r.updateInfo.version : null;
      const current = app.getVersion();
      const hasUpdate = !!(latest && latest !== current);
      return { ok: true, current, latest, hasUpdate, state: layTrangThaiCapNhat() };
    } catch (err) {
      return { ok: false, error: (err && err.message) || String(err), current: app.getVersion() };
    }
  });

  // Thông tin tài nguyên máy — dùng cho khuyến nghị chế độ Basic/Pro
  handle('get-system-info', async () => {
    const cpus = os.cpus() || [];
    return {
      totalRAM: os.totalmem(),
      freeRAM: os.freemem(),
      cpuCount: cpus.length,
      cpuModel: cpus[0] ? cpus[0].model : '',
      platform: process.platform,
    };
  });

  handle('get-version', async () => app.getVersion());

  // Mở link ngoài bằng trình duyệt mặc định (dùng cho danh sách tiện ích UP Media trên Store)
  handle('open-external', async (_, url) => {
    try {
      if (!/^https:\/\//i.test(String(url || ''))) return { success: false, error: 'URL không hợp lệ' };
      await shell.openExternal(url);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });
  handle('get-settings', async () => configStore.getConfig().settings || {});

  // Bật/tắt khởi động cùng Windows
  handle('get-auto-launch', async () => {
    try { return app.getLoginItemSettings().openAtLogin; }
    catch { return false; }
  });
  handle('set-auto-launch', async (_, enabled) => {
    try {
      app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath });
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Bật/tắt tự chạy dưới quyền Administrator (mặc định BẬT)
  handle('get-auto-elevate', async () => {
    const settings = configStore.getConfig().settings || {};
    return settings.autoElevate !== false;
  });
  handle('set-auto-elevate', async (_, enabled) => {
    const success = configStore.saveSettings({ autoElevate: !!enabled });
    return { success };
  });

  // ── Kênh mới của lõi ──
  handle('core-trang-thai-mo-dun', async () => trangThaiMoDun());
  handle('kho-doc', async (_, khongGian, khoa, macDinh) => {
    kiemKhongGianRenderer(khongGian);
    return kho.doc(khongGian, khoa, macDinh);
  });
  handle('kho-ghi', async (_, khongGian, khoa, giaTri) => {
    kiemKhongGianRenderer(khongGian);
    return kho.ghi(khongGian, khoa, giaTri);
  });
}

module.exports = { dangKyKenhLoi, KENH_LOI, KHONG_GIAN_RENDERER };
