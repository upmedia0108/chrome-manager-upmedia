// Test mô-đun Thông số máy — ucp v2.3.0. Chạy: npm test
// Không chạy PowerShell thật: tiến trình, dữ liệu máy đều là bản giả.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');

const ts = require('../modules/thong-so-may/thongSo');
const { taoBoNapMoDun } = require('../core/nap-mo-dun');

const GOC = path.join(__dirname, '..');
const GB = 1024 * 1024 * 1024;
const LUC = '2026-12-12T08:00:00.000Z';

// Dữ liệu giả có dạng như script PowerShell in ra (đủ mọi phần)
function rawDu(them = {}) {
  return {
    v: 1,
    luc: LUC,
    may: { ten: 'MAY-01', hang: 'LENOVO', model: 'ThinkPad X', tongRamByte: 15.8 * GB },
    heThong: 'C:',
    windows: { ten: 'Microsoft Windows 11 Pro', phienBan: '10.0.26100', banDung: '26100', phienBanHienThi: '24H2', la64: true, khoiDong: '2026-12-10T08:00:00.000Z' },
    cpu: { ten: '  Intel(R) Core(TM) i7  ', soNhan: 8, soLuong: 16, xungMHz: 2900, tai: 12.4 },
    ram: { tongKB: 16 * 1024 * 1024 * 0.98, trongKB: 16 * 1024 * 1024 * 0.98 * 0.4, thanh: [{ byte: 8 * GB, mhz: 3200 }, { byte: 8 * GB, mhz: 3200 }], soKhe: 2 },
    oHeThongSo: '0',
    oCung: [
      { ten: 'Samsung SSD 980', loai: 'SSD', chuan: 'NVMe', byte: 476.9 * GB, tinhTrang: 'Healthy', so: '0', nguon: 'pd' },
      { ten: 'WDC HDD', loai: '3', chuan: '11', byte: 931.5 * GB, tinhTrang: '0', so: '1', nguon: 'pd' },
    ],
    phanVung: [{ ky: 'C:', byte: 474 * GB, trong: 200 * GB }, { ky: 'D:', byte: 931 * GB, trong: 500 * GB }],
    gpu: [
      { ten: 'NVIDIA RTX', vram: 4294967295, vramQw: null, ngang: 1920, doc: 1080 },
      { ten: 'Intel UHD', vram: 1073741824, vramQw: null, ngang: null, doc: null },
    ],
    pin: { co: true, phanTram: 80, day: 50000, thietKe: 60000 },
    ...them,
  };
}

// ── buildScript, lệnh ──

test('script PowerShell: có đủ phần, không đọc thông tin cấm, mã hóa vừa dòng lệnh', () => {
  const s = ts.buildScript();
  for (const lop of ['Win32_ComputerSystem', 'Win32_OperatingSystem', 'Win32_Processor', 'Win32_PhysicalMemory', 'Get-PhysicalDisk', 'Win32_DiskDrive', 'Win32_LogicalDisk', 'Win32_VideoController', 'Win32_Battery', 'BatteryFullChargedCapacity', 'ConvertTo-Json']) {
    assert.ok(s.includes(lop), `script thiếu ${lop}`);
  }
  for (const cam of ['UserName', 'SerialNumber', 'UniqueId', 'MACAddress', 'IPAddress', 'Win32_Product', 'Win32_NetworkAdapter']) {
    assert.ok(!s.includes(cam), `script không được đọc ${cam}`);
  }
  assert.ok(!s.includes('${'), 'script không chứa chuỗi ${');
  const l = ts.dungLenhPowerShell(s, { SystemRoot: 'Z:\\khong-co' });
  assert.strictEqual(l.lenh, 'powershell.exe');
  assert.deepStrictEqual(l.doiSo.slice(0, 3), ['-NoProfile', '-NonInteractive', '-EncodedCommand']);
  assert.strictEqual(Buffer.from(l.doiSo[3], 'base64').toString('utf16le'), s);
  assert.ok(l.doiSo[3].length < 30000, 'dòng lệnh phải dưới giới hạn 32767 ký tự');
  assert.strictEqual(l.tuyChon.windowsHide, true);
});

