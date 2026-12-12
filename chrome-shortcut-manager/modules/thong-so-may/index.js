// ── Mô-đun Thông số máy (ucp v2.3.0): chạy ở cả máy chủ lẫn máy con ──
// Đọc cấu hình máy bằng một script PowerShell (modules/thong-so-may/thongSo.js), chấm Tốt / Trung bình / Yếu,
// cho nhân sự sao chép báo cáo (gửi Sếp qua Fiine) hoặc lưu ra Desktop.
// activate không chạy tiến trình nào; Electron chỉ nạp khi kênh được gọi (test nạp mô-đun ngoài Electron được).
// Giao diện không gửi chữ tùy ý xuống: sao chép, lưu luôn dùng báo cáo của lần đọc gần nhất.
const fs = require('fs');
const path = require('path');
const { taoDichVuThongSo, tenTepBaoCao } = require('./thongSo');

const LOI_CHUA_DOC = 'Chưa đọc thông số máy. Bấm "Đọc lại" trước.';

function thongBaoLoi(e) { return { ok: false, loi: (e && e.message) || String(e) }; }

async function activate(ctx) {
  const phienBan = () => {
    try { return ctx.app && typeof ctx.app.getVersion === 'function' ? ctx.app.getVersion() : ''; }
    catch { return ''; }
  };
  const dv = taoDichVuThongSo({ nhatKy: ctx.nhatKy, phienBan });

  ctx.ipc.handle('thong-so-may-doc', async (_e, opts) => {
    try {
      const soHoSoChrome = opts && typeof opts === 'object' ? opts.soHoSoChrome : undefined;
      return await dv.doc({ soHoSoChrome });
    } catch (e) { return thongBaoLoi(e); }
  });

  ctx.ipc.handle('thong-so-may-sao-chep', async () => {
    try {
      const g = dv.ganNhat();
      if (!g || !g.vanBan) return { ok: false, loi: LOI_CHUA_DOC };
      const { clipboard } = require('electron');
      clipboard.writeText(g.vanBan);
      return { ok: true };
    } catch (e) { return thongBaoLoi(e); }
  });

  ctx.ipc.handle('thong-so-may-luu', async () => {
    try {
      const g = dv.ganNhat();
      if (!g || !g.vanBan) return { ok: false, loi: LOI_CHUA_DOC };
      const { app } = require('electron');
      const thuMuc = app.getPath('desktop');
      const duongDan = path.join(thuMuc, tenTepBaoCao(g.thongSo && g.thongSo.may && g.thongSo.may.ten, g.luc));
      // UTF-8 có BOM, xuống dòng kiểu Windows để Notepad cũ đọc đúng
      fs.writeFileSync(duongDan, '﻿' + g.vanBan.replace(/\r?\n/g, '\r\n'), 'utf8');
      ctx.nhatKy.info('Đã lưu báo cáo thông số máy ra Desktop');
      return { ok: true, duongDan };
    } catch (e) { return thongBaoLoi(e); }
  });
}

module.exports = { activate };
