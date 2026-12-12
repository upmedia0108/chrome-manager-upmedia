// Test lõi ucp v2.1.0: vai trò máy, nạp mô-đun, kho trạng thái, nhật ký. Chạy: npm test
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { docVaiTro, docVaiTroTuTep } = require('../core/vai-tro');
const { taoNhatKy } = require('../core/nhat-ky');
const { taoKho } = require('../core/kho-trang-thai');
const { taoBoNapMoDun } = require('../core/nap-mo-dun');

function thuMucTam(tien) { return fs.mkdtempSync(path.join(os.tmpdir(), tien)); }

// ipcMain giả: ghi lại kênh đăng ký, gọi được như renderer
function ipcGia() {
  const kenh = new Map();
  return {
    kenh,
    handle(ten, fn) {
      if (kenh.has(ten)) throw new Error(`Attempted to register a second handler for '${ten}'`);
      kenh.set(ten, fn);
    },
    removeHandler(ten) { kenh.delete(ten); },
    goi(ten, ...args) {
      const fn = kenh.get(ten);
      if (!fn) throw new Error(`Không có kênh ${ten}`);
      return Promise.resolve().then(() => fn({}, ...args));
    },
  };
}

// Nhật ký giả: gom dòng vào mảng
function nhatKyGia() {
  const dong = [];
  return {
    dong,
    ghi: (muc, md, nd) => dong.push({ muc, md, nd }),
    cho: md => ({
      info: (nd, loi) => dong.push({ muc: 'info', md, nd, loi }),
      warn: (nd, loi) => dong.push({ muc: 'warn', md, nd, loi }),
      error: (nd, loi) => dong.push({ muc: 'error', md, nd, loi }),
    }),
  };
}

// Tạo một mô-đun giả trong thư mục mô-đun tạm
function taoMoDun(goc, ten, khaiBao, maIndex) {
  const tm = path.join(goc, ten);
  fs.mkdirSync(tm, { recursive: true });
  if (khaiBao !== null) fs.writeFileSync(path.join(tm, 'module.json'), typeof khaiBao === 'string' ? khaiBao : JSON.stringify(khaiBao));
  fs.writeFileSync(path.join(tm, 'index.js'), maIndex);
  return tm;
}
const kb = (ten, them = {}) => ({ ten, tenHienThi: 'Mô-đun ' + ten, phienBan: '1.0.0', chayO: 'giao-dien', vaiTro: ['may-chu', 'may-con'], batMacDinh: true, ...them });

// ── Vai trò ──
test('vai trò: thiếu tệp → may-con', () => {
  const tm = thuMucTam('ucp-vt-');
  assert.strictEqual(docVaiTro(tm), 'may-con');
});
test('vai trò: tệp hỏng → may-con', () => {
  const tm = thuMucTam('ucp-vt-');
  fs.writeFileSync(path.join(tm, 'vai-tro.json'), '{hỏng');
  assert.strictEqual(docVaiTro(tm), 'may-con');
});
test('vai trò: giá trị lạ → may-con', () => {
  const tm = thuMucTam('ucp-vt-');
  fs.writeFileSync(path.join(tm, 'vai-tro.json'), JSON.stringify({ vaiTro: 'may-tong' }));
  assert.strictEqual(docVaiTro(tm), 'may-con');
  fs.writeFileSync(path.join(tm, 'vai-tro.json'), JSON.stringify(['may-chu']));
  assert.strictEqual(docVaiTro(tm), 'may-con');
});
test('vai trò: may-chu đọc đúng', () => {
  const tm = thuMucTam('ucp-vt-');
  fs.writeFileSync(path.join(tm, 'vai-tro.json'), JSON.stringify({ vaiTro: 'may-chu' }));
  assert.strictEqual(docVaiTro(tm), 'may-chu');
  assert.strictEqual(docVaiTroTuTep(path.join(tm, 'vai-tro.json')), 'may-chu');
});