test('layJsonCuoi: lấy dòng JSON cuối, bỏ dòng rác; không có JSON → null', () => {
  assert.deepStrictEqual(ts.layJsonCuoi('rac\r\n{"a":1}\r\n\r\n'), { a: 1 });
  assert.deepStrictEqual(ts.layJsonCuoi('\uFEFF{"b":2}'), { b: 2 });
  assert.strictEqual(ts.layJsonCuoi('khong co json'), null);
  assert.strictEqual(ts.layJsonCuoi('{hong'), null);
  assert.strictEqual(ts.layJsonCuoi(''), null);
  assert.strictEqual(ts.layJsonCuoi(null), null);
});

// ── chuanHoa ──

test('chuanHoa: dữ liệu đủ', () => {
  const t = ts.chuanHoa(rawDu(), { bayGio: LUC });
  assert.deepStrictEqual(t.may, { ten: 'MAY-01', hang: 'LENOVO', model: 'ThinkPad X' });
  assert.strictEqual(t.windows.kienTruc, '64 bit');
  assert.strictEqual(t.windows.banDung, 26100);
  assert.strictEqual(t.windows.laWin11, true);
  assert.strictEqual(t.windows.laWin10, false);
  assert.strictEqual(t.windows.soNgayChay, 2);
  assert.deepStrictEqual(t.cpu, { ten: 'Intel(R) Core(TM) i7', soNhan: 8, soLuong: 16, xungToiDaMHz: 2900, taiPhanTram: 12 });
  assert.strictEqual(t.ram.tongGB, 16);
  assert.strictEqual(t.ram.nguonTong, 'thanh');
  assert.strictEqual(t.ram.dangDungPhanTram, 60);
  assert.deepStrictEqual(t.ram.thanh, [{ dungLuongGB: 8, tocDoMHz: 3200 }, { dungLuongGB: 8, tocDoMHz: 3200 }]);
  assert.strictEqual(t.ram.soKhe, 2);
  assert.deepStrictEqual(t.oCung.map(o => [o.loai, o.chuan, o.tinhTrang, o.heThong]), [['SSD', 'NVMe', 'tốt', true], ['HDD', 'SATA', 'tốt', false]]);
  assert.deepStrictEqual(t.phanVung[0], { ky: 'C:', tongGB: 474, trongGB: 200, trongPhanTram: 42, heThong: true });
  assert.strictEqual(t.phanVung[1].heThong, false);
  assert.strictEqual(t.gpu[0].vramGB, 4);
  assert.match(t.gpu[0].vramGhiChu, /tối đa 4 GB/);
  assert.strictEqual(t.gpu[0].doPhanGiai, '1920×1080');
  assert.strictEqual(t.gpu[1].vramGhiChu, null);
  assert.strictEqual(t.gpu[1].doPhanGiai, null);
  assert.deepStrictEqual(t.pin, { co: true, phanTram: 80, conLaiPhanTram: 83 });
  assert.strictEqual(t.luc, LUC);
});

test('chuanHoa: từng phần null hoặc thiếu → phần đó null, phần khác vẫn đủ', () => {
  const phan = ['may', 'windows', 'cpu', 'ram', 'oCung', 'phanVung', 'gpu', 'pin'];
  for (const p of phan) {
    const nul = ts.chuanHoa(rawDu({ [p]: null }), { bayGio: LUC });
    assert.strictEqual(nul[p], null, `${p}: null → null`);
    const thieu = rawDu();
    delete thieu[p];
    assert.strictEqual(ts.chuanHoa(thieu, { bayGio: LUC })[p], null, `${p}: thiếu → null`);
    for (const k of phan.filter(x => x !== p && x !== 'ram')) assert.notStrictEqual(nul[k], null, `${p} null không được làm mất ${k}`);
  }
  // Dữ liệu rỗng / hỏng: mọi phần null, không ném lỗi
  for (const x of [null, undefined, '', '{hong', [], 42]) {
    const t = ts.chuanHoa(x, { bayGio: LUC });
    for (const p of phan) assert.strictEqual(t[p], null);
  }
  // Chuỗi JSON vẫn nhận
  assert.strictEqual(ts.chuanHoa(JSON.stringify(rawDu()), { bayGio: LUC }).may.ten, 'MAY-01');
});

