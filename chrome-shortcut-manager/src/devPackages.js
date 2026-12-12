// Gói tiện ích thử nghiệm (tiện ích nhà phát triển gửi, chưa lên chợ) — phiếu 4b, v1.11.13.
// Phần THUẦN (có test): slugify, validateManifest, findUnpackedInstall, các hàm danh sách gói.
// Phần đọc ghi file: importPackage (nhập thư mục hoặc .zip), readMergedSettings, detectInstalled.
// Không require 'electron' → dùng được từ script node độc lập.
// Thư mục gói cố định: %LOCALAPPDATA%\UP Media\Chrome Manager\goi-tien-ich\<slug>\ — cập nhật gói ghi đè CÙNG thư mục (giữ mã tiện ích).
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { psQuote, runScript } = require('./extAutomation');

const STATUS = { INSTALLED: 'da-cai', MANUAL: 'can-lam-tay', ERROR: 'loi' };

// ── Hàm thuần ────────────────────────────────────────────
// Tên → slug: không dấu, chữ thường, gạch nối
function slugify(name) {
  const s = String(name === undefined || name === null ? '' : name)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd').replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || 'goi';
}

const HOST_LIKE = /^(<all_urls>|\*:\/\/|https?:\/\/|wss?:\/\/|ftp:\/\/|file:\/\/|chrome:\/\/|chrome-extension:\/\/)/i;

function lookupMessages(files, rel) {
  if (!files) return null;
  let v;
  if (typeof files === 'function') v = files(rel);
  else v = files[rel];
  if (typeof v === 'string') { try { v = JSON.parse(v.replace(/^﻿/, '')); } catch { return null; } }
  return v && typeof v === 'object' ? v : null;
}

// obj: nội dung manifest.json đã parse. files: { '_locales/<ngôn ngữ>/messages.json': <đối tượng hoặc chuỗi JSON> } (hoặc hàm (đường dẫn) => đối tượng)
// → { ok, name, version, permissions, hostPermissions, hasKey, errors }
function validateManifest(obj, files) {
  const empty = { ok: false, name: '', version: '', permissions: [], hostPermissions: [], hasKey: false, errors: [] };
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ...empty, errors: ['manifest.json không phải đối tượng JSON'] };
  }
  const errors = [];
  let name = typeof obj.name === 'string' ? obj.name.trim() : '';
  const version = typeof obj.version === 'string' ? obj.version.trim() : '';
  if (!name) errors.push('Thiếu trường "name"');
  if (!version) errors.push('Thiếu trường "version"');
  else if (!/^\d+(\.\d+){0,3}$/.test(version)) errors.push('Trường "version" không đúng dạng số chấm (ví dụ 1.2.3)');
  if (obj.manifest_version !== 2 && obj.manifest_version !== 3) errors.push('Trường "manifest_version" phải là 2 hoặc 3');

  const m = /^__MSG_(.+)__$/.exec(name);
  if (m) {
    const key = m[1].toLowerCase();
    const loc = typeof obj.default_locale === 'string' ? obj.default_locale : '';
    const msgs = loc ? lookupMessages(files, `_locales/${loc}/messages.json`) : null;
    let found = '';
    if (msgs) {
      for (const k of Object.keys(msgs)) {
        if (k.toLowerCase() === key && msgs[k] && typeof msgs[k].message === 'string') { found = msgs[k].message.trim(); break; }
      }
    }
    if (found) name = found;
    else errors.push('Không đọc được tên tiện ích từ _locales (kiểm tra default_locale và messages.json)');
  }

  const permissions = [];
  const hostPermissions = [];
  for (const p of Array.isArray(obj.permissions) ? obj.permissions : []) {
    if (typeof p !== 'string') continue;
    (HOST_LIKE.test(p) ? hostPermissions : permissions).push(p);
  }
  for (const p of Array.isArray(obj.host_permissions) ? obj.host_permissions : []) {
    if (typeof p === 'string' && !hostPermissions.includes(p)) hostPermissions.push(p);
  }
  const hasKey = typeof obj.key === 'string' && obj.key.trim().length > 0;
  return { ok: errors.length === 0, name, version, permissions, hostPermissions, hasKey, errors };
}

