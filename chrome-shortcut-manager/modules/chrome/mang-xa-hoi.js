// ── Mô-đun Chrome: mạng xã hội (Social), tài khoản Google ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi đường dẫn require.
const { exec } = require('child_process');

const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const accounts = require('../../src/accounts');
const social = require('../../src/socialAccounts');
const { lockedBlock, dirOfPath, blockedAny } = require('./chung');

module.exports = function dangKy(handle) {
  handle('get-google-accounts', async (_, profilePath) => {
    if (lockedBlock(dirOfPath(profilePath))) return [];
    return accounts.getGoogleAccounts(profilePath);
  });

  handle('get-social-status', async (_, profilePath, sites) => {
    if (lockedBlock(dirOfPath(profilePath))) return {};
    return social.getSocialStatus(profilePath, sites);
  });

  handle('get-social-sites', async () => {
    return configStore.getSocialSites() || social.DEFAULT_SOCIAL_SITES;
  });

  handle('get-cookies-for-domain', async (_, profilePath, domain) => {
    if (lockedBlock(dirOfPath(profilePath))) return [];
    return social.getCookiesForDomain(profilePath, domain);
  });

  handle('save-social-sites', async (_, sites) => {
    configStore.saveSocialSites(sites);
    return true;
  });

  handle('debug-social-status', async (_, profilePath, sites) => {
    if (lockedBlock(dirOfPath(profilePath))) return { error: 'Chrome đang khóa' };
    return social.debugSocialStatus(profilePath, sites);
  });

  // Kill all Chrome, open a specific profile fresh with debug port, wait for port to open.
  // Used by the "Mở Chrome Debug" button in social diagnostic panel.
  handle('kill-and-open-debug', async (_, profileDirectory) => {
    { const blocked = lockedBlock(profileDirectory); if (blocked) return blocked; }
    const { isPortOpen } = require('../../src/chromeCdp');
    const config = configStore.getConfig();
    const userDataPath = config.settings?.chromeUserDataPath || null;

    // Kill Chrome and verify all processes are dead (up to 5s)
    await new Promise(resolve => { exec('taskkill /F /IM chrome.exe /T', () => resolve()); });
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 500));
      const alive = await new Promise(resolve => {
        exec('wmic process where "name=\'chrome.exe\'" get ProcessId /format:list', (err, stdout) => {
          resolve(!err && stdout && stdout.includes('ProcessId=') && /ProcessId=\d+/.test(stdout));
        });
      });
      if (!alive) break;
      if (i === 9) {
        // Force kill again if still running after 5s
        await new Promise(resolve => { exec('taskkill /F /IM chrome.exe /T', () => resolve()); });
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    // Open profile with debug port
    try {
      shortcuts.openProfile(profileDirectory, userDataPath);
    } catch (err) {
      return { success: false, error: err.message };
    }

    // Poll for port 9223 to open (up to 20s — Chrome can be slow to start)
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 500));
      if (await isPortOpen(9223)) return { success: true, port: 9223 };
    }
    return { success: false, error: 'CDP port 9223 không mở sau 20 giây. Chrome 130+ consumer build có thể đã tắt remote debugging. Thử đọc cookie khi Chrome đóng.' };
  });

  // Kill Chrome (all processes), read social status from unlocked file, reopen Chrome.
  // Chrome releases the file lock immediately when the process exits.
  handle('social-status-kill-reopen', async (_, profileDirectory, profilePath, sites) => {
    if (blockedAny(profileDirectory, profilePath)) return {};
    const config = configStore.getConfig();
    const userDataPath = config.settings?.chromeUserDataPath || null;

    // Kill all Chrome processes
    await new Promise(resolve => { exec('taskkill /F /IM chrome.exe /T', () => resolve()); });

    // Wait briefly — file lock releases as soon as chrome.exe exits
    await new Promise(r => setTimeout(r, 800));

    // Read cookies (Chrome is dead, no lock)
    const status = await social.getSocialStatus(profilePath, sites);

    // Reopen Chrome with the same profile
    try { shortcuts.openProfile(profileDirectory, userDataPath); } catch { /* ignore */ }

    return status;
  });

  handle('get-social-status-batch', async (_, profilePaths, sites) => {
    const results = {};
    for (const { dir, profilePath } of profilePaths) {
      if (blockedAny(dir, profilePath)) continue;   // Chrome đang khóa: không đọc trạng thái đăng nhập
      results[dir] = await social.getSocialStatus(profilePath, sites);
    }
    return results;
  });
};
