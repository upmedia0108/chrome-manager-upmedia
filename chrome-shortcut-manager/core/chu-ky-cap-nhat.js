// ── Chữ ký Ed25519 cho bản cài cập nhật (ucp v2.3.0, phiếu ucp-2b) ──
// CI ký thông điệp:  ucp-ban-cai-v1\n<version>\n<tên tệp Setup>\n<sha512 base64 của tệp Setup>
// rồi nối khối ucpChuKy { thuatToan: ed25519, khoa: <mã khóa>, chuKy: <base64> } vào cuối latest.yml.
// App kiểm chữ ký bằng khóa công khai nhúng dưới đây trước khi cài bản mới (giai đoạn 1: chỉ ghi nhật ký).
// Chỉ dùng crypto, fs của Node; không require electron để test gọi được.
const crypto = require('crypto');
const fs = require('fs');

const TIEN_TO_THONG_DIEP = 'ucp-ban-cai-v1';
const THUAT_TOAN = 'ed25519';

// Khóa công khai PEM SPKI (chính: khớp Secret UCP_KHOA_KY_ED25519; dự phòng: khóa riêng Sếp cất ngoài máy) — Claude dán sau khi Sếp đồng ý.
// Khóa công khai Ed25519 (SPKI PEM). Mã khóa: chinh 3d9c5f455866920a, du-phong 2fc84d36df3260a0.
const KHOA_CONG_KHAI = {
  chinh: '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAVi3bXhPxcRpwpyurAhtga8t0vUIqcdqSJ3FAUTMJJps=\n-----END PUBLIC KEY-----\n',
  'du-phong': '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEACH5CGEhGQKoaUdSXdcu60jbA3fEwnWoiCZlN9y+XFvc=\n-----END PUBLIC KEY-----\n',
};

function cacKhoaNhung() {
  return Object.keys(KHOA_CONG_KHAI)
    .filter(ten => KHOA_CONG_KHAI[ten])
    .map(ten => ({ ten, pem: KHOA_CONG_KHAI[ten] }));
}

function thongDiepKy(version, tenTep, sha512) {
  return Buffer.from([TIEN_TO_THONG_DIEP, String(version), String(tenTep), String(sha512)].join('\n'), 'utf8');
}

function maKhoa(pemCongKhai) {
  const der = crypto.createPublicKey(pemCongKhai).export({ type: 'spki', format: 'der' });
  return crypto.createHash('sha256').update(der).digest('hex').slice(0, 16);
}

function kyThongDiep(pemRieng, thongDiep) {
  return crypto.sign(null, thongDiep, crypto.createPrivateKey(pemRieng)).toString('base64');
}

// Trả { ketQua, khoa }; ketQua: 'dung' | 'thieu-chu-ky' | 'khoa-la' | 'sai-chu-ky' | 'loi'. Không bao giờ ném.
function kiemChuKy(dauVao, cacKhoa = []) {
  let khoa = null;
  try {
    const { version, tenTep, sha512, ucpChuKy } = (dauVao && typeof dauVao === 'object') ? dauVao : {};
    if (!ucpChuKy || typeof ucpChuKy !== 'object' || Array.isArray(ucpChuKy)) return { ketQua: 'thieu-chu-ky', khoa };
    khoa = typeof ucpChuKy.khoa === 'string' ? ucpChuKy.khoa : null;
    const chuKy = ucpChuKy.chuKy;
    if (typeof chuKy !== 'string' || !chuKy) return { ketQua: 'thieu-chu-ky', khoa };
    const khop = (Array.isArray(cacKhoa) ? cacKhoa : []).find(k => {
      try { return k && k.pem && khoa && maKhoa(k.pem) === khoa; } catch { return false; }
    });
    if (!khop) return { ketQua: 'khoa-la', khoa };
    if (ucpChuKy.thuatToan !== THUAT_TOAN) return { ketQua: 'sai-chu-ky', khoa, ten: khop.ten };
    const dung = crypto.verify(null, thongDiepKy(version, tenTep, sha512), crypto.createPublicKey(khop.pem), Buffer.from(chuKy, 'base64'));
    return { ketQua: dung ? 'dung' : 'sai-chu-ky', khoa, ten: khop.ten };
  } catch {
    return { ketQua: 'loi', khoa };
  }
}

function sha512Tep(duongDan) {
  return new Promise((resolve, reject) => {
    const bam = crypto.createHash('sha512');
    const luong = fs.createReadStream(duongDan);
    luong.on('error', reject);
    luong.on('data', d => bam.update(d));
    luong.on('end', () => resolve(bam.digest('base64')));
  });
}

module.exports = {
  KHOA_CONG_KHAI, TIEN_TO_THONG_DIEP, THUAT_TOAN,
  cacKhoaNhung, thongDiepKy, maKhoa, kyThongDiep, kiemChuKy, sha512Tep,
};
