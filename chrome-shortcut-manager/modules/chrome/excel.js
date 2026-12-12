// ── Mô-đun Chrome: Export / Import dữ liệu cấu hình profile (Excel) ──
// Chuyển nguyên văn từ main.js (ucp v2.1.0); chỉ đổi lockSvc → chung.lockSvc, mainWindow → layCuaSoChinh().
const { dialog } = require('electron');
const fs = require('fs');
const XLSX = require('xlsx');

const chromeProfiles = require('../../src/chromeProfiles');
const shortcuts = require('../../src/shortcuts');
const configStore = require('../../src/configStore');
const chung = require('./chung');
const { layCuaSoChinh } = chung;

const COL = { dir: 'Thư mục', name: 'Tên profile', groups: 'Nhóm', subs: 'Danh mục con', notes: 'Ghi chú' };

function encodeSubGroups(subGroups) {
  return Object.entries(subGroups || {})
    .filter(([, arr]) => arr && arr.length)
    .map(([g, arr]) => `${g}: ${arr.join(', ')}`)
    .join('; ');
}
function decodeSubGroups(str) {
  const out = {};
  String(str || '').split(';').forEach(part => {
    const idx = part.indexOf(':');
    if (idx === -1) return;
    const g = part.slice(0, idx).trim();
    const subs = part.slice(idx + 1).split(',').map(s => s.trim()).filter(Boolean);
    if (g && subs.length) out[g] = subs;
  });
  return out;
}
function splitList(str) { return String(str || '').split(/[,;]/).map(s => s.trim()).filter(Boolean); }
// Lấy giá trị ô theo tên cột, chấp nhận cả có dấu lẫn không dấu / hoa thường
function pick(row, label) {
  if (row[label] != null) return row[label];
  const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/\s+/g,'');
  const want = norm(label);
  for (const k of Object.keys(row)) if (norm(k) === want) return row[k];
  return '';
}

