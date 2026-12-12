// Test mô-đun Hạn mức (hsa) — ucp v2.2.0. Chạy: npm test
// Không chạy hsa thật, không mở bảng thật: tiến trình, cổng, tệp đều là bản giả (trừ bài kiemCong dùng cổng cục bộ tạm).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');

const hsa = require('../modules/han-muc/hsa');
const { taoBoNapMoDun } = require('../core/nap-mo-dun');

const GOC = path.join(__dirname, '..');
const ENV = { USERPROFILE: 'C:\\Users\\nv', APPDATA: 'C:\\Users\\nv\\AppData\\Roaming', LOCALAPPDATA: 'C:\\Users\\nv\\AppData\\Local' };
const DD = hsa.duongDanHsa(ENV);
const nhatKyGhi = () => { const ds = []; return { ds, info: m => ds.push(['info', m]), warn: m => ds.push(['warn', m]), error: m => ds.push(['error', m]) }; };

// ── Hàm thuần ──

test('hsa: đường dẫn script và lối tắt Startup', () => {
  assert.strictEqual(DD.script, 'C:\\Users\\nv\\.claude\\cong-cu\\bang_han_muc.py');
  assert.strictEqual(DD.thuMucScript, 'C:\\Users\\nv\\.claude\\cong-cu');
  assert.strictEqual(DD.loiTat, 'C:\\Users\\nv\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\Bảng hạn mức Codex (UP).lnk');
  assert.strictEqual(DD.thuMucPythonLocal, 'C:\\Users\\nv\\AppData\\Local\\Programs\\Python');
});

test('hsa: ứng viên Python — lối tắt trước, rồi Python3* bản mới trước, rồi where; bỏ WindowsApps, bỏ trùng', () => {
  const ds = hsa.ungVienThuMucPython({
    dichLoiTat: 'C:\\Users\\nv\\AppData\\Local\\Programs\\Python\\Python311\\pythonw.exe',
    thuMucPythonLocal: 'C:\\Users\\nv\\AppData\\Local\\Programs\\Python',
    tenThuMucLocal: ['Python311', 'Launcher', 'Python313', 'Python39'],
    dongWhere: ['C:\\Users\\nv\\AppData\\Local\\Microsoft\\WindowsApps\\python.exe', 'C:\\Python312\\python.exe', ''],
  });
  assert.deepStrictEqual(ds, [
    'C:\\Users\\nv\\AppData\\Local\\Programs\\Python\\Python311',
    'C:\\Users\\nv\\AppData\\Local\\Programs\\Python\\Python313',
    'C:\\Users\\nv\\AppData\\Local\\Programs\\Python\\Python39',
    'C:\\Python312',
  ]);
  // Lối tắt không trỏ tới .exe → bỏ qua
  assert.deepStrictEqual(hsa.ungVienThuMucPython({ dichLoiTat: 'C:\\x\\script.py' }), []);
  assert.deepStrictEqual(hsa.ungVienThuMucPython(), []);
});

test('hsa: chọn Python — thư mục đầu có python.exe; pythonw cùng thư mục hoặc null', () => {
  const co = new Set(['C:\\B\\python.exe', 'C:\\B\\pythonw.exe', 'C:\\C\\python.exe']);
  const tonTai = p => co.has(p);
  assert.deepStrictEqual(hsa.chonPython(['C:\\A', 'C:\\B', 'C:\\C'], tonTai), { python: 'C:\\B\\python.exe', pythonw: 'C:\\B\\pythonw.exe' });
  assert.deepStrictEqual(hsa.chonPython(['C:\\C'], tonTai), { python: 'C:\\C\\python.exe', pythonw: null });
  assert.strictEqual(hsa.chonPython(['C:\\A'], tonTai), null);
  assert.strictEqual(hsa.chonPython([], tonTai), null);
});

test('hsa: dựng lệnh đọc, mở trực tiếp, mở qua lối tắt', () => {
  const l = hsa.dungLenhDoc('C:\\Py\\python.exe', DD.script, { A: '1' });
  assert.strictEqual(l.lenh, 'C:\\Py\\python.exe');
  assert.deepStrictEqual(l.doiSo, [DD.script, '--in']);
  assert.strictEqual(l.tuyChon.cwd, DD.thuMucScript);
  assert.strictEqual(l.tuyChon.windowsHide, true);
  assert.deepStrictEqual(l.tuyChon.env, { A: '1', PYTHONIOENCODING: 'utf-8' });

  const t = hsa.dungLenhMoTrucTiep('C:\\Py\\pythonw.exe', DD.script);
  assert.strictEqual(t.lenh, 'C:\\Py\\pythonw.exe');
  assert.deepStrictEqual(t.doiSo, [DD.script]);
  assert.strictEqual(t.tuyChon.detached, true);
  assert.strictEqual(t.tuyChon.stdio, 'ignore');

  const lt = hsa.dungLenhMoLoiTat(DD.loiTat);
  assert.strictEqual(lt.lenh, 'explorer.exe');
  assert.deepStrictEqual(lt.doiSo, [DD.loiTat]);
});

