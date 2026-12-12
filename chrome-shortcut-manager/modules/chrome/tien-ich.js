// ── Mô-đun Chrome: quản lý tiện ích + chính sách (policy) ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi mainWindow → layCuaSoChinh().
const { dialog } = require('electron');
const path = require('path');
const { exec } = require('child_process');

const chromeProfiles = require('../../src/chromeProfiles');
const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const extensions = require('../../src/extensions');
const extHost = require('../../src/extHost');
const { layCuaSoChinh } = require('./chung');

module.exports = function dangKy(handle) {
  // ── Quản lý tiện ích ──────────────────────────────────────
  // 1. Liệt kê tiện ích của 1 profile
  handle('list-profile-extensions', async (_, profilePath) => {
    try { return { success: true, items: extensions.listProfileExtensions(profilePath) }; }
    catch (err) { return { success: false, error: err.message, items: [] }; }
  });

  // Đếm số tiện ích của tất cả profile (cho chế độ hàng tinh gọn)
  handle('count-all-extensions', async () => {
    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    const { profiles } = chromeProfiles.scanProfiles(customPath);
    const result = {};
    for (const p of profiles) {
      try { result[p.profileDirectory] = extensions.listProfileExtensions(p.profilePath).length; }
      catch { result[p.profileDirectory] = 0; }
    }
    return result;
  });

  // 3. Xóa 1 tiện ích khỏi TẤT CẢ profile + chặn tự cài lại (kể cả hàng chờ)
  handle('delete-extension-everywhere', async (_, extId) => {
    if (!/^[a-p]{32}$/.test(extId || '')) return { success: false, error: 'ID tiện ích không hợp lệ' };
    // Đóng Chrome để mở khóa Preferences trước khi sửa
    await new Promise(resolve => { exec('taskkill /F /IM chrome.exe /T', () => resolve()); });
    await new Promise(r => setTimeout(r, 800));

    const config = configStore.getConfig();
    const customPath = config.settings?.chromeUserDataPath || null;
    const { profiles } = chromeProfiles.scanProfiles(customPath);
    let totalRemoved = 0, profilesAffected = 0;
    for (const p of profiles) {
      const { removed } = extensions.removeExtensionIdsFromProfile(p.profilePath, [extId]);
      if (removed > 0) { totalRemoved += removed; profilesAffected++; }
    }

    await extensions.removeQueueForIds([extId]);

    // Cập nhật chính sách: bỏ khỏi forcelist, thêm vào blocklist
    const pol = configStore.getExtPolicy();
    pol.forcelist = pol.forcelist.filter(id => id !== extId);
    delete pol.updateUrls[extId];
    if (!pol.blocklist.includes(extId)) pol.blocklist.push(extId);
    configStore.saveExtPolicy(pol);
    // Gỡ khỏi danh sách tiện ích tự host nếu có
    const exts = configStore.getExternalExtensions().filter(e => e.id !== extId);
    configStore.saveExternalExtensions(exts);
    await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);

    return { success: true, totalRemoved, profilesAffected };
  });

  // 2B. Nhân bản 1 tiện ích ra TẤT CẢ Chrome qua chính sách force-install
  handle('copy-extension-to-all', async (_, extId) => {
    if (!/^[a-p]{32}$/.test(extId || '')) return { success: false, error: 'ID tiện ích không hợp lệ' };
    const pol = configStore.getExtPolicy();
    pol.blocklist = pol.blocklist.filter(id => id !== extId);
    if (!pol.forcelist.includes(extId)) pol.forcelist.push(extId);
    configStore.saveExtPolicy(pol);
    const verify = await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);
    const written = (verify.idsWritten || []).includes(extId);
    return {
      success: written,
      hkcuOk: verify.hkcuOk, hklmOk: verify.hklmOk,
      error: written ? null : 'Không ghi được policy vào registry. Thử chạy phần mềm bằng quyền Administrator.',
    };
  });

  // Danh sách chính sách hiện tại (để UI hiển thị / gỡ)
  handle('get-ext-policy', async () => configStore.getExtPolicy());
  handle('clear-ext-policy-entry', async (_, extId) => {
    const pol = configStore.getExtPolicy();
    pol.forcelist = pol.forcelist.filter(id => id !== extId);
    pol.blocklist = pol.blocklist.filter(id => id !== extId);
    delete pol.updateUrls[extId];
    configStore.saveExtPolicy(pol);
    await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);
    return { success: true };
  });

  // P2: Nhập tiện ích NGOÀI STORE hàng loạt — đóng gói thư mục → host → force-install
  handle('install-external-extension', async () => {
    const chromePath = shortcuts.findChrome();
    if (!chromePath) return { success: false, error: 'Không tìm thấy Google Chrome.' };
    if (!extHost.getPort()) return { success: false, error: 'Máy chủ nội bộ chưa sẵn sàng. Mở lại phần mềm rồi thử lại.' };

    const res = await dialog.showOpenDialog(layCuaSoChinh(), {
      title: 'Chọn thư mục tiện ích (đã giải nén, có manifest.json)',
      properties: ['openDirectory'],
      buttonLabel: 'Chọn thư mục này',
    });
    if (res.canceled || !res.filePaths.length) return { success: false, cancelled: true };

    let packed;
    try { packed = await extHost.packAndHost(chromePath, res.filePaths[0]); }
    catch (err) { return { success: false, error: err.message }; }

    // Lưu vào danh sách tự host + policy force-install với update URL nội bộ
    const exts = configStore.getExternalExtensions().filter(e => e.id !== packed.id);
    exts.push({ id: packed.id, version: packed.version, folder: res.filePaths[0], name: path.basename(res.filePaths[0]) });
    configStore.saveExternalExtensions(exts);

    const pol = configStore.getExtPolicy();
    pol.blocklist = pol.blocklist.filter(id => id !== packed.id);
    if (!pol.forcelist.includes(packed.id)) pol.forcelist.push(packed.id);
    pol.updateUrls[packed.id] = packed.updateUrl;
    configStore.saveExtPolicy(pol);
    const verify = await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);

    const written = (verify.idsWritten || []).includes(packed.id);
    return {
      success: written,
      id: packed.id, version: packed.version,
      error: written ? null : 'Không ghi được policy vào registry. Thử chạy phần mềm bằng quyền Administrator.',
    };
  });
};