module.exports = function dangKy(handle) {
  handle('export-data', async () => {
    const lockSvc = chung.lockSvc;
    const config = configStore.getConfig();
    const { profiles } = chromeProfiles.scanProfiles(config.settings?.chromeUserDataPath || null);
    const rows = profiles.map(p => {
      const saved = config.profiles?.[p.profileDirectory] || {};
      return {
        [COL.dir]: p.profileDirectory,
        [COL.name]: saved.shortcutName || p.chromeProfileName || p.profileDirectory,
        [COL.groups]: (saved.groups || []).join(', '),
        [COL.subs]: encodeSubGroups(saved.subGroups),
        [COL.notes]: lockSvc && lockSvc.isLocked(p.profileDirectory) ? '(Chrome đang khóa — ghi chú không xuất ra file)' : (saved.notes || ''),
      };
    });

    const res = await dialog.showSaveDialog(layCuaSoChinh(), {
      title: 'Xuất dữ liệu ra Excel',
      defaultPath: `upmedia-chrome-export-${new Date().toISOString().slice(0, 10)}.xlsx`,
      filters: [{ name: 'Excel', extensions: ['xlsx'] }],
    });
    if (res.canceled || !res.filePath) return { success: false, cancelled: true };
    try {
      const ws = XLSX.utils.json_to_sheet(rows, { header: [COL.dir, COL.name, COL.groups, COL.subs, COL.notes] });
      ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 22 }, { wch: 32 }, { wch: 42 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Profiles');
      XLSX.writeFile(wb, res.filePath);
      return { success: true, path: res.filePath, count: rows.length };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Tải file Excel mẫu để điền thông tin nhập hàng loạt
  handle('export-template', async () => {
    const rows = [
      { [COL.dir]: '(để trống — tự tạo)', [COL.name]: 'Seeding FB 01', [COL.groups]: 'Seeding, BM', [COL.subs]: 'Seeding: Facebook', [COL.notes]: 'Ví dụ tài khoản seeding' },
      { [COL.dir]: '(để trống — tự tạo)', [COL.name]: 'Ads Meta 02', [COL.groups]: 'Ads', [COL.subs]: 'Ads: Meta, Google', [COL.notes]: '' },
      { [COL.dir]: '(để trống — tự tạo)', [COL.name]: '', [COL.groups]: '', [COL.subs]: '', [COL.notes]: '' },
    ];
    const res = await dialog.showSaveDialog(layCuaSoChinh(), {
      title: 'Lưu file Excel mẫu',
      defaultPath: 'upmedia-mau-nhap-profile.xlsx',
      filters: [{ name: 'Excel', extensions: ['xlsx'] }],
    });
    if (res.canceled || !res.filePath) return { success: false, cancelled: true };
    try {
      const ws = XLSX.utils.json_to_sheet(rows, { header: [COL.dir, COL.name, COL.groups, COL.subs, COL.notes] });
      ws['!cols'] = [{ wch: 20 }, { wch: 28 }, { wch: 22 }, { wch: 32 }, { wch: 42 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Mau nhap');
      XLSX.writeFile(wb, res.filePath);
      return { success: true, path: res.filePath };
    } catch (err) {
      return { success: false, error: err.message };
    }
  });

  // Import từ Excel → tự tạo Chrome profile mới cho từng dòng
  handle('import-data', async () => {
    const lockSvc = chung.lockSvc;
    const res = await dialog.showOpenDialog(layCuaSoChinh(), {
      title: 'Nhập dữ liệu từ Excel',
      properties: ['openFile'],
      filters: [{ name: 'Excel', extensions: ['xlsx', 'xls', 'csv'] }],
    });
    if (res.canceled || !res.filePaths.length) return { success: false, cancelled: true };

    let rows;
    try {
      const wb = XLSX.readFile(res.filePaths[0]);
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
    } catch { return { success: false, error: 'File Excel không đọc được.' }; }
    if (!rows.length) return { success: false, error: 'File không có dòng dữ liệu nào.' };

    const config = configStore.getConfig();
    const { userDataPath } = chromeProfiles.scanProfiles(config.settings?.chromeUserDataPath || null);

    // Gộp nhóm mới xuất hiện vào cấu hình
    const curGroups = new Set(configStore.getGroups() || []);
    const curSubs = configStore.getGroupSubs() || {};

    let nextIdx = 0;
    try {
      for (const e of fs.readdirSync(userDataPath)) {
        const m = e.match(/^Profile (\d+)$/);
        if (m) nextIdx = Math.max(nextIdx, parseInt(m[1]));
      }
    } catch {}

    let created = 0, failed = 0;
    for (const row of rows) {
      const name = String(pick(row, COL.name) || '').trim();
      const lockedNow = new Set(lockSvc ? Object.keys(lockSvc.state().groupLocks || {}) : []);
      const groups = splitList(pick(row, COL.groups)).filter(g => !lockedNow.has(g));   // nhóm đang khóa: phải thêm bằng mã nhóm
      const subGroups = decodeSubGroups(pick(row, COL.subs));
      for (const g of lockedNow) delete subGroups[g];
      const notes = String(pick(row, COL.notes) || '').trim();
      if (!name && !groups.length && !notes) continue;   // bỏ dòng trống

      groups.forEach(g => curGroups.add(g));
      for (const [g, subs] of Object.entries(subGroups)) {
        curSubs[g] = Array.from(new Set([...(curSubs[g] || []), ...subs]));
      }

      nextIdx++;
      const newDir = `Profile ${nextIdx}`;
      const saveData = {};
      if (name) saveData.shortcutName = name;
      if (groups.length) saveData.groups = groups;
      if (Object.keys(subGroups).length) saveData.subGroups = subGroups;
      if (notes) saveData.notes = notes;
      try {
        if (Object.keys(saveData).length) configStore.saveProfileConfig(newDir, saveData);
        shortcuts.openProfile(newDir, userDataPath);
        created++;
        await new Promise(r => setTimeout(r, 600));
      } catch { failed++; }
    }

    configStore.saveGroups(Array.from(curGroups));
    configStore.saveGroupSubs(curSubs);
    return { success: true, created, failed, total: rows.length };
  });
};

module.exports.encodeSubGroups = encodeSubGroups;
module.exports.decodeSubGroups = decodeSubGroups;