test('chuanHoa: trường lẻ thiếu, mảng một phần tử, Win32_DiskDrive, pin không có', () => {
  const t = ts.chuanHoa(rawDu({
    cpu: { ten: '', soNhan: null, soLuong: 'x', xungMHz: 0, tai: null },
    ram: { tongKB: 8 * 1024 * 1024, trongKB: null, thanh: null, soKhe: null },
    oCung: { ten: 'Disk', loai: null, chuan: 'SCSI', byte: 256 * GB, tinhTrang: 'OK', so: '0', nguon: 'dd' },
    gpu: { ten: 'GPU', vram: null, vramQw: 8 * GB, ngang: 2560, doc: 1440 },
    pin: { co: false },
    windows: { ten: null, phienBan: '10.0.19045', banDung: null, la64: null, khoiDong: 'khong phai ngay' },
  }), { bayGio: LUC });
  assert.deepStrictEqual(t.cpu, { ten: null, soNhan: null, soLuong: null, xungToiDaMHz: null, taiPhanTram: null });
  assert.strictEqual(t.ram.tongGB, 15.8);   // không có thanh: lấy TotalPhysicalMemory (Win32_ComputerSystem)
  assert.strictEqual(t.ram.nguonTong, 'he-thong');
  assert.strictEqual(t.ram.dangDungPhanTram, null);
  assert.strictEqual(t.oCung.length, 1);
  assert.strictEqual(t.oCung[0].loai, 'không rõ');
  assert.strictEqual(t.oCung[0].tinhTrang, 'tốt');
  assert.strictEqual(t.gpu[0].vramGB, 8);
  assert.strictEqual(t.gpu[0].vramGhiChu, null);
  assert.deepStrictEqual(t.pin, { co: false, phanTram: null, conLaiPhanTram: null });
  assert.strictEqual(t.windows.banDung, 19045);
  assert.strictEqual(t.windows.laWin10, true);
  assert.strictEqual(t.windows.kienTruc, null);
  assert.strictEqual(t.windows.soNgayChay, null);
});

test('chuanHoa: loại ổ theo số/chữ, NVMe chưa rõ loại coi là SSD, không có ổ hệ thống thì không đánh dấu', () => {
  const t = ts.chuanHoa(rawDu({
    oHeThongSo: null,
    oCung: [
      { ten: 'A', loai: '4', chuan: '17', byte: GB, tinhTrang: '1', so: '0' },
      { ten: 'B', loai: 'Unspecified', chuan: 'NVMe', byte: GB, tinhTrang: 'Unhealthy', so: '1' },
      { ten: 'C', loai: '0', chuan: 'USB', byte: GB, tinhTrang: '5', so: '2' },
    ],
  }), { bayGio: LUC });
  assert.deepStrictEqual(t.oCung.map(o => [o.loai, o.chuan, o.tinhTrang, o.heThong]), [
    ['SSD', 'NVMe', 'cảnh báo', false], ['SSD', 'NVMe', 'hỏng', false], ['không rõ', 'USB', null, false],
  ]);
});

// ── danhGia: mỗi ngưỡng, biên trên và biên dưới ──

function tsGia(sua = {}) {
  const t = {
    may: { ten: 'M', hang: null, model: null },
    windows: { ten: 'Windows 11', phienBan: '10.0.26100', phienBanHienThi: null, banDung: 26100, kienTruc: '64 bit', khoiDong: null, soNgayChay: 1, laWin10: false, laWin11: true },
    cpu: { ten: 'CPU', soNhan: 8, soLuong: 16, xungToiDaMHz: 3000, taiPhanTram: 10 },
    ram: { tongGB: 16, nguonTong: 'thanh', dangDungPhanTram: 50, thanh: null, soKhe: null },
    oCung: [{ ten: 'SSD', loai: 'SSD', chuan: 'NVMe', dungLuongGB: 500, tinhTrang: 'tốt', heThong: true }],
    phanVung: [{ ky: 'C:', tongGB: 500, trongGB: 200, trongPhanTram: 40, heThong: true }],
    gpu: null,
    pin: null,
    luc: LUC,
  };
  for (const [k, v] of Object.entries(sua)) t[k] = v === null ? null : (typeof v === 'object' && !Array.isArray(v) && t[k] ? { ...t[k], ...v } : v);
  return t;
}
const mucCua = (dg, re) => (dg.lyDo.find(l => re.test(l.noiDung)) || {}).muc;

