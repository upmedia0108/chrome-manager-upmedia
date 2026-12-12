// Chữ ký Ed25519 cho bản cài cập nhật (phiếu ucp-2b): core/chu-ky-cap-nhat.js, scripts/ky-ban-phat-hanh.js,
// scripts/tao-khoa-ky.js. Khóa thử tạo ngay trong bài (không dùng khóa thật); tệp thử nằm trong os.tmpdir() và được dọn.
// Chạy: npm test
const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const yaml = require('js-yaml');

const ck = require('../core/chu-ky-cap-nhat');
const { kyLatestYml } = require('../scripts/ky-ban-phat-hanh');
const { namTrongKho, timGocKho } = require('../scripts/tao-khoa-ky');

const GOC_APP = path.join(__dirname, '..');

function taoCapKhoa() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    rieng: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    congKhai: publicKey.export({ type: 'spki', format: 'pem' }),
  };
}

const CHINH = taoCapKhoa();
const DU_PHONG = taoCapKhoa();
const LA = taoCapKhoa();
const CAC_KHOA = [{ ten: 'chinh', pem: CHINH.congKhai }, { ten: 'du-phong', pem: DU_PHONG.congKhai }];

const VERSION = '2.3.0';
const TEN_TEP = 'UP-Core-PM-Setup-2.3.0.exe';
const SHA = crypto.createHash('sha512').update('noi dung gia').digest('base64');

function khoiKy(capKhoa, { version = VERSION, tenTep = TEN_TEP, sha512 = SHA } = {}) {
  return {
    thuatToan: 'ed25519',
    khoa: ck.maKhoa(capKhoa.congKhai),
    chuKy: ck.kyThongDiep(capKhoa.rieng, ck.thongDiepKy(version, tenTep, sha512)),
  };
}

function kiem(ucpChuKy, ghiDe = {}, cacKhoa = CAC_KHOA) {
  return ck.kiemChuKy({ version: VERSION, tenTep: TEN_TEP, sha512: SHA, ucpChuKy, ...ghiDe }, cacKhoa);
}

// ── core/chu-ky-cap-nhat.js ──

test('chữ ký: thông điệp đúng định dạng ucp-ban-cai-v1, xuống dòng LF', () => {
  assert.strictEqual(ck.thongDiepKy('1.2.3', 'a.exe', 'abc=').toString('utf8'), 'ucp-ban-cai-v1\n1.2.3\na.exe\nabc=');
  assert.ok(Buffer.isBuffer(ck.thongDiepKy('1', '2', '3')));
});

test('chữ ký: ký rồi kiểm ra dung, kèm mã khóa và tên khóa chính', () => {
  const khoi = khoiKy(CHINH);
  const kq = kiem(khoi);
  assert.strictEqual(kq.ketQua, 'dung');
  assert.strictEqual(kq.khoa, khoi.khoa);
  assert.strictEqual(kq.ten, 'chinh');
});

test('chữ ký: sửa sha512, version, tên tệp đều ra sai-chu-ky', () => {
  const khoi = khoiKy(CHINH);
  const shaSua = (SHA[0] === 'A' ? 'B' : 'A') + SHA.slice(1);
  assert.strictEqual(kiem(khoi, { sha512: shaSua }).ketQua, 'sai-chu-ky');
  assert.strictEqual(kiem(khoi, { version: '2.3.1' }).ketQua, 'sai-chu-ky');
  assert.strictEqual(kiem(khoi, { tenTep: 'UP-Core-PM-Setup-2.3.1.exe' }).ketQua, 'sai-chu-ky');
});

test('chữ ký: thiếu khối hoặc thiếu chuKy ra thieu-chu-ky', () => {
  assert.strictEqual(kiem(undefined).ketQua, 'thieu-chu-ky');
  assert.strictEqual(kiem(null).ketQua, 'thieu-chu-ky');
  const { chuKy, ...thieu } = khoiKy(CHINH);
  assert.ok(chuKy);
  const kq = kiem(thieu);
  assert.strictEqual(kq.ketQua, 'thieu-chu-ky');
  assert.strictEqual(kq.khoa, thieu.khoa);
  assert.strictEqual(kiem({ ...thieu, chuKy: '' }).ketQua, 'thieu-chu-ky');
});