test('hsa: tách stdout thành dòng (chuẩn hóa \\r\\n, bỏ dòng trống cuối, giữ dòng trống giữa)', () => {
  assert.deepStrictEqual(hsa.tachDong('a\r\nb\r\n\r\nc\r\n\r\n'), ['a', 'b', '', 'c']);
  assert.deepStrictEqual(hsa.tachDong('\uFEFF* tài khoản\n  5 giờ: 40%\n'), ['* tài khoản', '  5 giờ: 40%']);
  assert.deepStrictEqual(hsa.tachDong(''), []);
  assert.deepStrictEqual(hsa.tachDong(null), []);
  assert.deepStrictEqual(hsa.tachDong('x\ry'), ['x', 'y']);
});

test('hsa: quyết định cách mở bảng', () => {
  assert.strictEqual(hsa.quyetDinhMoBang({ dangChay: true, coLoiTat: false, laAdmin: true }), 'da-chay');
  assert.strictEqual(hsa.quyetDinhMoBang({ dangChay: false, coLoiTat: true, laAdmin: true }), 'loi-tat');
  assert.strictEqual(hsa.quyetDinhMoBang({ dangChay: false, coLoiTat: true, laAdmin: false }), 'loi-tat');
  assert.strictEqual(hsa.quyetDinhMoBang({ dangChay: false, coLoiTat: false, laAdmin: false }), 'truc-tiep');
  assert.strictEqual(hsa.quyetDinhMoBang({ dangChay: false, coLoiTat: false, laAdmin: true }), 'tu-choi');
});

test('hsa: kiemCong thấy cổng đang nghe, không thấy cổng đã đóng', async () => {
  const sv = net.createServer(s => s.destroy());
  await new Promise(r => sv.listen(0, '127.0.0.1', r));
  const cong = sv.address().port;
  assert.strictEqual(await hsa.kiemCong(cong, 500), true);
  await new Promise(r => sv.close(r));
  assert.strictEqual(await hsa.kiemCong(cong, 500), false);
});

// ── Dịch vụ với phụ thuộc giả ──

function tienTrinhGia({ stdout = '', stderr = '', ma = 0, treo = false, pid = 4321 } = {}) {
  const c = new EventEmitter();
  c.pid = pid;
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  c.unref = () => { c.daUnref = true; };
  if (!treo) {
    setImmediate(() => {
      if (stdout) c.stdout.emit('data', Buffer.from(stdout, 'utf8'));
      if (stderr) c.stderr.emit('data', Buffer.from(stderr, 'utf8'));
      c.emit('close', ma);
    });
  }
  return c;
}

function dichVuGia({ tep = [], cong = false, admin = false, spawnRa = {}, ...them } = {}) {
  const co = new Set(tep);
  const goi = [];
  const congSeq = Array.isArray(cong) ? cong.slice() : null;
  const dv = hsa.taoDichVuHsa({
    env: ENV,
    tonTai: p => co.has(p),
    docThuMuc: () => ['Python311'],
    docLoiTat: () => ({ target: 'C:\\Users\\nv\\AppData\\Local\\Programs\\Python\\Python311\\pythonw.exe' }),
    wherePython: async () => [],
    laAdmin: async () => admin,
    kiemCongFn: async () => (congSeq ? (congSeq.length > 1 ? congSeq.shift() : congSeq[0]) : cong),
    spawnFn: (lenh, doiSo, tuyChon) => { goi.push({ lenh, doiSo, tuyChon }); return tienTrinhGia(spawnRa); },
    choMoBangMs: 200,
    buocChoMs: 10,
    ...them,
  });
  return { dv, goi };
}

const PY_DIR = 'C:\\Users\\nv\\AppData\\Local\\Programs\\Python\\Python311';
const PY = PY_DIR + '\\python.exe';
const PYW = PY_DIR + '\\pythonw.exe';