// ── Nạp mô-đun ──
test('nạp mô-đun: lọc theo vai trò, nơi chạy, batMacDinh', async () => {
  const goc = thuMucTam('ucp-md-');
  const ma = ten => `module.exports = { activate(ctx) { ctx.ipc.handle('${ten}-kenh', async () => '${ten}'); } };`;
  taoMoDun(goc, 'a', kb('a'), ma('a'));
  taoMoDun(goc, 'b', kb('b', { vaiTro: ['may-chu'] }), ma('b'));
  taoMoDun(goc, 'c', kb('c', { chayO: 'dich-vu' }), ma('c'));
  taoMoDun(goc, 'd', kb('d', { batMacDinh: false }), ma('d'));
  const ipc = ipcGia();
  const bn = taoBoNapMoDun({ ipcMain: ipc, thuMucMoDun: goc, vaiTro: 'may-con' });
  const tt = await bn.nap();
  const theoTen = Object.fromEntries(tt.map(m => [m.ten, m.trangThai]));
  assert.deepStrictEqual(theoTen, { a: 'chay', b: 'tat', c: 'tat', d: 'tat' });
  assert.deepStrictEqual([...ipc.kenh.keys()], ['a-kenh']);
  assert.strictEqual(await ipc.goi('a-kenh'), 'a');

  const ipc2 = ipcGia();
  const tt2 = await taoBoNapMoDun({ ipcMain: ipc2, thuMucMoDun: goc, vaiTro: 'may-chu' }).nap();
  assert.strictEqual(tt2.find(m => m.ten === 'b').trangThai, 'chay');
});

test('nạp mô-đun: mô-đun ném lỗi khi activate thì tắt riêng, kênh của nó trả lỗi "đang tắt"', async () => {
  const goc = thuMucTam('ucp-md-');
  taoMoDun(goc, 'hong', kb('hong', { tenHienThi: 'Hỏng thử' }),
    `module.exports = { activate(ctx) { ctx.ipc.handle('hong-kenh', async () => 1); throw new Error('nổ'); } };`);
  taoMoDun(goc, 'tot', kb('tot'), `module.exports = { async activate(ctx) { ctx.ipc.handle('tot-kenh', async () => 'ok'); } };`);
  taoMoDun(goc, 'thieu', kb('thieu'), `module.exports = {};`);
  taoMoDun(goc, 'json-hong', '{không phải json', `module.exports = { activate() {} };`);
  const ipc = ipcGia();
  const nk = nhatKyGia();
  const bn = taoBoNapMoDun({ ipcMain: ipc, thuMucMoDun: goc, vaiTro: 'may-con', nhatKy: nk });
  const tt = await bn.nap();
  const m = Object.fromEntries(tt.map(x => [x.ten, x]));
  assert.strictEqual(m.hong.trangThai, 'loi');
  assert.match(m.hong.loi, /nổ/);
  assert.strictEqual(m.tot.trangThai, 'chay');
  assert.strictEqual(m.thieu.trangThai, 'loi');
  assert.strictEqual(m['json-hong'].trangThai, 'loi');
  assert.strictEqual(await ipc.goi('tot-kenh'), 'ok');
  await assert.rejects(ipc.goi('hong-kenh'), /Mô-đun Hỏng thử đang tắt do lỗi khi khởi động/);
  assert.ok(nk.dong.some(d => d.muc === 'error' && /hong/.test(d.nd)));
  assert.deepStrictEqual(bn.trangThaiMoDun().map(x => Object.keys(x).sort().join(',')),
    tt.map(() => 'loi,phienBan,ten,tenHienThi,trangThai'));
});

test('nạp mô-đun: trùng kênh → mô-đun sau lỗi, kênh giữ của mô-đun trước; trùng kênh lõi cũng vậy', async () => {
  const goc = thuMucTam('ucp-md-');
  taoMoDun(goc, 'a1', kb('a1'), `module.exports = { activate(ctx) { ctx.ipc.handle('chung', async () => 'cua-a1'); } };`);
  taoMoDun(goc, 'a2', kb('a2'), `module.exports = { activate(ctx) { ctx.ipc.handle('rieng-a2', async () => 2); ctx.ipc.handle('chung', async () => 'cua-a2'); } };`);
  taoMoDun(goc, 'a3', kb('a3'), `module.exports = { activate(ctx) { ctx.ipc.handle('get-version', async () => 'gia'); } };`);
  const ipc = ipcGia();
  const bn = taoBoNapMoDun({ ipcMain: ipc, thuMucMoDun: goc, vaiTro: 'may-con' });
  bn.handleLoi('get-version', async () => '2.1.0');
  const tt = await bn.nap();
  const m = Object.fromEntries(tt.map(x => [x.ten, x.trangThai]));
  assert.deepStrictEqual(m, { a1: 'chay', a2: 'loi', a3: 'loi' });
  assert.strictEqual(await ipc.goi('chung'), 'cua-a1');
  assert.strictEqual(await ipc.goi('get-version'), '2.1.0');
  await assert.rejects(ipc.goi('rieng-a2'), /đang tắt do lỗi khi khởi động/);
});