test('chữ ký: khóa lạ ra khoa-la; cacKhoa rỗng cũng ra khoa-la', () => {
  const khoiLa = khoiKy(LA);
  const kq = kiem(khoiLa);
  assert.strictEqual(kq.ketQua, 'khoa-la');
  assert.strictEqual(kq.khoa, khoiLa.khoa);
  assert.strictEqual(kiem(khoiKy(CHINH), {}, []).ketQua, 'khoa-la');
  assert.strictEqual(ck.kiemChuKy({ version: VERSION, tenTep: TEN_TEP, sha512: SHA, ucpChuKy: khoiKy(CHINH) }).ketQua, 'khoa-la');
});

test('chữ ký: ký bằng khóa dự phòng ra dung với tên du-phong', () => {
  const kq = kiem(khoiKy(DU_PHONG));
  assert.strictEqual(kq.ketQua, 'dung');
  assert.strictEqual(kq.ten, 'du-phong');
});

test('chữ ký: thuatToan khác ed25519 ra sai-chu-ky', () => {
  assert.strictEqual(kiem({ ...khoiKy(CHINH), thuatToan: 'rsa' }).ketQua, 'sai-chu-ky');
  assert.strictEqual(kiem({ ...khoiKy(CHINH), thuatToan: undefined }).ketQua, 'sai-chu-ky');
});

test('chữ ký: chữ ký trùng khóa nhưng là chữ ký của khóa khác ra sai-chu-ky', () => {
  const khoi = { ...khoiKy(LA), khoa: ck.maKhoa(CHINH.congKhai) };
  assert.strictEqual(kiem(khoi).ketQua, 'sai-chu-ky');
});

test('chữ ký: đầu vào rác không làm hàm ném', () => {
  const rac = [
    'chuoi', 42, true, [], [1, 2], { khoa: 5, chuKy: 7 }, { khoa: {}, chuKy: [] },
    { thuatToan: 'ed25519', khoa: ck.maKhoa(CHINH.congKhai), chuKy: '%%%khong-phai-base64%%%' },
  ];
  for (const r of rac) {
    let kq;
    assert.doesNotThrow(() => { kq = kiem(r); });
    assert.ok(['thieu-chu-ky', 'khoa-la', 'sai-chu-ky', 'loi'].includes(kq.ketQua), `ketQua lạ: ${kq.ketQua}`);
  }
  assert.doesNotThrow(() => ck.kiemChuKy());
  assert.doesNotThrow(() => ck.kiemChuKy(null, null));
  assert.doesNotThrow(() => kiem(khoiKy(CHINH), {}, [{ ten: 'hong', pem: 'khong phai pem' }, null, 'x']));
  assert.strictEqual(kiem(khoiKy(CHINH), {}, [{ ten: 'hong', pem: 'khong phai pem' }]).ketQua, 'khoa-la');
  // version, tenTep kiểu lạ vẫn không ném
  assert.doesNotThrow(() => kiem(khoiKy(CHINH), { version: { a: 1 }, tenTep: null, sha512: undefined }));
});

test('chữ ký: maKhoa ra 16 ký tự hex thường, ổn định, khớp sha256 DER SPKI', () => {
  const m1 = ck.maKhoa(CHINH.congKhai);
  assert.match(m1, /^[0-9a-f]{16}$/);
  assert.strictEqual(ck.maKhoa(CHINH.congKhai), m1);
  const der = crypto.createPublicKey(CHINH.congKhai).export({ type: 'spki', format: 'der' });
  assert.strictEqual(m1, crypto.createHash('sha256').update(der).digest('hex').slice(0, 16));
  assert.notStrictEqual(ck.maKhoa(DU_PHONG.congKhai), m1);
});