test('danhGia: máy tốt hết → Tốt', () => {
  const dg = ts.danhGia(tsGia());
  assert.strictEqual(dg.muc, 'tot');
  assert.strictEqual(dg.nhan, 'Tốt');
  assert.strictEqual(dg.nenDungBasic, false);
  assert.ok(dg.lyDo.every(l => l.muc === 'tot'));
});

test('danhGia: RAM < 8 yếu, 8 đến dưới 16 trung bình, ≥ 16 tốt (tổng các thanh)', () => {
  const m = g => mucCua(ts.danhGia(tsGia({ ram: { tongGB: g } })), /^RAM \d/);
  assert.strictEqual(m(7.9), 'yeu');
  assert.strictEqual(m(8), 'trung-binh');
  assert.strictEqual(m(15.9), 'trung-binh');
  assert.strictEqual(m(16), 'tot');
  assert.strictEqual(ts.danhGia(tsGia({ ram: { tongGB: 7.9 } })).muc, 'yeu');
  assert.strictEqual(ts.danhGia(tsGia({ ram: { tongGB: 8 } })).muc, 'trung-binh');
  // Lấy từ Windows (đã trừ phần dành riêng): 15,6 GB vẫn coi là 16 GB, 7,4 GB vẫn yếu
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ ram: { tongGB: 15.6, nguonTong: 'he-thong' } })), /^RAM \d/), 'tot');
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ ram: { tongGB: 7.4, nguonTong: 'he-thong' } })), /^RAM \d/), 'yeu');
});

test('danhGia: RAM đang dùng > 85% cảnh báo (85 không)', () => {
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ ram: { dangDungPhanTram: 86 } })), /RAM đang dùng/), 'canh-bao');
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ ram: { dangDungPhanTram: 85 } })), /RAM đang dùng/), undefined);
  assert.strictEqual(ts.danhGia(tsGia({ ram: { dangDungPhanTram: 86 } })).muc, 'trung-binh');
});

test('danhGia: ổ chứa Windows HDD yếu, SSD tốt, không rõ không chấm', () => {
  const o = loai => ts.danhGia(tsGia({ oCung: [{ ten: 'X', loai, chuan: null, dungLuongGB: 500, tinhTrang: 'tốt', heThong: true }] }));
  assert.strictEqual(mucCua(o('HDD'), /Ổ chứa Windows/), 'yeu');
  assert.match(o('HDD').lyDo.find(l => /HDD/.test(l.noiDung)).noiDung, /nên thay SSD/);
  assert.strictEqual(mucCua(o('SSD'), /Ổ chứa Windows/), 'tot');
  assert.strictEqual(mucCua(o('không rõ'), /Ổ chứa Windows/), undefined);
  assert.strictEqual(o('HDD').muc, 'yeu');
});

test('danhGia: ổ hệ thống trống < 10% hoặc < 15 GB yếu; < 20% hoặc < 30 GB cảnh báo', () => {
  const pv = (trongGB, trongPhanTram) => mucCua(ts.danhGia(tsGia({ phanVung: [{ ky: 'C:', tongGB: 1000, trongGB, trongPhanTram, heThong: true }] })), /ổ hệ thống/);
  assert.strictEqual(pv(100, 9), 'yeu');
  assert.strictEqual(pv(100, 10), 'canh-bao');
  assert.strictEqual(pv(14.9, 50), 'yeu');
  assert.strictEqual(pv(15, 50), 'canh-bao');
  assert.strictEqual(pv(100, 19), 'canh-bao');
  assert.strictEqual(pv(100, 20), 'tot');
  assert.strictEqual(pv(29.9, 50), 'canh-bao');
  assert.strictEqual(pv(30, 50), 'tot');
  // Phân vùng không phải ổ hệ thống thì không chấm
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ phanVung: [{ ky: 'D:', tongGB: 100, trongGB: 1, trongPhanTram: 1, heThong: false }] })), /trống/), undefined);
});

