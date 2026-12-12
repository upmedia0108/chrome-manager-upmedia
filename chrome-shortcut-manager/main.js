// ── UP Core PM — tiến trình chính (ucp v2.1.0): lõi + mô-đun ──
// main.js chỉ còn: vòng đời app, cửa sổ, menu, tự nâng quyền, tự cập nhật, khởi tạo lõi
// (vai trò máy, nhật ký, kho trạng thái, nạp mô-đun) và các kênh IPC của lõi (core/kenh-loi.js).
// Mọi chức năng quản lý Chrome nằm ở modules/chrome/ (xem tài-liệu/KIEN-TRUC.md).
const { app, BrowserWindow, ipcMain, shell, dialog, Menu } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

const configStore = require('./src/configStore');
const { ensureElevated } = require('./core/nang-quyen');
const { docVaiTro } = require('./core/vai-tro');
const { taoNhatKy } = require('./core/nhat-ky');
const { taoKho } = require('./core/kho-trang-thai');
const { taoBoNapMoDun } = require('./core/nap-mo-dun');
const { dangKyKenhLoi } = require('./core/kenh-loi');

let mainWindow;

// Menu tối giản: chỉ giữ nhóm "Chỉnh sửa" để phím Sao chép/Dán vẫn hoạt động,
// đồng thời BỎ các phím tắt mặc định (Ctrl+R nạp lại, Ctrl+Q thoát) để nhường cho phím tắt trong app.
function setupAppMenu() {
  const menu = Menu.buildFromTemplate([
    {
      label: 'Chỉnh sửa',
      submenu: [
        { role: 'undo', label: 'Hoàn tác' },
        { role: 'redo', label: 'Làm lại' },
        { type: 'separator' },
        { role: 'cut', label: 'Cắt' },
        { role: 'copy', label: 'Sao chép' },
        { role: 'paste', label: 'Dán' },
        { role: 'selectAll', label: 'Chọn tất cả' },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 640,
    title: 'UP Core PM',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    autoHideMenuBar: true,   // Ẩn thanh menu (vẫn giữ phím Sao chép/Dán)
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    },
    backgroundColor: '#f8fafc',
    show: false
  });
  // Cửa sổ chỉ hiện trang của app: chặn chuyển trang (kéo thả file .html…) và mở cửa sổ mới — trang lạ không được dùng window.app
  mainWindow.webContents.on('will-navigate', e => e.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    mainWindow.maximize();   // Mở toàn màn hình theo mặc định
    mainWindow.show();
  });
}

// ── Khởi tạo lõi: vai trò máy, nhật ký, kho trạng thái, kênh lõi, nạp mô-đun ──
// Chạy sau ensureElevated (như main.js cũ khởi tạo dịch vụ khóa sau bước này) và trước khi tạo cửa sổ,
// để mọi kênh IPC có sẵn khi giao diện chạy.
async function khoiTaoLoi() {
  const thuMucDuLieu = app.getPath('userData');
  const vaiTro = docVaiTro(thuMucDuLieu);
  const nhatKy = taoNhatKy({ thuMuc: thuMucDuLieu });
  const kho = taoKho({ thuMuc: thuMucDuLieu, nhatKy: nhatKy.cho('kho') });
  const boNap = taoBoNapMoDun({
    ipcMain,
    thuMucMoDun: path.join(__dirname, 'modules'),
    vaiTro, nhatKy, kho, app,
    layCuaSoChinh: () => mainWindow,
    thuMucDuLieu,
    chayO: 'giao-dien',
  });
  dangKyKenhLoi({
    handle: boNap.handleLoi, app, shell, configStore, autoUpdater,
    layTrangThaiCapNhat: () => _updateState,
    trangThaiMoDun: () => boNap.trangThaiMoDun(),
    kho,
  });
  nhatKy.ghi('info', 'loi', `Khởi động UP Core PM ${app.getVersion()}, vai trò máy: ${vaiTro}`);
  await boNap.nap();
}

app.whenReady().then(async () => {
  configStore.init(app.getPath('userData'));

  if (!(await ensureElevated({ app, configStore }))) return;   // đã relaunch bản Administrator → thoát bản thường

  // mô-đun Chrome: dịch vụ khóa + kênh IPC + máy chủ nội bộ extHost (chạy nền)
  try { await khoiTaoLoi(); } catch (e) { console.error('[loi] lỗi khởi tạo lõi', e); }
  setupAppMenu();
  createWindow();
  setupAutoUpdate();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ── Tự động cập nhật (electron-updater + GitHub Releases, repo Public) ──
// App tự kiểm tra bản mới trên GitHub, tải nền, rồi hỏi người dùng khởi động lại để cập nhật.
let _updateState = { status: 'idle', version: null, error: null };
function setupAutoUpdate() {
  if (!app.isPackaged) return;   // dev: bỏ qua
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-available', info => { _updateState = { status: 'downloading', version: info?.version || null, error: null }; });
  autoUpdater.on('update-not-available', () => { _updateState = { status: 'none', version: null, error: null }; });
  autoUpdater.on('error', err => { _updateState = { status: 'error', version: null, error: (err && err.message) || String(err) }; });
  autoUpdater.on('update-downloaded', async info => {
    _updateState = { status: 'downloaded', version: info?.version || null, error: null };
    try {
      const { response } = await dialog.showMessageBox(mainWindow, {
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