test('chữ ký: cacKhoaNhung chỉ trả khóa khác null', () => {
  const ds = ck.cacKhoaNhung();
  assert.ok(Array.isArray(ds));
  for (const k of ds) {
    assert.ok(k.ten && k.pem);
    assert.ok(Object.prototype.hasOwnProperty.call(ck.KHOA_CONG_KHAI, k.ten));
  }
  const soKhacNull = Object.values(ck.KHOA_CONG_KHAI).filter(Boolean).length;
  assert.strictEqual(ds.length, soKhacNull);
});

test('chữ ký: sha512Tep đọc bằng luồng ra base64 đúng; tệp không có thì Promise bị từ chối', async () => {
  const tm = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-chuky-'));
  try {
    const tep = path.join(tm, 'a.bin');
    const dl = crypto.randomBytes(300 * 1024);
    fs.writeFileSync(tep, dl);
    assert.strictEqual(await ck.sha512Tep(tep), crypto.createHash('sha512').update(dl).digest('base64'));
    await assert.rejects(ck.sha512Tep(path.join(tm, 'khong-co.bin')));
  } finally {
    fs.rmSync(tm, { recursive: true, force: true });
  }
});

// ── scripts/ky-ban-phat-hanh.js ──

// Thư mục dist giả giống electron-builder: tệp Setup trên đĩa có dấu cách, latest.yml ghi tên có gạch ngang
function taoDistGia() {
  const tm = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-dist-'));
  const dl = crypto.randomBytes(64 * 1024);
  fs.writeFileSync(path.join(tm, 'UP Core PM Setup 2.3.0.exe'), dl);
  fs.writeFileSync(path.join(tm, 'UP Core PM 2.3.0.exe'), crypto.randomBytes(1024));   // bản Portable, không ký
  const sha = crypto.createHash('sha512').update(dl).digest('base64');
  const yml = [
    'version: 2.3.0',
    'files:',
    `  - url: ${TEN_TEP}`,
    `    sha512: ${sha}`,
    `    size: ${dl.length}`,
    `path: ${TEN_TEP}`,
    `sha512: ${sha}`,
    "releaseDate: '2026-12-12T00:00:00.000Z'",
    '',
  ].join('\n');
  fs.writeFileSync(path.join(tm, 'latest.yml'), yml, 'utf8');
  return { tm, yml, sha, size: dl.length, tepSetup: path.join(tm, 'UP Core PM Setup 2.3.0.exe') };
}

test('ký bản: kyLatestYml nối khối ucpChuKy, đọc lại đúng, kiemChuKy ra dung, trường cũ giữ nguyên', async () => {
  const d = taoDistGia();
  try {
    const kq = await kyLatestYml({ thuMucDist: d.tm, pemRieng: CHINH.rieng, cacKhoa: CAC_KHOA });
    assert.deepStrictEqual(kq, { version: '2.3.0', tenTep: TEN_TEP, khoa: ck.maKhoa(CHINH.congKhai) });
    const moi = fs.readFileSync(path.join(d.tm, 'latest.yml'), 'utf8');
    assert.ok(moi.startsWith(d.yml), 'phần trên của latest.yml phải giữ nguyên từng byte');
    const doc = yaml.load(moi);
    assert.deepStrictEqual(Object.keys(doc.ucpChuKy).sort(), ['chuKy', 'khoa', 'thuatToan']);
    assert.strictEqual(doc.ucpChuKy.thuatToan, 'ed25519');
    assert.strictEqual(doc.ucpChuKy.khoa, ck.maKhoa(CHINH.congKhai));
    assert.strictEqual(doc.version, '2.3.0');
    assert.strictEqual(doc.path, TEN_TEP);
    assert.strictEqual(doc.sha512, d.sha);
    assert.strictEqual(doc.releaseDate, '2026-12-12T00:00:00.000Z');
    assert.deepStrictEqual(doc.files, [{ url: TEN_TEP, sha512: d.sha, size: d.size }]);
    const k = ck.kiemChuKy({ version: doc.version, tenTep: doc.path, sha512: doc.sha512, ucpChuKy: doc.ucpChuKy }, CAC_KHOA);
    assert.strictEqual(k.ketQua, 'dung');
    // Ký lần hai: đã có ucpChuKy → lỗi, tệp không đổi
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: CHINH.rieng, cacKhoa: CAC_KHOA }), /ucpChuKy/);
    assert.strictEqual(fs.readFileSync(path.join(d.tm, 'latest.yml'), 'utf8'), moi);
  } finally {
    fs.rmSync(d.tm, { recursive: true, force: true });
  }
});