test('dịch vụ hsa: trạng thái đủ 4 trường', async () => {
  const { dv } = dichVuGia({ tep: [DD.script, DD.loiTat, PY, PYW], cong: true });
  assert.deepStrictEqual(await dv.trangThai(), { coScript: true, coPython: true, bangDangChay: true, coLoiTat: true });
  const { dv: dv2 } = dichVuGia({ tep: [], cong: false });
  assert.deepStrictEqual(await dv2.trangThai(), { coScript: false, coPython: false, bangDangChay: false, coLoiTat: false });
});

test('dịch vụ hsa: đọc bảng — đúng lệnh, tách dòng, không ghi stdout vào nhật ký, chặn chạy chồng', async () => {
  const nk = nhatKyGhi();
  const { dv, goi } = dichVuGia({ tep: [DD.script, DD.loiTat, PY, PYW], spawnRa: { stdout: '* tk-a  5h 12%\r\n  tk-b  5h 80%\r\n\r\n' }, nhatKy: nk });
  const [a, b] = [dv.doc(), dv.doc()];
  const r = await a;
  assert.strictEqual(await b, r, 'gọi chồng phải trả cùng kết quả');
  assert.strictEqual(goi.length, 1, 'chỉ chạy một tiến trình');
  assert.strictEqual(goi[0].lenh, PY);
  assert.deepStrictEqual(goi[0].doiSo, [DD.script, '--in']);
  assert.strictEqual(goi[0].tuyChon.cwd, DD.thuMucScript);
  assert.strictEqual(goi[0].tuyChon.env.PYTHONIOENCODING, 'utf-8');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.dong, ['* tk-a  5h 12%', '  tk-b  5h 80%']);
  assert.ok(!Number.isNaN(Date.parse(r.luc)));
  const chu = nk.ds.map(x => x[1]).join('\n');
  assert.ok(!chu.includes('tk-a') && !chu.includes('80%'), 'nhật ký không được chứa nội dung stdout');
  assert.match(chu, /2 dòng/);
  // Lần sau chạy lại được (không kẹt Promise cũ)
  await dv.doc();
  assert.strictEqual(goi.length, 2);
});

test('dịch vụ hsa: mã thoát khác 0 → lỗi kèm dòng stderr cuối', async () => {
  const { dv } = dichVuGia({ tep: [DD.script, PY], spawnRa: { stdout: '', stderr: 'Traceback\nValueError: hong\n', ma: 1 } });
  const r = await dv.doc();
  assert.strictEqual(r.ok, false);
  assert.match(r.loi, /mã 1/);
  assert.match(r.loi, /ValueError: hong/);
});

test('dịch vụ hsa: quá hạn → diệt cây tiến trình và báo lỗi', async () => {
  const diet = [];
  const { dv } = dichVuGia({ tep: [DD.script, PY], spawnRa: { treo: true, pid: 999 }, hetHanDocMs: 30, dietCayFn: async pid => { diet.push(pid); } });
  const r = await dv.doc();
  assert.strictEqual(r.ok, false);
  assert.match(r.loi, /không trả lời/);
  assert.deepStrictEqual(diet, [999]);
});

test('dịch vụ hsa: không có script / không có Python → lỗi rõ, không chạy gì', async () => {
  const { dv, goi } = dichVuGia({ tep: [] });
  const r = await dv.doc();
  assert.strictEqual(r.ok, false);
  assert.match(r.loi, /không có bảng hsa/);
  const { dv: dv2, goi: goi2 } = dichVuGia({ tep: [DD.script] });
  const r2 = await dv2.doc();
  assert.strictEqual(r2.ok, false);
  assert.match(r2.loi, /Không tìm thấy Python/);
  assert.strictEqual(goi.length + goi2.length, 0);
  const m = await dv.moBang();
  assert.strictEqual(m.ok, false);
});

test('dịch vụ hsa: Python lấy từ where khi lối tắt và LOCALAPPDATA không có', async () => {
  const { dv } = dichVuGia({ tep: [DD.script, 'D:\\Py\\python.exe'], wherePython: async () => ['D:\\Py\\python.exe'], docThuMuc: () => { throw new Error('không có'); } });
  assert.strictEqual((await dv.trangThai()).coPython, true);
});

test('dịch vụ hsa: mở bảng — đang chạy thì không mở', async () => {
  const { dv, goi } = dichVuGia({ tep: [DD.script, DD.loiTat, PY, PYW], cong: true });
  assert.deepStrictEqual(await dv.moBang(), { ok: true, daChay: true });
  assert.strictEqual(goi.length, 0);
});