function normFolder(p) {
  return String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

// settingsObj: extensions.settings (đã gộp Preferences + Secure Preferences). Tiện ích giải nén có location === 4.
// → { id } hoặc null
function findUnpackedInstall(settingsObj, folder) {
  const want = normFolder(folder);
  if (!want || !settingsObj || typeof settingsObj !== 'object') return null;
  for (const [id, s] of Object.entries(settingsObj)) {
    if (!/^[a-p]{32}$/.test(id) || !s || typeof s !== 'object') continue;
    if (s.location !== 4) continue;
    if (typeof s.path === 'string' && normFolder(s.path) === want) return { id };
  }
  return null;
}

// ── Mã tiện ích (thuật toán của Chrome, đã đối chiếu Chrome 158) ──
// Mã = 32 ký tự hex đầu của SHA-256, đổi 0-f thành a-p.
function hashToId(buf) {
  const hex = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32);
  return hex.replace(/[0-9a-f]/g, c => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16)));
}
// Tiện ích giải nén: SHA-256 trên đường dẫn tuyệt đối dạng UTF-16LE, ký tự ổ đĩa viết HOA
function unpackedExtensionId(folder) {
  let p = String(folder || '').replace(/\//g, '\\');
  if (p.length > 3) p = p.replace(/\\+$/, '');
  p = p.replace(/^[a-z]:/, m => m.toUpperCase());
  return hashToId(Buffer.from(p, 'utf16le'));
}
// Manifest có key: SHA-256 trên byte giải base64 của key
function extensionIdFromKey(keyBase64) {
  const k = String(keyBase64 || '').replace(/\s+/g, '');
  if (!k) return '';
  const buf = Buffer.from(k, 'base64');
  return buf.length ? hashToId(buf) : '';
}
// Mã của gói: đã lưu (extId) thì dùng; không thì tính lại (key trong manifest của thư mục gói, nếu không thì theo đường dẫn)
function packageExtId(pkg, fsi = fs) {
  if (!pkg) return '';
  if (/^[a-p]{32}$/.test(pkg.extId || '')) return pkg.extId;
  const j = pkg.folder ? readJsonFile(path.join(pkg.folder, 'manifest.json'), fsi) : null;
  const byKey = j && typeof j.key === 'string' ? extensionIdFromKey(j.key) : '';
  return byKey || unpackedExtensionId(pkg.folder);
}

// ── Danh sách gói (cấu hình) — hàm thuần, trả bản sao ─────
function makeRecord(info, slug, folder, now, existing) {
  return {
    slug,
    name: info.name,
    version: info.version,
    folder,
    permissions: info.permissions || [],
    hostPermissions: info.hostPermissions || [],
    hasKey: !!info.hasKey,
    extId: info.extId || (existing && existing.extId) || '',
    importedAt: existing ? existing.importedAt : now,
    updatedAt: now,
    profiles: existing && existing.profiles ? existing.profiles : {},
  };
}
function upsertPackage(list, record) {
  const out = (list || []).filter(p => p.slug !== record.slug);
  out.push(record);
  return out;
}
function setProfileStatus(list, slug, dir, entry) {
  return (list || []).map(p => {
    if (p.slug !== slug) return p;
    return { ...p, profiles: { ...(p.profiles || {}), [dir]: entry } };
  });
}
function removeProfileStatus(list, slug, dir) {
  return (list || []).map(p => {
    if (p.slug !== slug) return p;
    const profiles = { ...(p.profiles || {}) };
    delete profiles[dir];
    return { ...p, profiles };
  });
}
function listInstalledDirs(pkg) {
  return Object.entries((pkg && pkg.profiles) || {}).filter(([, v]) => v && v.status === STATUS.INSTALLED).map(([d]) => d);
}
// Xóa gói khỏi app: chỉ khi không còn Chrome nào đang ghi "da-cai" (trừ khi người dùng xác nhận đã gỡ hết)
function canDeletePackage(pkg) { return listInstalledDirs(pkg).length === 0; }

// ── Đọc file ─────────────────────────────────────────────
function readJsonFile(file, fsi = fs) {
  try { return JSON.parse(String(fsi.readFileSync(file, 'utf8')).replace(/^﻿/, '')); } catch { return null; }
}

// extensions.settings của profile: gộp Preferences + Secure Preferences theo từng mã tiện ích
function readMergedSettings(profilePath, fsi = fs) {
  const merged = {};
  for (const f of ['Preferences', 'Secure Preferences']) {
    const j = readJsonFile(path.join(profilePath, f), fsi);
    const st = (j && j.extensions && j.extensions.settings) || {};
    for (const [id, v] of Object.entries(st)) merged[id] = { ...(merged[id] || {}), ...(v && typeof v === 'object' ? v : {}) };
  }
  return merged;
}
// Gói đã có trong profile chưa (đọc file hồ sơ; Chrome ghi chậm nên chỉ chắc chắn khi Chrome đã đóng)
function detectInstalled(profilePath, folder, fsi = fs) {
  return findUnpackedInstall(readMergedSettings(profilePath, fsi), folder);
}

// manifest.json ở gốc hoặc ở MỘT thư mục con duy nhất (bỏ qua __MACOSX và thư mục ẩn)
function findManifestRoot(dir, fsi = fs) {
  if (fsi.existsSync(path.join(dir, 'manifest.json'))) return dir;
  let subs = [];
  try { subs = fsi.readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory() && e.name !== '__MACOSX' && !e.name.startsWith('.')); } catch { return null; }
  if (subs.length !== 1) return null;
  const sub = path.join(dir, subs[0].name);
  return fsi.existsSync(path.join(sub, 'manifest.json')) ? sub : null;
}