test('ký bản: latest.yml không kết thúc bằng xuống dòng vẫn nối khối đúng', async () => {
  const d = taoDistGia();
  try {
    fs.writeFileSync(path.join(d.tm, 'latest.yml'), d.yml.trimEnd(), 'utf8');
    await kyLatestYml({ thuMucDist: d.tm, pemRieng: DU_PHONG.rieng, cacKhoa: CAC_KHOA });
    const doc = yaml.load(fs.readFileSync(path.join(d.tm, 'latest.yml'), 'utf8'));
    assert.strictEqual(doc.releaseDate, '2026-12-12T00:00:00.000Z');
    assert.strictEqual(doc.ucpChuKy.khoa, ck.maKhoa(DU_PHONG.congKhai));
  } finally {
    fs.rmSync(d.tm, { recursive: true, force: true });
  }
});

test('ký bản: đổi 1 byte tệp Setup → lỗi sha512, latest.yml không đổi', async () => {
  const d = taoDistGia();
  try {
    const buf = fs.readFileSync(d.tepSetup);
    buf[100] ^= 0xff;
    fs.writeFileSync(d.tepSetup, buf);
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: CHINH.rieng, cacKhoa: CAC_KHOA }), /sha512/);
    assert.strictEqual(fs.readFileSync(path.join(d.tm, 'latest.yml'), 'utf8'), d.yml);
  } finally {
    fs.rmSync(d.tm, { recursive: true, force: true });
  }
});

test('ký bản: khóa riêng không khớp cacKhoa, hoặc cacKhoa rỗng → lỗi, latest.yml không đổi', async () => {
  const d = taoDistGia();
  try {
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: LA.rieng, cacKhoa: CAC_KHOA }), /không khớp khóa công khai/);
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: CHINH.rieng, cacKhoa: [] }), /không khớp khóa công khai/);
    assert.strictEqual(fs.readFileSync(path.join(d.tm, 'latest.yml'), 'utf8'), d.yml);
  } finally {
    fs.rmSync(d.tm, { recursive: true, force: true });
  }
});

test('ký bản: thiếu khóa, khóa hỏng, thiếu trường yml → lỗi', async () => {
  const d = taoDistGia();
  try {
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: '', cacKhoa: CAC_KHOA }), /Thiếu khóa ký/);
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: 'rac', cacKhoa: CAC_KHOA }), /không hợp lệ/);
    fs.writeFileSync(path.join(d.tm, 'latest.yml'), 'version: 2.3.0\nreleaseDate: x\n', 'utf8');
    await assert.rejects(kyLatestYml({ thuMucDist: d.tm, pemRieng: CHINH.rieng, cacKhoa: CAC_KHOA }), /thiếu trường/);
  } finally {
    fs.rmSync(d.tm, { recursive: true, force: true });
  }
});

