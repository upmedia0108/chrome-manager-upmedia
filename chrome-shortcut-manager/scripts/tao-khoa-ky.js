// ── Tạo cặp khóa Ed25519 để ký bản phát hành (chạy tay một lần cho mỗi khóa) ──
// Cách dùng:  node scripts/tao-khoa-ky.js --ra <đường dẫn tệp NGOÀI kho git>
// Ghi khóa riêng (PEM PKCS8) ra tệp đó; chỉ in khóa công khai (PEM SPKI) và mã khóa.
// Từ chối khi thiếu --ra, tệp đã tồn tại, hoặc tệp nằm trong kho git.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { maKhoa } = require('../core/chu-ky-cap-nhat');

// Đi lên từ thư mục bắt đầu tới thư mục có .git; không thấy → null
function timGocKho(batDau) {
  let tm = path.resolve(batDau);
  for (;;) {
    if (fs.existsSync(path.join(tm, '.git'))) return tm;
    const cha = path.dirname(tm);
    if (cha === tm) return null;
    tm = cha;
  }
}

// true khi duongDanTep nằm trong (hoặc chính là) gocKho; Windows so không phân biệt hoa thường
function namTrongKho(duongDanTep, gocKho, laWindows = process.platform === 'win32') {
  if (!gocKho) return false;
  let a = path.resolve(duongDanTep);
  let b = path.resolve(gocKho);
  if (laWindows) { a = a.toLowerCase(); b = b.toLowerCase(); }
  const rel = path.relative(b, a);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function docThamSo(argv) {
  const i = argv.indexOf('--ra');
  if (i < 0 || !argv[i + 1] || argv[i + 1].startsWith('--')) return null;
  return argv[i + 1];
}

function chay(argv) {
  const ra = docThamSo(argv);
  if (!ra) { console.error('Thiếu tham số --ra <tệp khóa riêng>.'); return 1; }
  const tep = path.resolve(ra);
  if (fs.existsSync(tep)) { console.error('Tệp đã tồn tại, không ghi đè.'); return 1; }
  if (namTrongKho(tep, timGocKho(__dirname))) { console.error('Không ghi khóa riêng vào trong kho git. Chọn thư mục ngoài kho.'); return 1; }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pemRieng = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const pemCongKhai = publicKey.export({ type: 'spki', format: 'pem' });
  try {
    fs.writeFileSync(tep, pemRieng, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  } catch (e) {
    console.error('Không ghi được tệp khóa riêng: ' + ((e && e.code) || 'lỗi'));
    return 1;
  }
  console.log('Khóa công khai (dán vào core/chu-ky-cap-nhat.js):');
  console.log(pemCongKhai.trim());
  console.log('Mã khóa: ' + maKhoa(pemCongKhai));
  return 0;
}

if (require.main === module) process.exit(chay(process.argv.slice(2)));

module.exports = { namTrongKho, timGocKho };