// Đọc và kiểm 1 thư mục gói → kết quả validateManifest (+ errors nếu không đọc được)
function readPackageFolder(folder, fsi = fs) {
  const j = readJsonFile(path.join(folder, 'manifest.json'), fsi);
  if (!j) return { ok: false, name: '', version: '', permissions: [], hostPermissions: [], hasKey: false, errors: ['Không đọc được manifest.json (thiếu hoặc sai định dạng JSON)'] };
  const files = rel => readJsonFile(path.join(folder, ...rel.split('/')), fsi);
  return validateManifest(j, files);
}

function rand() { return Math.random().toString(36).slice(2, 8); }
function rmQuiet(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* bỏ qua */ } }

// Giải nén .zip bằng PowerShell Expand-Archive (không thêm thư viện); đường dẫn đưa vào bằng chuỗi nháy đơn
async function extractZip(zipFile, destDir) {
  const script = [
    "$ErrorActionPreference='Stop'",
    `Expand-Archive -LiteralPath ${psQuote(zipFile)} -DestinationPath ${psQuote(destDir)} -Force`,
    "Write-Output 'UPM-OK'",
  ].join('\n');
  const r = await runScript(script, { timeoutMs: 120000 });
  if (/UPM-OK/.test(r.stdout)) return { ok: true };
  return { ok: false, error: (r.stderr || r.error || 'Expand-Archive không chạy được').trim().split(/\r?\n/)[0] };
}

// Đưa thư mục đã chuẩn bị (stage) vào đúng thư mục gói: đổi tên; thất bại (file đang dùng) thì chép đè nội dung
function swapIn(stage, target) {
  if (!fs.existsSync(target)) { fs.renameSync(stage, target); return 'moi'; }
  const old = `${target}.cu-${rand()}`;
  try {
    fs.renameSync(target, old);
    try { fs.renameSync(stage, target); }
    catch (e) { try { fs.renameSync(old, target); } catch { /* bỏ qua */ } throw e; }
    rmQuiet(old);
    return 'doi-ten';
  } catch {
    fs.cpSync(stage, target, { recursive: true, force: true });
    rmQuiet(stage);
    return 'chep-de';
  }
}

