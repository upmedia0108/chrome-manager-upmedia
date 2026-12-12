// Test hàm thuần của gói tiện ích thử nghiệm (phiếu 4b): src/devPackages.js + src/extAutomation.js.
// Không chạy PowerShell, không mở Chrome.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dp = require('../src/devPackages');
const ea = require('../src/extAutomation');
const pm = require('../src/progressMath');

const ID_A = 'a'.repeat(32);
const ID_B = 'b'.repeat(32);

// ── slugify ───────────────────────────────────────────────
test('slugify: bỏ dấu tiếng Việt, chữ thường, gạch nối', () => {
  assert.strictEqual(dp.slugify('Tiện ích Đăng Bài  UP Media'), 'tien-ich-dang-bai-up-media');
  assert.strictEqual(dp.slugify('  --Abc_123!!  '), 'abc-123');
});
test('slugify: tên rỗng hoặc toàn ký tự lạ thì trả "goi"', () => {
  assert.strictEqual(dp.slugify(''), 'goi');
  assert.strictEqual(dp.slugify('!!!'), 'goi');
  assert.strictEqual(dp.slugify(null), 'goi');
});

// ── validateManifest ──────────────────────────────────────
test('validateManifest: manifest đủ trường, có key, tách quyền và quyền truy cập trang', () => {
  const r = dp.validateManifest({
    name: 'Gói thử', version: '1.2.3', manifest_version: 3, key: 'MIIBIjAN',
    permissions: ['tabs', 'storage', 'https://*.example.com/*', '<all_urls>'],
    host_permissions: ['https://a.example.com/*'],
  });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.name, 'Gói thử');
  assert.strictEqual(r.version, '1.2.3');
  assert.strictEqual(r.hasKey, true);
  assert.deepStrictEqual(r.permissions, ['tabs', 'storage']);
  assert.deepStrictEqual(r.hostPermissions, ['https://*.example.com/*', '<all_urls>', 'https://a.example.com/*']);
  assert.deepStrictEqual(r.errors, []);
});
test('validateManifest: không có key thì hasKey=false', () => {
  const r = dp.validateManifest({ name: 'X', version: '1.0', manifest_version: 2 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.hasKey, false);
});
test('validateManifest: thiếu name, version, manifest_version sai thì báo lỗi từng trường', () => {
  const r = dp.validateManifest({ manifest_version: 1 });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.errors.length, 3);
  assert.ok(r.errors.some(e => e.includes('"name"')));
  assert.ok(r.errors.some(e => e.includes('"version"')));
  assert.ok(r.errors.some(e => e.includes('"manifest_version"')));
});
test('validateManifest: không phải đối tượng, version sai dạng', () => {
  assert.strictEqual(dp.validateManifest(null).ok, false);
  assert.strictEqual(dp.validateManifest([]).ok, false);
  const r = dp.validateManifest({ name: 'X', version: 'abc', manifest_version: 3 });
  assert.strictEqual(r.ok, false);
});
test('validateManifest: tên __MSG_x__ đọc từ _locales của default_locale', () => {
  const files = { '_locales/vi/messages.json': { Ext_Name: { message: 'Tên Tiếng Việt' } } };
  const r = dp.validateManifest({ name: '__MSG_ext_name__', version: '1.0', manifest_version: 3, default_locale: 'vi' }, files);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.name, 'Tên Tiếng Việt');
  // không có messages.json → lỗi
  const bad = dp.validateManifest({ name: '__MSG_ext_name__', version: '1.0', manifest_version: 3, default_locale: 'vi' }, {});
  assert.strictEqual(bad.ok, false);
});

