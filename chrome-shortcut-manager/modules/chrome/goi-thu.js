// ── Mô-đun Chrome: gói tiện ích thử nghiệm (phiếu 4b, v1.11.13) — src/devPackages.js + src/extAutomation.js, CLAUDE.md Mục 22 ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi mainWindow → layCuaSoChinh(), __dirname → GOC_APP.
// Gói nằm ở %LOCALAPPDATA%\UP Media\Chrome Manager\goi-tien-ich\<slug>\. Cài / tải lại / gỡ chạy LẦN LƯỢT từng Chrome bằng UI Automation
// (cần máy để yên); Chrome khóa bị bỏ qua; Chrome do app mở thì đóng êm sau khi xong, Chrome đang mở sẵn thì để nguyên.
const { app, BrowserWindow, dialog, screen, Notification } = require('electron');
const path = require('path');
const fs = require('fs');

const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const devPackages = require('../../src/devPackages');
const extAutomation = require('../../src/extAutomation');
const progressMath = require('../../src/progressMath');
const {
  GOC_APP, layCuaSoChinh, lockedBlock, chromeDisplayNames, currentUserDataPath, isChromeRunningForProfile, syncChromeNameFor,
} = require('./chung');

function devPkgBaseDir() { return path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'UP Media', 'Chrome Manager', 'goi-tien-ich'); }
const devPkgState = { running: false, stop: false };
const DEV_PKG_ACTION_LABELS = { install: 'Cài', reload: 'Tải lại', remove: 'Gỡ', 'remove-dups': 'Gỡ bản cũ trùng tên', 'click-icon': 'Bấm biểu tượng' };
let devPkgOverlay = null;
function devPkgEmit(d) {
  const mainWindow = layCuaSoChinh();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('dev-pkg-progress', d);
    if (typeof d.progressRatio === 'number') mainWindow.setProgressBar(Math.max(0, Math.min(1, d.progressRatio)));
  }
  if (devPkgOverlay && !devPkgOverlay.isDestroyed()) devPkgOverlay.webContents.send('dev-pkg-progress', d);
}
async function devPkgShowOverlay() {
  if (!devPkgOverlay || devPkgOverlay.isDestroyed()) {
    const size = { width: 440, height: 240 };
    const area = screen.getPrimaryDisplay().workArea;
    devPkgOverlay = new BrowserWindow({
      ...size,
      x: area.x + area.width - size.width - 16,
      y: area.y + area.height - size.height - 16,
      frame: false,
      alwaysOnTop: true,
      focusable: false,
      skipTaskbar: true,
      show: false,
      resizable: false,
      backgroundColor: '#F5F0E8',
      webPreferences: {
        preload: path.join(GOC_APP, 'preload.js'), contextIsolation: true, nodeIntegration: false,
        additionalArguments: ['--dev-pkg-overlay'],
      },
    });
    devPkgOverlay.setAlwaysOnTop(true, 'screen-saver');
    devPkgOverlay.webContents.on('will-navigate', e => e.preventDefault());
    devPkgOverlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    devPkgOverlay.on('closed', () => { devPkgOverlay = null; });
    await devPkgOverlay.loadFile(path.join(GOC_APP, 'renderer', 'devPkgOverlay.html'));
  }
  devPkgOverlay.showInactive();
}
// Bản ghi gói luôn kèm extId (gói cũ thiếu thì tính lại từ key hoặc thư mục)
function devPkgWithId(p) { return p ? { ...p, extId: devPackages.packageExtId(p) } : null; }
function devPkgFind(slug) { return devPkgWithId(configStore.getDevPackages().find(p => p.slug === slug) || null); }
// patch = null → bỏ mục của Chrome đó; ngược lại ghi đè mục
function devPkgSetEntry(slug, dir, entry) {
  const list = configStore.getDevPackages();
  configStore.saveDevPackages(entry ? devPackages.setProfileStatus(list, slug, dir, entry) : devPackages.removeProfileStatus(list, slug, dir));
}
async function devPkgPickSource(kind, title) {
  const res = await dialog.showOpenDialog(layCuaSoChinh(), kind === 'zip'
    ? { title, properties: ['openFile'], filters: [{ name: 'Gói nén (.zip)', extensions: ['zip'] }] }
    : { title, properties: ['openDirectory'], buttonLabel: 'Chọn thư mục này' });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
}

