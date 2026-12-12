// ── Mô-đun Hạn mức (ucp v2.2.0): gọi bảng hạn mức hsa có sẵn trên máy chủ ──
// KHÔNG chép logic hsa: chỉ chạy `bang_han_muc.py --in` bằng tiến trình con để lấy chữ nó in ra,
// và mở bảng hsa ở rìa màn hình khi đang tắt. Tệp trong ~/.claude/cong-cu giữ nguyên, không ghi gì vào đó.
// Phần đầu là hàm thuần (có test), phần sau là dịch vụ chạy tiến trình; không require Electron
// (đọc lối tắt, kiểm quyền Administrator nhận qua tham số).
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn, execFile } = require('child_process');

const CONG_HSA = 47613;
const TEN_SCRIPT = 'bang_han_muc.py';
const TEN_LOI_TAT = 'Bảng hạn mức Codex (UP).lnk';
const HET_HAN_DOC_MS = 60000;
const CHO_MO_BANG_MS = 5000;
const LOI_TU_CHOI = 'Không mở bảng hsa dưới quyền Administrator: thiếu lối tắt khởi động';

// ── Hàm thuần ──

// Đường dẫn script hsa và lối tắt Startup lấy từ biến môi trường của người dùng
function duongDanHsa(env = process.env) {
  const nha = env.USERPROFILE || env.HOME || '';
  const thuMucScript = path.win32.join(nha, '.claude', 'cong-cu');
  const appData = env.APPDATA || path.win32.join(nha, 'AppData', 'Roaming');
  return {
    script: path.win32.join(thuMucScript, TEN_SCRIPT),
    thuMucScript,
    loiTat: path.win32.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', TEN_LOI_TAT),
    thuMucPythonLocal: env.LOCALAPPDATA ? path.win32.join(env.LOCALAPPDATA, 'Programs', 'Python') : '',
  };
}

// Số phiên bản từ tên thư mục Python3xx (Python313 → 313) để xếp bản mới lên trước
function soPhienBanPython(ten) {
  const m = /^Python(3\d*)/i.exec(String(ten || ''));
  return m ? Number(m[1]) : -1;
}

const khoaSoSanh = p => path.win32.normalize(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();

// Danh sách thư mục ứng viên chứa python.exe, theo thứ tự ưu tiên:
// 1. thư mục đích của lối tắt Startup  2. %LOCALAPPDATA%\Programs\Python\Python3*\ (bản mới trước)  3. kết quả `where python`
// Bỏ bản giả của Microsoft Store (…\WindowsApps\…), bỏ trùng (không phân biệt hoa thường).
function ungVienThuMucPython({ dichLoiTat = '', thuMucPythonLocal = '', tenThuMucLocal = [], dongWhere = [] } = {}) {
  const ra = [];
  const daCo = new Set();
  const them = dir => {
    if (!dir) return;
    const k = khoaSoSanh(dir);
    if (!k || daCo.has(k) || /\\windowsapps(\\|$)/i.test(k)) return;
    daCo.add(k);
    ra.push(path.win32.normalize(String(dir)).replace(/[\\/]+$/, ''));
  };
  if (dichLoiTat && /\.exe$/i.test(String(dichLoiTat).trim())) them(path.win32.dirname(String(dichLoiTat).trim()));
  if (thuMucPythonLocal) {
    tenThuMucLocal
      .filter(t => soPhienBanPython(t) >= 0)
      .sort((a, b) => soPhienBanPython(b) - soPhienBanPython(a))
      .forEach(t => them(path.win32.join(thuMucPythonLocal, t)));
  }
  for (const dong of dongWhere) {
    const p = String(dong || '').trim();
    if (/python\.exe$/i.test(p)) them(path.win32.dirname(p));
  }
  return ra;
}

// Chọn Python: thư mục đầu tiên có python.exe. pythonw.exe cùng thư mục (null nếu không có).
function chonPython(ungVien, tonTai = p => fs.existsSync(p)) {
  for (const dir of ungVien || []) {
    const python = path.win32.join(dir, 'python.exe');
    if (!tonTai(python)) continue;
    const pythonw = path.win32.join(dir, 'pythonw.exe');
    return { python, pythonw: tonTai(pythonw) ? pythonw : null };
  }
  return null;
}

// Lệnh đọc bảng: python.exe <script> --in, chạy trong thư mục script, ẩn cửa sổ, ép UTF-8
function dungLenhDoc(python, script, env = process.env) {
  return {
    lenh: python,
    doiSo: [script, '--in'],
    tuyChon: {
      cwd: path.win32.dirname(script),
      windowsHide: true,
      env: { ...env, PYTHONIOENCODING: 'utf-8' },
    },
  };
}

// Lệnh mở bảng trực tiếp (chỉ khi app KHÔNG chạy quyền Administrator)
function dungLenhMoTrucTiep(pythonw, script) {
  return {
    lenh: pythonw,
    doiSo: [script],
    tuyChon: { cwd: path.win32.dirname(script), detached: true, stdio: 'ignore', windowsHide: true },
  };
}

// Lệnh mở bảng qua lối tắt: Explorer chạy lối tắt theo quyền của Explorer (không mang quyền Administrator)
function dungLenhMoLoiTat(loiTat) {
  return { lenh: 'explorer.exe', doiSo: [loiTat], tuyChon: { detached: true, stdio: 'ignore' } };
}

// stdout → mảng dòng: chuẩn hóa \r\n, bỏ các dòng trống ở cuối (giữ dòng trống ở giữa)
function tachDong(stdout) {
  const dong = String(stdout == null ? '' : stdout).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  while (dong.length && dong[dong.length - 1].trim() === '') dong.pop();
  return dong;
}

// Cách mở bảng hsa
function quyetDinhMoBang({ dangChay, coLoiTat, laAdmin } = {}) {
  if (dangChay) return 'da-chay';
  if (coLoiTat) return 'loi-tat';
  if (!laAdmin) return 'truc-tiep';
  return 'tu-choi';
}

// ── Phần chạy thật ──

// Thử kết nối TCP tới cổng hsa (127.0.0.1), không gửi dữ liệu, đóng ngay
function kiemCong(cong = CONG_HSA, hetHanMs = 500) {
  return new Promise(resolve => {
    let xong = false;
    const ket = v => { if (xong) return; xong = true; try { s.destroy(); } catch { /* bỏ qua */ } resolve(v); };
    const s = net.createConnection({ host: '127.0.0.1', port: cong });
    s.setTimeout(hetHanMs, () => ket(false));
    s.once('connect', () => ket(true));
    s.once('error', () => ket(false));
  });
}

function chayWherePython() {
  return new Promise(resolve => {
    execFile('where', ['python'], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      resolve(err ? [] : tachDong(stdout));
    });
  });
}

