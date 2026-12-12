// Tự cập nhật + kiểm chữ ký bản cài (core/cap-nhat.js, phiếu ucp-2b, giai đoạn 1: chỉ ghi nhật ký, không chặn cài).
// autoUpdater, nhật ký, kho đều giả; khóa thử tạo trong bài; tệp thử trong os.tmpdir() và được dọn.
// Chạy: npm test
const { test, mock } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const ck = require('../core/chu-ky-cap-nhat');
const { taoCapNhat, taoKiemChuKyCapNhat, tenTepCuaInfo, CHAN_KHI_SAI_CHU_KY } = require('../core/cap-nhat');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PEM_RIENG = privateKey.export({ type: 'pkcs8', format: 'pem' });
const PEM_CONG = publicKey.export({ type: 'spki', format: 'pem' });
const CAC_KHOA = [{ ten: 'chinh', pem: PEM_CONG }];
const TEN_TEP = 'UP-Core-PM-Setup-2.3.0.exe';

function taoTepGia() {
  const tm = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-capnhat-'));
  const tep = path.join(tm, 'temp-UP-Core-PM-Setup-2.3.0.exe');
  const dl = crypto.randomBytes(32 * 1024);
  fs.writeFileSync(tep, dl);
  return { tm, tep, sha: crypto.createHash('sha512').update(dl).digest('base64') };
}

function infoCoChuKy(sha, ghiDe = {}) {
  return {
    version: '2.3.0',
    path: TEN_TEP,
    files: [{ url: TEN_TEP, sha512: sha, size: 1 }],
    sha512: sha,
    ucpChuKy: {
      thuatToan: 'ed25519',
      khoa: ck.maKhoa(PEM_CONG),
      chuKy: ck.kyThongDiep(PEM_RIENG, ck.thongDiepKy('2.3.0', TEN_TEP, sha)),
    },
    ...ghiDe,
  };
}

function taoGia() {
  const dong = [];
  const banGhi = [];
  return {
    dong, banGhi,
    nhatKy: { ghi: (muc, moDun, noiDung) => dong.push({ muc, moDun, noiDung }) },
    kho: { ghi: async (kg, khoa, v) => { banGhi.push({ kg, khoa, v }); return true; } },
  };
}

test('cập nhật: giai đoạn 1 không chặn cài', () => {
  assert.strictEqual(CHAN_KHI_SAI_CHU_KY, false);
});

test('cập nhật: tenTepCuaInfo lấy tên từ path, rồi files[0].url', () => {
  assert.strictEqual(tenTepCuaInfo({ path: 'a/b/X.exe' }), 'X.exe');
  assert.strictEqual(tenTepCuaInfo({ files: [{ url: 'https://h/dl/Y.exe' }] }), 'Y.exe');
  assert.strictEqual(tenTepCuaInfo({}), null);
  assert.strictEqual(tenTepCuaInfo(null), null);
});

test('cập nhật: chữ ký đúng → null, ghi nhật ký dung và kho cap-nhat/lan-kiem-cuoi', async () => {
  const t = taoTepGia();
  const g = taoGia();
  try {
    let trangThai = null;
    const fn = taoKiemChuKyCapNhat({
      layInfo: () => infoCoChuKy(t.sha), nhatKy: g.nhatKy, kho: g.kho, cacKhoa: () => CAC_KHOA,
      ganChuKy: kq => { trangThai = kq; }, bayGio: () => new Date('2026-12-12T01:02:03.000Z'),
    });
    assert.strictEqual(await fn(['UP Media'], t.tep), null);
    assert.strictEqual(g.dong.length, 1);
    assert.strictEqual(g.dong[0].moDun, 'cap-nhat');
    assert.strictEqual(g.dong[0].noiDung, `chu-ky dung version=2.3.0 khoa=${ck.maKhoa(PEM_CONG)}`);
    const mong = { luc: '2026-12-12T01:02:03.000Z', version: '2.3.0', ketQua: 'dung', khoa: ck.maKhoa(PEM_CONG) };
    assert.deepStrictEqual(g.banGhi, [{ kg: 'cap-nhat', khoa: 'lan-kiem-cuoi', v: mong }]);
    assert.deepStrictEqual(trangThai, mong);
  } finally {
    fs.rmSync(t.tm, { recursive: true, force: true });
  }
});

test('cập nhật: thiếu khối chữ ký → null, ghi thieu-chu-ky', async () => {
  const t = taoTepGia();
  const g = taoGia();
  try {
    const fn = taoKiemChuKyCapNhat({
      layInfo: () => infoCoChuKy(t.sha, { ucpChuKy: undefined }), nhatKy: g.nhatKy, kho: g.kho, cacKhoa: () => CAC_KHOA,
    });
    assert.strictEqual(await fn(['UP Media'], t.tep), null);
    assert.match(g.dong[0].noiDung, /^chu-ky thieu-chu-ky version=2\.3\.0 khoa=-$/);
    assert.strictEqual(g.dong[0].muc, 'warn');
    assert.strictEqual(g.banGhi[0].v.ketQua, 'thieu-chu-ky');
  } finally {
    fs.rmSync(t.tm, { recursive: true, force: true });
  }
});