// 1 Chrome: trả { state, note } — state: xong | bo-qua | bo-qua-khoa | can-lam-tay | loi
async function devPkgRunOne(pkg, action, dir, udp, customUd, chromePath, options, onStep) {
  if (lockedBlock(dir)) return { state: 'bo-qua-khoa', note: 'Chrome đang khóa, không đụng' };
  const profilePath = path.join(udp, dir);
  const at = new Date().toISOString();
  const prev = (pkg.profiles || {})[dir] || {};
  const dupIdsPrev = Array.isArray(prev.dupIds) ? prev.dupIds : [];
  if (action === 'remove-dups' && !dupIdsPrev.length) return { state: 'bo-qua', note: 'Không có bản trùng tên đã ghi nhận' };
  const wasRunning = await isChromeRunningForProfile(dir);
  // Chrome đã đóng thì file hồ sơ là bản đầy đủ: không có gói thì khỏi mở Chrome
  if (!wasRunning && (action === 'reload' || action === 'remove') && !devPackages.detectInstalled(profilePath, pkg.folder)) {
    if (action === 'remove') devPkgSetEntry(pkg.slug, dir, null);
    return { state: 'bo-qua', note: 'Chrome này chưa cài gói (không thấy trong hồ sơ)' };
  }
  const res = await extAutomation.runOnChrome({
    chromePath, userDataDir: customUd, profileDir: dir, profilePath, action, folder: pkg.folder, extName: pkg.name,
    extId: pkg.extId, expectVersion: pkg.version, dupIds: dupIdsPrev,
    clicks: options.clicks, intervalMs: options.intervalMs, closeWhenOpenedByUs: action === 'click-icon' ? !options.keepOpen : true,
    timeoutMs: action === 'click-icon' ? Math.max(90000, options.clicks * options.intervalMs + 60000) : 90000,
    openFn: () => { syncChromeNameFor(dir); shortcuts.openProfile(dir, customUd); },
    onStep,
  });
  const detail = (res.step ? res.step : '') + (res.note ? ': ' + res.note : '');
  const dupIds = Array.isArray(res.dupIds) ? res.dupIds : dupIdsPrev;   // quét lỗi thì giữ danh sách cũ
  const exitNote = /chưa thoát hẳn/.test(res.note || '') ? ' (Chrome chưa thoát hẳn sau 30 giây, không ảnh hưởng kết quả)' : '';
  const shownVer = res.version || pkg.version;
  const verNote = res.version && res.version !== pkg.version ? `Đang chạy bản ${res.version}, gói là ${pkg.version}` : '';
  if (action === 'click-icon' && res.ok) {
    const clickNote = (res.clicks || []).map((item, index) => `Lần ${index + 1}: ${item.popupOpen === true ? 'popup mở' : (item.popupOpen === false ? 'không thấy popup' : 'không đọc được popup')}`).join('; ');
    return { state: 'xong', note: (clickNote || 'Đã bấm biểu tượng') + exitNote, clicks: res.clicks || [] };
  }
  if (res.ok && (action !== 'remove' || res.verified)) {
    if (action === 'remove') { devPkgSetEntry(pkg.slug, dir, null); return { state: 'xong', note: 'Đã gỡ' }; }
    if (action === 'remove-dups') {
      const left = dupIdsPrev.filter(id => !(res.removed || []).includes(id));
      devPkgSetEntry(pkg.slug, dir, { ...prev, at, dupIds: left, note: '', action });
      return { state: 'xong', note: `Đã gỡ ${(res.removed || []).length} bản trùng` + ((res.skipped || []).length ? `, bỏ qua ${res.skipped.length} (${res.skipped.join('; ')})` : '') + exitNote };
    }
    devPkgSetEntry(pkg.slug, dir, { status: devPackages.STATUS.INSTALLED, version: shownVer, at, note: verNote, action, dupIds });
    const base = action === 'install' ? (res.step === 'da-co-san' ? 'Đã có sẵn' : 'Đã cài') : 'Đã tải lại';
    return { state: 'xong', note: base + (verNote ? '. ' + verNote : '') + (dupIds.length ? `. Có ${dupIds.length} bản trùng tên` : '') + exitNote };
  }
  if (action === 'click-icon') return { state: 'can-lam-tay', note: detail };
  if (action === 'install') devPkgSetEntry(pkg.slug, dir, { status: devPackages.STATUS.MANUAL, version: '', at, note: detail, action, dupIds });
  else devPkgSetEntry(pkg.slug, dir, { ...prev, at, note: detail, action });   // tải lại / gỡ hỏng: giữ trạng thái cũ, ghi lý do
  return { state: 'can-lam-tay', note: detail };
}