// Nhập gói từ thư mục hoặc file .zip.
//  source: đường dẫn; opts: { baseDir (bắt buộc), slug? (cập nhật: giữ slug cũ), expectName? (cập nhật: tên phải trùng),
//  existingSlugs? (nhập mới: từ chối nếu slug đã có) }
//  → { ok, errors, slug, name, version, folder, permissions, hostPermissions, hasKey, replaced }
async function importPackage(source, opts = {}) {
  const fail = (...errors) => ({ ok: false, errors });
  const baseDir = opts.baseDir;
  if (!baseDir) return fail('Thiếu thư mục lưu gói');
  let st;
  try { st = fs.statSync(source); } catch { return fail('Không thấy đường dẫn đã chọn'); }

  let tempExtract = null;
  let srcDir = source;
  try {
    if (st.isFile()) {
      if (!/\.zip$/i.test(source)) return fail('Chỉ nhận thư mục hoặc file .zip');
      tempExtract = fs.mkdtempSync(path.join(os.tmpdir(), 'upm-goi-'));
      const ex = await extractZip(source, tempExtract);
      if (!ex.ok) return fail('Giải nén .zip thất bại: ' + ex.error);
      srcDir = tempExtract;
    } else if (!st.isDirectory()) return fail('Đường dẫn không phải thư mục hoặc file .zip');

    const root = findManifestRoot(srcDir);
    if (!root) return fail('Không thấy manifest.json ở gốc (hoặc trong một thư mục con duy nhất)');
    const info = readPackageFolder(root);
    if (!info.ok) return { ok: false, errors: info.errors };

    const slug = opts.slug || slugify(info.name);
    if (opts.expectName && String(opts.expectName).trim().toLowerCase() !== info.name.trim().toLowerCase()) {
      return fail(`Tên gói trong bản mới ("${info.name}") khác gói đang cập nhật ("${opts.expectName}")`);
    }
    if (!opts.slug && Array.isArray(opts.existingSlugs) && opts.existingSlugs.includes(slug)) {
      return fail(`Đã có gói tên "${info.name}" trong app. Chọn gói đó rồi bấm "Cập nhật gói".`);
    }
    const target = path.join(baseDir, slug);
    if (normFolder(root) === normFolder(target)) return fail('Thư mục nguồn chính là thư mục gói của app, hãy chọn bản mới ở nơi khác');

    fs.mkdirSync(baseDir, { recursive: true });
    const stage = path.join(baseDir, `.tam-${slug}-${rand()}`);
    try {
      fs.cpSync(root, stage, { recursive: true });
      const again = readPackageFolder(stage);            // kiểm lại bản đã chép trước khi ghi đè
      if (!again.ok) { rmQuiet(stage); return { ok: false, errors: again.errors }; }
      const replaced = fs.existsSync(target);
      swapIn(stage, target);
      const extId = packageExtId({ folder: target });
      return { ok: true, errors: [], slug, name: info.name, version: info.version, folder: target, extId,
        permissions: info.permissions, hostPermissions: info.hostPermissions, hasKey: info.hasKey, replaced };
    } catch (e) {
      rmQuiet(stage);
      return fail('Không chép được gói: ' + e.message);
    }
  } finally {
    if (tempExtract) rmQuiet(tempExtract);
  }
}

module.exports = {
  STATUS, unpackedExtensionId, extensionIdFromKey, packageExtId, slugify, validateManifest, findUnpackedInstall, normFolder,
  makeRecord, upsertPackage, setProfileStatus, removeProfileStatus, listInstalledDirs, canDeletePackage,
  readMergedSettings, detectInstalled, findManifestRoot, readPackageFolder, importPackage, extractZip,
};
