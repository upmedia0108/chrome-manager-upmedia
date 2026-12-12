// Bài chặn hợp đồng IPC (ucp v2.1.0): mọi kênh renderer gọi trong preload.js phải được lõi + mô-đun đăng ký
// đúng một lần. Giả lập electron, nạp lõi (core/kenh-loi.js) + mô-đun thật trong modules/ với vai trò may-chu
// (máy chủ nạp đủ mô-đun: chrome + han-muc + thong-so-may; máy con không có kênh han-muc — xem test/hanMuc.test.js).
// Chạy: npm test
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const GOC = path.join(__dirname, '..');
const KENH_CU = 85;
const KENH_LOI_MOI = ['core-trang-thai-mo-dun', 'kho-doc', 'kho-ghi'];
const KENH_HAN_MUC = ['han-muc-trang-thai', 'han-muc-doc', 'han-muc-mo-bang'];
const KENH_THONG_SO_MAY = ['thong-so-may-doc', 'thong-so-may-sao-chep', 'thong-so-may-luu'];

// ── Kênh renderer dùng, đọc từ preload.js ──
function kenhTrongPreload() {
  const src = fs.readFileSync(path.join(GOC, 'preload.js'), 'utf8');
  // Tên kênh không trùng (nhánh khung nổi --dev-pkg-overlay dùng lại dev-pkg-stop, dev-pkg-progress)
  const lay = re => [...new Set([...src.matchAll(re)].map(m => m[1]))];
  return {
    invoke: lay(/ipcRenderer\.invoke\(\s*'([^']+)'/g),
    send: lay(/ipcRenderer\.send\(\s*'([^']+)'/g),
    on: lay(/ipcRenderer\.on\(\s*'([^']+)'/g),
  };
}

// ── Electron giả ──
function taoElectronGia(thuMucDuLieu) {
  const kenh = new Map();
  const ipcMain = {
    kenh,
    handle(ten, fn) {
      if (kenh.has(ten)) throw new Error(`Attempted to register a second handler for '${ten}'`);
      kenh.set(ten, fn);
    },
    removeHandler(ten) { kenh.delete(ten); },
  };
  class BrowserWindow { constructor() { this.webContents = { send() {}, on() {}, setWindowOpenHandler() {} }; } }
  return {
    ipcMain,
    app: {
      isPackaged: false,
      getPath: () => thuMucDuLieu,
      getVersion: () => '2.1.0',
      getLoginItemSettings: () => ({ openAtLogin: false }),
      setLoginItemSettings() {},
      quit() {},
    },
    BrowserWindow,
    dialog: { showMessageBox: async () => ({ response: 0 }), showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showSaveDialog: async () => ({ canceled: true }) },
    shell: { openExternal: async () => {}, openPath: async () => '', showItemInFolder() {} },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: s => Buffer.from(s), decryptString: b => b.toString() },
    screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1280, height: 800 } }) },
    Notification: Object.assign(class { show() {} }, { isSupported: () => false }),
    Menu: { buildFromTemplate: t => t, setApplicationMenu() {} },
  };
}

// Đặt sẵn một module giả vào bộ nhớ đệm require
function datModuleGia(tep, exportsGia) {
  const m = new Module(tep);
  m.filename = tep;
  m.loaded = true;
  m.exports = exportsGia;
  require.cache[tep] = m;
}

