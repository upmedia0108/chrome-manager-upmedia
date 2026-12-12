// Vai trò của máy: đọc <userData>/vai-tro.json dạng { "vaiTro": "may-chu" }.
// Giá trị hợp lệ: may-chu, may-con. Thiếu tệp, lỗi đọc, giá trị lạ → may-con
// (an toàn: máy con không có phần ra lệnh sang máy khác).
const fs = require('fs');
const path = require('path');

const VAI_TRO_HOP_LE = ['may-chu', 'may-con'];
const MAC_DINH = 'may-con';
const TEN_TEP = 'vai-tro.json';

function docVaiTroTuTep(duongDanTep) {
  try {
    const obj = JSON.parse(fs.readFileSync(duongDanTep, 'utf8'));
    const v = obj && typeof obj === 'object' ? obj.vaiTro : null;
    return VAI_TRO_HOP_LE.includes(v) ? v : MAC_DINH;
  } catch {
    return MAC_DINH;
  }
}

function docVaiTro(thuMucDuLieu) {
  return docVaiTroTuTep(path.join(String(thuMucDuLieu || ''), TEN_TEP));
}

module.exports = { docVaiTro, docVaiTroTuTep, VAI_TRO_HOP_LE, MAC_DINH, TEN_TEP };
