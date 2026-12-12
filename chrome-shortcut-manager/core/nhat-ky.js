// Nhật ký của app: <userData>/nhat-ky/ucp.log, một dòng một sự kiện:
//   <giờ ISO> <MỨC> [<mô-đun>] <nội dung>
// Quá 1 MB thì đổi tên thành ucp.1.log (giữ 1 bản cũ). Không bao giờ ném lỗi ra ngoài.
// KHÔNG ghi mã khóa, PIN, cookie, mật khẩu: nơi gọi chỉ đưa thông điệp mô tả; lớp này còn
// che thêm các mẫu dễ lộ (mã khóa, pin, cookie, mật khẩu, token, xs=, c_user=) cho chắc.
const fs = require('fs');
const path = require('path');

const GIOI_HAN_BYTE = 1024 * 1024;
const MUC = ['info', 'warn', 'error'];

const MAU_CHE = /\b(pin|code|ceo|pass(word)?|mat ?khau|cookie|token|secret|c_user|xs|sessionid)\b\s*[:=]\s*\S+/gi;

function lamSach(text) {
  return String(text == null ? '' : text)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(MAU_CHE, m => m.replace(/[:=]\s*\S+$/, '=***'))
    .slice(0, 2000);
}

function moTaLoi(e) {
  if (!e) return '';
  if (e instanceof Error) return e.message || String(e);
  return String(e);
}

function taoNhatKy({ thuMuc, gioiHanByte = GIOI_HAN_BYTE, bayGio = () => new Date() } = {}) {
  const dir = thuMuc ? path.join(thuMuc, 'nhat-ky') : null;
  const tep = dir ? path.join(dir, 'ucp.log') : null;
  const tepCu = dir ? path.join(dir, 'ucp.1.log') : null;

  function ghi(muc, moDun, noiDung, loi) {
    if (!tep) return;
    try {
      const m = MUC.includes(muc) ? muc : 'info';
      const phan = [lamSach(noiDung)];
      if (loi) phan.push('| ' + lamSach(moTaLoi(loi)));
      const dong = `${bayGio().toISOString()} ${m.toUpperCase()} [${lamSach(moDun || 'loi')}] ${phan.join(' ')}\n`;
      fs.mkdirSync(dir, { recursive: true });
      try {
        const st = fs.statSync(tep);
        if (st.size + Buffer.byteLength(dong) > gioiHanByte) {
          try { fs.rmSync(tepCu, { force: true }); } catch { /* bỏ qua */ }
          fs.renameSync(tep, tepCu);
        }
      } catch { /* chưa có tệp */ }
      fs.appendFileSync(tep, dong, 'utf8');
    } catch { /* lỗi ghi nhật ký: bỏ qua */ }
  }

  // Nhật ký gắn sẵn tên mô-đun
  function cho(moDun) {
    return {
      info: (noiDung, loi) => ghi('info', moDun, noiDung, loi),
      warn: (noiDung, loi) => ghi('warn', moDun, noiDung, loi),
      error: (noiDung, loi) => ghi('error', moDun, noiDung, loi),
    };
  }

  return { ghi, cho, duongDan: tep };
}

module.exports = { taoNhatKy, lamSach, GIOI_HAN_BYTE };
