// ── Bản lưu kết quả Social Cache (qua các lần khởi động lại) ──
// Dùng chung cho renderer (renderer.js lưu/đọc localStorage) và unit test.
// Hàm thuần, không phụ thuộc Electron/DOM, không đụng localStorage.
//
// Chỉ lưu có/không đăng nhập từng trang: { loggedIn, name, id }. KHÔNG lưu cookie,
// mã, email, ghi chú hay bất kỳ trường nào khác. Chrome đang khóa bằng mã (blockedDirs)
// không bao giờ được lưu hoặc khôi phục.
(function (root) {
  const STORE_VERSION = 1;

  function lc(s) { return String(s == null ? '' : s).toLowerCase(); }

  // Chuỗi id các trang đã sắp xếp, không phụ thuộc thứ tự danh sách.
  function sitesKey(sites) {
    return (Array.isArray(sites) ? sites : [])
      .map(s => String(s && s.id != null ? s.id : ''))
      .sort()
      .join(',');
  }

  function toSet(list) {
    return new Set((Array.isArray(list) ? list : []).map(lc));
  }

  function isPlainObject(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  // Giữ đúng loggedIn, name, id cho từng trang; bỏ mọi trường khác (kể cả _chromeLocked).
  function cleanEntry(entry) {
    const out = {};
    if (!isPlainObject(entry)) return out;
    for (const siteId of Object.keys(entry)) {
      const x = entry[siteId];
      if (!isPlainObject(x)) continue;
      out[siteId] = { loggedIn: !!x.loggedIn, name: x.name, id: x.id !== undefined ? x.id : siteId };
    }
    return out;
  }

  // Lọc { dir: entry } theo currentDirs (nếu có) và bỏ blockedDirs; so thư mục không phân biệt hoa thường.
  function filterData(data, current, blocked) {
    const out = {};
    if (!isPlainObject(data)) return out;
    for (const dir of Object.keys(data)) {
      const k = lc(dir);
      if (!current.has(k) || blocked.has(k)) continue;
      out[dir] = cleanEntry(data[dir]);
    }
    return out;
  }

  function serializeCache(cache, opts) {
    const o = opts || {};
    const key = sitesKey(o.sites);
    const current = toSet(o.currentDirs);
    const blocked = toSet(o.blockedDirs);
    const prev = o.prev;
    const prevOk = isPlainObject(prev) && prev.v === STORE_VERSION && prev.sitesKey === key;
    const data = prevOk ? filterData(prev.data, current, blocked) : {};

    if (isPlainObject(cache)) {
      for (const dir of Object.keys(cache)) {
        const k = lc(dir);
        if (!current.has(k) || blocked.has(k)) continue;
        const entry = cache[dir];
        if (!isPlainObject(entry)) continue;
        if (entry._chromeLocked) continue;   // Chrome đang mở khóa file cookie: giữ mục cũ (nếu có), không ghi đè
        for (const old of Object.keys(data)) if (lc(old) === k) delete data[old];
        data[dir] = cleanEntry(entry);
      }
    }
    return { v: STORE_VERSION, sitesKey: key, savedAt: o.now, data };
  }

  // Không bao giờ ném lỗi: sai thì trả {}.
  function parseStore(raw, opts) {
    try {
      const o = opts || {};
      const obj = typeof raw === 'string' ? JSON.parse(raw) : null;
      if (!isPlainObject(obj) || obj.v !== STORE_VERSION) return {};
      if (obj.sitesKey !== sitesKey(o.sites)) return {};
      return filterData(obj.data, toSet(o.currentDirs), toSet(o.blockedDirs));
    } catch {
      return {};
    }
  }

  const api = { sitesKey, serializeCache, parseStore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : this);
