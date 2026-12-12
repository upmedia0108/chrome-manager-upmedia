// ── Nạp mô-đun (ucp v2.1.0) ──
// Quét <thuMucMoDun>/*/module.json, nạp mô-đun hợp vai trò máy và nơi chạy, gọi index.js → activate(ctx).
// Khai báo mẫu:
//   { "ten": "chrome", "tenHienThi": "Quản lý Chrome", "phienBan": "1.0.0",
//     "chayO": "giao-dien", "vaiTro": ["may-chu", "may-con"], "batMacDinh": true }
// Mô-đun lỗi khi khởi động (hoặc module.json hỏng, hoặc đăng ký trùng kênh) tự tắt riêng: gỡ kênh nó đã đăng ký,
// thay bằng kênh trả lỗi rõ ràng, ghi nhật ký; các mô-đun khác vẫn chạy.
// Không require Electron: ipcMain và thư mục mô-đun nhận qua tham số để test được.
const fs = require('fs');
const path = require('path');

const NOI_CHAY = ['giao-dien', 'dich-vu'];
const MAU_TEN = /^[a-z0-9-]+$/;

function nhatKyRong() { const f = () => {}; return { info: f, warn: f, error: f }; }

function docKhaiBao(thuMuc) {
  const raw = fs.readFileSync(path.join(thuMuc, 'module.json'), 'utf8');
  const kb = JSON.parse(raw);
  if (!kb || typeof kb !== 'object' || Array.isArray(kb)) throw new Error('module.json không phải đối tượng JSON');
  if (typeof kb.ten !== 'string' || !MAU_TEN.test(kb.ten)) throw new Error('module.json thiếu "ten" hợp lệ (chữ thường, số, gạch ngang)');
  if (!NOI_CHAY.includes(kb.chayO)) throw new Error('module.json: "chayO" phải là giao-dien hoặc dich-vu');
  if (!Array.isArray(kb.vaiTro)) throw new Error('module.json: "vaiTro" phải là mảng');
  return {
    ten: kb.ten,
    tenHienThi: typeof kb.tenHienThi === 'string' && kb.tenHienThi ? kb.tenHienThi : kb.ten,
    phienBan: typeof kb.phienBan === 'string' ? kb.phienBan : '',
    chayO: kb.chayO,
    vaiTro: kb.vaiTro.map(String),
    batMacDinh: kb.batMacDinh === true,
  };
}

function taoBoNapMoDun({
  ipcMain, thuMucMoDun, vaiTro, nhatKy = null, kho = null, app = null,
  layCuaSoChinh = () => null, thuMucDuLieu = null, chayO = 'giao-dien',
} = {}) {
  if (!ipcMain) throw new Error('Thiếu ipcMain cho bộ nạp mô-đun.');
  const chuKenh = new Map();   // kênh → tên mô-đun ('loi' = lõi)
  const danhSach = [];         // { ten, tenHienThi, phienBan, trangThai, loi, kenh: [] }
  const nkLoi = nhatKy && nhatKy.cho ? nhatKy.cho('loi') : nhatKyRong();

  // Kênh của lõi: ghi nhận chủ để mô-đun không đăng ký trùng
  function handleLoi(kenh, fn) {
    if (chuKenh.has(kenh)) throw new Error(`Kênh "${kenh}" đã được đăng ký bởi "${chuKenh.get(kenh)}"`);
    ipcMain.handle(kenh, fn);
    chuKenh.set(kenh, 'loi');
  }

  function tatDoLoi(md, loi) {
    md.trangThai = 'loi';
    md.loi = (loi && loi.message) || String(loi || 'Lỗi không rõ');
    nkLoi.error(`Mô-đun "${md.ten}" tắt do lỗi khi khởi động`, loi);
    const thongBao = `Mô-đun ${md.tenHienThi} đang tắt do lỗi khi khởi động`;
    for (const kenh of md.kenh) {
      try { ipcMain.removeHandler(kenh); } catch { /* bỏ qua */ }
      try { ipcMain.handle(kenh, async () => { throw new Error(thongBao); }); } catch { /* bỏ qua */ }
    }
  }

  function taoCtx(md, thuMuc) {
    const nk = nhatKy && nhatKy.cho ? nhatKy.cho(md.ten) : nhatKyRong();
    return {
      ipc: {
        handle(kenh, fn) {
          if (typeof kenh !== 'string' || !kenh) throw new Error('Tên kênh IPC không hợp lệ');
          if (typeof fn !== 'function') throw new Error(`Kênh "${kenh}" thiếu hàm xử lý`);
          if (chuKenh.has(kenh)) throw new Error(`Kênh "${kenh}" đã được đăng ký bởi "${chuKenh.get(kenh)}"`);
          ipcMain.handle(kenh, async (...args) => {
            try { return await fn(...args); }
            catch (e) { nk.error(`Lỗi ở kênh ${kenh}`, e); throw e; }
          });
          chuKenh.set(kenh, md.ten);
          md.kenh.push(kenh);
        },
      },
      nhatKy: nk,
      kho,
      vaiTro,
      app,
      layCuaSoChinh,
      thuMucDuLieu,
      thuMucMoDun: thuMuc,
    };
  }

  async function nap() {
    let tenThuMuc = [];
    try {
      tenThuMuc = fs.readdirSync(thuMucMoDun, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name).sort();
    } catch (e) {
      nkLoi.error('Không đọc được thư mục mô-đun', e);
      return trangThaiMoDun();
    }
    for (const tenTm of tenThuMuc) {
      const thuMuc = path.join(thuMucMoDun, tenTm);
      if (!fs.existsSync(path.join(thuMuc, 'module.json'))) continue;
      let kb;
      try { kb = docKhaiBao(thuMuc); }
      catch (e) {
        const md = { ten: tenTm, tenHienThi: tenTm, phienBan: '', trangThai: 'loi', loi: null, kenh: [] };
        danhSach.push(md);
        tatDoLoi(md, e);
        continue;
      }
      const md = { ten: kb.ten, tenHienThi: kb.tenHienThi, phienBan: kb.phienBan, trangThai: 'tat', loi: null, kenh: [] };
      danhSach.push(md);
      if (danhSach.some(x => x !== md && x.ten === md.ten)) { tatDoLoi(md, new Error(`Trùng tên mô-đun "${md.ten}"`)); continue; }
      if (kb.chayO !== chayO || !kb.batMacDinh || !kb.vaiTro.includes(vaiTro)) continue;   // không thuộc tiến trình / vai trò này
      try {
        const modExports = require(path.join(thuMuc, 'index.js'));
        if (!modExports || typeof modExports.activate !== 'function') throw new Error('index.js thiếu hàm activate(ctx)');
        await modExports.activate(taoCtx(md, thuMuc));
        md.trangThai = 'chay';
        nkLoi.info(`Đã nạp mô-đun "${md.ten}" ${md.phienBan} (${md.kenh.length} kênh)`);
      } catch (e) {
        tatDoLoi(md, e);
      }
    }
    return trangThaiMoDun();
  }

  function trangThaiMoDun() {
    return danhSach.map(m => ({ ten: m.ten, tenHienThi: m.tenHienThi, phienBan: m.phienBan, trangThai: m.trangThai, loi: m.loi }));
  }

  return { nap, trangThaiMoDun, handleLoi, kenhCua: ten => (danhSach.find(m => m.ten === ten) || { kenh: [] }).kenh.slice() };
}

module.exports = { taoBoNapMoDun, docKhaiBao, NOI_CHAY };