function dietCay(pid) {
  return new Promise(resolve => {
    if (!pid) return resolve();
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve());
  });
}

const cho = ms => new Promise(r => setTimeout(r, ms));

// Dịch vụ hsa. Mọi phụ thuộc bên ngoài nhận qua tham số để test giả được.
//   docLoiTat(p) → { target } | ném lỗi   (Electron shell.readShortcutLink)
//   laAdmin() → Promise<boolean>         (core/nang-quyen isElevated)
function taoDichVuHsa({
  env = process.env,
  docLoiTat = () => { throw new Error('Không đọc được lối tắt'); },
  laAdmin = async () => false,
  nhatKy = { info() {}, warn() {}, error() {} },
  tonTai = p => fs.existsSync(p),
  docThuMuc = p => fs.readdirSync(p),
  wherePython = chayWherePython,
  kiemCongFn = () => kiemCong(CONG_HSA, 500),
  spawnFn = spawn,
  dietCayFn = dietCay,
  hetHanDocMs = HET_HAN_DOC_MS,
  choMoBangMs = CHO_MO_BANG_MS,
  buocChoMs = 250,
} = {}) {
  const dd = duongDanHsa(env);
  let pythonDaTim = null;
  let dangDoc = null;
  let dangMo = null;

  function dichLoiTat() {
    if (!tonTai(dd.loiTat)) return '';
    try { const r = docLoiTat(dd.loiTat); return (r && r.target) || ''; } catch { return ''; }
  }

  async function timPython() {
    if (pythonDaTim && tonTai(pythonDaTim.python)) return pythonDaTim;
    let tenLocal = [];
    if (dd.thuMucPythonLocal) { try { tenLocal = docThuMuc(dd.thuMucPythonLocal); } catch { tenLocal = []; } }
    const coSan = ungVienThuMucPython({ dichLoiTat: dichLoiTat(), thuMucPythonLocal: dd.thuMucPythonLocal, tenThuMucLocal: tenLocal });
    let py = chonPython(coSan, tonTai);
    if (!py) {
      let dongWhere = [];
      try { dongWhere = await wherePython(); } catch { dongWhere = []; }
      py = chonPython(ungVienThuMucPython({ dongWhere }), tonTai);
    }
    pythonDaTim = py;
    return py;
  }

  async function trangThai() {
    const coScript = tonTai(dd.script);
    const py = await timPython();
    return {
      coScript,
      coPython: !!py,
      bangDangChay: await kiemCongFn(),
      coLoiTat: tonTai(dd.loiTat),
    };
  }

  async function docMotLan() {
    if (!tonTai(dd.script)) return { ok: false, loi: `Máy này không có bảng hsa (không thấy ${TEN_SCRIPT}).` };
    const py = await timPython();
    if (!py) return { ok: false, loi: 'Không tìm thấy Python (python.exe) để chạy bảng hsa.' };
    const { lenh, doiSo, tuyChon } = dungLenhDoc(py.python, dd.script, env);
    const batDau = Date.now();
    return new Promise(resolve => {
      let child;
      try { child = spawnFn(lenh, doiSo, tuyChon); }
      catch (e) { resolve({ ok: false, loi: `Không chạy được Python: ${e.message}` }); return; }
      const ra = [];
      const loiRa = [];
      let quaHan = false;
      let xong = false;
      const ket = kq => { if (xong) return; xong = true; clearTimeout(hen); resolve(kq); };
      const hen = setTimeout(() => {
        quaHan = true;
        nhatKy.warn(`Đọc hsa quá ${Math.round(hetHanDocMs / 1000)} giây, diệt tiến trình`);
        dietCayFn(child.pid).then(() => ket({ ok: false, loi: `Bảng hsa không trả lời sau ${Math.round(hetHanDocMs / 1000)} giây, đã dừng.` }));
      }, hetHanDocMs);
      if (child.stdout) child.stdout.on('data', b => ra.push(Buffer.from(b)));
      if (child.stderr) child.stderr.on('data', b => { if (loiRa.length < 64) loiRa.push(Buffer.from(b)); });
      child.on('error', e => { nhatKy.error('Không chạy được Python cho hsa', e); ket({ ok: false, loi: `Không chạy được Python: ${e.message}` }); });
      child.on('close', ma => {
        if (quaHan) return;
        const dong = tachDong(Buffer.concat(ra).toString('utf8'));
        const ms = Date.now() - batDau;
        // Chỉ ghi số dòng, thời gian, mã thoát — KHÔNG ghi nội dung stdout
        nhatKy.info(`Đọc hsa: ${dong.length} dòng, ${ms} ms, mã thoát ${ma}`);
        if (ma !== 0) {
          const cuoi = tachDong(Buffer.concat(loiRa).toString('utf8')).filter(x => x.trim()).slice(-1)[0] || '';
          ket({ ok: false, loi: `Bảng hsa thoát với mã ${ma}${cuoi ? `: ${cuoi.slice(0, 300)}` : ''}` });
          return;
        }
        ket({ ok: true, dong, luc: new Date().toISOString() });
      });
    });
  }

  // Chặn chạy chồng: đang đọc thì trả cùng Promise
  function doc() {
    if (!dangDoc) dangDoc = docMotLan().finally(() => { dangDoc = null; });
    return dangDoc;
  }

  async function moBangMotLan() {
    if (await kiemCongFn()) return { ok: true, daChay: true };
    if (!tonTai(dd.script)) return { ok: false, loi: `Máy này không có bảng hsa (không thấy ${TEN_SCRIPT}).` };
    const coLoiTat = tonTai(dd.loiTat);
    const admin = coLoiTat ? false : await laAdmin();
    const cach = quyetDinhMoBang({ dangChay: false, coLoiTat, laAdmin: admin });
    if (cach === 'tu-choi') return { ok: false, loi: LOI_TU_CHOI };
    let lenhMo;
    if (cach === 'loi-tat') {
      lenhMo = dungLenhMoLoiTat(dd.loiTat);
    } else {
      const py = await timPython();
      if (!py || !py.pythonw) return { ok: false, loi: 'Không tìm thấy pythonw.exe để mở bảng hsa.' };
      lenhMo = dungLenhMoTrucTiep(py.pythonw, dd.script);
    }
    try {
      const child = spawnFn(lenhMo.lenh, lenhMo.doiSo, lenhMo.tuyChon);
      if (child && typeof child.on === 'function') child.on('error', e => nhatKy.error('Lỗi mở bảng hsa', e));
      if (child && typeof child.unref === 'function') child.unref();
    } catch (e) {
      return { ok: false, loi: `Không mở được bảng hsa: ${e.message}` };
    }
    nhatKy.info(`Mở bảng hsa (${cach})`);
    const hetLuc = Date.now() + choMoBangMs;
    let dangChay = false;
    while (Date.now() < hetLuc) {
      await cho(buocChoMs);
      if (await kiemCongFn()) { dangChay = true; break; }
    }
    return { ok: true, moi: true, dangChay };
  }

  function moBang() {
    if (!dangMo) dangMo = moBangMotLan().finally(() => { dangMo = null; });
    return dangMo;
  }

  return { trangThai, doc, moBang, duongDan: dd };
}

module.exports = {
  CONG_HSA, TEN_SCRIPT, TEN_LOI_TAT, LOI_TU_CHOI,
  duongDanHsa, soPhienBanPython, ungVienThuMucPython, chonPython,
  dungLenhDoc, dungLenhMoTrucTiep, dungLenhMoLoiTat, tachDong, quyetDinhMoBang,
  kiemCong, taoDichVuHsa,
};