test('danhGia: CPU ≤ 2 nhân yếu, 3–4 trung bình, ≥ 6 tốt; tải > 80% cảnh báo', () => {
  const n = k => mucCua(ts.danhGia(tsGia({ cpu: { soNhan: k } })), /^CPU \d+ nhân/);
  assert.strictEqual(n(2), 'yeu');
  assert.strictEqual(n(3), 'trung-binh');
  assert.strictEqual(n(4), 'trung-binh');
  assert.strictEqual(n(6), 'tot');
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ cpu: { taiPhanTram: 81 } })), /đang tải/), 'canh-bao');
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ cpu: { taiPhanTram: 80 } })), /đang tải/), undefined);
});

test('danhGia: chạy liên tục > 7 ngày cảnh báo khởi động lại', () => {
  const dg = ts.danhGia(tsGia({ windows: { soNgayChay: 7.1 } }));
  assert.strictEqual(mucCua(dg, /chạy liên tục/), 'canh-bao');
  assert.match(dg.lyDo.find(l => /chạy liên tục/.test(l.noiDung)).noiDung, /nên khởi động lại máy/);
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ windows: { soNgayChay: 7 } })), /chạy liên tục/), undefined);
});

test('danhGia: pin còn < 60% dung lượng thiết kế cảnh báo', () => {
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ pin: { co: true, phanTram: 90, conLaiPhanTram: 59 } })), /Pin/), 'canh-bao');
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ pin: { co: true, phanTram: 90, conLaiPhanTram: 60 } })), /Pin/), undefined);
  assert.strictEqual(mucCua(ts.danhGia(tsGia({ pin: { co: false, phanTram: null, conLaiPhanTram: null } })), /Pin/), undefined);
});

test('danhGia: Windows 10 cảnh báo hết hỗ trợ', () => {
  const dg = ts.danhGia(tsGia({ windows: { laWin10: true, laWin11: false } }));
  assert.strictEqual(mucCua(dg, /Windows 10/), 'canh-bao');
  assert.match(dg.lyDo.find(l => /Windows 10/.test(l.noiDung)).noiDung, /14\/10\/2025/);
  assert.strictEqual(dg.muc, 'trung-binh');
});

test('danhGia: luật Basic (RAM < 8, > 50 hồ sơ, CPU ≤ 2) là gợi ý, không đổi mức chung; số hồ sơ sai bị bỏ qua', () => {
  const g = dg => mucCua(dg, /chế độ Basic/);
  const nhieu = ts.danhGia(tsGia(), { soHoSoChrome: 51 });
  assert.strictEqual(g(nhieu), 'goi-y');
  assert.strictEqual(nhieu.muc, 'tot');
  assert.strictEqual(nhieu.nenDungBasic, true);
  assert.strictEqual(g(ts.danhGia(tsGia(), { soHoSoChrome: 50 })), undefined);
  for (const sai of [-1, 10001, 51.5, '51', NaN, null, undefined, {}]) {
    assert.strictEqual(g(ts.danhGia(tsGia(), { soHoSoChrome: sai })), undefined, `số hồ sơ ${String(sai)} phải bị bỏ qua`);
  }
  assert.strictEqual(g(ts.danhGia(tsGia(), { soHoSoChrome: 10000 })), 'goi-y');
  assert.strictEqual(g(ts.danhGia(tsGia({ ram: { tongGB: 4 } }))), 'goi-y');
  assert.strictEqual(g(ts.danhGia(tsGia({ cpu: { soNhan: 2 } }))), 'goi-y');
});

test('danhGia: thiếu dữ liệu thì bỏ qua phần đó; không có gì để chấm → Không đủ dữ liệu', () => {
  const dg = ts.danhGia(tsGia({ ram: null, cpu: null, oCung: null, phanVung: null, windows: null, pin: null }));
  assert.strictEqual(dg.muc, 'khong-ro');
  assert.strictEqual(dg.lyDo.length, 0);
  assert.strictEqual(dg.nenDungBasic, null);
  assert.strictEqual(ts.danhGia(null).muc, 'khong-ro');
  // Chỉ có RAM tốt → Tốt
  assert.strictEqual(ts.danhGia(tsGia({ cpu: null, oCung: null, phanVung: null, windows: null })).muc, 'tot');
});