test('dịch vụ hsa: mở bảng — có lối tắt thì mở bằng explorer.exe (kể cả khi app là Administrator)', async () => {
  const { dv, goi } = dichVuGia({ tep: [DD.script, DD.loiTat, PY, PYW], cong: [false, false, true], admin: true });
  const r = await dv.moBang();
  assert.deepStrictEqual(r, { ok: true, moi: true, dangChay: true });
  assert.strictEqual(goi.length, 1);
  assert.strictEqual(goi[0].lenh, 'explorer.exe');
  assert.deepStrictEqual(goi[0].doiSo, [DD.loiTat]);
});

test('dịch vụ hsa: mở bảng — không lối tắt, app Administrator → từ chối, không chạy gì', async () => {
  const { dv, goi } = dichVuGia({ tep: [DD.script, PY, PYW], cong: false, admin: true });
  const r = await dv.moBang();
  assert.deepStrictEqual(r, { ok: false, loi: hsa.LOI_TU_CHOI });
  assert.strictEqual(goi.length, 0);
});

test('dịch vụ hsa: mở bảng — không lối tắt, app thường → pythonw tách rời; hết 5 giây chưa nghe thì dangChay=false', async () => {
  const { dv, goi } = dichVuGia({ tep: [DD.script, PY, PYW], cong: false, admin: false, docLoiTat: () => { throw new Error('x'); } });
  const r = await dv.moBang();
  assert.deepStrictEqual(r, { ok: true, moi: true, dangChay: false });
  assert.strictEqual(goi.length, 1);
  assert.strictEqual(goi[0].lenh, PYW);
  assert.deepStrictEqual(goi[0].doiSo, [DD.script]);
  assert.strictEqual(goi[0].tuyChon.detached, true);
  assert.strictEqual(goi[0].tuyChon.stdio, 'ignore');
});

// ── Bộ nạp mô-đun thật với vai trò giả ──

function chepMoDunHanMuc() {
  const goc = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-hanmuc-'));
  const dich = path.join(goc, 'han-muc');
  fs.mkdirSync(dich);
  for (const t of fs.readdirSync(path.join(GOC, 'modules', 'han-muc'))) {
    fs.copyFileSync(path.join(GOC, 'modules', 'han-muc', t), path.join(dich, t));
  }
  return goc;
}

function ipcGia() {
  const kenh = new Map();
  return { kenh, handle(t, fn) { if (kenh.has(t)) throw new Error('trùng ' + t); kenh.set(t, fn); }, removeHandler(t) { kenh.delete(t); } };
}

test('nạp mô-đun: han-muc KHÔNG nạp ở máy con, có nạp ở máy chủ (3 kênh)', async () => {
  const goc = chepMoDunHanMuc();

  const ipcCon = ipcGia();
  const bnCon = taoBoNapMoDun({ ipcMain: ipcCon, thuMucMoDun: goc, vaiTro: 'may-con' });
  const ttCon = await bnCon.nap();
  assert.deepStrictEqual(ttCon.map(m => [m.ten, m.trangThai]), [['han-muc', 'tat']]);
  assert.strictEqual(ipcCon.kenh.size, 0);

  const ipcChu = ipcGia();
  const bnChu = taoBoNapMoDun({ ipcMain: ipcChu, thuMucMoDun: goc, vaiTro: 'may-chu' });
  const ttChu = await bnChu.nap();
  assert.deepStrictEqual(ttChu.map(m => [m.ten, m.trangThai, m.tenHienThi, m.phienBan]), [['han-muc', 'chay', 'Hạn mức (hsa)', '1.0.0']]);
  assert.deepStrictEqual([...ipcChu.kenh.keys()].sort(), ['han-muc-doc', 'han-muc-mo-bang', 'han-muc-trang-thai']);
});

test('module.json của han-muc đúng đặc tả', () => {
  const kb = JSON.parse(fs.readFileSync(path.join(GOC, 'modules', 'han-muc', 'module.json'), 'utf8'));
  assert.deepStrictEqual(kb, { ten: 'han-muc', tenHienThi: 'Hạn mức (hsa)', phienBan: '1.0.0', chayO: 'giao-dien', vaiTro: ['may-chu'], batMacDinh: true });
});

test('giao diện hạn mức không dùng innerHTML (chữ hsa đưa vào bằng textContent)', () => {
  const src = fs.readFileSync(path.join(GOC, 'renderer', 'hanMucUi.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(src.replace(/^\s*\/\/.*$/gm, '')), 'hanMucUi.js không được dùng innerHTML');
  assert.match(src, /textContent/);
});