async function devPkgRunLoop(slug, action, dirs, options) {
  const config = configStore.getConfig();
  const customUd = config.settings?.chromeUserDataPath || null;
  const udp = currentUserDataPath();
  const chromePath = shortcuts.findChrome();
  const counts = {};
  const pkgAtStart = devPkgFind(slug);
  const pkgName = pkgAtStart ? pkgAtStart.name : slug;
  const startedAt = Date.now();
  const doneDurationsMs = [];
  let doneCount = 0;
  const bump = s => { counts[s] = (counts[s] || 0) + 1; };
  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i];
    const chromeStartedAt = Date.now();
    let currentStep = 'mo-chrome';
    const base = { slug, pkgName, action, dir, name: chromeDisplayNames(dir)[0], index: i + 1, total: dirs.length, startedAt, chromeStartedAt };
    const progressPayload = (state, extra = {}, active = true) => {
      const now = Date.now();
      const currentElapsedMs = active ? now - chromeStartedAt : 0;
      const remaining = dirs.length - doneCount;
      const eta = action === 'click-icon' && doneDurationsMs.length === 0
        ? { etaMs: remaining === 0 ? 0 : Math.max(0, 35000 - currentElapsedMs) + Math.max(0, remaining - 1) * 35000, isGuess: true }
        : progressMath.estimateEta({ action, doneDurationsMs, remaining, currentElapsedMs });
      return {
        ...base, state, step: currentStep, stepLabel: extAutomation.STEP_LABELS[currentStep] || '', doneCount,
        elapsedMs: now - startedAt, etaMs: eta.etaMs, etaIsGuess: eta.isGuess,
        progressRatio: dirs.length ? Math.min(1, (doneCount + (active ? 0.35 : 0)) / dirs.length) : 0,
        ...extra,
      };
    };
    if (devPkgState.stop) {
      bump('da-dung');
      doneCount++;
      devPkgEmit(progressPayload('da-dung', { note: 'Đã dừng theo yêu cầu', durationMs: 0 }, false));
      continue;
    }
    devPkgEmit(progressPayload('dang-lam', { note: '' }));
    const ticker = setInterval(() => devPkgEmit(progressPayload('dang-lam', { note: '' })), 1000);
    let out;
    try {
      const pkg = devPkgFind(slug);
      if (!pkg) out = { state: 'loi', note: 'Gói không còn trong app' };
      else out = await devPkgRunOne(pkg, action, dir, udp, customUd, chromePath, options, code => {
        currentStep = code;
        devPkgEmit(progressPayload('dang-lam', { note: '' }));
      });
    } catch (e) {
      out = { state: 'loi', note: e.message };
      try { if (action === 'install') devPkgSetEntry(slug, dir, { status: devPackages.STATUS.ERROR, version: '', at: new Date().toISOString(), note: e.message, action }); } catch { /* bỏ qua */ }
    } finally {
      clearInterval(ticker);
    }
    const durationMs = Date.now() - chromeStartedAt;
    if (!['bo-qua', 'bo-qua-khoa', 'da-dung'].includes(out.state)) doneDurationsMs.push(durationMs);
    doneCount++;
    bump(out.state);
    devPkgEmit(progressPayload(out.state, { ...out, durationMs }, false));
  }
  const elapsedMs = Date.now() - startedAt;
  devPkgEmit({
    slug, pkgName, action, state: 'ket-thuc', counts, stopped: devPkgState.stop, doneCount, total: dirs.length,
    startedAt, elapsedMs, etaMs: 0, etaIsGuess: false, progressRatio: 1, step: '', stepLabel: '', chromeStartedAt: null,
  });
  const mainWindow = layCuaSoChinh();
  if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.setProgressBar(-1); mainWindow.flashFrame(true); }
  const manual = (counts['can-lam-tay'] || 0) + (counts.loi || 0);
  const body = `${counts.xong || 0}/${dirs.length} Chrome xong${manual ? `, ${manual} cần làm tay` : ''}.`;
  if (Notification.isSupported()) new Notification({ title: `Xong ${DEV_PKG_ACTION_LABELS[action] || 'chạy'} gói ${pkgName}`, body }).show();
}