test('danhGia: có yếu thì Yếu dù có tốt; có cảnh báo không yếu thì Trung bình', () => {
  assert.strictEqual(ts.danhGia(tsGia({ cpu: { soNhan: 2 } })).muc, 'yeu');
  assert.strictEqual(ts.danhGia(tsGia({ windows: { soNgayChay: 30 } })).muc, 'trung-binh');
});

// ── Báo cáo văn bản ──

test('baoCaoVanBan: tiêu đề, giờ, mức chung, lý do, đủ nhóm; không có undefined/null/NaN', () => {
  const t = ts.chuanHoa(rawDu(), { bayGio: LUC });
  const dg = ts.danhGia(t, { soHoSoChrome: 60 });
  const vb = ts.baoCaoVanBan(t, dg, { phienBan: '2.3.0', luc: LUC });
  const dong = vb.split('\n');
  assert.strictEqual(dong[0], 'Thông số máy MAY-01 – UP Core PM 2.3.0');
  assert.match(dong[1], /^Giờ đọc: \d\d:\d\d \d\d\/\d\d\/2026$/);
  assert.strictEqual(dong[2], `Mức chung: ${dg.nhan}`);
  for (const n of ['Máy:', 'Windows:', 'CPU:', 'RAM:', 'Ổ cứng:', 'Phân vùng:', 'Card màn hình:', 'Pin:']) assert.ok(dong.includes(n), `thiếu nhóm ${n}`);
  assert.ok(dong.some(d => /^- Nên dùng chế độ Basic/.test(d)));
  assert.ok(!/undefined|null|NaN/.test(vb));
  assert.ok(dong.filter(d => d.trim()).every(d => !/^[*•]/.test(d)), 'đầu dòng dùng gạch "-"');
});

test('baoCaoVanBan: dữ liệu trống hoặc lẻ vẫn không có undefined/null/NaN, thiếu thì ghi "không đọc được"', () => {
  const mau = [
    ts.chuanHoa(null, { bayGio: LUC }),
    ts.chuanHoa(rawDu({ cpu: { ten: null, soNhan: null }, ram: { tongKB: null, trongKB: null, thanh: [{ byte: null, mhz: null }], soKhe: 4 }, pin: { co: true }, gpu: [{ ten: 'G', vram: null }] }), { bayGio: LUC }),
    ts.chuanHoa(rawDu({ pin: { co: false }, phanVung: [{ ky: 'C:', byte: 100 * GB, trong: null }] }), { bayGio: LUC }),
  ];
  for (const t of mau) {
    for (const vb of [ts.baoCaoVanBan(t, ts.danhGia(t), { phienBan: '', luc: 'khong phai ngay' }), ts.baoCaoVanBan(t, null, {}), ts.baoCaoVanBan(t, ts.danhGia(t))]) {
      assert.ok(!/undefined|null|NaN/.test(vb), vb);
    }
  }
  const rong = ts.baoCaoVanBan(mau[0], ts.danhGia(mau[0]), { luc: LUC });
  assert.match(rong, /^Thông số máy không đọc được tên – UP Core PM\n/);
  assert.match(rong, /Mức chung: Không đủ dữ liệu/);
  assert.match(rong, /- CPU: không đọc được/);
  assert.match(ts.baoCaoVanBan(mau[2], null, { luc: LUC }), /không có pin/);
});