// ── findUnpackedInstall ───────────────────────────────────
test('findUnpackedInstall: trùng đường dẫn khác hoa thường, dấu / và dấu \\ cuối', () => {
  const settings = { [ID_A]: { location: 4, path: 'C:\\Users\\Ten\\AppData\\Local\\UP Media\\Chrome Manager\\goi-tien-ich\\goi-thu' } };
  const r = dp.findUnpackedInstall(settings, 'c:/users/ten/appdata/local/up media/chrome manager/goi-tien-ich/goi-thu\\');
  assert.deepStrictEqual(r, { id: ID_A });
});
test('findUnpackedInstall: bỏ mục location khác 4, mã không hợp lệ, thư mục khác', () => {
  const settings = {
    [ID_A]: { location: 1, path: 'C:\\goi' },
    [ID_B]: { location: 4, path: 'C:\\khac' },
    notAnId: { location: 4, path: 'C:\\goi' },
  };
  assert.strictEqual(dp.findUnpackedInstall(settings, 'C:\\goi'), null);
  assert.strictEqual(dp.findUnpackedInstall(null, 'C:\\goi'), null);
  assert.strictEqual(dp.findUnpackedInstall(settings, ''), null);
});
test('detectInstalled: gộp Preferences + Secure Preferences của profile', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upm-test-prof-'));
  try {
    fs.writeFileSync(path.join(dir, 'Preferences'), JSON.stringify({ extensions: { settings: { [ID_A]: { location: 4 } } } }));
    fs.writeFileSync(path.join(dir, 'Secure Preferences'), '\uFEFF' + JSON.stringify({ extensions: { settings: { [ID_A]: { path: 'D:\\Goi\\Thu' } } } }));
    assert.deepStrictEqual(dp.detectInstalled(dir, 'd:\\goi\\thu'), { id: ID_A });
    assert.strictEqual(dp.detectInstalled(dir, 'd:\\goi\\khac'), null);
    assert.strictEqual(dp.detectInstalled(path.join(dir, 'khong-co'), 'd:\\goi\\thu'), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ── danh sách gói ─────────────────────────────────────────
test('danh sách gói: upsert, đặt/bỏ trạng thái Chrome, chỉ xóa khi không còn da-cai', () => {
  const rec = dp.makeRecord({ name: 'G', version: '1.0', permissions: ['tabs'], hostPermissions: [], hasKey: false }, 'g', 'C:\\g', 'T1', null);
  let list = dp.upsertPackage([], rec);
  assert.strictEqual(list.length, 1);
  list = dp.setProfileStatus(list, 'g', 'Profile 1', { status: 'da-cai', version: '1.0', at: 'T2', note: '' });
  list = dp.setProfileStatus(list, 'g', 'Profile 2', { status: 'can-lam-tay', version: '', at: 'T2', note: 'x' });
  assert.deepStrictEqual(dp.listInstalledDirs(list[0]), ['Profile 1']);
  assert.strictEqual(dp.canDeletePackage(list[0]), false);
  list = dp.removeProfileStatus(list, 'g', 'Profile 1');
  assert.strictEqual(dp.canDeletePackage(list[0]), true);
  // cập nhật giữ trạng thái và ngày nhập
  const rec2 = dp.makeRecord({ name: 'G', version: '1.1', permissions: [], hostPermissions: [], hasKey: false }, 'g', 'C:\\g', 'T3', list[0]);
  assert.strictEqual(rec2.importedAt, 'T1');
  assert.strictEqual(rec2.updatedAt, 'T3');
  assert.ok(rec2.profiles['Profile 2']);
});

// ── importPackage (thư mục) ───────────────────────────────
function writePkg(dir, name, version) {
  fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name, version, manifest_version: 3 }));
  fs.writeFileSync(path.join(dir, 'sub', 'a.js'), 'v' + version);
}
test('importPackage: nhập thư mục, cập nhật ghi đè CÙNG thư mục, từ chối khác tên và trùng slug', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upm-test-imp-'));
  try {
    const baseDir = path.join(root, 'goi');
    const src1 = path.join(root, 'nguon1'); writePkg(src1, 'Gói Thử', '1.0.0');
    const r1 = await dp.importPackage(src1, { baseDir, existingSlugs: [] });
    assert.strictEqual(r1.ok, true);
    assert.strictEqual(r1.slug, 'goi-thu');
    assert.strictEqual(r1.folder, path.join(baseDir, 'goi-thu'));
    assert.ok(fs.existsSync(path.join(r1.folder, 'sub', 'a.js')));
    // nhập lại cùng tên như gói mới → từ chối
    const dup = await dp.importPackage(src1, { baseDir, existingSlugs: ['goi-thu'] });
    assert.strictEqual(dup.ok, false);
    // cập nhật: cùng thư mục, nội dung mới
    const src2 = path.join(root, 'nguon2'); writePkg(src2, 'Gói Thử', '1.1.0');
    const r2 = await dp.importPackage(src2, { baseDir, slug: 'goi-thu', expectName: 'Gói Thử' });
    assert.strictEqual(r2.ok, true);
    assert.strictEqual(r2.folder, r1.folder);
    assert.strictEqual(r2.replaced, true);
    assert.strictEqual(fs.readFileSync(path.join(r1.folder, 'sub', 'a.js'), 'utf8'), 'v1.1.0');
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(r1.folder, 'manifest.json'), 'utf8')).version, '1.1.0');
    // cập nhật bằng gói tên khác → từ chối, bản cũ còn nguyên
    const src3 = path.join(root, 'nguon3'); writePkg(src3, 'Gói Khác', '9.0.0');
    const r3 = await dp.importPackage(src3, { baseDir, slug: 'goi-thu', expectName: 'Gói Thử' });
    assert.strictEqual(r3.ok, false);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(r1.folder, 'manifest.json'), 'utf8')).version, '1.1.0');
    // thư mục không có manifest
    const empty = path.join(root, 'rong'); fs.mkdirSync(empty);
    assert.strictEqual((await dp.importPackage(empty, { baseDir })).ok, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('findManifestRoot: gốc, một thư mục con duy nhất, nhiều thư mục con', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upm-test-mr-'));
  try {
    const a = path.join(root, 'a'); fs.mkdirSync(path.join(a, 'in'), { recursive: true });
    fs.writeFileSync(path.join(a, 'in', 'manifest.json'), '{}');
    assert.strictEqual(dp.findManifestRoot(a), path.join(a, 'in'));
    fs.mkdirSync(path.join(a, 'in2'));
    assert.strictEqual(dp.findManifestRoot(a), null);
    fs.writeFileSync(path.join(a, 'manifest.json'), '{}');
    assert.strictEqual(dp.findManifestRoot(a), a);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// ── Thoát chuỗi PowerShell ────────────────────────────────
test('psQuote: nhân đôi nháy đơn (kể cả nháy cong), giữ nguyên nháy kép, $ và dấu backtick', () => {
  assert.strictEqual(ea.psQuote("a'b"), "'a''b'");
  assert.strictEqual(ea.psQuote('a"b$c`d'), "'a\"b$c`d'");
  assert.strictEqual(ea.psQuote('\u2018x\u2019'), "'\u2018\u2018x\u2019\u2019'");
  assert.strictEqual(ea.psQuote(null), "''");
});
test('buildAutomationScript: tên và đường dẫn có \', ", `, $ chỉ nằm trong chuỗi nháy đơn đã thoát', () => {
  const evil = "x'; Remove-Item C:\\ -Recurse; '\"`$(calc)";
  const folder = "C:\\a'b\\\"c`d$e";
  const s = ea.buildAutomationScript({ action: 'install', hwnd: '12345', folder, extName: evil, extId: ID_A });
  const lines = s.split('\n');
  assert.ok(lines.includes('$extName = ' + ea.psQuote(evil)));
  assert.ok(lines.includes('$folder = ' + ea.psQuote(folder)));
  assert.ok(lines.includes('$hwndNum = 12345'));
  assert.ok(lines.includes("$claudePats = @('Claude.ai')"));
  assert.ok(!lines.some(l => l.startsWith('Remove-Item')));          // không có dòng lệnh chèn thêm
  assert.ok(!s.includes('P4a'));                                       // không dùng tên namespace của script thử
  assert.ok(s.includes("'UPMExt.W'"));
});
test('buildAutomationScript: từ chối thao tác lạ, hwnd không phải số, thiếu tên hoặc thư mục', () => {
  assert.throws(() => ea.buildAutomationScript({ action: 'format', hwnd: '1', extName: 'x' }));
  assert.throws(() => ea.buildAutomationScript({ action: 'reload', hwnd: '1; calc', extName: 'x', extId: ID_A }));
  assert.throws(() => ea.buildAutomationScript({ action: 'reload', hwnd: '0', extName: 'x', extId: ID_A }));
  assert.throws(() => ea.buildAutomationScript({ action: 'install', hwnd: '1', extName: 'x', extId: ID_A, folder: '' }));
  assert.throws(() => ea.buildAutomationScript({ action: 'remove', hwnd: '1', extName: ' ', extId: ID_A }));
  assert.doesNotThrow(() => ea.buildAutomationScript({ action: 'close', hwnd: '77' }));
});

// ── Đọc dòng JSON kết quả ─────────────────────────────────
test('parseResultLine: lấy dòng JSON cuối, bỏ qua dòng nhiễu', () => {
  const out = 'rác\r\n{"ok":false,"step":"cu"}\r\n{"ok":true,"step":"cai","verified":true,"note":"tốt"}\r\n\r\n';
  assert.deepStrictEqual(ea.parseResultLine(out), { ok: true, step: 'cai', verified: true, note: 'tốt' });
});
test('parseResultLine: hỏng hoặc rỗng thì trả lỗi, không ném', () => {
  for (const bad of ['', null, undefined, 'không có json', '{hỏng', '[1,2]', '{"ok":"có"}']) {
    const r = ea.parseResultLine(bad);
    assert.strictEqual(r.ok, false);
    assert.strictEqual(typeof r.step, 'string');
  }
  assert.strictEqual(ea.parseResultLine('{hỏng').step, 'khong-doc-duoc-ket-qua');
});

// ── Chọn cửa sổ của profile (dữ liệu đo thật Chrome 158) ──
const DEF = 'C:\\Users\\u\\AppData\\Local\\Google\\Chrome\\User Data';
const REAL = { hwnd: '10', aumid: 'Chrome.UserData.Profile1', relaunch: '"C:\\chrome.exe" --profile-directory="Profile 1"', dir: 'Profile 1' };
const TMP1 = { hwnd: '20', aumid: 'Chrome.ud.Profile1', relaunch: '', dir: 'Profile 1' };
const TMPD = { hwnd: '30', aumid: 'Chrome.ud.Default', relaunch: '', dir: 'Default' };
const REALD = { hwnd: '40', aumid: 'Chrome', relaunch: '"C:\\chrome.exe" --profile-directory=Default', dir: 'Default' };

test('pickProfileWindow: ca sự cố — hồ sơ tạm KHÔNG được lùi sang cửa sổ Chrome thật', () => {
  assert.strictEqual(ea.pickProfileWindow([REAL], 'Profile 1', 'C:\\t\\ud', DEF), null);
  assert.strictEqual(ea.pickProfileWindow([REAL, REALD], 'Default', 'C:\\t\\ud', DEF), null);
});
test('pickProfileWindow: hồ sơ tạm chọn đúng cửa sổ Chrome.ud.*, kể cả Default', () => {
  assert.strictEqual(ea.pickProfileWindow([REAL, TMP1, TMPD], 'Profile 1', 'C:\\t\\ud', DEF).hwnd, '20');
  assert.strictEqual(ea.pickProfileWindow([REAL, REALD, TMP1, TMPD], 'default', 'C:\\t\\UD\\', DEF).hwnd, '30');
});
test('pickProfileWindow: mặc định chọn Chrome.UserData.* hoặc Chrome, không chọn Chrome.ud.*', () => {
  assert.strictEqual(ea.pickProfileWindow([TMP1, REAL], 'Profile 1', null, DEF).hwnd, '10');
  assert.strictEqual(ea.pickProfileWindow([TMP1], 'Profile 1', '', DEF), null);
  assert.strictEqual(ea.pickProfileWindow([TMPD, REALD], 'Default', DEF.toLowerCase(), DEF).hwnd, '40');
  assert.strictEqual(ea.pickProfileWindow([{ ...REAL, relaunch: '"x" --user-data-dir="D:\\khac" --profile-directory="Profile 1"' }], 'Profile 1', null, DEF), null);
});
test('pickProfileWindow: tag trùng UserData nhưng khác đường dẫn mặc định, không có relaunch → null; có relaunch khớp → nhận', () => {
  const other = 'D:\\x\\User Data';
  assert.strictEqual(ea.pickProfileWindow([REAL], 'Profile 1', other, DEF), null);
  const withRel = { hwnd: '50', aumid: 'Chrome.UserData.Profile1', relaunch: '"c" --user-data-dir="D:\\x\\User Data" --profile-directory="Profile 1"', dir: 'Profile 1' };
  assert.strictEqual(ea.pickProfileWindow([REAL, withRel], 'Profile 1', other, DEF).hwnd, '50');
  assert.strictEqual(ea.pickProfileWindow([REAL], '', null, DEF), null);
});
test('buildAutomationScript: có $udExpect/$udDefault đã psQuote và kiểm hồ sơ TRƯỚC switch thao tác', () => {
  const s = ea.buildAutomationScript({ action: 'close', hwnd: '9', userDataDir: "C:\\t'\\ud", defaultUserDataDir: DEF });
  const lines = s.split('\n');
  assert.ok(lines.includes('$udExpect = ' + ea.psQuote("C:\\t'\\ud")));
  assert.ok(lines.includes('$udDefault = ' + ea.psQuote(DEF)));
  const iCheck = lines.indexOf('  Check-Profile $win');
  const iSwitch = lines.findIndex(l => l.startsWith('  switch ($action)'));
  assert.ok(iCheck > 0 && iSwitch > iCheck);
  const d = ea.buildAutomationScript({ action: 'close', hwnd: '9', userDataDir: DEF.toLowerCase(), defaultUserDataDir: DEF });
  assert.ok(d.split('\n').includes("$udExpect = ''"));   // mặc định → rỗng
});

// ── Đọc --user-data-dir từ dòng lệnh ──────────────────────
test('parseUserDataDirArg: 3 dạng (nháy quanh giá trị, nháy quanh cả tham số, không nháy)', () => {
  const p = ea.parseUserDataDirArg;
  assert.deepStrictEqual(p('"C:\\c.exe" --user-data-dir="D:\\a b\\User Data" --x'), { present: true, ok: true, value: 'D:\\a b\\User Data' });
  assert.deepStrictEqual(p('"C:\\c.exe" "--user-data-dir=D:\\a b\\User Data" --profile-directory=Default'), { present: true, ok: true, value: 'D:\\a b\\User Data' });
  assert.deepStrictEqual(p('c.exe --user-data-dir=D:\\ab\\ud --profile-directory=Default'), { present: true, ok: true, value: 'D:\\ab\\ud' });
  assert.deepStrictEqual(p('c.exe --profile-directory=Default'), { present: false, ok: true, value: '' });
});
test('parseUserDataDirArg: dạng hỏng (cách bằng dấu cách, thiếu nháy đóng, rỗng) → ok=false', () => {
  const p = ea.parseUserDataDirArg;
  for (const bad of ['c.exe --user-data-dir "D:\\a b"', 'c.exe --user-data-dir="D:\\a b', 'c.exe "--user-data-dir=D:\\a b', 'c.exe --user-data-dir=', 'c.exe --user-data-dir="" --x']) {
    const r = p(bad);
    assert.strictEqual(r.present, true, bad);
    assert.strictEqual(r.ok, false, bad);
  }
});
test('pickProfileWindow: relaunch có user-data-dir có dấu cách / dạng hỏng', () => {
  const w = rel => ({ hwnd: '7', aumid: 'Chrome.UserData.Profile1', relaunch: rel, dir: 'Profile 1' });
  const ud = 'D:\\a b\\User Data';
  assert.strictEqual(ea.pickProfileWindow([w('"c" "--user-data-dir=D:\\a b\\User Data" --profile-directory="Profile 1"')], 'Profile 1', ud, DEF).hwnd, '7');
  assert.strictEqual(ea.pickProfileWindow([w('c --user-data-dir "D:\\a b\\User Data"')], 'Profile 1', ud, DEF), null);
  assert.strictEqual(ea.pickProfileWindow([w('c --user-data-dir "D:\\a b\\User Data"')], 'Profile 1', null, DEF), null);
});
test('buildAutomationScript: chứa hàm Get-UdArg và Check-Profile dùng nó', () => {
  const s = ea.buildAutomationScript({ action: 'install', hwnd: '1', folder: 'C:\\a', extName: 'x', extId: ID_A, userDataDir: 'D:\\a b\\ud', defaultUserDataDir: DEF });
  assert.ok(s.includes('function Get-UdArg('));
  assert.ok(s.includes('$a = Get-UdArg $cmd'));
  assert.ok(!s.includes('(?:"([^"]+)"|(\\S+))'));      // regex cũ đã bỏ
});

// ── Phiếu 4c: nhận diện theo mã tiện ích ──────────────────
test('unpackedExtensionId: khớp mã Chrome thật đã đo, ổ đĩa viết thường cho cùng kết quả', () => {
  assert.strictEqual(dp.unpackedExtensionId('C:\\t\\goi-tien-ich\\up-thu'), 'gbokiipoalpaohplgpnnhhklieimfecl');
  assert.strictEqual(dp.unpackedExtensionId('c:\\t\\goi-tien-ich\\up-thu'), 'gbokiipoalpaohplgpnnhhklieimfecl');
  assert.strictEqual(dp.unpackedExtensionId('c:/t/goi-tien-ich/up-thu/'), 'gbokiipoalpaohplgpnnhhklieimfecl');
  assert.strictEqual(dp.unpackedExtensionId('D:\\Du lieu\\goi a'), 'ekkpaciflanmdoafbngfgjhhomnkfbil');
});
test('extensionIdFromKey: SHA-256 trên byte giải base64 của key, đổi 0-f thành a-p', () => {
  const crypto = require('crypto');
  const der = crypto.randomBytes(162);
  const key = der.toString('base64');
  const want = crypto.createHash('sha256').update(der).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, c => 'abcdefghijklmnop'['0123456789abcdef'.indexOf(c)]);
  assert.strictEqual(dp.extensionIdFromKey(key), want);
  assert.strictEqual(dp.extensionIdFromKey(key.replace(/(.{20})/g, '$1\n')), want);   // key xuống dòng vẫn đúng
  assert.match(want, /^[a-p]{32}$/);
  assert.strictEqual(dp.extensionIdFromKey(''), '');
});
test('packageExtId: dùng extId đã lưu; thiếu thì tính theo key trong manifest, không có key thì theo thư mục', () => {
  const crypto = require('crypto');
  assert.strictEqual(dp.packageExtId({ extId: ID_B, folder: 'C:\\x' }), ID_B);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upm-test-id-'));
  try {
    assert.strictEqual(dp.packageExtId({ folder: dir }), dp.unpackedExtensionId(dir));
    const key = crypto.randomBytes(100).toString('base64');
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ name: 'X', version: '1', manifest_version: 3, key }));
    assert.strictEqual(dp.packageExtId({ folder: dir }), dp.extensionIdFromKey(key));
    assert.strictEqual(dp.packageExtId({ extId: 'sai', folder: dir }), dp.extensionIdFromKey(key));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('importPackage: kết quả và makeRecord mang extId của thư mục gói', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upm-test-eid-'));
  try {
    const src = path.join(root, 'n'); writePkg(src, 'Gói Mã', '1.0.0');
    const r = await dp.importPackage(src, { baseDir: path.join(root, 'goi') });
    assert.strictEqual(r.extId, dp.unpackedExtensionId(r.folder));
    assert.strictEqual(dp.makeRecord(r, r.slug, r.folder, 'T', null).extId, r.extId);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('buildAutomationScript: mã tiện ích sai dạng bị từ chối, mã hợp lệ vào script bằng psQuote', () => {
  for (const bad of ['', 'abc', 'A'.repeat(32), 'q'.repeat(32), ID_A + "'; calc; '"]) {
    assert.throws(() => ea.buildAutomationScript({ action: 'reload', hwnd: '1', extName: 'x', extId: bad }), undefined, bad);
  }
  const s = ea.buildAutomationScript({ action: 'reload', hwnd: '1', extName: 'x', extId: ID_A, expectVersion: "1.2'3" });
  const lines = s.split('\n');
  assert.ok(lines.includes('$extId = ' + ea.psQuote(ID_A)));
  assert.ok(lines.includes('$expectVersion = ' + ea.psQuote("1.2'3")));
  assert.ok(lines.some(l => l.startsWith('$verLabels = @(') && l.includes("'Phiên bản'") && l.includes("'Version'")));
});
test('buildAutomationScript: có Open-Detail (?id=<mã>) và Check-Profile chạy trước switch', () => {
  const s = ea.buildAutomationScript({ action: 'install', hwnd: '1', folder: 'C:\\a', extName: 'x', extId: ID_A });
  assert.ok(s.includes('function Open-Detail('));
  assert.ok(s.includes("'chrome://extensions/?id=' + $id"));
  assert.ok(s.includes("'closeButton'"));
  assert.ok(s.includes('Open-Detail $w $extId'));
  assert.ok(!s.includes('Search-Ext $w $extName\n  $n = (Visible-List'));           // không còn đếm thẻ theo tên để kiểm cài
  const lines = s.split('\n');
  const iCheck = lines.indexOf('  Check-Profile $win');
  const iSwitch = lines.findIndex(l => l.startsWith('  switch ($action)'));
  assert.ok(iCheck > 0 && iSwitch > iCheck);
  assert.ok(lines.some(l => l.includes("'remove-dups' { Do-RemoveDups $win }")));
});
test('buildAutomationScript: remove-dups không nhận mã của gói, mã sai dạng hay danh sách rỗng', () => {
  const base = { action: 'remove-dups', hwnd: '1', extName: 'x', extId: ID_A };
  assert.throws(() => ea.buildAutomationScript({ ...base, dupIds: [ID_A] }));
  assert.throws(() => ea.buildAutomationScript({ ...base, dupIds: [ID_B, 'abc'] }));
  assert.throws(() => ea.buildAutomationScript({ ...base, dupIds: [] }));
  const s = ea.buildAutomationScript({ ...base, dupIds: [ID_B] });
  assert.ok(s.split('\n').includes('$dupIds = @(' + ea.psQuote(ID_B) + ')'));
  assert.ok(s.includes('function Do-RemoveDups('));
  assert.ok(s.includes("':khac-ten'") && s.includes("':khong-phai-giai-nen'"));
});
test('parseResultLine: đọc thêm version, versionMatch, dupIds (lọc mã sai), removed, skipped', () => {
  const line = JSON.stringify({ ok: true, step: 'cai', verified: true, note: '', version: '1.2.1', versionMatch: true,
    dupIds: [ID_B, 'rac'], removed: ID_A, skipped: ['x:khac-ten'] });
  const r = ea.parseResultLine(line);
  assert.strictEqual(r.version, '1.2.1');
  assert.strictEqual(r.versionMatch, true);
  assert.deepStrictEqual(r.dupIds, [ID_B]);
  assert.deepStrictEqual(r.removed, [ID_A]);
  assert.deepStrictEqual(r.skipped, ['x:khac-ten']);
  assert.strictEqual(ea.parseResultLine('{"ok":true}').version, undefined);
});

// ── Quét bản trùng tên trên trang danh sách ───────────────
test('extractIdsFromTexts: "ID: <mã>", "<mã>", "Mã: <mã>" nhận; chuỗi dài, mã ở giữa, chữ hoa không nhận', () => {
  const X = 'hdodbepafkabaddbldahhigniibpikop';
  const names = [
    'ID: ' + X, X, 'Mã: ' + ID_B, 'ID: ' + X,                       // trùng chỉ lấy 1 lần
    'ID ' + ID_A.replace(/a/g, 'c'),                                // sau khoảng trắng
    'ID: ' + X + ' (chi tiết)',                                     // mã ở giữa/không ở cuối
    'x'.repeat(60) + ' ID: ' + 'd'.repeat(32),                      // dài hơn 80
    'ID: ' + X.toUpperCase(),                                       // chữ hoa
    'ID:' + 'e'.repeat(33),                                         // 33 ký tự dính liền (không có ranh giới)
    'Tên tiện ích', '', null,
  ];
  assert.deepStrictEqual(ea.extractIdsFromTexts(names), [X, ID_B, 'c'.repeat(32)]);
  assert.deepStrictEqual(ea.extractIdsFromTexts('không phải mảng'), []);
});
test('buildAutomationScript: Scan-Dups dùng cùng regex, ghi scanNote khi không đọc được mã, Open-Ext chờ closeButton vắng', () => {
  const s = ea.buildAutomationScript({ action: 'install', hwnd: '1', folder: 'C:\\a', extName: 'x', extId: ID_A });
  assert.ok(s.includes("-cmatch '(?:^|[\\s:])([a-p]{32})$'"));
  assert.ok(s.includes("'khong doc duoc ma tren trang danh sach'"));
  assert.ok(s.includes("-not $last.Contains('?id=')"));
  const i = s.indexOf('function Open-Ext'), j = s.indexOf('function Ensure-Dev');
  assert.ok(s.slice(i, j).includes("'closeButton'"));
});

// ── Biến PowerShell không được che biến cấp script (PowerShell không phân biệt hoa thường, phạm vi động) ──
test('script sinh ra: không biến cục bộ nào trùng tên (không phân biệt hoa thường) với biến cấp script', () => {
  const s = ea.buildAutomationScript({ action: 'remove-dups', hwnd: '1', extName: 'x', extId: ID_A, dupIds: [ID_B] });
  const names = ['UpmHwnd', 'hwndNum', 'action', 'folder', 'extName', 'extId', 'expectVersion', 'dupIds', 'claudePats', 'pinLabels', 'clickCount', 'intervalValue', 'udExpect', 'udDefault',
    'AE', 'TS', 'PC', 'CT', 'VP', 'IP', 'TP', 'WP', 'H', 'verLabels', 'mdcCond', 'Res', 'Extra'];
  const lines = s.split('\n');
  const bodyStart = lines.findIndex(l => l.startsWith('$ErrorActionPreference'));
  const initOk = /^\$(script:)?(hwndNum|action|folder|extName|extId|expectVersion|dupIds|claudePats|pinLabels|clickCount|intervalValue|verLabels|udExpect|udDefault|AE|TS|PC|CT|VP|IP|TP|WP|UpmHwnd|Res|Extra|mdcCond) = /;
  const alt = names.join('|');
  const bad = [];
  lines.forEach((l, i) => {
    if (i < bodyStart) return;
    const t = l.trim();
    if (initOk.test(t) && !l.startsWith(' ')) return;            // gán khởi tạo ở cấp script (không thụt lề)
    if (new RegExp('foreach \\(\\$(' + alt + ') in ', 'i').test(t)) bad.push(t);
    if (new RegExp('(^|[;{(,]\\s*)\\$(' + alt + ') [-+]?= ', 'i').test(t)) bad.push(t);
    if (new RegExp('\\[[a-z0-9.\\[\\]]+\\]\\$(' + alt + ')\\b\\s*[,)]', 'i').test(t) && /^function /i.test(t)) bad.push(t);   // tham số hàm
  });
  assert.deepStrictEqual(bad, []);
  assert.ok(s.includes('$script:UpmHwnd = [IntPtr][long]$hwndNum'));
  assert.ok(!/\$H\b/.test(s));                                      // không còn $H trần
});

// ── Tiến trình và thời gian ước tính (phiếu 4d) ──────────
test('parseStepLine: chỉ nhận mã UPMSTEP đã biết và có nhãn tiếng Việt', () => {
  assert.strictEqual(ea.parseStepLine('UPMSTEP|mo-trang\r'), 'mo-trang');
  assert.strictEqual(ea.STEP_LABELS['dong-chrome'], 'Đóng Chrome');
  assert.strictEqual(ea.parseStepLine('UPMSTEP|khong-biet'), null);
  assert.strictEqual(ea.parseStepLine('nhiễu'), null);
});

// ── Phiếu 4e: bấm đúng biểu tượng tiện ích ───────────────
test('click-icon: mặc định và giới hạn tham số clicks, intervalMs', () => {
  assert.deepStrictEqual(ea.normalizeClickOptions(), { clicks: 2, intervalMs: 10000, keepOpen: false });
  assert.deepStrictEqual(ea.normalizeClickOptions({ clicks: '10', intervalMs: '120000', keepOpen: true }), { clicks: 10, intervalMs: 120000, keepOpen: true });
  for (const clicks of [0, 11, 1.5, 'x']) assert.throws(() => ea.normalizeClickOptions({ clicks, intervalMs: 10000 }));
  for (const intervalMs of [2999, 120001, 3.5, 'x']) assert.throws(() => ea.normalizeClickOptions({ clicks: 2, intervalMs }));
});

test('click-icon: script ghim theo nhãn, kiểm FromPoint trước mouse_event và không Invoke ToolbarActionView', () => {
  const s = ea.buildAutomationScript({ action: 'click-icon', hwnd: '1', extName: 'Kiểm hạn mức', extId: ID_A });
  assert.ok(s.includes("$pinLabels = @('Pin to toolbar','Ghim vào thanh công cụ')"));
  assert.ok(s.includes("'click-icon' { Do-ClickIcon $win }"));
  assert.ok(s.includes("Fail 'khong-co-tien-ich'"));
  assert.ok(s.includes("Fail 'bieu-tuong-khac-1'"));
  assert.ok(s.includes("Fail 'diem-bam-khong-khop'"));
  const clickBlock = s.slice(s.indexOf('function Find-ToolbarIcon'), s.indexOf('function Norm-Path'));
  assert.ok(clickBlock.indexOf('$AE::FromPoint') < clickBlock.indexOf('[UPMExt.W]::mouse_event'));
  assert.ok(!/ToolbarActionView[\s\S]{0,500}\.Invoke\(/.test(clickBlock));
  assert.ok(clickBlock.includes("Go-Url $w 'chrome://newtab'"));
});

test('click-icon: snapshots Document RuntimeId before click and finds only a new nearby Document', () => {
  const s = ea.buildAutomationScript({ action: 'click-icon', hwnd: '1', extName: 'Kiểm hạn mức', extId: ID_A });
  const popupBlock = s.slice(s.indexOf('function Snapshot-DocumentRuntimeIds'), s.indexOf('function Ensure-Pinned'));
  const clickBlock = s.slice(s.indexOf('function Do-ClickIcon'), s.indexOf('function Norm-Path'));
  assert.ok(popupBlock.includes('$documentEl.GetRuntimeId()'));
  assert.ok(popupBlock.includes('$CT::Document'));
  assert.ok(popupBlock.includes('$TS::Descendants'));
  assert.ok(!popupBlock.includes('$TS::Subtree'));
  assert.ok(!popupBlock.includes('NativeWindowHandle'));
  assert.ok(popupBlock.includes('$iconRect.X - 500'));
  assert.ok(popupBlock.includes('$regionTop + 700'));
  assert.ok(popupBlock.includes('AddSeconds(3)'));
  assert.ok(clickBlock.indexOf('Snapshot-DocumentRuntimeIds $w') < clickBlock.indexOf('[UPMExt.W]::mouse_event'));
});

test('click-icon: có nhãn bước và kết quả clicks giữ popupOpen true/false/null', () => {
  for (const code of ['mo-trang', 'ghim-bieu-tuong', 'bam-lan-1', 'cho', 'bam-lan-2', 'kiem-lai']) {
    assert.strictEqual(typeof ea.STEP_LABELS[code], 'string', code);
  }
  const r = ea.parseResultLine(JSON.stringify({ ok: true, step: 'bam-bieu-tuong', clicks: [
    { at: 'a', popupOpen: true, popupTitle: 'Popup kiểm hạn mức' },
    { at: 'b', popupOpen: false },
    { at: 'c', popupOpen: 'unknown', popupTitle: 'x'.repeat(100) },
  ] }));
  assert.deepStrictEqual(r.clicks, [
    { at: 'a', popupOpen: true, popupTitle: 'Popup kiểm hạn mức' },
    { at: 'b', popupOpen: false, popupTitle: '' },
    { at: 'c', popupOpen: null, popupTitle: 'x'.repeat(80) },
  ]);
});

test('click-icon: IPC/UI truyền tùy chọn, chạy tuần tự dùng ETA 35 giây và chỉ đóng Chrome do app mở khi không giữ', () => {
  // v2.1.0: mã gói tiện ích thử nghiệm chuyển từ main.js sang modules/chrome/goi-thu.js
  const mainSource = fs.readFileSync(path.join(__dirname, '..', 'modules', 'chrome', 'goi-thu.js'), 'utf8');
  const preloadSource = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const uiSource = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'devPkgUi.js'), 'utf8');
  assert.ok(mainSource.includes("options = extAutomation.normalizeClickOptions(rawOptions)"));
  assert.ok(mainSource.includes("closeWhenOpenedByUs: action === 'click-icon' ? !options.keepOpen : true"));
  assert.ok(mainSource.includes("action === 'click-icon' && doneDurationsMs.length === 0"));
  assert.ok(mainSource.includes('35000 - currentElapsedMs'));
  assert.ok(preloadSource.includes("devPkgRun: (slug, action, dirs, options)"));
  assert.ok(uiSource.includes('min="3" max="120" value="10"'));
  assert.ok(uiSource.includes('installedFilteredDirs(pkg)'));
});

test('script tự động hóa: có đủ bước theo thao tác và JSON vẫn là dòng cuối', () => {
  const install = ea.buildAutomationScript({ action: 'install', hwnd: '1', folder: 'C:\\goi', extName: 'x', extId: ID_A });
  for (const code of ['mo-trang', 'bat-che-do-nha-phat-trien', 'chon-thu-muc', 'kiem-lai', 'quet-ban-trung']) {
    assert.ok(install.includes(`Write-Output 'UPMSTEP|${code}'`), code);
  }
  const removeDups = ea.buildAutomationScript({ action: 'remove-dups', hwnd: '1', extName: 'x', extId: ID_A, dupIds: [ID_B] });
  assert.ok(removeDups.includes("Write-Output 'UPMSTEP|go-ban-trung'"));
  assert.ok(removeDups.trimEnd().endsWith('Write-Output (ConvertTo-Json -InputObject $script:Res -Compress)'));
});

test('estimateEta: chưa có Chrome xong dùng mặc định và đánh dấu ước tính', () => {
  assert.deepStrictEqual(pm.estimateEta({ action: 'install', doneDurationsMs: [], remaining: 3, currentElapsedMs: 5000 }), { etaMs: 70000, isGuess: true });
  assert.deepStrictEqual(pm.estimateEta({ action: 'reload', doneDurationsMs: [], remaining: 0, currentElapsedMs: 9999 }), { etaMs: 0, isGuess: true });
});

test('estimateEta: có Chrome xong dùng trung bình và trừ thời gian Chrome hiện tại', () => {
  assert.deepStrictEqual(pm.estimateEta({ action: 'install', doneDurationsMs: [20000, 30000], remaining: 2, currentElapsedMs: 10000 }), { etaMs: 40000, isGuess: false });
  assert.deepStrictEqual(pm.estimateEta({ action: 'remove', doneDurationsMs: [-1, NaN, 12000], remaining: 1, currentElapsedMs: 15000 }), { etaMs: 0, isGuess: false });
});

test('formatDuration: dưới 10 giây, giây và phút có tiếng Việt', () => {
  assert.strictEqual(pm.formatDuration(9000), 'dưới 10 giây');
  assert.strictEqual(pm.formatDuration(12000), 'khoảng 20 giây');
  assert.strictEqual(pm.formatDuration(79000), 'khoảng 1 phút 20 giây');
  assert.strictEqual(pm.formatDuration(120000), 'khoảng 2 phút');
});

test('devPkgOverlay: mọi el id có phần tử tương ứng và có quy tắc hidden', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'devPkgOverlay.html'), 'utf8');
  const calledIds = [...html.matchAll(/\bel\(['"]([^'"]+)['"]\)/g)].map(match => match[1]);
  const elementIds = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]));
  const missingIds = [...new Set(calledIds)].filter(id => !elementIds.has(id));

  assert.deepStrictEqual(missingIds, []);
  assert.match(html, /\.hidden\s*\{[^}]*display\s*:\s*none\s*!important\s*;?[^}]*\}/);
});
