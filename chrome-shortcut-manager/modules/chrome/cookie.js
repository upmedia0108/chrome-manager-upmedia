// ── Mô-đun Chrome: extension Cookie Facebook + xuất cookie qua localhost ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi __dirname → GOC_APP, pendingCookieCaptures → chung.
const { app, shell } = require('electron');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const extensions = require('../../src/extensions');
const extHost = require('../../src/extHost');
const { GOC_APP, copyDirRecursive, lockedBlock, pendingCookieCaptures } = require('./chung');

module.exports = function dangKy(handle) {
  // Xuất extension "Lấy cookie Facebook" ra Desktop để cài thủ công (load unpacked)
  handle('export-cookie-extension', async () => {
    const srcDir = path.join(GOC_APP, 'assets', 'fb-cookie-extension');
    const destDir = path.join(shortcuts.getDesktopPath(), 'UP Media - FB Cookie Extension');
    try {
      copyDirRecursive(srcDir, destDir);
      shell.openPath(destDir);
      return { success: true, path: destDir };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Đóng gói extension Cookie Facebook thành ZIP sẵn sàng upload lên Chrome Web Store.
  handle('zip-cookie-extension', async () => {
    const srcDir = path.join(GOC_APP, 'assets', 'fb-cookie-extension');
    const destZip = path.join(shortcuts.getDesktopPath(), 'fb-cookie-extension.zip');
    const psQuote = value => `'${String(value).replace(/'/g, "''")}'`;
    const command = [
      `$src = ${psQuote(srcDir)}`,
      `$dest = ${psQuote(destZip)}`,
      "Compress-Archive -Path (Join-Path $src '*') -DestinationPath $dest -Force",
    ].join('; ');

    try {
      await new Promise((resolve, reject) => {
        execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], (error, _stdout, stderr) => {
          if (error) reject(new Error((stderr || error.message).trim()));
          else resolve();
        });
      });
      shell.showItemInFolder(destZip);
      return { success: true, path: destZip };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  handle('save-cookie-store-id', async (_, extId) => {
    const id = String(extId || '').trim();
    if (id && !/^[a-p]{32}$/.test(id)) {
      return { success: false, error: 'Extension ID phải gồm 32 ký tự từ a đến p.' };
    }
    const success = configStore.saveSettings({ cookieStoreExtId: id });
    return { success, error: success ? null : 'Không lưu được Extension ID.' };
  });

  // ── Xuất cookie Facebook qua localhost (opt-in) ───────────
  handle('get-cookie-export-enabled', async () => ({
    enabled: !!(configStore.getConfig().settings || {}).cookieExportEnabled,
  }));

  handle('set-cookie-export-enabled', async (_, enabled) => {
    const pol = configStore.getExtPolicy();
    let exts = configStore.getExternalExtensions();
    const settings = configStore.getConfig().settings || {};

    if (enabled) {
      const chromePath = shortcuts.findChrome();
      if (!chromePath) return { success: false, error: 'Không tìm thấy Google Chrome.' };
      if (!extHost.getPort()) return { success: false, error: 'Máy chủ nội bộ chưa sẵn sàng.' };
      const srcDir = path.join(GOC_APP, 'assets', 'cookie-exporter');
      const dstDir = path.join(app.getPath('userData'), 'ext-host', 'cookie-exporter');
      try { copyDirRecursive(srcDir, dstDir); }
      catch (e) { return { success: false, error: 'Không sao chép được extension: ' + e.message }; }

      let packed;
      try { packed = await extHost.packAndHost(chromePath, dstDir); }
      catch (e) { return { success: false, error: e.message }; }
      extHost.writeTrigger();

      exts = exts.filter(e => e.id !== packed.id);
      exts.push({ id: packed.id, version: packed.version, folder: dstDir, name: 'UP Media Cookie Exporter', cookieExporter: true });
      configStore.saveExternalExtensions(exts);

      pol.blocklist = pol.blocklist.filter(id => id !== packed.id);
      if (!pol.forcelist.includes(packed.id)) pol.forcelist.push(packed.id);
      pol.updateUrls[packed.id] = packed.updateUrl;
      configStore.saveExtPolicy(pol);
      const verify = await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);
      if (!(verify.idsWritten || []).includes(packed.id))
        return { success: false, error: 'Không ghi được policy vào registry. Thử chạy bằng quyền Administrator.' };

      configStore.saveSettings({ cookieExportEnabled: true, cookieExporterId: packed.id });
      return { success: true, id: packed.id };
    } else {
      const id = settings.cookieExporterId;
      if (id) {
        pol.forcelist = pol.forcelist.filter(x => x !== id);
        delete pol.updateUrls[id];
        configStore.saveExtPolicy(pol);
        configStore.saveExternalExtensions(exts.filter(e => e.id !== id));
        await extensions.applyExtensionPolicy(pol.forcelist, pol.blocklist, pol.updateUrls);
      }
      configStore.saveSettings({ cookieExportEnabled: false });
      return { success: true };
    }
  });

  handle('export-facebook-cookies', async (_, profileDirectory) => {
    { const blocked = lockedBlock(profileDirectory); if (blocked) return blocked; }
    const settings = configStore.getConfig().settings || {};
    if (!settings.cookieExportEnabled) return { success: false, error: 'Chưa bật xuất cookie trong Cài đặt.' };
    const port = extHost.getPort();
    if (!port) return { success: false, error: 'Máy chủ nội bộ chưa sẵn sàng.' };

    const token = crypto.randomBytes(8).toString('hex');
    const url = `http://127.0.0.1:${port}/trigger.html?token=${token}&dir=${encodeURIComponent(profileDirectory)}`;
    const cookiesP = new Promise(resolve => {
      const timer = setTimeout(() => { pendingCookieCaptures.delete(token); resolve(null); }, 20000);
      pendingCookieCaptures.set(token, { resolve, timer });
    });
    try { shortcuts.openProfileWithUrl(profileDirectory, url, settings.chromeUserDataPath || null); }
    catch (e) { return { success: false, error: e.message }; }

    const cookies = await cookiesP;
    if (!cookies) return { success: false, error: 'Không nhận được phản hồi từ extension. Vào chrome://extensions kiểm tra "UP Media Cookie Exporter" đã được cài chưa. Nếu chưa: vào Cài đặt bật lại xuất cookie → ĐÓNG HẲN toàn bộ Chrome (cả khay đồng hồ) rồi mở lại.' };
    if (!cookies.length) return { success: false, error: 'Không tìm thấy cookie Facebook trong profile này.' };
    return { success: true, cookies };
  });
};
