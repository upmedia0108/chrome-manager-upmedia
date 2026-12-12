// ── Mô-đun Hạn mức (hsa) (ucp v2.2.0): chỉ nạp ở máy chủ (module.json vaiTro: ["may-chu"]) ──
// Xem bảng hạn mức hsa ngay trong app và mở bảng hsa ở rìa màn hình khi đang tắt. Logic hsa nằm ở
// ~/.claude/cong-cu/bang_han_muc.py, mô-đun này chỉ gọi nó (modules/han-muc/hsa.js).
// activate không chạy tiến trình nào và không ném lỗi khi máy không có hsa: các kênh tự báo trạng thái/lỗi rõ.
// Electron và core/nang-quyen chỉ nạp khi kênh được gọi (test nạp mô-đun ngoài Electron được).
const { taoDichVuHsa } = require('./hsa');

function docLoiTatElectron(p) {
  const { shell } = require('electron');
  if (!shell || typeof shell.readShortcutLink !== 'function') throw new Error('Không có shell.readShortcutLink');
  return shell.readShortcutLink(p);
}

async function laAdmin() {
  if (process.platform !== 'win32') return false;
  const { isElevated } = require('../../core/nang-quyen');
  return isElevated();
}

async function activate(ctx) {
  const dv = taoDichVuHsa({ docLoiTat: docLoiTatElectron, laAdmin, nhatKy: ctx.nhatKy });

  ctx.ipc.handle('han-muc-trang-thai', async () => dv.trangThai());
  ctx.ipc.handle('han-muc-doc', async () => {
    try { return await dv.doc(); }
    catch (e) { return { ok: false, loi: (e && e.message) || String(e) }; }
  });
  ctx.ipc.handle('han-muc-mo-bang', async () => {
    try { return await dv.moBang(); }
    catch (e) { return { ok: false, loi: (e && e.message) || String(e) }; }
  });
}

module.exports = { activate };