module.exports = function dangKy(handle) {
  handle('dev-pkg-list', async () => ({ success: true, packages: configStore.getDevPackages().map(devPkgWithId), baseDir: devPkgBaseDir(), running: devPkgState.running }));

  handle('dev-pkg-import', async (_, kind) => {
    if (devPkgState.running) return { success: false, error: 'Đang chạy cài đặt, chờ xong rồi nhập gói.' };
    const src = await devPkgPickSource(kind, kind === 'zip' ? 'Chọn file .zip của gói tiện ích' : 'Chọn thư mục gói tiện ích (đã giải nén, có manifest.json)');
    if (!src) return { success: false, cancelled: true };
    const list = configStore.getDevPackages();
    const r = await devPackages.importPackage(src, { baseDir: devPkgBaseDir(), existingSlugs: list.map(p => p.slug) });
    if (!r.ok) return { success: false, error: r.errors.join('; ') };
    const rec = devPackages.makeRecord(r, r.slug, r.folder, new Date().toISOString(), null);
    configStore.saveDevPackages(devPackages.upsertPackage(list, rec));
    return { success: true, slug: r.slug, name: r.name, version: r.version };
  });

  handle('dev-pkg-update', async (_, slug, kind) => {
    if (devPkgState.running) return { success: false, error: 'Đang chạy cài đặt, chờ xong rồi cập nhật gói.' };
    const pkg = devPkgFind(slug);
    if (!pkg) return { success: false, error: 'Không thấy gói này.' };
    const src = await devPkgPickSource(kind, 'Chọn bản mới của gói "' + pkg.name + '"');
    if (!src) return { success: false, cancelled: true };
    const r = await devPackages.importPackage(src, { baseDir: devPkgBaseDir(), slug: pkg.slug, expectName: pkg.name });
    if (!r.ok) return { success: false, error: r.errors.join('; ') };
    const rec = devPackages.makeRecord(r, pkg.slug, r.folder, new Date().toISOString(), pkg);
    configStore.saveDevPackages(devPackages.upsertPackage(configStore.getDevPackages(), rec));
    return { success: true, slug: pkg.slug, name: r.name, version: r.version };
  });

  // Xóa gói khỏi app: chỉ khi không còn Chrome nào ghi "đã cài", hoặc người dùng xác nhận đã gỡ hết (force)
  handle('dev-pkg-delete', async (_, slug, force) => {
    if (devPkgState.running) return { success: false, error: 'Đang chạy cài đặt, chờ xong rồi xóa gói.' };
    const pkg = devPkgFind(slug);
    if (!pkg) return { success: false, error: 'Không thấy gói này.' };
    const n = devPackages.listInstalledDirs(pkg).length;
    if (n > 0 && !force) return { success: false, needConfirm: true, installed: n };
    configStore.saveDevPackages(configStore.getDevPackages().filter(p => p.slug !== slug));
    try { if (pkg.folder && path.dirname(pkg.folder).toLowerCase() === devPkgBaseDir().toLowerCase()) fs.rmSync(pkg.folder, { recursive: true, force: true }); } catch { /* bỏ qua */ }
    return { success: true };
  });

  handle('dev-pkg-stop', async () => { devPkgState.stop = true; return { success: true, running: devPkgState.running }; });

  handle('dev-pkg-run', async (_, slug, action, dirs, rawOptions) => {
    if (devPkgState.running) return { success: false, error: 'Đang có một lượt chạy khác.' };
    if (!['install', 'reload', 'remove', 'remove-dups', 'click-icon'].includes(action)) return { success: false, error: 'Thao tác không hợp lệ.' };
    let options = { clicks: 2, intervalMs: 10000, keepOpen: false };
    if (action === 'click-icon') {
      try { options = extAutomation.normalizeClickOptions(rawOptions); }
      catch (e) { return { success: false, error: e.message }; }
    }
    const pkg = devPkgFind(slug);
    if (!pkg) return { success: false, error: 'Không thấy gói này.' };
    if (action !== 'remove' && !fs.existsSync(pkg.folder)) return { success: false, error: 'Thư mục gói đã mất, hãy nhập lại gói.' };
    const list = Array.from(new Set((Array.isArray(dirs) ? dirs : []).map(String).filter(d => /^(Default|Profile \d+)$/.test(d))));
    if (!list.length) return { success: false, error: 'Không có Chrome nào để chạy.' };
    if (!shortcuts.findChrome()) return { success: false, error: 'Không tìm thấy Google Chrome.' };
    devPkgState.running = true; devPkgState.stop = false;
    try { await devPkgShowOverlay(); } catch (e) { console.error('[dev-pkg] Không mở được khung tiến trình', e); }
    devPkgRunLoop(slug, action, list, options)
      .catch(e => {
        devPkgEmit({ slug, pkgName: pkg.name, action, state: 'ket-thuc', counts: {}, error: e.message, doneCount: 0, total: list.length, startedAt: null, elapsedMs: 0, etaMs: 0, etaIsGuess: false, progressRatio: 1, step: '', stepLabel: '', chromeStartedAt: null });
        const mainWindow = layCuaSoChinh();
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setProgressBar(-1);
      })
      .finally(() => { devPkgState.running = false; });
    return { success: true, started: true, total: list.length };
  });
};
