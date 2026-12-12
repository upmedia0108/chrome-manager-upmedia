// ── Mô-đun Chrome: khóa Chrome bằng mã + cảnh báo khi mở (v1.11) — src/locks.js, src/lockService.js, CLAUDE.md Mục 20 ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi lockSvc → chung.lockSvc (dịch vụ khóa khởi tạo trong activate).
const chung = require('./chung');

module.exports = function dangKy(handle) {
  // ── IPC khóa Chrome (v1.11) ──────────────────────────────
  handle('lock-status', async () => chung.lockSvc.status());
  handle('lock-setup', async (_, ceo) => chung.lockSvc.setup(ceo));
  handle('lock-change-ceo', async (_, oldCode, newCode) => chung.lockSvc.changeCeo(oldCode, newCode));
  handle('lock-events', async (_, ceo) => chung.lockSvc.events(ceo));
  handle('lock-recover', async (_, code) => chung.lockSvc.recover(code));
  handle('lock-reset', async (_, newCeo) => chung.lockSvc.reset(newCeo));
  handle('lock-chrome', async (_, ceo, dir, pin) => chung.lockSvc.lockChrome(ceo, dir, pin));
  handle('lock-group', async (_, ceo, group, pin) => chung.lockSvc.lockGroup(ceo, group, pin));
  handle('lock-remove', async (_, ceo, target) => chung.lockSvc.removeLock(ceo, target));
  handle('lock-reset-pin', async (_, ceo, target, pin) => chung.lockSvc.resetPin(ceo, target, pin));
  handle('lock-add-member', async (_, code, group, dir) => chung.lockSvc.addMember(code, group, dir));
  handle('lock-remove-member', async (_, code, group, dir) => chung.lockSvc.removeMember(code, group, dir));
  handle('lock-unlock', async (_, dir, code) => chung.lockSvc.unlock(dir, code));
  handle('lock-unlock-many', async (_, dirs, code) => chung.lockSvc.unlockMany(dirs, code));
  handle('lock-relock', async (_, dir) => chung.lockSvc.relock(dir));
  handle('warning-set', async (_, target, code, opts) => chung.lockSvc.setWarning(target, code, opts));
  handle('warnings-for', async (_, dirs) => chung.lockSvc.warningsFor(dirs));
};