test('hợp đồng IPC: mọi kênh trong preload.js được lõi + mô-đun (máy chủ) đăng ký đúng một lần', async () => {
  const thuMucDuLieu = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-ipc-'));
  const electronGia = taoElectronGia(thuMucDuLieu);

  // require('electron') → bản giả
  const loadGoc = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'electron') return electronGia;
    return loadGoc.call(this, request, parent, isMain);
  };
  // Máy chủ nội bộ extHost: bản giả, để test không mở cổng mạng thật
  datModuleGia(path.join(GOC, 'src', 'extHost.js'), {
    init() {}, onCookies() {}, start: async () => null, writeTrigger() {}, rehostAll() {}, updateUrlFor: () => '', getPort: () => null,
  });
  // Không đụng registry, tệp khóa dự phòng thật của máy: platform giả + LOCALAPPDATA tạm trong lúc nạp
  const platformGoc = Object.getOwnPropertyDescriptor(process, 'platform');
  const localAppDataGoc = process.env.LOCALAPPDATA;
  Object.defineProperty(process, 'platform', { value: 'linux', configurable: true });
  process.env.LOCALAPPDATA = path.join(thuMucDuLieu, 'localappdata');

  let boNap, KENH_LOI;
  try {
    const configStore = require('../src/configStore');
    configStore.init(thuMucDuLieu);
    const { taoKho } = require('../core/kho-trang-thai');
    const { taoBoNapMoDun } = require('../core/nap-mo-dun');
    const kenhLoi = require('../core/kenh-loi');
    KENH_LOI = kenhLoi.KENH_LOI;
    const kho = taoKho({ thuMuc: thuMucDuLieu });
    boNap = taoBoNapMoDun({
      ipcMain: electronGia.ipcMain, thuMucMoDun: path.join(GOC, 'modules'), vaiTro: 'may-chu',
      kho, app: electronGia.app, layCuaSoChinh: () => null, thuMucDuLieu, chayO: 'giao-dien',
    });
    kenhLoi.dangKyKenhLoi({
      handle: boNap.handleLoi, app: electronGia.app, shell: electronGia.shell, configStore,
      autoUpdater: { checkForUpdates: async () => null }, trangThaiMoDun: () => boNap.trangThaiMoDun(), kho,
    });
    await boNap.nap();
    await new Promise(r => setImmediate(r));   // để extHost giả khởi động xong
  } finally {
    Module._load = loadGoc;
    Object.defineProperty(process, 'platform', platformGoc);
    if (localAppDataGoc === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = localAppDataGoc;
  }

  const chrome = boNap.trangThaiMoDun().find(m => m.ten === 'chrome');
  assert.ok(chrome, 'không thấy mô-đun chrome');
  assert.strictEqual(chrome.trangThai, 'chay', `mô-đun chrome lỗi: ${chrome.loi}`);
  const hanMuc = boNap.trangThaiMoDun().find(m => m.ten === 'han-muc');
  assert.ok(hanMuc, 'không thấy mô-đun han-muc');
  assert.strictEqual(hanMuc.trangThai, 'chay', `mô-đun han-muc lỗi: ${hanMuc.loi}`);
  const thongSoMay = boNap.trangThaiMoDun().find(m => m.ten === 'thong-so-may');
  assert.ok(thongSoMay, 'không thấy mô-đun thong-so-may');
  assert.strictEqual(thongSoMay.trangThai, 'chay', `mô-đun thong-so-may lỗi: ${thongSoMay.loi}`);

  const daDangKy = [...electronGia.ipcMain.kenh.keys()];
  const { invoke, send } = kenhTrongPreload();
  assert.deepStrictEqual(send, [], 'preload không dùng ipcRenderer.send');

  // Mọi kênh preload gọi đều đã đăng ký (ipcMain giả ném lỗi nếu đăng ký 2 lần → đúng một lần)
  const thieu = invoke.filter(k => !electronGia.ipcMain.kenh.has(k));
  assert.deepStrictEqual(thieu, [], 'kênh preload gọi mà chưa đăng ký');
  // Không có kênh đăng ký thừa mà renderer không gọi
  const thua = daDangKy.filter(k => !invoke.includes(k));
  assert.deepStrictEqual(thua, [], 'kênh đăng ký mà preload không gọi');

  // Đủ 85 kênh cũ + 3 kênh lõi mới + 3 kênh han-muc + 3 kênh thong-so-may = 94;
  // 12 kênh lõi, 76 kênh mô-đun Chrome, 3 kênh han-muc, 3 kênh thong-so-may (v2.3.0)
  assert.strictEqual(daDangKy.length, KENH_CU + KENH_LOI_MOI.length + KENH_HAN_MUC.length + KENH_THONG_SO_MAY.length);
  assert.strictEqual(daDangKy.length, 94);
  assert.deepStrictEqual(boNap.kenhCua('han-muc').sort(), [...KENH_HAN_MUC].sort());
  assert.deepStrictEqual(boNap.kenhCua('thong-so-may').sort(), [...KENH_THONG_SO_MAY].sort());
  for (const k of KENH_LOI_MOI) assert.ok(invoke.includes(k), `preload thiếu ${k}`);
  assert.strictEqual(KENH_LOI.length, 12);
  assert.strictEqual(boNap.kenhCua('chrome').length, KENH_CU - (KENH_LOI.length - KENH_LOI_MOI.length));
});

test('hợp đồng IPC: sự kiện main → renderer trong preload vẫn được mô-đun phát', () => {
  const { on } = kenhTrongPreload();
  assert.deepStrictEqual(on.sort(), ['dev-pkg-progress', 'locks-changed']);
  const nguon = fs.readdirSync(path.join(GOC, 'modules', 'chrome')).filter(t => t.endsWith('.js'))
    .map(t => fs.readFileSync(path.join(GOC, 'modules', 'chrome', t), 'utf8')).join('\n');
  for (const s of on) assert.ok(nguon.includes(`send('${s}'`), `không thấy chỗ phát sự kiện ${s}`);
});

test('hợp đồng IPC: kho-doc, kho-ghi chỉ cho không gian chrome-giao-dien', async () => {
  const { dangKyKenhLoi } = require('../core/kenh-loi');
  const { taoKho } = require('../core/kho-trang-thai');
  const kenh = new Map();
  const kho = taoKho({ thuMuc: fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-ipc-')) });
  dangKyKenhLoi({ handle: (k, fn) => kenh.set(k, fn), app: {}, shell: {}, configStore: {}, autoUpdater: {}, kho });
  await kenh.get('kho-ghi')({}, 'chrome-giao-dien', 'open-counts', { 'Profile 1': 3 });
  assert.deepStrictEqual(await kenh.get('kho-doc')({}, 'chrome-giao-dien', 'open-counts', null), { 'Profile 1': 3 });
  assert.strictEqual(await kenh.get('kho-doc')({}, 'chrome-giao-dien', 'chua-co', 'md'), 'md');
  await assert.rejects(kenh.get('kho-ghi')({}, 'khac', 'k', 1), /không được dùng không gian/);
  await assert.rejects(kenh.get('kho-doc')({}, '../x', 'k', 1), /không được dùng không gian/);
});
