// ── Ký bản phát hành (chạy trong CI, thư mục làm việc: chrome-shortcut-manager) ──
// Đọc dist/latest.yml, kiểm sha512 tệp Setup, ký Ed25519 bằng khóa riêng ở biến môi trường
// UCP_KHOA_KY_ED25519 (PEM PKCS8), tự kiểm lại bằng khóa công khai nhúng trong app,
// rồi nối khối ucpChuKy vào cuối latest.yml. Không bao giờ in khóa riêng hay chữ ký đầy đủ.
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const {
  THUAT_TOAN, cacKhoaNhung, thongDiepKy, maKhoa, kyThongDiep, kiemChuKy, sha512Tep,
} = require('../core/chu-ky-cap-nhat');

function coKhoaGoc(obj, khoa) {
  return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, khoa);
}

// latest.yml ghi tên an toàn cho GitHub (dấu cách đổi thành "-", ví dụ UP-Core-PM-Setup-2.3.0.exe),
// còn tệp trong dist/ giữ tên gốc có dấu cách. Tìm đúng một tệp khớp; sha512 kiểm lại sau đó.
function timTepSetup(thuMucDist, tenTep) {
  const thang = path.join(thuMucDist, tenTep);
  if (fs.existsSync(thang)) return thang;
  const khop = fs.readdirSync(thuMucDist).filter(f => f.replace(/ /g, '-') === tenTep);
  if (khop.length !== 1) throw new Error(`Không tìm thấy đúng một tệp Setup khớp ${tenTep} trong dist.`);
  return path.join(thuMucDist, khop[0]);
}

async function kyLatestYml({ thuMucDist, pemRieng, cacKhoa }) {
  if (!pemRieng) throw new Error('Thiếu khóa ký.');
  const tepYml = path.join(thuMucDist, 'latest.yml');
  const noiDung = fs.readFileSync(tepYml, 'utf8');
  const doc = yaml.load(noiDung);
  if (!doc || typeof doc !== 'object') throw new Error('latest.yml không đọc được.');
  if (coKhoaGoc(doc, 'ucpChuKy')) throw new Error('latest.yml đã có khối ucpChuKy, không ký chồng.');
  const { version, path: tenTep, sha512 } = doc;
  if (!version || !tenTep || !sha512) throw new Error('latest.yml thiếu trường version, path hoặc sha512.');
  if (path.basename(String(tenTep)) !== String(tenTep)) throw new Error('Trường path của latest.yml không phải tên tệp.');

  const sha512Thuc = await sha512Tep(timTepSetup(thuMucDist, String(tenTep)));
  if (sha512Thuc !== String(sha512)) throw new Error('sha512 của tệp Setup không khớp latest.yml.');

  let pemCongKhai;
  try {
    pemCongKhai = require('crypto').createPublicKey(pemRieng).export({ type: 'spki', format: 'pem' });
  } catch {
    throw new Error('Khóa ký không hợp lệ.');
  }
  const khoa = maKhoa(pemCongKhai);
  const chuKy = kyThongDiep(pemRieng, thongDiepKy(String(version), String(tenTep), sha512Thuc));
  const ucpChuKy = { thuatToan: THUAT_TOAN, khoa, chuKy };

  const kiem = kiemChuKy({ version: String(version), tenTep: String(tenTep), sha512: sha512Thuc, ucpChuKy }, cacKhoa);
  if (kiem.ketQua !== 'dung') throw new Error('Khóa riêng không khớp khóa công khai nhúng trong app.');

  // Giá trị dạng chuỗi nháy kép (JSON hợp lệ trong YAML) để mã khóa toàn số không bị đọc thành số
  const khoi = 'ucpChuKy:\n'
    + `  thuatToan: ${JSON.stringify(THUAT_TOAN)}\n`
    + `  khoa: ${JSON.stringify(khoa)}\n`
    + `  chuKy: ${JSON.stringify(chuKy)}\n`;
  const noiDungMoi = (noiDung.endsWith('\n') ? noiDung : noiDung + '\n') + khoi;

  const docLai = yaml.load(noiDungMoi);
  const k = docLai && docLai.ucpChuKy;
  if (!k || Object.keys(k).length !== 3 || k.thuatToan !== THUAT_TOAN || k.khoa !== khoa || k.chuKy !== chuKy
    || docLai.version !== doc.version || docLai.path !== doc.path || docLai.sha512 !== doc.sha512) {
    throw new Error('latest.yml sau khi nối khối chữ ký đọc lại không đúng.');
  }
  fs.writeFileSync(tepYml, noiDungMoi, 'utf8');
  return { version: String(version), tenTep: String(tenTep), khoa };
}

if (require.main === module) {
  (async () => {
    const pemRieng = process.env.UCP_KHOA_KY_ED25519;
    if (!pemRieng || !pemRieng.trim()) {
      console.error('Thiếu khóa ký (biến môi trường UCP_KHOA_KY_ED25519).');
      process.exit(1);
    }
    try {
      const kq = await kyLatestYml({ thuMucDist: path.join(process.cwd(), 'dist'), pemRieng, cacKhoa: cacKhoaNhung() });
      console.log(`Đã ký ${kq.tenTep} version=${kq.version} khoa=${kq.khoa}`);
    } catch (e) {
      console.error('Lỗi ký bản phát hành: ' + String((e && e.message) || e).replace(/[\r\n]+/g, ' '));
      process.exit(1);
    }
  })();
}

module.exports = { kyLatestYml, timTepSetup };
