// ── Mô-đun Chrome: hồ sơ (quét, lối tắt, mở Chrome, tên, nhóm, avatar, bộ nhớ đệm, cửa sổ, lịch sử) ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi lockSvc → chung.lockSvc, mainWindow → layCuaSoChinh().
const { dialog } = require('electron');
const fs = require('fs');
const { exec } = require('child_process');

const chromeProfiles = require('../../src/chromeProfiles');
const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const storage = require('../../src/storage');
const history = require('../../src/history');
const accounts = require('../../src/accounts');
const chromeWindows = require('../../src/chromeWindows');
const chung = require('./chung');
const {
  layCuaSoChinh, lockedBlock, dirOfPath, getRunningProfileDirs, isChromeRunningForProfile, syncChromeNameFor,
} = chung;

module.exports = function dangKy(handle) {
  // Scan
  handle('scan-profiles', async () => {
    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    const { profiles, userDataPath, machineCount, machineProfiles, missing } = chromeProfiles.scanProfiles(customPath);
    configStore.saveSettings({ chromeUserDataPath: userDataPath });

    return {
      profiles: profiles.map((p, idx) => {
        const saved = config.profiles?.[p.profileDirectory] || {};
        const groups = saved.groups || (saved.group ? [saved.group] : []);
        const shortcutName = saved.shortcutName || p.chromeProfileName || p.profileDirectory;
        return {
          ...p,
          displayIndex: p.profileDirectory === 'Default' ? 0 : (parseInt(p.profileDirectory.replace('Profile ', '')) || idx + 1),
          shortcutName,
          groups,
          subGroups: saved.subGroups || {},
          notes: saved.notes || '',
          pinned: saved.pinned || false,
          hasShortcut: shortcuts.shortcutExists(shortcutName),
          cacheSize: null,
          googleAccounts: accounts.getGoogleAccounts(p.profilePath),
        };
      }).map(p => (chung.lockSvc ? chung.lockSvc.redactProfile(p) : p)),   // Chrome đang khóa: ẩn ghi chú, email
      userDataPath,
      machineCount,
      machineProfiles,
      missing,
    };
  });

  handle('save-profile-config', async (_, profileDirectory, data) => {
    const lockSvc = chung.lockSvc;
    if (lockSvc && data && typeof data === 'object') {
      // Chrome đang khóa (chưa mở khóa): chỉ cho ghim / bỏ ghim
      if (lockSvc.isBlocked(profileDirectory) && Object.keys(data).some(k => k !== 'pinned')) return lockedBlock(profileDirectory);
      // Thêm / gỡ nhóm ĐANG KHÓA phải qua lock-add-member / lock-remove-member (cần mã nhóm)
      if (Array.isArray(data.groups)) {
        const saved = (configStore.getConfig().profiles || {})[profileDirectory] || {};
        const before = new Set(saved.groups || []), after = new Set(data.groups);
        const lockedGroups = Object.keys(lockSvc.state().groupLocks || {});
        const touched = lockedGroups.filter(g => before.has(g) !== after.has(g));
        if (touched.length) return { success: false, code: 'LOCKED_GROUP', group: touched[0], error: `Nhóm "${touched[0]}" đang khóa — cần mã nhóm để thêm hoặc gỡ Chrome.` };
      }
    }
    return configStore.saveProfileConfig(profileDirectory, data);
  });

  handle('check-duplicate-name', async (_, profileDirectory, name) => {
    if (!name || !name.trim()) return { isDuplicate: false };
    const config = configStore.getConfig();
    const profiles = config.profiles || {};
    for (const [dir, p] of Object.entries(profiles)) {
      if (dir === profileDirectory) continue;
      if ((p.shortcutName || '').trim().toLowerCase() === name.trim().toLowerCase()) {
        return { isDuplicate: true, conflictDir: dir, conflictName: p.shortcutName };
      }
    }
    return { isDuplicate: false };
  });

  handle('delete-chrome-profile', async (_, profilePath, profileDirectory, displayName) => {
    const lockSvc = chung.lockSvc;
    if (lockSvc && (lockSvc.isLocked(profileDirectory) || lockSvc.isLocked(dirOfPath(profilePath)))) {
      return { success: false, locked: true, error: 'Chrome này đang khóa — cần mã CEO gỡ khóa trước khi xóa.' };
    }
    const running = await isChromeRunningForProfile(profileDirectory);
    if (running) {
      await dialog.showMessageBox(layCuaSoChinh(), {
        type: 'warning',
        title: 'Chrome đang mở',
        message: `Không thể xóa — Chrome đang chạy profile "${displayName}"`,
        detail: 'Vui lòng đóng Chrome trước rồi thử lại.\nBấm nút "Đóng tất cả Chrome" trên toolbar để tắt tất cả.',
        buttons: ['OK']
      });
      return { success: false, cancelled: true };
    }

    const { response } = await dialog.showMessageBox(layCuaSoChinh(), {
      type: 'warning',
      title: 'Xác nhận xóa profile',
      message: `Xóa tài khoản Chrome "${displayName}"?`,
      detail: `Hành động này sẽ XÓA VĨNH VIỄN tất cả dữ liệu của tài khoản này bao gồm: lịch sử duyệt web, cookie, mật khẩu đã lưu, bookmark...\n\nThư mục: ${profilePath}`,
      buttons: ['Hủy bỏ', 'XÓA VĨNH VIỄN'],
      defaultId: 0,
      cancelId: 0
    });

    if (response !== 1) return { success: false, cancelled: true };

    try {
      if (fs.existsSync(profilePath)) fs.rmSync(profilePath, { recursive: true, force: true });
      configStore.deleteProfileConfig(profileDirectory);
      // Sửa gốc: dọn luôn tên profile khỏi Local State để Chrome không còn nhớ (tránh sinh "profile ma")
      try {
        const udp = chromeProfiles.findUserDataPath(configStore.getConfig().settings?.chromeUserDataPath || null);
        if (udp) chromeProfiles.removeProfilesFromLocalState(udp, [profileDirectory]);
      } catch { /* best-effort */ }
      return { success: true };
    } catch (err) {
      return { success: false, error: 'Không xóa được: ' + err.message };
    }
  });

  // Dọn "profile ma": đóng toàn bộ Chrome rồi xóa các entry Chrome còn nhớ nhưng thư mục đã mất
  handle('clean-ghost-profiles', async () => {
    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    // Phải đóng hẳn Chrome để Chrome không ghi đè lại Local State
    await new Promise(resolve => { exec('taskkill /F /IM chrome.exe /T', () => resolve()); });
    await new Promise(r => setTimeout(r, 800));
    let userDataPath, missing;
    try { ({ userDataPath, missing } = chromeProfiles.scanProfiles(customPath)); }
    catch (err) { return { success: false, error: err.message }; }
    const dirs = (missing || []).map(m => m.profileDirectory);
    if (!dirs.length) return { success: true, removed: 0 };
    const res = chromeProfiles.removeProfilesFromLocalState(userDataPath, dirs);
    for (const d of dirs) configStore.deleteProfileConfig(d);
    return { success: res.ok, removed: res.removed || 0, error: res.error || null };
  });

  handle('kill-all-chrome', async () => {
    if (chung.lockSvc) chung.lockSvc.relockAll();   // đóng hết Chrome → Chrome đang mở khóa khóa lại ngay
    return new Promise(resolve => {
      exec('taskkill /F /IM chrome.exe /T', (err, stdout, stderr) => {
        const output = (stdout + stderr).toLowerCase();
        const notFound = output.includes('not found') || output.includes('không tìm thấy') || (err && err.code === 128);
        resolve({ success: true, notFound });
      });
    });
  });

  handle('create-shortcut', async (_, profileDirectory, shortcutName) => {
    if (chung.lockSvc && chung.lockSvc.isLocked(profileDirectory)) return { success: false, locked: true, error: 'Chrome đang khóa — không tạo shortcut ngoài Desktop (để không mở vòng qua app).' };
    try {
      const lnkPath = shortcuts.createShortcut({ profileDirectory, shortcutName });
      return { success: true, path: lnkPath };
    } catch (err) {
      if (err.message === 'CHROME_NOT_FOUND')
        return { success: false, error: 'Không tìm thấy Google Chrome trên máy.' };
      return { success: false, error: 'Không tạo được shortcut. Thử chạy app bằng quyền Administrator.' };
    }
  });

  handle('delete-shortcut', async (_, shortcutName) => {
    try {
      return { success: true, deleted: shortcuts.deleteShortcut(shortcutName) };
    } catch {
      return { success: false, error: 'Không xóa được shortcut.' };
    }
  });

  handle('open-profile', async (_, profileDirectory, opts) => {
    const blocked = lockedBlock(profileDirectory);
    if (blocked) return blocked;
    try {
      // Chrome đã mở sẵn profile này → đưa cửa sổ của nó lên trước thay vì mở chồng (trừ khi ép mở).
      // Không thấy cửa sổ nào (profile còn chạy ngầm) → mở cửa sổ mới như bình thường.
      if (!(opts && opts.force) && await isChromeRunningForProfile(profileDirectory)) {
        const f = await chromeWindows.focusProfileWindow(profileDirectory);
        if (!f.notFound) return { success: true, alreadyOpen: true, focused: !!f.success };
      }
      const config = configStore.getConfig();
      const userDataPath = config.settings?.chromeUserDataPath || null;
      syncChromeNameFor(profileDirectory);   // Hướng A: đồng bộ tên trước khi mở
      shortcuts.openProfile(profileDirectory, userDataPath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message === 'CHROME_NOT_FOUND' ? 'Không tìm thấy Google Chrome.' : 'Không mở được profile.' };
    }
  });

  // Trả về danh sách profile-directory đang được Chrome mở (chữ thường)
  handle('get-running-profiles', async () => {
    return Array.from(await getRunningProfileDirs());
  });

  // Hướng A (thủ công): đồng bộ tên tất cả profile lên Chrome — đóng Chrome trước cho chắc
  handle('sync-all-profile-names', async () => {
    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    await new Promise(resolve => { exec('taskkill /F /IM chrome.exe /T', () => resolve()); });
    await new Promise(r => setTimeout(r, 900));
    let userDataPath, profiles;
    try { ({ userDataPath, profiles } = chromeProfiles.scanProfiles(customPath)); }
    catch (err) { return { success: false, error: err.message }; }
    let count = 0;
    for (const p of (profiles || [])) {
      const name = config.profiles?.[p.profileDirectory]?.shortcutName;
      if (name && chromeProfiles.applyProfileName(userDataPath, p.profileDirectory, name)) count++;
    }
    return { success: true, count };
  });

  // Hướng B: đưa cửa sổ Chrome của 1 profile lên trước màn hình (tìm đúng cửa sổ theo thuộc tính Windows của từng cửa sổ;
  // "Profile 1" không dính "Profile 14"; cửa sổ đang phóng to giữ nguyên) — src/chromeWindows.js
  handle('focus-profile-window', async (_, profileDirectory) => {
    const dir = String(profileDirectory || '');
    if (!dir) return { success: false };
    const blocked = lockedBlock(dir);
    if (blocked) return blocked;
    return chromeWindows.focusProfileWindow(dir);
  });

  handle('open-profile-url', async (_, profileDirectory, url) => {
    const blocked = lockedBlock(profileDirectory);
    if (blocked) return blocked;
    try {
      const config = configStore.getConfig();
      const userDataPath = config.settings?.chromeUserDataPath || null;
      syncChromeNameFor(profileDirectory);
      shortcuts.openProfileWithUrl(profileDirectory, url, userDataPath);
      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  handle('open-profiles-batch', async (_, profileDirectories) => {
    const config = configStore.getConfig();
    const userDataPath = config.settings?.chromeUserDataPath || null;
    const running = await getRunningProfileDirs();   // bỏ qua profile đã mở sẵn
    let ok = 0, fail = 0, skipped = 0, lockedSkipped = 0;
    for (const dir of profileDirectories) {
      if (chung.lockSvc && chung.lockSvc.isBlocked(dir)) { lockedSkipped++; continue; }   // Chrome đang khóa chưa nhập mã
      if (running.has(String(dir).toLowerCase())) { skipped++; continue; }
      try { syncChromeNameFor(dir); shortcuts.openProfile(dir, userDataPath); ok++; await new Promise(r => setTimeout(r, 350)); }
      catch { fail++; }
    }
    return { success: true, ok, fail, skipped, lockedSkipped };
  });

  handle('check-shortcut-exists', async (_, name) => shortcuts.shortcutExists(name));

  handle('pick-user-data-folder', async () => {
    const result = await dialog.showOpenDialog(layCuaSoChinh(), {
      title: 'Chọn thư mục Chrome User Data',
      properties: ['openDirectory'],
      buttonLabel: 'Chọn thư mục này'
    });
    if (result.canceled || !result.filePaths.length) return null;
    const chosen = result.filePaths[0];
    configStore.saveSettings({ chromeUserDataPath: chosen });
    return chosen;
  });

  handle('get-groups', async () => configStore.getGroups());
  handle('save-groups', async (_, groups, code) => {
    const lockSvc = chung.lockSvc;
    // Nhóm bị xóa khỏi danh sách: nhóm đang khóa cần mã CEO (cảnh báo của nhóm đi theo)
    if (lockSvc) {
      const removed = (configStore.getGroups() || []).filter(g => !(groups || []).includes(g));
      const r = lockSvc.deleteGroups(code, removed);
      if (!r.success) {
        const st = lockSvc.state();
        const guarded = removed.filter(g => st.groupLocks[g] || (st.warnings.groups[g] || {}).code);
        return { ...r, needCode: true, needCeo: guarded.some(g => st.groupLocks[g]), groups: guarded };
      }
    }
    return configStore.saveGroups(groups);
  });
  handle('get-group-subs', async () => configStore.getGroupSubs());
  handle('save-group-subs', async (_, groupSubs) => configStore.saveGroupSubs(groupSubs));

  handle('create-chrome-profile', async (_, friendlyName, groups, subGroups, notes) => {
    try {
      const config = configStore.getConfig();
      const { userDataPath } = chromeProfiles.scanProfiles(config.settings?.chromeUserDataPath || null);
      const newDir = chromeProfiles.getNextProfileDirectory(userDataPath);
      const saveData = {};
      if (friendlyName && friendlyName.trim()) saveData.shortcutName = friendlyName.trim();
      // Nhóm đang khóa không gán thẳng được (cần mã nhóm) → bỏ ra, báo lại cho giao diện
      const lockedNow = new Set(chung.lockSvc ? Object.keys(chung.lockSvc.state().groupLocks || {}) : []);
      const strippedLockedGroups = (groups || []).filter(g => lockedNow.has(g));
      groups = (groups || []).filter(g => !lockedNow.has(g));
      if (Array.isArray(groups) && groups.length) saveData.groups = groups;
      if (subGroups && Object.keys(subGroups).length) saveData.subGroups = subGroups;
      if (notes && notes.trim()) saveData.notes = notes.trim();
      if (Object.keys(saveData).length) configStore.saveProfileConfig(newDir, saveData);
      shortcuts.openProfile(newDir, userDataPath);
      return { success: true, profileDirectory: newDir, strippedLockedGroups };
    } catch (err) {
      return { success: false, error: err.message === 'CHROME_NOT_FOUND' ? 'Không tìm thấy Google Chrome.' : err.message };
    }
  });

  handle('get-avatar-data-url', async (_, avatarPath) => {
    try {
      if (!avatarPath || !fs.existsSync(avatarPath)) return null;
      return 'data:image/png;base64,' + fs.readFileSync(avatarPath).toString('base64');
    } catch { return null; }
  });

  handle('get-cache-size', async (_, profilePath) => storage.getProfileCacheSize(profilePath));

  handle('get-all-cache-sizes', async () => {
    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    const { profiles } = chromeProfiles.scanProfiles(customPath);
    const result = {};
    for (const p of profiles) result[p.profileDirectory] = storage.getProfileCacheSize(p.profilePath);
    return result;
  });

  handle('clear-cache', async (_, profilePath) => {
    try {
      const freed = storage.clearProfileCache(profilePath);
      return { success: true, freed, freedText: storage.formatBytes(freed) };
    } catch (err) {
      return { success: false, error: 'Không xóa được cache: ' + err.message };
    }
  });

  handle('clear-all-cache', async () => {
    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    const { profiles } = chromeProfiles.scanProfiles(customPath);
    let totalFreed = 0, errorCount = 0;
    for (const p of profiles) {
      try { totalFreed += storage.clearProfileCache(p.profilePath); }
      catch { errorCount++; }
    }
    return { success: true, freed: totalFreed, freedText: storage.formatBytes(totalFreed), errorCount };
  });

  handle('rename-group-in-profiles', async (_, oldName, newName, code) => {
    if (chung.lockSvc) {
      const r = chung.lockSvc.renameGroup(code, oldName, newName);   // nhóm khóa cần mã nhóm / mã CEO
      if (!r.success) return r;
    }
    return configStore.renameGroupInProfiles(oldName, newName);
  });

  handle('get-profile-history', async (_, profilePath) => {
    if (lockedBlock(dirOfPath(profilePath))) return [];
    return history.getProfileHistory(profilePath, 25);
  });
};