test('nạp mô-đun: lỗi trong handler được ghi nhật ký kèm mô-đun, kênh rồi ném lại nguyên lỗi', async () => {
  const goc = thuMucTam('ucp-md-');
  taoMoDun(goc, 'x', kb('x'), `
    class LoiRieng extends Error {}
    module.exports = { LoiRieng, activate(ctx) { ctx.ipc.handle('x-no', async (_, a) => { const e = new LoiRieng('lỗi gốc ' + a); e.code = 'E_X'; throw e; }); } };`);
  const ipc = ipcGia();
  const nk = nhatKyGia();
  await taoBoNapMoDun({ ipcMain: ipc, thuMucMoDun: goc, vaiTro: 'may-con', nhatKy: nk }).nap();
  const { LoiRieng } = require(path.join(goc, 'x', 'index.js'));
  await assert.rejects(ipc.goi('x-no', 7), e => e instanceof LoiRieng && e.message === 'lỗi gốc 7' && e.code === 'E_X');
  const d = nk.dong.find(x => x.muc === 'error' && x.md === 'x');
  assert.ok(d && /x-no/.test(d.nd) && d.loi && d.loi.code === 'E_X');
});

test('nạp mô-đun: ctx có đủ trường', async () => {
  const goc = thuMucTam('ucp-md-');
  taoMoDun(goc, 'c', kb('c'), `module.exports = { activate(ctx) { module.exports.ctx = ctx; } };`);
  const kho = { gia: true }, app = { gia: true }, cuaSo = { cs: 1 };
  await taoBoNapMoDun({ ipcMain: ipcGia(), thuMucMoDun: goc, vaiTro: 'may-chu', kho, app, layCuaSoChinh: () => cuaSo, thuMucDuLieu: 'X', nhatKy: nhatKyGia() }).nap();
  const ctx = require(path.join(goc, 'c', 'index.js')).ctx;
  assert.strictEqual(typeof ctx.ipc.handle, 'function');
  assert.strictEqual(ctx.kho, kho);
  assert.strictEqual(ctx.app, app);
  assert.strictEqual(ctx.vaiTro, 'may-chu');
  assert.strictEqual(ctx.layCuaSoChinh(), cuaSo);
  assert.strictEqual(ctx.thuMucDuLieu, 'X');
  assert.strictEqual(typeof ctx.nhatKy.error, 'function');
});

// ── Kho trạng thái ──
test('kho: ghi rồi đọc, mặc định, xóa, danh sách', async () => {
  const kho = taoKho({ thuMuc: thuMucTam('ucp-kho-') });
  assert.strictEqual(await kho.doc('kg', 'a', 'md'), 'md');
  await kho.ghi('kg', 'a', { x: 1, y: [1, 2] });
  await kho.ghi('kg', 'b', 5);
  assert.deepStrictEqual(await kho.doc('kg', 'a', null), { x: 1, y: [1, 2] });
  assert.deepStrictEqual((await kho.danhSach('kg')).sort(), ['a', 'b']);
  assert.strictEqual(await kho.xoa('kg', 'a'), true);
  assert.strictEqual(await kho.doc('kg', 'a', 'mac-dinh'), 'mac-dinh');
  assert.deepStrictEqual(await kho.danhSach('kg'), ['b']);
  assert.deepStrictEqual(await kho.danhSach('chua-co'), []);
});

test('kho: tách không gian, mỗi không gian một tệp', async () => {
  const tm = thuMucTam('ucp-kho-');
  const kho = taoKho({ thuMuc: tm });
  await kho.ghi('mot', 'k', 1);
  await kho.ghi('hai', 'k', 2);
  assert.strictEqual(await kho.doc('mot', 'k'), 1);
  assert.strictEqual(await kho.doc('hai', 'k'), 2);
  assert.ok(fs.existsSync(path.join(tm, 'trang-thai', 'mot.json')));
  assert.ok(fs.existsSync(path.join(tm, 'trang-thai', 'hai.json')));
  // Kho mới trên cùng thư mục đọc lại được (đã ghi xuống đĩa)
  assert.strictEqual(await taoKho({ thuMuc: tm }).doc('hai', 'k'), 2);
});

