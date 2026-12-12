// ── Mô-đun Thông số máy (ucp v2.3.0): đọc cấu hình máy, chấm hiệu năng Tốt / Trung bình / Yếu ──
// Một script PowerShell (CIM, không cần quyền Administrator) in đúng một dòng JSON cuối; mỗi phần bọc try/catch
// riêng, phần lỗi thành null. Phần đầu tệp là hàm thuần (có test), phần sau là dịch vụ chạy tiến trình.
// KHÔNG thu: tên người dùng Windows, số sê-ri, địa chỉ MAC, IP, danh sách phần mềm, lịch sử.
// Không require Electron (clipboard, Desktop nằm ở index.js, chỉ nạp khi kênh được gọi).
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { sanitizeFileName } = require('../../src/utils');

const HET_HAN_MS = 40000;
const GB = 1024 * 1024 * 1024;
// AdapterRAM là số 32 bit: card có VRAM từ 4 GB trở lên vẫn chỉ báo khoảng 4 GB
const NGUONG_VRAM_4GB = 4 * GB - 1024 * 1024;
const KHONG_DOC_DUOC = 'không đọc được';

// ── Script PowerShell ──
// Viết bằng String.raw: không có chuỗi "${" trong script. Thứ tự phần: máy, Windows, CPU, RAM, ổ cứng, phân vùng,
// card màn hình, pin. Không đọc UserName, SerialNumber, UniqueId, MAC, IP.
// Độ chai pin: root\wmi; BatteryStaticData thường báo lỗi khi không có quyền Administrator → dự phòng
// `powercfg /batteryreport /xml` ra tệp tạm trong %TEMP%, chỉ lấy 2 số dung lượng rồi xóa tệp ngay.
function buildScript() {
  return String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
$r = [ordered]@{}
$r.v = 1
$r.luc = (Get-Date).ToUniversalTime().ToString('o')
$os = $null
try { $os = Get-CimInstance Win32_OperatingSystem } catch {}
try {
  $cs = Get-CimInstance Win32_ComputerSystem
  $r.may = [ordered]@{ ten = [string]$cs.Name; hang = [string]$cs.Manufacturer; model = [string]$cs.Model; tongRamByte = [double]$cs.TotalPhysicalMemory }
} catch { $r.may = $null }
$r.heThong = $null
try {
  if (-not $os) { throw 'os' }
  $r.heThong = [string]$os.SystemDrive
  $dv = $null
  try { $dv = [string](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -Name DisplayVersion).DisplayVersion } catch {}
  $boot = $null
  try { $boot = $os.LastBootUpTime.ToUniversalTime().ToString('o') } catch {}
  $r.windows = [ordered]@{ ten = [string]$os.Caption; phienBan = [string]$os.Version; banDung = [string]$os.BuildNumber; phienBanHienThi = $dv; la64 = [Environment]::Is64BitOperatingSystem; khoiDong = $boot }
} catch { $r.windows = $null }
try {
  $ps = @(Get-CimInstance Win32_Processor)
  if (-not $ps.Count) { throw 'cpu' }
  $tai = $null
  $l = @($ps | Where-Object { $null -ne $_.LoadPercentage } | ForEach-Object { [double]$_.LoadPercentage })
  if ($l.Count) { $tai = ($l | Measure-Object -Average).Average }
  if ($null -eq $tai) { try { $tai = [double](Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime } catch {} }
  $r.cpu = [ordered]@{ ten = ([string]$ps[0].Name).Trim(); soNhan = [int](($ps | Measure-Object NumberOfCores -Sum).Sum); soLuong = [int](($ps | Measure-Object NumberOfLogicalProcessors -Sum).Sum); xungMHz = [int]$ps[0].MaxClockSpeed; tai = $tai }
} catch { $r.cpu = $null }
try {
  if (-not $os) { throw 'os' }
  $thanh = $null
  try {
    $thanh = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object {
      $sp = $_.ConfiguredClockSpeed
      if (-not $sp) { $sp = $_.Speed }
      [ordered]@{ byte = [double]$_.Capacity; mhz = $sp }
    })
  } catch { $thanh = $null }
  $khe = $null
  try {
    $arr = @(Get-CimInstance Win32_PhysicalMemoryArray)
    $sys = @($arr | Where-Object { $_.Use -eq 3 })
    if ($sys.Count) { $arr = $sys }
    if ($arr.Count) { $khe = [int](($arr | Measure-Object MemoryDevices -Sum).Sum) }
  } catch {}
  $r.ram = [ordered]@{ tongKB = [double]$os.TotalVisibleMemorySize; trongKB = [double]$os.FreePhysicalMemory; thanh = $thanh; soKhe = $khe }
} catch { $r.ram = $null }
$sysDisk = $null
try {
  $kt = ([string]$os.SystemDrive).TrimEnd(':')
  try { $sysDisk = [string](Get-Partition -DriveLetter $kt).DiskNumber } catch {
    $ld = Get-CimInstance Win32_LogicalDisk -Filter ("DeviceID='" + $kt + ":'")
    $pt = @(Get-CimAssociatedInstance -InputObject $ld -ResultClassName Win32_DiskPartition)
    if ($pt.Count) { $sysDisk = [string]$pt[0].DiskIndex }
  }
} catch {}
$r.oHeThongSo = $sysDisk
try {
  $ds = @(Get-PhysicalDisk | ForEach-Object { [ordered]@{ ten = [string]$_.FriendlyName; loai = [string]$_.MediaType; chuan = [string]$_.BusType; byte = [double]$_.Size; tinhTrang = [string]$_.HealthStatus; so = [string]$_.DeviceId; nguon = 'pd' } })
  if (-not $ds.Count) { throw 'rong' }
  $r.oCung = $ds
} catch {
  try {
    $r.oCung = @(Get-CimInstance Win32_DiskDrive | ForEach-Object { [ordered]@{ ten = [string]$_.Model; loai = $null; chuan = [string]$_.InterfaceType; byte = [double]$_.Size; tinhTrang = [string]$_.Status; so = [string]$_.Index; nguon = 'dd' } })
  } catch { $r.oCung = $null }
}
try {
  $r.phanVung = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { [ordered]@{ ky = [string]$_.DeviceID; byte = [double]$_.Size; trong = [double]$_.FreeSpace } })
} catch { $r.phanVung = $null }
try {
  $qw = @{}
  try {
    Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction SilentlyContinue | ForEach-Object {
      try {
        $p = Get-ItemProperty $_.PSPath
        $m = $p.'HardwareInformation.qwMemorySize'
        if ($m -and $p.DriverDesc) { $qw[[string]$p.DriverDesc] = [double]$m }
      } catch {}
    }
  } catch {}
  $r.gpu = @(Get-CimInstance Win32_VideoController | ForEach-Object {
    $q = $null
    if ($qw.ContainsKey([string]$_.Name)) { $q = $qw[[string]$_.Name] }
    [ordered]@{ ten = [string]$_.Name; vram = $_.AdapterRAM; vramQw = $q; ngang = $_.CurrentHorizontalResolution; doc = $_.CurrentVerticalResolution }
  })
} catch { $r.gpu = $null }
try {
  $bs = @(Get-CimInstance Win32_Battery)
  if (-not $bs.Count) { $r.pin = [ordered]@{ co = $false } }
  else {
    $full = $null
    $design = $null
    try { $full = [double]((@(Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity) | Measure-Object FullChargedCapacity -Sum).Sum) } catch {}
    try { $design = [double]((@(Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData) | Measure-Object DesignedCapacity -Sum).Sum) } catch {}
    if (-not $full -or -not $design) {
      $f = Join-Path $env:TEMP ('ucp-pin-' + [guid]::NewGuid().ToString('N') + '.xml')
      try {
        & powercfg.exe /batteryreport /xml /output $f 2>&1 | Out-Null
        [xml]$bx = Get-Content -LiteralPath $f -Raw -Encoding UTF8
        $bb = @($bx.BatteryReport.Batteries.Battery)
        if ($bb.Count) {
          $full = [double](($bb | ForEach-Object { [double]$_.FullChargeCapacity }) | Measure-Object -Sum).Sum
          $design = [double](($bb | ForEach-Object { [double]$_.DesignCapacity }) | Measure-Object -Sum).Sum
        }
      } catch {}
      finally { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
    }
    $r.pin = [ordered]@{ co = $true; phanTram = $bs[0].EstimatedChargeRemaining; day = $full; thietKe = $design }
  }
} catch { $r.pin = $null }
[Console]::Out.WriteLine(($r | ConvertTo-Json -Depth 6 -Compress))
`.trim();
}

function maHoaPowerShell(script) {
  return Buffer.from(String(script), 'utf16le').toString('base64');
}

// Lệnh chạy script: powershell.exe -NoProfile -NonInteractive -EncodedCommand, ẩn cửa sổ, không có stdin
function dungLenhPowerShell(script, env = process.env) {
  const goc = env.SystemRoot || env.windir || 'C:\\Windows';
  const day = path.win32.join(goc, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  let lenh = 'powershell.exe';
  try { if (fs.existsSync(day)) lenh = day; } catch { /* dùng PATH */ }
  return {
    lenh,
    doiSo: ['-NoProfile', '-NonInteractive', '-EncodedCommand', maHoaPowerShell(script)],
    tuyChon: { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
  };
}

// ── Hàm thuần: chuẩn hóa ──

function so(x) {
  if (x == null || typeof x === 'boolean') return null;
  const n = typeof x === 'string' ? (x.trim() === '' ? NaN : Number(x)) : x;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}
function soDuong(x) { const n = so(x); return n != null && n > 0 ? n : null; }
function chuoi(x) {
  if (x == null || typeof x === 'object') return null;
  const s = String(x).replace(/\s+/g, ' ').trim();
  return s ? s : null;
}
function mang(x) {
  if (x == null) return null;
  return (Array.isArray(x) ? x : [x]).filter(v => v && typeof v === 'object');
}
const lamTron = (x, d = 1) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

const BUS = { 1: 'SCSI', 2: 'ATAPI', 3: 'ATA', 4: 'IEEE 1394', 5: 'SSA', 6: 'Fibre Channel', 7: 'USB', 8: 'RAID', 9: 'iSCSI', 10: 'SAS', 11: 'SATA', 12: 'SD', 13: 'MMC', 14: 'Virtual', 15: 'File Backed Virtual', 16: 'Storage Spaces', 17: 'NVMe', 18: 'SCM', 19: 'UFS' };

function loaiO(v) {
  const s = String(v == null ? '' : v).trim().toUpperCase();
  if (s === '4' || s === 'SSD' || s === '5' || s === 'SCM') return 'SSD';
  if (s === '3' || s === 'HDD') return 'HDD';
  return 'không rõ';
}

function chuanKetNoi(v) {
  const s = chuoi(v);
  if (!s) return null;
  if (/^\d+$/.test(s)) return BUS[Number(s)] || null;
  if (/^(unknown|0)$/i.test(s)) return null;
  return s;
}

function tinhTrangO(v) {
  const s = chuoi(v);
  if (!s) return null;
  const k = s.toLowerCase();
  if (k === '0' || k === 'healthy' || k === 'ok') return 'tốt';
  if (k === '1' || k === 'warning' || k === 'degraded') return 'cảnh báo';
  if (k === '2' || k === 'unhealthy' || k === 'error') return 'hỏng';
  if (k === 'pred fail') return 'sắp hỏng';
  if (k === '5' || k === 'unknown') return null;
  return s;
}

function iso(x) {
  if (x == null) return null;
  const d = x instanceof Date ? x : new Date(String(x));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// raw: đối tượng (hoặc chuỗi JSON) script in ra. Trả thông số đã chuẩn hóa; phần thiếu/lỗi là null (không bịa).
function chuanHoa(raw, { bayGio } = {}) {
  let r = raw;
  if (typeof r === 'string') { try { r = JSON.parse(r.replace(/^\uFEFF/, '')); } catch { r = null; } }
  if (!r || typeof r !== 'object' || Array.isArray(r)) r = {};
  const luc = iso(bayGio) || iso(r.luc) || new Date().toISOString();
  const heThong = chuoi(r.heThong);

  // Máy
  let may = null;
  if (r.may && typeof r.may === 'object') {
    may = { ten: chuoi(r.may.ten), hang: chuoi(r.may.hang), model: chuoi(r.may.model) };
    if (!may.ten && !may.hang && !may.model) may = null;
  }

  // Windows
  let windows = null;
  if (r.windows && typeof r.windows === 'object') {
    const w = r.windows;
    const phienBan = chuoi(w.phienBan);
    const phan = (phienBan || '').split('.');
    const chinh = so(phan[0]);
    const banDung = so(w.banDung) != null ? so(w.banDung) : so(phan[2]);
    const khoiDong = iso(w.khoiDong);
    let soNgayChay = null;
    if (khoiDong) {
      const ms = new Date(luc).getTime() - new Date(khoiDong).getTime();
      if (ms >= 0) soNgayChay = lamTron(ms / 86400000, 1);
    }
    windows = {
      ten: chuoi(w.ten),
      phienBan,
      phienBanHienThi: chuoi(w.phienBanHienThi),
      banDung,
      kienTruc: w.la64 === true ? '64 bit' : w.la64 === false ? '32 bit' : null,
      khoiDong,
      soNgayChay,
      laWin10: chinh === 10 && banDung != null && banDung < 22000,
      laWin11: chinh === 10 && banDung != null && banDung >= 22000,
    };
  }

  // CPU
  let cpu = null;
  if (r.cpu && typeof r.cpu === 'object') {
    const tai = so(r.cpu.tai);
    cpu = {
      ten: chuoi(r.cpu.ten),
      soNhan: soDuong(r.cpu.soNhan),
      soLuong: soDuong(r.cpu.soLuong),
      xungToiDaMHz: soDuong(r.cpu.xungMHz),
      taiPhanTram: tai != null && tai >= 0 && tai <= 100 ? Math.round(tai) : null,
    };
  }

  // RAM
  let ram = null;
  if (r.ram && typeof r.ram === 'object') {
    const dsThanh = mang(r.ram.thanh);
    const thanh = dsThanh
      ? dsThanh.map(t => ({ dungLuongGB: soDuong(t.byte) != null ? lamTron(soDuong(t.byte) / GB, 2) : null, tocDoMHz: soDuong(t.mhz) }))
        .filter(t => t.dungLuongGB != null)
      : null;
    const tongKB = soDuong(r.ram.tongKB);
    const trongKB = so(r.ram.trongKB);
    let tongGB = null;
    let nguonTong = null;
    if (thanh && thanh.length) { tongGB = lamTron(thanh.reduce((a, t) => a + t.dungLuongGB, 0), 1); nguonTong = 'thanh'; }
    else if (r.may && soDuong(r.may.tongRamByte)) { tongGB = lamTron(soDuong(r.may.tongRamByte) / GB, 1); nguonTong = 'he-thong'; }
    else if (tongKB) { tongGB = lamTron(tongKB / 1024 / 1024, 1); nguonTong = 'he-thong'; }
    const dangDung = tongKB && trongKB != null && trongKB >= 0 && trongKB <= tongKB
      ? Math.round((tongKB - trongKB) / tongKB * 100) : null;
    ram = { tongGB, nguonTong, dangDungPhanTram: dangDung, thanh: thanh && thanh.length ? thanh : null, soKhe: soDuong(r.ram.soKhe) };
    if (tongGB == null && dangDung == null && !ram.thanh && ram.soKhe == null) ram = null;
  }

  // Ổ cứng vật lý
  let oCung = null;
  const dsO = mang(r.oCung);
  if (dsO) {
    const soHeThong = chuoi(r.oHeThongSo);
    oCung = dsO.map(d => {
      const chuan = chuanKetNoi(d.chuan);
      let loai = d.nguon === 'dd' ? 'không rõ' : loaiO(d.loai);
      if (loai === 'không rõ' && d.nguon !== 'dd' && chuan === 'NVMe') loai = 'SSD';   // ổ NVMe luôn là SSD
      const byte = soDuong(d.byte);
      return {
        ten: chuoi(d.ten),
        loai,
        chuan,
        dungLuongGB: byte != null ? lamTron(byte / GB, 1) : null,
        tinhTrang: tinhTrangO(d.tinhTrang),
        heThong: soHeThong != null && chuoi(d.so) === soHeThong,
      };
    });
    if (!oCung.length) oCung = null;
  }

  // Phân vùng (ổ cứng cục bộ)
  let phanVung = null;
  const dsPv = mang(r.phanVung);
  if (dsPv) {
    phanVung = dsPv.map(p => {
      const tong = soDuong(p.byte);
      const trong = so(p.trong);
      const ky = chuoi(p.ky);
      return {
        ky,
        tongGB: tong != null ? lamTron(tong / GB, 1) : null,
        trongGB: trong != null && trong >= 0 ? lamTron(trong / GB, 1) : null,
        trongPhanTram: tong != null && trong != null && trong >= 0 ? Math.round(trong / tong * 100) : null,
        heThong: !!(ky && heThong && ky.toUpperCase() === heThong.toUpperCase()),
      };
    }).filter(p => p.ky && p.tongGB != null);
    if (!phanVung.length) phanVung = null;
  }

  // Card màn hình
  let gpu = null;
  const dsGpu = mang(r.gpu);
  if (dsGpu) {
    gpu = dsGpu.map(g => {
      const qw = soDuong(g.vramQw);
      const ad = soDuong(g.vram);
      let vramGB = null;
      let vramGhiChu = null;
      if (qw) vramGB = lamTron(qw / GB, 1);
      else if (ad) {
        vramGB = lamTron(ad / GB, 1);
        if (ad >= NGUONG_VRAM_4GB) vramGhiChu = 'Windows chỉ báo tối đa 4 GB, thực tế có thể nhiều hơn';
      }
      const ngang = soDuong(g.ngang);
      const doc = soDuong(g.doc);
      return { ten: chuoi(g.ten), vramGB, vramGhiChu, doPhanGiai: ngang && doc ? `${ngang}×${doc}` : null };
    }).filter(g => g.ten);
    if (!gpu.length) gpu = null;
  }

  // Pin
  let pin = null;
  if (r.pin && typeof r.pin === 'object') {
    if (r.pin.co === false) pin = { co: false, phanTram: null, conLaiPhanTram: null };
    else {
      const pt = so(r.pin.phanTram);
      const day = soDuong(r.pin.day);
      const tk = soDuong(r.pin.thietKe);
      pin = {
        co: true,
        phanTram: pt != null && pt >= 0 && pt <= 100 ? Math.round(pt) : null,
        conLaiPhanTram: day && tk ? Math.round(day / tk * 100) : null,
      };
    }
  }

  return { may, windows, cpu, ram, oCung, phanVung, gpu, pin, luc };
}

// ── Hàm thuần: định dạng ──

function soVN(x, d = 1) {
  if (x == null || !Number.isFinite(x)) return null;
  let s = Number(x).toFixed(d);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',');
}
function gbVN(x) { return x == null ? null : `${soVN(x, x >= 100 ? 0 : 1)} GB`; }
function gioVN(isoStr) {
  const d = isoStr ? new Date(isoStr) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
const hoac = v => (v == null || v === '' ? KHONG_DOC_DUOC : String(v));

// ── Hàm thuần: chấm điểm ──

const NHAN_MUC = { tot: 'Tốt', 'trung-binh': 'Trung bình', yeu: 'Yếu', 'khong-ro': 'Không đủ dữ liệu' };

function soHoSoHopLe(x) {
  return Number.isInteger(x) && x >= 0 && x <= 10000 ? x : null;
}

// RAM lấy từ tổng các thanh là số chính xác; lấy từ Windows (đã trừ phần dành riêng) thì bù 0,5 GB
function ramDeCham(ram) {
  if (!ram || ram.tongGB == null) return null;
  return ram.tongGB + (ram.nguonTong === 'thanh' ? 0 : 0.5);
}

// ts: kết quả chuanHoa. Trả { muc, nhan, lyDo: [{ muc, noiDung }], nenDungBasic }.
// muc của từng ý: tot | trung-binh | canh-bao | yeu | goi-y (gợi ý không tính vào mức chung).
function danhGia(ts, { soHoSoChrome } = {}) {
  const t = ts || {};
  const lyDo = [];
  const y = (muc, noiDung) => lyDo.push({ muc, noiDung });

  // RAM
  const ramCham = ramDeCham(t.ram);
  if (ramCham != null) {
    const g = gbVN(t.ram.tongGB);
    if (ramCham < 8) y('yeu', `RAM ${g}: yếu (dưới 8 GB), nên nâng lên ít nhất 16 GB`);
    else if (ramCham < 16) y('trung-binh', `RAM ${g}: trung bình (8 đến dưới 16 GB)`);
    else y('tot', `RAM ${g}: tốt`);
  }
  if (t.ram && t.ram.dangDungPhanTram != null && t.ram.dangDungPhanTram > 85) {
    y('canh-bao', `RAM đang dùng ${t.ram.dangDungPhanTram}% (trên 85%): máy dễ chậm, nên đóng bớt Chrome và chương trình không dùng`);
  }

  // Ổ chứa Windows
  const oHt = (t.oCung || []).find(o => o.heThong);
  if (oHt) {
    if (oHt.loai === 'HDD') y('yeu', 'Ổ chứa Windows là HDD: yếu, nên thay SSD');
    else if (oHt.loai === 'SSD') y('tot', 'Ổ chứa Windows là SSD: tốt');
  }
  for (const o of t.oCung || []) {
    if (o.tinhTrang && o.tinhTrang !== 'tốt') y('canh-bao', `Ổ cứng ${o.ten || ''} báo tình trạng "${o.tinhTrang}": nên sao lưu dữ liệu và kiểm tra ổ`.replace('  ', ' '));
  }

  // Phân vùng hệ thống
  const pv = (t.phanVung || []).find(p => p.heThong);
  if (pv && pv.trongGB != null && pv.trongPhanTram != null) {
    const mo = `Ổ ${pv.ky} (ổ hệ thống) còn trống ${gbVN(pv.trongGB)} (${pv.trongPhanTram}%)`;
    if (pv.trongPhanTram < 10 || pv.trongGB < 15) y('yeu', `${mo}: yếu, nên dọn ổ hoặc chuyển bớt dữ liệu`);
    else if (pv.trongPhanTram < 20 || pv.trongGB < 30) y('canh-bao', `${mo}: sắp đầy, nên dọn ổ`);
    else y('tot', `${mo}: tốt`);
  }

  // CPU
  if (t.cpu && t.cpu.soNhan != null) {
    const n = t.cpu.soNhan;
    if (n <= 2) y('yeu', `CPU ${n} nhân: yếu`);
    else if (n < 6) y('trung-binh', `CPU ${n} nhân: trung bình`);
    else y('tot', `CPU ${n} nhân: tốt`);
  }
  if (t.cpu && t.cpu.taiPhanTram != null && t.cpu.taiPhanTram > 80) {
    y('canh-bao', `CPU đang tải ${t.cpu.taiPhanTram}% lúc đọc (trên 80%): máy đang bận, đóng bớt chương trình rồi bấm "Đọc lại"`);
  }

  // Thời gian chạy liên tục
  if (t.windows && t.windows.soNgayChay != null && t.windows.soNgayChay > 7) {
    y('canh-bao', `Máy chạy liên tục ${soVN(t.windows.soNgayChay, 1)} ngày: nên khởi động lại máy (chọn Restart)`);
  }

  // Pin
  if (t.pin && t.pin.co && t.pin.conLaiPhanTram != null && t.pin.conLaiPhanTram < 60) {
    y('canh-bao', `Pin chỉ còn ${t.pin.conLaiPhanTram}% dung lượng thiết kế (dưới 60%): pin đã chai, nên thay pin`);
  }

  // Windows 10
  if (t.windows && t.windows.laWin10) y('canh-bao', 'Windows 10 đã hết hỗ trợ từ 14/10/2025: nên lên Windows 11');

  // Luật Basic có sẵn của app: RAM < 8 GB, hoặc > 50 hồ sơ Chrome, hoặc CPU ≤ 2 nhân
  const soHoSo = soHoSoHopLe(soHoSoChrome);
  const lyDoBasic = [];
  let coDuLieuBasic = false;
  if (ramCham != null) { coDuLieuBasic = true; if (ramCham < 8) lyDoBasic.push('RAM dưới 8 GB'); }
  if (soHoSo != null) { coDuLieuBasic = true; if (soHoSo > 50) lyDoBasic.push(`${soHoSo} hồ sơ Chrome, nhiều hơn 50`); }
  if (t.cpu && t.cpu.soNhan != null) { coDuLieuBasic = true; if (t.cpu.soNhan <= 2) lyDoBasic.push('CPU từ 2 nhân trở xuống'); }
  if (lyDoBasic.length) y('goi-y', `Nên dùng chế độ Basic của app (${lyDoBasic.join(', ')})`);

  const tinh = lyDo.filter(l => l.muc !== 'goi-y');
  let muc;
  if (!tinh.length) muc = 'khong-ro';
  else if (tinh.some(l => l.muc === 'yeu')) muc = 'yeu';
  else if (tinh.some(l => l.muc === 'trung-binh' || l.muc === 'canh-bao')) muc = 'trung-binh';
  else muc = 'tot';

  return { muc, nhan: NHAN_MUC[muc], lyDo, nenDungBasic: lyDoBasic.length ? true : (coDuLieuBasic ? false : null) };
}

// ── Hàm thuần: bảng và báo cáo ──

// Các nhóm thông số để hiện (giao diện) và in (báo cáo): [{ tieuDe, dong: [[nhãn, giá trị]] }], mọi giá trị là chuỗi
function nhomThongSo(ts) {
  const t = ts || {};
  const nhom = [];

  const m = t.may;
  nhom.push({ tieuDe: 'Máy', dong: [
    ['Tên máy', hoac(m && m.ten)],
    ['Hãng', hoac(m && m.hang)],
    ['Model', hoac(m && m.model)],
  ] });

  const w = t.windows;
  if (w) {
    const pb = [w.phienBanHienThi, w.phienBan].filter(Boolean).join(', ');
    nhom.push({ tieuDe: 'Windows', dong: [
      ['Tên', hoac(w.ten)],
      ['Phiên bản', hoac(pb)],
      ['Bản dựng', hoac(w.banDung)],
      ['Kiến trúc', hoac(w.kienTruc)],
      ['Khởi động lúc', hoac(gioVN(w.khoiDong))],
      ['Chạy liên tục', w.soNgayChay != null ? `${soVN(w.soNgayChay, 1)} ngày` : KHONG_DOC_DUOC],
    ] });
  } else nhom.push({ tieuDe: 'Windows', dong: [['Windows', KHONG_DOC_DUOC]] });

  const c = t.cpu;
  if (c) {
    nhom.push({ tieuDe: 'CPU', dong: [
      ['Tên', hoac(c.ten)],
      ['Số nhân', hoac(c.soNhan)],
      ['Số luồng', hoac(c.soLuong)],
      ['Xung tối đa', c.xungToiDaMHz != null ? `${soVN(c.xungToiDaMHz / 1000, 2)} GHz` : KHONG_DOC_DUOC],
      ['Tải lúc đọc', c.taiPhanTram != null ? `${c.taiPhanTram}%` : KHONG_DOC_DUOC],
    ] });
  } else nhom.push({ tieuDe: 'CPU', dong: [['CPU', KHONG_DOC_DUOC]] });

  const r = t.ram;
  if (r) {
    const dong = [
      ['Tổng', hoac(gbVN(r.tongGB))],
      ['Đang dùng', r.dangDungPhanTram != null ? `${r.dangDungPhanTram}%` : KHONG_DOC_DUOC],
      ['Số khe', r.soKhe != null ? `${r.soKhe}${r.thanh ? `, đã cắm ${r.thanh.length} thanh` : ''}` : (r.thanh ? `đã cắm ${r.thanh.length} thanh` : KHONG_DOC_DUOC)],
    ];
    (r.thanh || []).forEach((th, i) => dong.push([`Thanh ${i + 1}`, [gbVN(th.dungLuongGB), th.tocDoMHz != null ? `${th.tocDoMHz} MHz` : null].filter(Boolean).join(', ')]));
    nhom.push({ tieuDe: 'RAM', dong });
  } else nhom.push({ tieuDe: 'RAM', dong: [['RAM', KHONG_DOC_DUOC]] });

  if (t.oCung) {
    nhom.push({ tieuDe: 'Ổ cứng', dong: t.oCung.map((o, i) => [o.ten || `Ổ ${i + 1}`, [
      o.loai,
      o.chuan,
      gbVN(o.dungLuongGB),
      o.tinhTrang ? `tình trạng ${o.tinhTrang}` : null,
      o.heThong ? 'chứa Windows' : null,
    ].filter(Boolean).join(', ')]) });
  } else nhom.push({ tieuDe: 'Ổ cứng', dong: [['Ổ cứng', KHONG_DOC_DUOC]] });

  if (t.phanVung) {
    nhom.push({ tieuDe: 'Phân vùng', dong: t.phanVung.map(p => [
      `${p.ky}${p.heThong ? ' (ổ hệ thống)' : ''}`,
      `tổng ${gbVN(p.tongGB)}, trống ${p.trongGB != null ? `${gbVN(p.trongGB)}${p.trongPhanTram != null ? ` (${p.trongPhanTram}%)` : ''}` : KHONG_DOC_DUOC}`,
    ]) });
  } else nhom.push({ tieuDe: 'Phân vùng', dong: [['Phân vùng', KHONG_DOC_DUOC]] });

  if (t.gpu) {
    nhom.push({ tieuDe: 'Card màn hình', dong: t.gpu.map(g => [g.ten, [
      g.vramGB != null ? `VRAM ${gbVN(g.vramGB)}${g.vramGhiChu ? ` (${g.vramGhiChu})` : ''}` : 'VRAM không đọc được',
      g.doPhanGiai ? `độ phân giải ${g.doPhanGiai}` : null,
    ].filter(Boolean).join(', ')]) });
  } else nhom.push({ tieuDe: 'Card màn hình', dong: [['Card màn hình', KHONG_DOC_DUOC]] });

  const p = t.pin;
  if (!p) nhom.push({ tieuDe: 'Pin', dong: [['Pin', KHONG_DOC_DUOC]] });
  else if (!p.co) nhom.push({ tieuDe: 'Pin', dong: [['Pin', 'không có pin (máy bàn)']] });
  else {
    nhom.push({ tieuDe: 'Pin', dong: [
      ['Mức pin hiện tại', p.phanTram != null ? `${p.phanTram}%` : KHONG_DOC_DUOC],
      ['Độ chai pin', p.conLaiPhanTram != null ? `còn ${p.conLaiPhanTram}% dung lượng thiết kế` : KHONG_DOC_DUOC],
    ] });
  }
  return nhom;
}

function baoCaoVanBan(ts, dg, { phienBan, luc } = {}) {
  const t = ts || {};
  const d = dg || danhGia(t);
  const tenMay = (t.may && t.may.ten) || 'không đọc được tên';
  const pb = chuoi(phienBan);
  const dong = [
    `Thông số máy ${tenMay} – UP Core PM${pb ? ` ${pb}` : ''}`,
    `Giờ đọc: ${hoac(gioVN(luc || t.luc))}`,
    `Mức chung: ${d.nhan || NHAN_MUC[d.muc] || NHAN_MUC['khong-ro']}`,
    'Đánh giá:',
  ];
  if (d.lyDo && d.lyDo.length) d.lyDo.forEach(l => dong.push(`- ${l.noiDung}`));
  else dong.push('- Không đủ dữ liệu để chấm');
  for (const n of nhomThongSo(t)) {
    dong.push('', `${n.tieuDe}:`);
    n.dong.forEach(([nhan, gt]) => dong.push(`- ${nhan}: ${hoac(gt)}`));
  }
  return dong.join('\n') + '\n';
}

// Tên tệp lưu ra Desktop: "Thông số máy - <tên máy> - <yyyy-mm-dd>.txt"
function tenTepBaoCao(tenMay, luc) {
  const d = luc ? new Date(luc) : new Date();
  const ok = !Number.isNaN(d.getTime());
  const p = n => String(n).padStart(2, '0');
  const ngay = ok ? `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` : 'khong-ro-ngay';
  const ten = sanitizeFileName(`Thông số máy - ${chuoi(tenMay) || 'máy này'} - ${ngay}.txt`);
  return ten;
}

// Dòng JSON cuối cùng của stdout → đối tượng, hoặc null
function layJsonCuoi(stdout) {
  const ds = String(stdout == null ? '' : stdout).replace(/^\uFEFF/, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  for (let i = ds.length - 1; i >= 0; i--) {
    if (!ds[i].startsWith('{')) continue;
    try {
      const o = JSON.parse(ds[i]);
      return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
    } catch { return null; }
  }
  return null;
}

// ── Phần chạy thật ──

function dietCay(pid) {
  return new Promise(resolve => {
    if (!pid) return resolve();
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve());
  });
}

// Chạy script PowerShell → Promise<{ ma, stdout } | { quaHan: true } | { loiChay }>. Quá hạn: taskkill /T /F.
function taoChayPowerShell({ spawnFn = spawn, dietCayFn = dietCay, env = process.env } = {}) {
  return function chayPowerShell(script, { hetHanMs = HET_HAN_MS } = {}) {
    const { lenh, doiSo, tuyChon } = dungLenhPowerShell(script, env);
    return new Promise(resolve => {
      let child;
      try { child = spawnFn(lenh, doiSo, tuyChon); }
      catch (e) { resolve({ loiChay: (e && e.message) || String(e) }); return; }
      const ra = [];
      let quaHan = false;
      let xong = false;
      const ket = kq => { if (xong) return; xong = true; clearTimeout(hen); resolve(kq); };
      const hen = setTimeout(() => {
        quaHan = true;
        Promise.resolve(dietCayFn(child && child.pid)).catch(() => {}).then(() => ket({ quaHan: true }));
      }, hetHanMs);
      if (child.stdout) child.stdout.on('data', b => ra.push(Buffer.from(b)));
      if (child.stderr) child.stderr.on('data', () => {});   // xả stderr để tiến trình không nghẽn; không giữ nội dung
      child.on('error', e => { if (!quaHan) ket({ loiChay: (e && e.message) || String(e) }); });
      child.on('close', ma => {
        if (quaHan) return;
        ket({ ma, stdout: Buffer.concat(ra).toString('utf8') });
      });
    });
  };
}

// Dịch vụ đọc thông số. Phụ thuộc nhận qua tham số để test giả được.
//   chayPowerShell(script, { hetHanMs }) → Promise<{ ma, stdout } | { quaHan } | { loiChay }>
//   phienBan() → chuỗi phiên bản app (cho tiêu đề báo cáo)
function taoDichVuThongSo({
  chayPowerShell = null,
  nhatKy = { info() {}, warn() {}, error() {} },
  hetHanMs = HET_HAN_MS,
  phienBan = () => '',
  bayGio = () => new Date(),
  spawnFn,
  dietCayFn,
} = {}) {
  const chay = chayPowerShell || taoChayPowerShell({ ...(spawnFn ? { spawnFn } : {}), ...(dietCayFn ? { dietCayFn } : {}) });
  let dangDoc = null;
  let ganNhat = null;

  async function docMotLan(opts) {
    const batDau = Date.now();
    const kq = (await chay(buildScript(), { hetHanMs })) || {};
    const ms = Date.now() - batDau;
    const giay = Math.round(hetHanMs / 1000);
    if (kq.quaHan) {
      nhatKy.warn(`Đọc thông số máy: quá ${giay} giây, đã dừng tiến trình`);
      return { ok: false, loi: `Đọc thông số máy quá ${giay} giây, đã dừng. Bấm "Đọc lại" để thử lại.` };
    }
    if (kq.loiChay) {
      nhatKy.error(`Đọc thông số máy: không chạy được PowerShell, ${ms} ms`);
      return { ok: false, loi: `Không chạy được PowerShell: ${kq.loiChay}` };
    }
    const raw = layJsonCuoi(kq.stdout);
    if (!raw) {
      nhatKy.warn(`Đọc thông số máy: lỗi (không có JSON), ${ms} ms, mã thoát ${kq.ma}`);
      return { ok: false, loi: `Không đọc được kết quả thông số máy (mã thoát ${kq.ma}).` };
    }
    const lucDate = bayGio();
    const luc = iso(lucDate) || new Date().toISOString();
    const thongSo = chuanHoa(raw, { bayGio: luc });
    const dg = danhGia(thongSo, { soHoSoChrome: opts && opts.soHoSoChrome });
    let pb = '';
    try { pb = phienBan() || ''; } catch { pb = ''; }
    const vanBan = baoCaoVanBan(thongSo, dg, { phienBan: pb, luc });
    // Chỉ ghi thời gian, kết quả, mã thoát — KHÔNG ghi nội dung thông số
    nhatKy.info(`Đọc thông số máy: thành công, ${ms} ms, mã thoát ${kq.ma}`);
    ganNhat = { thongSo, danhGia: dg, vanBan, luc };
    return { ok: true, thongSo, danhGia: dg, vanBan, bang: nhomThongSo(thongSo), luc };
  }

  // Chặn chạy chồng: đang đọc thì trả cùng Promise
  function doc(opts) {
    if (!dangDoc) {
      dangDoc = docMotLan(opts)
        .catch(e => {
          nhatKy.error('Đọc thông số máy: lỗi bất ngờ', e);
          return { ok: false, loi: (e && e.message) || String(e) };
        })
        .finally(() => { dangDoc = null; });
    }
    return dangDoc;
  }

  return { doc, ganNhat: () => ganNhat };
}

module.exports = {
  HET_HAN_MS, KHONG_DOC_DUOC, NHAN_MUC,
  buildScript, maHoaPowerShell, dungLenhPowerShell,
  chuanHoa, danhGia, nhomThongSo, baoCaoVanBan, tenTepBaoCao, layJsonCuoi, soHoSoHopLe,
  taoChayPowerShell, taoDichVuThongSo,
};