test('cập nhật: tệp tải về bị sửa → null (giai đoạn 1), ghi sai-chu-ky', async () => {
  const t = taoTepGia();
  const g = taoGia();
  try {
    const fn = taoKiemChuKyCapNhat({ layInfo: () => infoCoChuKy(t.sha), nhatKy: g.nhatKy, kho: g.kho, cacKhoa: () => CAC_KHOA });
    fs.appendFileSync(t.tep, 'x');
    assert.strictEqual(await fn(['UP Media'], t.tep), null);
    assert.strictEqual(g.banGhi[0].v.ketQua, 'sai-chu-ky');
  } finally {
    fs.rmSync(t.tm, { recursive: true, force: true });
  }
});

test('cập nhật: hàm kiểm ném, tệp không đọc được, info null → null, ghi loi', async () => {
  const g = taoGia();
  const fn = taoKiemChuKyCapNhat({
    layInfo: () => ({ version: '2.3.0', path: TEN_TEP }), nhatKy: g.nhatKy, kho: g.kho,
    cacKhoa: () => CAC_KHOA, bamTep: async () => 'abc', kiem: () => { throw new Error('hỏng'); },
  });
  assert.strictEqual(await fn(['UP Media'], 'x'), null);
  assert.strictEqual(g.banGhi[0].v.ketQua, 'loi');
  assert.match(g.dong[0].noiDung, /^chu-ky loi version=2\.3\.0/);

  const g2 = taoGia();
  const fn2 = taoKiemChuKyCapNhat({ layInfo: () => null, nhatKy: g2.nhatKy, kho: g2.kho, cacKhoa: () => CAC_KHOA });
  assert.strictEqual(await fn2(['UP Media'], path.join(os.tmpdir(), 'ucp-khong-co-tep-nay.exe')), null);
  assert.strictEqual(g2.banGhi[0].v.ketQua, 'loi');
  assert.strictEqual(g2.banGhi[0].v.version, null);
});

test('cập nhật: nhật ký, kho, ganChuKy, layInfo đều ném → hàm vẫn trả null, không ném', async () => {
  const t = taoTepGia();
  try {
    const fn = taoKiemChuKyCapNhat({
      layInfo: () => { throw new Error('a'); },
      nhatKy: { ghi: () => { throw new Error('b'); } },
      kho: { ghi: async () => { throw new Error('c'); } },
      ganChuKy: () => { throw new Error('d'); },
      cacKhoa: () => { throw new Error('e'); },
    });
    assert.strictEqual(await fn(['UP Media'], t.tep), null);
    const fn2 = taoKiemChuKyCapNhat({ layInfo: () => infoCoChuKy(t.sha), nhatKy: null, kho: null, cacKhoa: () => CAC_KHOA });
    assert.strictEqual(await fn2(['UP Media'], t.tep), null);
  } finally {
    fs.rmSync(t.tm, { recursive: true, force: true });
  }
});

// autoUpdater giả: nhớ info của update-available, gán verifyUpdateCodeSignature, ghi trạng thái chuKy
function taoAutoUpdaterGia() {
  const au = new EventEmitter();
  au.soLanKiem = 0;
  au.checkForUpdates = async () => { au.soLanKiem++; return null; };
  au.quitAndInstall = () => {};
  return au;
}

test('cập nhật: taoCapNhat (app đã đóng gói) gán verifyUpdateCodeSignature dùng info của update-available', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const t = taoTepGia();
  const g = taoGia();
  try {
    const au = taoAutoUpdaterGia();
    const capNhat = taoCapNhat({ app: { isPackaged: true }, autoUpdater: au, dialog: { showMessageBox: async () => ({ response: 0 }) } });
    capNhat.batDau({ nhatKy: g.nhatKy, kho: g.kho });
    assert.strictEqual(typeof au.verifyUpdateCodeSignature, 'function');
    assert.strictEqual(au.autoDownload, true);
    mock.timers.tick(4000);
    assert.strictEqual(au.soLanKiem, 1);

    au.emit('update-available', infoCoChuKy(t.sha));
    assert.strictEqual(capNhat.layTrangThai().status, 'downloading');
    // Khóa công khai nhúng trong app hiện để null → khóa thử là khóa lạ; hàm vẫn trả null (không chặn cài)
    assert.strictEqual(await au.verifyUpdateCodeSignature(['UP Media'], t.tep), null);
    const kq = capNhat.layTrangThai().chuKy;
    assert.strictEqual(kq.version, '2.3.0');
    assert.strictEqual(kq.ketQua, 'khoa-la');
    assert.strictEqual(kq.khoa, ck.maKhoa(PEM_CONG));
    assert.strictEqual(g.banGhi[0].kg, 'cap-nhat');
    // Trạng thái chữ ký giữ qua các sự kiện sau
    au.emit('update-downloaded', { version: '2.3.0' });
    await new Promise(r => setImmediate(r));
    assert.strictEqual(capNhat.layTrangThai().status, 'downloaded');
    assert.deepStrictEqual(capNhat.layTrangThai().chuKy, kq);
  } finally {
    mock.timers.reset();
    fs.rmSync(t.tm, { recursive: true, force: true });
  }
});

test('cập nhật: app chưa đóng gói thì không gán hàm, không kiểm cập nhật', () => {
  const au = taoAutoUpdaterGia();
  const capNhat = taoCapNhat({ app: { isPackaged: false }, autoUpdater: au, dialog: {} });
  capNhat.batDau({});
  assert.strictEqual(au.verifyUpdateCodeSignature, undefined);
  assert.strictEqual(au.listenerCount('update-available'), 0);
  assert.deepStrictEqual(capNhat.layTrangThai(), { status: 'idle', version: null, error: null });
});