test('tenTepBaoCao: tên an toàn cho Windows, có ngày', () => {
  const ten = ts.tenTepBaoCao('MAY:01/A', '2026-12-12T08:00:00.000Z');
  assert.match(ten, /^Thông số máy - MAY_01_A - 2026-12-1[23]\.txt$/);
  assert.match(ts.tenTepBaoCao(null, LUC), /^Thông số máy - máy này - /);
  assert.ok(!/[\\/:*?"<>|]/.test(ts.tenTepBaoCao('a<b>c|d?', LUC)));
});

// ── Dịch vụ với tiến trình giả ──

function tienTrinhGia({ stdout = '', ma = 0, treo = false, pid = 4321 } = {}) {
  const c = new EventEmitter();
  c.pid = pid;
  c.stdout = new EventEmitter();
  c.stderr = new EventEmitter();
  if (!treo) {
    setImmediate(() => {
      if (stdout) c.stdout.emit('data', Buffer.from(stdout, 'utf8'));
      c.stderr.emit('data', Buffer.from('loi phu', 'utf8'));
      c.emit('close', ma);
    });
  }
  return c;
}
const nhatKyGhi = () => { const ds = []; return { ds, info: m => ds.push(['info', m]), warn: m => ds.push(['warn', m]), error: m => ds.push(['error', m]) }; };

test('dịch vụ: gọi chồng chỉ chạy một tiến trình, trả cùng kết quả; nhật ký không chứa thông số', async () => {
  const goi = [];
  const nk = nhatKyGhi();
  const dv = ts.taoDichVuThongSo({
    spawnFn: (lenh, doiSo, tuyChon) => { goi.push({ lenh, doiSo, tuyChon }); return tienTrinhGia({ stdout: 'WARNING rac\r\n' + JSON.stringify(rawDu()) + '\r\n' }); },
    nhatKy: nk,
    phienBan: () => '2.3.0',
    bayGio: () => new Date(LUC),
  });
  assert.strictEqual(dv.ganNhat(), null);
  const [a, b] = [dv.doc({ soHoSoChrome: 3 }), dv.doc({ soHoSoChrome: 3 })];
  const r = await a;
  assert.strictEqual(await b, r, 'gọi chồng phải trả cùng kết quả');
  assert.strictEqual(goi.length, 1);
  assert.deepStrictEqual(goi[0].doiSo.slice(0, 3), ['-NoProfile', '-NonInteractive', '-EncodedCommand']);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.thongSo.may.ten, 'MAY-01');
  assert.strictEqual(r.luc, LUC);
  assert.ok(['tot', 'trung-binh', 'yeu'].includes(r.danhGia.muc));
  assert.match(r.vanBan, /^Thông số máy MAY-01 – UP Core PM 2\.3\.0/);
  assert.ok(Array.isArray(r.bang) && r.bang.length === 8);
  assert.strictEqual(dv.ganNhat().vanBan, r.vanBan);
  const chu = nk.ds.map(x => x[1]).join('\n');
  assert.ok(!/MAY-01|LENOVO|Samsung|Intel/.test(chu), 'nhật ký không được chứa nội dung thông số');
  assert.match(chu, /thành công, \d+ ms, mã thoát 0/);
  await dv.doc();
  assert.strictEqual(goi.length, 2, 'lần sau chạy lại được');
});

test('dịch vụ: quá hạn → taskkill cây tiến trình, trả lỗi', async () => {
  const diet = [];
  const nk = nhatKyGhi();
  const dv = ts.taoDichVuThongSo({
    spawnFn: () => tienTrinhGia({ treo: true, pid: 777 }),
    dietCayFn: async pid => { diet.push(pid); },
    hetHanMs: 30,
    nhatKy: nk,
  });
  const r = await dv.doc();
  assert.strictEqual(r.ok, false);
  assert.match(r.loi, /quá \d+ giây/);
  assert.deepStrictEqual(diet, [777]);
  assert.strictEqual(dv.ganNhat(), null);
  assert.ok(nk.ds.some(x => x[0] === 'warn'));
});

test('dịch vụ: không có JSON / không chạy được PowerShell → lỗi rõ', async () => {
  const dv = ts.taoDichVuThongSo({ spawnFn: () => tienTrinhGia({ stdout: 'loi gi do', ma: 1 }) });
  const r = await dv.doc();
  assert.strictEqual(r.ok, false);
  assert.match(r.loi, /mã thoát 1/);
  const dv2 = ts.taoDichVuThongSo({ spawnFn: () => { throw new Error('ENOENT'); } });
  const r2 = await dv2.doc();
  assert.strictEqual(r2.ok, false);
  assert.match(r2.loi, /PowerShell/);
  const dv3 = ts.taoDichVuThongSo({ chayPowerShell: async () => { throw new Error('bat ngo'); } });
  assert.deepStrictEqual(await dv3.doc(), { ok: false, loi: 'bat ngo' });
});

// ── Bộ nạp mô-đun thật ──

// Chép mô-đun + src/utils.js sang thư mục tạm cùng bố cục (thongSo.js require ../../src/utils)
function chepMoDun() {
  const goc = fs.mkdtempSync(path.join(os.tmpdir(), 'ucp-thongsomay-'));
  const modules = path.join(goc, 'modules');
  const dich = path.join(modules, 'thong-so-may');
  fs.mkdirSync(dich, { recursive: true });
  for (const t of fs.readdirSync(path.join(GOC, 'modules', 'thong-so-may'))) {
    fs.copyFileSync(path.join(GOC, 'modules', 'thong-so-may', t), path.join(dich, t));
  }
  fs.mkdirSync(path.join(goc, 'src'));
  fs.copyFileSync(path.join(GOC, 'src', 'utils.js'), path.join(goc, 'src', 'utils.js'));
  return modules;
}

function ipcGia() {
  const kenh = new Map();
  return { kenh, handle(t, fn) { if (kenh.has(t)) throw new Error('trùng ' + t); kenh.set(t, fn); }, removeHandler(t) { kenh.delete(t); } };
}

test('nạp mô-đun: thong-so-may nạp ở cả máy chủ lẫn máy con (3 kênh); sao chép, lưu khi chưa đọc trả lỗi', async () => {
  const modules = chepMoDun();
  for (const vaiTro of ['may-chu', 'may-con']) {
    const ipc = ipcGia();
    const bn = taoBoNapMoDun({ ipcMain: ipc, thuMucMoDun: modules, vaiTro });
    const tt = await bn.nap();
    assert.deepStrictEqual(tt.map(m => [m.ten, m.trangThai, m.tenHienThi, m.phienBan]), [['thong-so-may', 'chay', 'Thông số máy', '1.0.0']], vaiTro);
    assert.deepStrictEqual([...ipc.kenh.keys()].sort(), ['thong-so-may-doc', 'thong-so-may-luu', 'thong-so-may-sao-chep']);
    const sc = await ipc.kenh.get('thong-so-may-sao-chep')({});
    assert.strictEqual(sc.ok, false);
    assert.match(sc.loi, /Chưa đọc/);
    const luu = await ipc.kenh.get('thong-so-may-luu')({});
    assert.strictEqual(luu.ok, false);
  }
});

test('module.json của thong-so-may đúng đặc tả', () => {
  const kb = JSON.parse(fs.readFileSync(path.join(GOC, 'modules', 'thong-so-may', 'module.json'), 'utf8'));
  assert.deepStrictEqual(kb, { ten: 'thong-so-may', tenHienThi: 'Thông số máy', phienBan: '1.0.0', chayO: 'giao-dien', vaiTro: ['may-chu', 'may-con'], batMacDinh: true });
});

test('giao diện thông số máy không dùng innerHTML; index.html nạp sau hanMucUi.js', () => {
  const src = fs.readFileSync(path.join(GOC, 'renderer', 'thongSoMayUi.js'), 'utf8');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(src.replace(/^\s*\/\/.*$/gm, '')), 'thongSoMayUi.js không được dùng innerHTML');
  assert.match(src, /textContent/);
  const html = fs.readFileSync(path.join(GOC, 'renderer', 'index.html'), 'utf8');
  const iHm = html.indexOf('<script src="hanMucUi.js">');
  const iTs = html.indexOf('<script src="thongSoMayUi.js">');
  assert.ok(iHm > 0 && iTs > iHm, 'thongSoMayUi.js phải nạp sau hanMucUi.js');
  for (const id of ['modal-thongsomay', 'thongsomay-btn-wrap', 'btn-thongsomay', 'tsm-doc-lai', 'tsm-sao-chep', 'tsm-luu', 'tsm-dang-doc']) {
    assert.ok(html.includes(`id="${id}"`), `index.html thiếu #${id}`);
  }
});