test('kho: 50 lần ghi dồn không mất bản cuối, không mất khóa khác', async () => {
  const tm = thuMucTam('ucp-kho-');
  const kho = taoKho({ thuMuc: tm });
  const viec = [];
  for (let i = 0; i < 50; i++) { viec.push(kho.ghi('don', 'dem', i)); viec.push(kho.ghi('don', 'k' + i, i)); }
  await Promise.all(viec);
  assert.strictEqual(await kho.doc('don', 'dem'), 49);
  assert.strictEqual((await kho.danhSach('don')).length, 51);
  assert.strictEqual(await taoKho({ thuMuc: tm }).doc('don', 'dem'), 49);
  assert.deepStrictEqual(fs.readdirSync(path.join(tm, 'trang-thai')), ['don.json']);   // không sót tệp tạm
});

test('kho: tệp hỏng được đổi tên, đọc ra mặc định, ghi nhật ký', async () => {
  const tm = thuMucTam('ucp-kho-');
  fs.mkdirSync(path.join(tm, 'trang-thai'), { recursive: true });
  fs.writeFileSync(path.join(tm, 'trang-thai', 'hu.json'), '{hỏng rồi');
  const nk = nhatKyGia().cho('kho');
  const ghiLai = [];
  const kho = taoKho({ thuMuc: tm, nhatKy: { ...nk, warn: (nd, l) => ghiLai.push(nd) } });
  assert.strictEqual(await kho.doc('hu', 'a', 'md'), 'md');
  const tep = fs.readdirSync(path.join(tm, 'trang-thai'));
  assert.ok(tep.some(t => /^hu\.hong-.+\.json$/.test(t)), tep.join(','));
  assert.ok(!tep.includes('hu.json'));
  assert.strictEqual(ghiLai.length, 1);
  await kho.ghi('hu', 'a', 1);
  assert.strictEqual(await kho.doc('hu', 'a'), 1);
});

test('kho: không gian chứa .. hoặc / hoặc chữ hoa bị từ chối', async () => {
  const kho = taoKho({ thuMuc: thuMucTam('ucp-kho-') });
  for (const kg of ['..', '../x', 'a/b', 'a\\b', 'Hoa', '', 'a.b']) {
    await assert.rejects(kho.ghi(kg, 'k', 1), /không hợp lệ/, kg);
    await assert.rejects(kho.doc(kg, 'k'), /không hợp lệ/, kg);
  }
  assert.throws(() => kho.theoDoi('../x', 'k', () => {}), /không hợp lệ/);
});

test('kho: theoDoi gọi lại khi ghi, xóa; hủy thì thôi gọi', async () => {
  const kho = taoKho({ thuMuc: thuMucTam('ucp-kho-') });
  const nhan = [];
  const huy = kho.theoDoi('kg', 'k', v => nhan.push(v));
  await kho.ghi('kg', 'k', 1);
  await kho.ghi('kg', 'khac', 9);
  await kho.ghi('kg', 'k', { a: 2 });
  await kho.xoa('kg', 'k');
  huy();
  await kho.ghi('kg', 'k', 3);
  assert.deepStrictEqual(nhan, [1, { a: 2 }, undefined]);
});

// ── Nhật ký ──
test('nhật ký: ghi dòng, che mẫu dễ lộ, xoay vòng khi quá giới hạn, không ném lỗi', () => {
  const tm = thuMucTam('ucp-nk-');
  const nk = taoNhatKy({ thuMuc: tm, gioiHanByte: 300 });
  nk.cho('chrome').info('mở xong pin=123456 cookie: abc');
  const noiDung = fs.readFileSync(nk.duongDan, 'utf8');
  assert.match(noiDung, /^\d{4}-\d\d-\d\dT.* INFO \[chrome\] mở xong/);
  assert.ok(!noiDung.includes('123456') && !noiDung.includes('abc'));
  for (let i = 0; i < 10; i++) nk.ghi('warn', 'loi', 'dòng dài '.repeat(5) + i);
  assert.ok(fs.existsSync(path.join(tm, 'nhat-ky', 'ucp.1.log')));
  assert.ok(fs.statSync(nk.duongDan).size <= 300);
  assert.doesNotThrow(() => taoNhatKy({ thuMuc: path.join(nk.duongDan, 'khong-the') }).ghi('info', 'x', 'y'));
});