test('ký bản: chạy dòng lệnh thiếu biến môi trường khóa → thoát 1, không ký', () => {
  const d = taoDistGia();
  try {
    fs.mkdirSync(path.join(d.tm, 'dist'));
    for (const t of fs.readdirSync(d.tm)) if (t !== 'dist') fs.renameSync(path.join(d.tm, t), path.join(d.tm, 'dist', t));
    const env = { ...process.env };
    delete env.UCP_KHOA_KY_ED25519;
    const r = spawnSync(process.execPath, [path.join(GOC_APP, 'scripts', 'ky-ban-phat-hanh.js')], { cwd: d.tm, env, encoding: 'utf8' });
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /Thiếu khóa ký/);
    assert.strictEqual(fs.readFileSync(path.join(d.tm, 'dist', 'latest.yml'), 'utf8'), d.yml);
  } finally {
    fs.rmSync(d.tm, { recursive: true, force: true });
  }
});

// ── scripts/tao-khoa-ky.js ──

test('tạo khóa: namTrongKho đúng cho trong kho, ngoài kho, khác hoa thường trên Windows', () => {
  const goc = path.resolve(os.tmpdir(), 'kho-thu');
  assert.strictEqual(namTrongKho(path.join(goc, 'a', 'khoa.pem'), goc), true);
  assert.strictEqual(namTrongKho(goc, goc), true);
  assert.strictEqual(namTrongKho(path.resolve(os.tmpdir(), 'khac', 'khoa.pem'), goc), false);
  assert.strictEqual(namTrongKho(path.resolve(os.tmpdir(), 'kho-thu-2', 'khoa.pem'), goc), false);
  assert.strictEqual(namTrongKho(path.join(goc.toUpperCase(), 'A', 'KHOA.PEM'), goc, true), true);
  assert.strictEqual(namTrongKho(path.join(goc, 'x.pem'), null), false);
});

test('tạo khóa: timGocKho tìm thấy kho chứa script; từ chối ghi tệp trong kho, thiếu --ra, tệp đã có', () => {
  const goc = timGocKho(path.join(GOC_APP, 'scripts'));
  assert.ok(goc, 'không thấy gốc kho');
  assert.ok(fs.existsSync(path.join(goc, '.git')));
  const script = path.join(GOC_APP, 'scripts', 'tao-khoa-ky.js');
  const tepTrongKho = path.join(GOC_APP, 'test', 'khong-duoc-tao.pem');
  let r = spawnSync(process.execPath, [script, '--ra', tepTrongKho], { encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  assert.ok(!fs.existsSync(tepTrongKho));
  r = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  const tm = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-khoa-'));
  try {
    const coSan = path.join(tm, 'co-san.pem');
    fs.writeFileSync(coSan, 'x');
    r = spawnSync(process.execPath, [script, '--ra', coSan], { encoding: 'utf8' });
    assert.strictEqual(r.status, 1);
    assert.strictEqual(fs.readFileSync(coSan, 'utf8'), 'x');
  } finally {
    fs.rmSync(tm, { recursive: true, force: true });
  }
});

test('tạo khóa: ghi khóa riêng ra tệp ngoài kho, chỉ in khóa công khai và mã khóa', () => {
  const tm = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-khoa-'));
  try {
    const tep = path.join(tm, 'khoa-thu.pem');
    const r = spawnSync(process.execPath, [path.join(GOC_APP, 'scripts', 'tao-khoa-ky.js'), '--ra', tep], { encoding: 'utf8' });
    assert.strictEqual(r.status, 0, r.stderr);
    const rieng = fs.readFileSync(tep, 'utf8');
    const congKhai = crypto.createPublicKey(rieng).export({ type: 'spki', format: 'pem' });
    assert.ok(r.stdout.includes(congKhai.trim()));
    assert.ok(r.stdout.includes('Mã khóa: ' + ck.maKhoa(congKhai)));
    // Không in khóa riêng: phần thân base64 của khóa riêng không xuất hiện trong stdout
    const than = rieng.split(/\r?\n/).filter(d => d && !d.startsWith('-----')).join('');
    assert.ok(!r.stdout.includes(than));
    assert.ok(!r.stdout.includes('PRIV' + 'ATE'));
  } finally {
    fs.rmSync(tm, { recursive: true, force: true });
  }
});
