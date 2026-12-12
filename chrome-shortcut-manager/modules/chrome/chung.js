// ── Phần dùng chung của mô-đun Chrome (ucp v2.1.0) ──
// Chuyển nguyên văn từ main.js: dịch vụ khóa, kiểm khóa, đường dẫn User Data, Chrome đang mở, đồng bộ tên,
// khởi động máy chủ nội bộ extHost. Chỉ sửa đủ để chạy ở chỗ mới (đường dẫn require, cửa sổ chính lấy qua ctx).
const { app, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

// Gốc app (chrome-shortcut-manager/): mã trong modules/chrome/ nằm sâu 2 cấp
const GOC_APP = path.join(__dirname, '..', '..');

const chromeProfiles = require('../../src/chromeProfiles');
const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const extensions = require('../../src/extensions');
const extHost = require('../../src/extHost');
const chromeWindows = require('../../src/chromeWindows');
const locks = require('../../src/locks');
const { createLockService } = require('../../src/lockService');

const chung = {
  GOC_APP,
  ctx: null,
  lockSvc: null,
  // Chờ cookie do extension gửi về, khớp theo token
  pendingCookieCaptures: new Map(),
};

// Cửa sổ chính của app (lõi tạo; mô-đun lấy qua ctx)
function layCuaSoChinh() { return chung.ctx && chung.ctx.layCuaSoChinh ? chung.ctx.layCuaSoChinh() : undefined; }

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

// ── Khóa Chrome bằng mã (v1.11) — xem src/locks.js, src/lockService.js, CLAUDE.md Mục 20 ──
// Dữ liệu khóa: <userData>/locks.json (chính) + %LOCALAPPDATA%\UP Media\Chrome Manager\locks-backup.json (dự phòng)
// + dấu niêm phong HKCU\Software\UP Media\Chrome Manager → LockSeal; khóa niêm phong <userData>/lock.key (DPAPI qua safeStorage).
const LOCK_REG_KEY = 'HKCU\\Software\\UP Media\\Chrome Manager';
function lockSealStore() {
  return {
    read() {
      if (process.platform !== 'win32') return null;
      try {
        const out = execFileSync('reg', ['query', LOCK_REG_KEY, '/v', 'LockSeal'], { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const m = /LockSeal\s+REG_SZ\s+(\S+)/.exec(out || '');
        return m ? m[1] : null;
      } catch { return null; }
    },
    write(v) {
      if (process.platform !== 'win32') return;
      execFileSync('reg', ['add', LOCK_REG_KEY, '/v', 'LockSeal', '/t', 'REG_SZ', '/d', v, '/f'], { windowsHide: true, stdio: 'ignore' });
    },
  };
}
// Khóa bí mật + mỏ neo (bộ đếm, băm mã CEO / mã khẩn cấp) — chuỗi JSON, mã hóa Windows DPAPI qua safeStorage
function lockKeyStore(file) {
  return {
    load() {
      let buf;
      try { buf = fs.readFileSync(file); } catch { return null; }
      try { return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8'); }
      catch { return null; }
    },
    save(str) {
      const text = String(str);
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : Buffer.from(text, 'utf8'));
      fs.renameSync(tmp, file);
    },
  };
}
// Tên Chrome (tên đặt trong app → tên trong Chrome → thư mục) cho tin nhắn cấp mã + xóa shortcut
function chromeDisplayNames(dir) {
  const saved = (configStore.getConfig().profiles || {})[dir] || {};
  const names = [saved.shortcutName];
  try {
    const udp = chromeProfiles.findUserDataPath(configStore.getConfig().settings?.chromeUserDataPath || null);
    const ls = JSON.parse(fs.readFileSync(path.join(udp, 'Local State'), 'utf8'));
    names.push(ls?.profile?.info_cache?.[dir]?.name);
  } catch { /* bỏ qua */ }
  names.push(dir);
  return [...new Set(names.filter(Boolean))];
}
function initLockService() {
  const userData = app.getPath('userData');
  const store = locks.createLockStore({
    primaryPath: path.join(userData, 'locks.json'),
    mirrorPath: path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'UP Media', 'Chrome Manager', 'locks-backup.json'),
    keyStore: lockKeyStore(path.join(userData, 'lock.key')),
    sealStore: lockSealStore(),
  });
  chung.lockSvc = createLockService({
    store, configStore,
    getUserDataPath: () => currentUserDataPath(),
    getLoadedDirs: udp => chromeWindows.getLoadedProfileDirs(udp),
    listWindows: () => chromeWindows.listChromeWindows(),
    deleteShortcutsForDir: dir => { for (const n of chromeDisplayNames(dir)) { try { shortcuts.deleteShortcut(n); } catch { /* bỏ qua */ } } },
    displayName: dir => chromeDisplayNames(dir)[0],
    onChange: () => { const mainWindow = layCuaSoChinh(); if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('locks-changed'); },
  });
  try { chung.lockSvc.reload(); } catch (e) { console.error('[locks] lỗi đọc dữ liệu khóa', e); }
}
// Chrome đang khóa và chưa mở khóa → kết quả trả về cho giao diện
function lockedBlock(dir) {
  const lockSvc = chung.lockSvc;
  if (!lockSvc || !lockSvc.isBlocked(dir)) return null;
  return { success: false, locked: true, lock: lockSvc.lockOf(dir), error: 'Chrome này đang khóa — nhập mã để mở.' };
}
const dirOfPath = p => path.basename(String(p || ''));
// Chrome đang khóa theo tên thư mục HOẶC theo đường dẫn (handler nhận cả hai thì kiểm cả hai)
function blockedAny(dir, profilePath) { return lockedBlock(dir) || (profilePath ? lockedBlock(dirOfPath(profilePath)) : null); }

// Chrome đang mở THEO TỪNG PROFILE (v1.10.6): dò khóa file dữ liệu của profile — xem src/chromeWindows.js.
// Bản cũ đọc dòng lệnh tiến trình chrome.exe → chỉ thấy profile mở ĐẦU TIÊN (Chrome gom mọi profile vào 1 tiến trình).
function currentUserDataPath() {
  return chromeProfiles.findUserDataPath(configStore.getConfig().settings?.chromeUserDataPath || null);
}

// Tập hợp các profile-directory (chữ thường) hiện đang được Chrome mở.
// Dùng để không mở chồng Chrome đã mở sẵn + nhãn "Đang mở" (làm mới mỗi 4 giây — nhẹ, không gọi PowerShell).
async function getRunningProfileDirs() {
  try { return chromeWindows.getLoadedProfileDirs(currentUserDataPath()); }
  catch { return new Set(); }
}

async function isChromeRunningForProfile(profileDirectory) {
  return (await getRunningProfileDirs()).has(String(profileDirectory || '').toLowerCase());
}

// Hướng A: đồng bộ tên thân thiện (shortcutName) lên tên hiển thị của Chrome trước khi mở profile.
// Chỉ chạy khi profile đang đóng (các handler mở đều kiểm tra trước đó), nên an toàn.
function syncChromeNameFor(dir) {
  try {
    const config = configStore.getConfig();
    const udp = chromeProfiles.findUserDataPath(config.settings?.chromeUserDataPath || null);
    const name = config.profiles?.[dir]?.shortcutName;
    if (udp && name) chromeProfiles.applyProfileName(udp, dir, name);
  } catch { /* best-effort */ }
}

// Khởi động localhost host cho tiện ích tự đóng gói; cập nhật lại URL theo port mới
async function khoiDongExtHost() {
  try {
    extHost.init(app.getPath('userData'));
    extHost.onCookies(data => {
      if (!data || !data.token) return;
      const pend = chung.pendingCookieCaptures.get(data.token);
      if (pend) { chung.pendingCookieCaptures.delete(data.token); clearTimeout(pend.timer); pend.resolve(data.cookies || []); }
    });
    const p = await extHost.start(47810);
    extHost.writeTrigger();
    const exts = configStore.getExternalExtensions();
    if (p && exts.length) {
      extHost.rehostAll(exts);
      const pol = configStore.getExtPolicy();
      for (const e of exts) pol.updateUrls[e.id] = extHost.updateUrlFor(e.id);
      configStore.saveExtPolicy(pol);
      await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);
    }
  } catch { /* ignore */ }
}

Object.assign(chung, {
  layCuaSoChinh, copyDirRecursive, chromeDisplayNames, initLockService, lockedBlock, dirOfPath, blockedAny,
  currentUserDataPath, getRunningProfileDirs, isChromeRunningForProfile, syncChromeNameFor, khoiDongExtHost,
});

module.exports = chung;
