// ── Lớp kho trạng thái dùng chung (ucp v2.1.0) ──
// ĐÂY LÀ LỚP DUY NHẤT ĐỌC, GHI TRẠNG THÁI của app và các mô-đun (kết quả quét, bộ đếm, bộ nhớ tạm...).
// Muốn chuyển sang Cloudflare D1 (qua Worker làm cổng, Cloudflare Access) thì viết một bản cài đặt
// khác có CÙNG API dưới đây; nơi gọi không phải đổi vì mọi hàm đều trả Promise.
//
// API (mọi hàm trả Promise, trừ theoDoi):
//   doc(khongGian, khoa, macDinh)   → giá trị đã lưu, hoặc macDinh nếu chưa có
//   ghi(khongGian, khoa, giaTri)    → lưu (giaTri phải chuyển được sang JSON)
//   xoa(khongGian, khoa)            → bỏ khóa
//   danhSach(khongGian)             → mảng tên khóa
//   theoDoi(khongGian, khoa, cb)    → gọi cb(giaTriMoi) mỗi lần khóa đó đổi; trả hàm hủy
//
// Bản cài đặt "trên máy": mỗi khongGian một tệp <thuMuc>/trang-thai/<khongGian>.json.
// Ghi kiểu tệp tạm rồi đổi tên; mọi thao tác trên một không gian chạy tuần tự (không mất dữ liệu khi ghi dồn).
// Tệp hỏng: chép sang <khongGian>.hong-<thời điểm>.json, coi như rỗng, ghi nhật ký.
// config.json và locks.json KHÔNG đi qua lớp này (đó là cấu hình và khóa, không phải trạng thái).
const fs = require('fs');
const path = require('path');

const MAU_KHONG_GIAN = /^[a-z0-9-]+$/;

function kiemKhongGian(khongGian) {
  if (typeof khongGian !== 'string' || !MAU_KHONG_GIAN.test(khongGian) || khongGian.length > 64) {
    throw new Error('Không gian trạng thái không hợp lệ: chỉ dùng chữ thường, số, gạch ngang.');
  }
}
function kiemKhoa(khoa) {
  if (typeof khoa !== 'string' || !khoa || khoa.length > 200) throw new Error('Khóa trạng thái không hợp lệ.');
}
function nhanBan(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
function ngu(ms) { return new Promise(r => setTimeout(r, ms)); }

function taoKho({ thuMuc, nhatKy = null } = {}) {
  if (!thuMuc) throw new Error('Thiếu thư mục dữ liệu cho kho trạng thái.');
  const goc = path.join(thuMuc, 'trang-thai');
  const hangDoi = new Map();     // khongGian → Promise đuôi hàng
  const nguoiTheoDoi = new Map(); // "khongGian\u0000khoa" → Set(cb)
  let demTam = 0;

  const tepCua = kg => path.join(goc, kg + '.json');
  const ghiNhatKy = (muc, text, loi) => { try { if (nhatKy && nhatKy[muc]) nhatKy[muc](text, loi); } catch { /* bỏ qua */ } };

  // Chạy fn sau mọi thao tác trước đó của cùng không gian
  function xepHang(kg, fn) {
    const truoc = hangDoi.get(kg) || Promise.resolve();
    const sau = truoc.then(fn, fn);
    hangDoi.set(kg, sau.catch(() => {}));
    return sau;
  }

  function docTep(kg) {
    const tep = tepCua(kg);
    let raw;
    try { raw = fs.readFileSync(tep, 'utf8'); }
    catch (e) {
      if (e && e.code === 'ENOENT') return {};
      throw e;
    }
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      throw new Error('không phải đối tượng JSON');
    } catch (e) {
      const thoiDiem = new Date().toISOString().replace(/[:.]/g, '-');
      const tepHong = path.join(goc, `${kg}.hong-${thoiDiem}.json`);
      try { fs.copyFileSync(tep, tepHong); } catch { /* bỏ qua */ }
      try { fs.rmSync(tep, { force: true }); } catch { /* bỏ qua */ }
      ghiNhatKy('warn', `Tệp trạng thái "${kg}" hỏng, đã chép sang ${path.basename(tepHong)} và coi như rỗng`, e);
      return {};
    }
  }

  async function ghiTep(kg, obj) {
    fs.mkdirSync(goc, { recursive: true });
    const tep = tepCua(kg);
    const tam = `${tep}.tmp-${process.pid}-${++demTam}`;
    fs.writeFileSync(tam, JSON.stringify(obj), 'utf8');
    for (let lan = 0; ; lan++) {
      try { fs.renameSync(tam, tep); return; }
      catch (e) {
        // Windows: tệp đích có thể bị phần mềm khác giữ trong chốc lát → thử lại
        if (lan >= 5 || !e || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) {
          try { fs.rmSync(tam, { force: true }); } catch { /* bỏ qua */ }
          throw e;
        }
        await ngu(20 * (lan + 1));
      }
    }
  }

  function baoTin(kg, khoa, giaTri) {
    const ds = nguoiTheoDoi.get(kg + '\u0000' + khoa);
    if (!ds) return;
    for (const cb of [...ds]) {
      try { cb(nhanBan(giaTri)); } catch (e) { ghiNhatKy('warn', `Lỗi trong hàm theo dõi "${kg}/${khoa}"`, e); }
    }
  }

  return {
    doc(khongGian, khoa, macDinh) {
      return Promise.resolve().then(() => { kiemKhongGian(khongGian); kiemKhoa(khoa); })
        .then(() => xepHang(khongGian, () => {
          const obj = docTep(khongGian);
          return Object.prototype.hasOwnProperty.call(obj, khoa) ? obj[khoa] : macDinh;
        }));
    },
    ghi(khongGian, khoa, giaTri) {
      return Promise.resolve().then(() => {
        kiemKhongGian(khongGian); kiemKhoa(khoa);
        if (giaTri === undefined) throw new Error('Giá trị trạng thái không được là undefined (dùng xoa).');
        return nhanBan(giaTri);
      }).then(v => xepHang(khongGian, async () => {
        const obj = docTep(khongGian);
        obj[khoa] = v;
        await ghiTep(khongGian, obj);
        baoTin(khongGian, khoa, v);
        return true;
      }));
    },
    xoa(khongGian, khoa) {
      return Promise.resolve().then(() => { kiemKhongGian(khongGian); kiemKhoa(khoa); })
        .then(() => xepHang(khongGian, async () => {
          const obj = docTep(khongGian);
          if (!Object.prototype.hasOwnProperty.call(obj, khoa)) return false;
          delete obj[khoa];
          await ghiTep(khongGian, obj);
          baoTin(khongGian, khoa, undefined);
          return true;
        }));
    },
    danhSach(khongGian) {
      return Promise.resolve().then(() => kiemKhongGian(khongGian))
        .then(() => xepHang(khongGian, () => Object.keys(docTep(khongGian))));
    },
    theoDoi(khongGian, khoa, cb) {
      kiemKhongGian(khongGian); kiemKhoa(khoa);
      if (typeof cb !== 'function') throw new Error('theoDoi cần hàm gọi lại.');
      const k = khongGian + '\u0000' + khoa;
      if (!nguoiTheoDoi.has(k)) nguoiTheoDoi.set(k, new Set());
      nguoiTheoDoi.get(k).add(cb);
      return () => {
        const ds = nguoiTheoDoi.get(k);
        if (ds) { ds.delete(cb); if (!ds.size) nguoiTheoDoi.delete(k); }
      };
    },
  };
}

module.exports = { taoKho, kiemKhongGian };
