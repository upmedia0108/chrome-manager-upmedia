// ── Tự cập nhật (electron-updater + GitHub Releases, kho Public) + kiểm chữ ký Ed25519 (ucp v2.4.0) ──
// Tách khỏi main.js để test được: mọi phụ thuộc (autoUpdater, dialog, nhật ký, kho) nhận qua tham số.
// electron-updater gọi autoUpdater.verifyUpdateCodeSignature(publisherNames, tệp) sau khi tải xong và kiểm
// sha512, vì app-update.yml có publisherName ["UP Media"] (chỉ để gọi hàm này; không phải chứng thư Windows).
// Trả null = cho cài; chuỗi = không cài.
// Giai đoạn 1 (phiếu ucp-2b): chỉ kiểm và ghi nhật ký, KHÔNG BAO GIỜ chặn cài, kể cả khi hàm kiểm lỗi.
const path = require('path');
const { cacKhoaNhung, kiemChuKy, sha512Tep } = require('./chu-ky-cap-nhat');

const CHAN_KHI_SAI_CHU_KY = false;
const KHONG_GIAN = 'cap-nhat';
const KHOA_LAN_KIEM = 'lan-kiem-cuoi';

function tenTepCuaInfo(info) {
  if (!info) return null;
  const p = info.path || (Array.isArray(info.files) && info.files[0] && info.files[0].url) || '';
  return p ? path.basename(String(p)) : null;
}

// Tạo hàm verifyUpdateCodeSignature. layInfo() trả UpdateInfo mới nhất (từ sự kiện update-available).
// ganChuKy(kq) cập nhật trạng thái cập nhật (tùy chọn). Không bao giờ ném, giai đoạn 1 luôn trả null.
function taoKiemChuKyCapNhat({
  layInfo = () => null, nhatKy = null, kho = null, ganChuKy = null,
  cacKhoa = cacKhoaNhung, kiem = kiemChuKy, bamTep = sha512Tep, bayGio = () => new Date(),
} = {}) {
  const ghiDong = (muc, noiDung) => {
    try { if (nhatKy && typeof nhatKy.ghi === 'function') nhatKy.ghi(muc, KHONG_GIAN, noiDung); } catch { /* bỏ qua */ }
  };
  return async function verifyUpdateCodeSignature(_tenNhaPhatHanh, tep) {
    let ketQua = 'loi';
    let khoa = null;
    let version = null;
    try {
      const info = layInfo() || {};
      version = info.version != null ? String(info.version) : null;
      const sha512 = await bamTep(tep);
      const kq = kiem({ version, tenTep: tenTepCuaInfo(info), sha512, ucpChuKy: info.ucpChuKy }, cacKhoa());
      ketQua = (kq && kq.ketQua) || 'loi';
      khoa = (kq && kq.khoa) || null;
    } catch {
      ketQua = 'loi';
    }
    try {
      ghiDong(ketQua === 'dung' ? 'info' : 'warn', `chu-ky ${ketQua} version=${version || '-'} khoa=${khoa || '-'}`);
      const banGhi = { luc: bayGio().toISOString(), version, ketQua, khoa };
      if (typeof ganChuKy === 'function') ganChuKy(banGhi);
      if (kho && typeof kho.ghi === 'function') await kho.ghi(KHONG_GIAN, KHOA_LAN_KIEM, banGhi);
    } catch { /* ghi nhật ký, kho lỗi: bỏ qua */ }
    if (CHAN_KHI_SAI_CHU_KY && ketQua !== 'dung') return `Chữ ký bản cài không hợp lệ (${ketQua})`;
    return null;
  };
}

// Cài đặt tự cập nhật. Trả { layTrangThai } cho kênh check-for-updates.
function taoCapNhat({ app, autoUpdater, dialog, layCuaSoChinh = () => null }) {
  let trangThai = { status: 'idle', version: null, error: null };
  let infoMoiNhat = null;
  const gan = moi => { trangThai = { ...moi, chuKy: trangThai.chuKy || null }; };

  function batDau({ nhatKy = null, kho = null } = {}) {
    if (!app.isPackaged) return;   // dev: bỏ qua
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.verifyUpdateCodeSignature = taoKiemChuKyCapNhat({
      layInfo: () => infoMoiNhat || (autoUpdater.updateInfoAndProvider && autoUpdater.updateInfoAndProvider.info) || null,
      nhatKy, kho,
      ganChuKy: kq => { trangThai = { ...trangThai, chuKy: kq }; },
    });

    autoUpdater.on('update-available', info => { infoMoiNhat = info || null; gan({ status: 'downloading', version: info?.version || null, error: null }); });
    autoUpdater.on('update-not-available', () => { gan({ status: 'none', version: null, error: null }); });
    autoUpdater.on('error', err => { gan({ status: 'error', version: null, error: (err && err.message) || String(err) }); });
    autoUpdater.on('update-downloaded', async info => {
      gan({ status: 'downloaded', version: info?.version || null, error: null });
      try {
        const { response } = await dialog.showMessageBox(layCuaSoChinh(), {
          type: 'info',
          title: 'Đã có bản cập nhật mới',
          message: `Phiên bản mới ${info?.version || ''} đã tải xong.`,
          detail: 'Khởi động lại phần mềm để cập nhật ngay? (Các thao tác đang làm nên lưu trước.)',
          buttons: ['Để sau', 'Khởi động lại & cập nhật'],
          defaultId: 1,
          cancelId: 0,
        });
        if (response === 1) { setImmediate(() => autoUpdater.quitAndInstall()); }
      } catch { /* ignore */ }
    });

    // Kiểm tra khi khởi động (chờ cửa sổ sẵn sàng một chút)
    setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4000);
  }

  return { batDau, layTrangThai: () => trangThai };
}

module.exports = { taoCapNhat, taoKiemChuKyCapNhat, tenTepCuaInfo, CHAN_KHI_SAI_CHU_KY };
