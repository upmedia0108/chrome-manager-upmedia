# UP Core PM (tên cũ: Chrome Manager by UP Media)

App desktop Windows (Electron) quản lý hàng chục–trăm Chrome profile trên 1 máy: tạo shortcut, phân nhóm, kiểm tra đăng nhập mạng xã hội, quản lý tiện ích, xuất/nhập cấu hình và nhiều hơn nữa.

> Phiên bản hiện tại: **v2.2.0** — xem `CHANGELOG.md` để biết lịch sử đầy đủ.
> Repo: `github.com/UP-Media-Agency/up-core-pm` (kho cũ `upmedia0108/chrome-manager-upmedia` đã chuyển sang đây, 12/12/2026).

## Tính năng chính

- **Quét & hiển thị profile:** đọc `Chrome\User Data`, hiện dạng thẻ hoặc **dạng hàng tinh gọn** (tên · phân loại · social · mail · số tiện ích · lượt mở). Bấm vùng trắng của thẻ để mở Chrome.
- **Shortcut Desktop:** tạo/xóa `.lnk` theo từng profile hoặc tất cả.
- **Nhóm & danh mục con:** đa nhóm, sub-group, đổi tên nhóm & danh mục con, lọc theo nhóm / chưa có nhóm / chưa đặt tên. **Typeahead:** gõ tên để tìm nhanh hoặc tạo mới nhóm/danh mục con ngay (tự đồng bộ).
- **Kiểm tra đăng nhập mạng xã hội:** đọc cookie SQLite (Facebook, Instagram, TikTok, X, Threads, LinkedIn, Chợ Tốt). Nút **Load Social Cache** tải thủ công + tự làm mới sau 7 ngày.
- **Quản lý tiện ích:** liệt kê tiện ích của profile; **xóa 1 tiện ích khỏi tất cả Chrome** (kể cả hàng chờ); **nhân bản/ép cài 1 tiện ích ra tất cả Chrome** qua policy; bỏ chặn tiện ích.
- **Nhập tiện ích ngoài store:** đóng gói thư mục thành CRX + ép cài (self-host localhost).
- **Cookie Facebook:** extension độc lập (`assets/fb-cookie-extension/`) — lấy/nhập cookie kể cả httpOnly (`xs`). Đã lên Chrome Web Store (Unlisted, ID `bkdigiggjmpomfoeafbbgpipjennbhen`), ép cài qua Web Store ID.
- **Tiện ích UP Media trên Store:** icon trên header mở danh sách extension/tài liệu chính thức của UP Media (mở bằng trình duyệt).
- **Tối ưu dung lượng:** tính & xóa cache an toàn (không đụng cookie/mật khẩu).
- **Xuất/Nhập Excel:** xuất cấu hình ra `.xlsx`, sửa rồi nhập để **tự tạo Chrome mới** theo từng dòng (có file mẫu).
- **Khóa Chrome bằng mã + cảnh báo khi mở (v1.11):** khóa theo nhóm hoặc từng Chrome, CEO cấp mã 6 số (gửi tay qua Fiine), mã CEO mở được tất cả; mở khóa tới khi tắt Chrome đó; cảnh báo pop-up mỗi lần mở do nhân sự tự đặt (có mã); phát hiện file khóa bị sửa → khóa toàn bộ. Nút khiên trên thẻ Chrome và cạnh tên nhóm; bật trong Cài đặt.
- **Chống mở trùng Chrome:** khi quét lại / mở hàng loạt / mở mặc định, bỏ qua profile đang mở sẵn.
- **Phím tắt:** Ctrl+F/N/O/G/T/L/Q/R/D, Ctrl+~, Esc — icon trên header (rê chuột xem nhanh).
- **Cài đặt:** **tự chạy quyền Administrator** (khắc phục lỗi Unikey), mở toàn màn hình, khởi động cùng Windows, chọn profile mở mặc định, sắp xếp theo lượt mở.
- **Lịch sử phiên bản** ngay trong app (bấm số version ở header).

## Hệ thống màu (brand UP Media)

`--upm-green #0E5A2A` · `--upm-yellow #FFE66D` · `--upm-cream #F5F0E8`. Nút bo tròn (pill), thanh caro dưới header, font `Unbounded` (tiêu đề) + `Be Vietnam Pro` (body).

---

## Dành cho Developer

### Bắt đầu nâng cấp — đọc gì trước (repo tự đủ, không cần nguồn ngoài)
1. **`CLAUDE.md` — Mục 0 (TRẠNG THÁI CHUẨN)** trước tiên: điều gì còn hiệu lực / đã gỡ, và các "nguồn chân lý".
2. **`preload.js`** = danh sách IPC API đầy đủ (`window.app.*` ↔ `ipcMain.handle` trong `main.js`).
3. **`HANDOFF_V2.md`** (bàn giao + định hướng), **`CHANGELOG.md`** (lịch sử theo bản), **`HISTORY.md`** (nội dung/tính năng đã gỡ), **`DEPLOY_STATUS.md`** (bản đã cài & nghiệm thu thật).
4. **Quy trình phát hành:** `.claude/skills/ship-upmedia/SKILL.md`. Lập kế hoạch: `.claude/skills/plan-product/SKILL.md`.

### Kiểm thử
- **Test đơn vị cho hàm logic thuần:** `npm test` (dùng `node:test`, không cần thư viện ngoài) — phủ `sanitizeFileName`, `formatBytes`, migration `configStore`. Thêm/sửa hàm logic thuần thì thêm test trong `test/`. **CI chạy `npm test` trước khi build.**
- Sau khi sửa, luôn `node --check` các file JS đã đổi.
- Phần phụ thuộc Windows (Admin/UAC, cookie SQLite, registry policy, chống mở trùng qua `wmic`) **chỉ verify được trên Windows + Chrome thật** — build qua CI rồi nhờ owner chạy thử, cập nhật `DEPLOY_STATUS.md`.

### Cài đặt & chạy
```bash
npm ci              # cài đúng theo package-lock.json (build tái lập được)
npm start           # chạy dev
npm test            # chạy test đơn vị
npm run build:win   # build .exe (NSIS + Portable) → dist/
```

### CI/CD
Push lên nhánh `main` → GitHub Actions (windows-latest) tự bump version, build `.exe`, tạo Release, gửi Telegram. Secrets cần: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`.

### Cấu trúc thư mục
```
chrome-shortcut-manager/
├─ main.js              # Electron main + tất cả IPC handlers
├─ preload.js           # contextBridge → window.app.*
├─ renderer/            # index.html · styles.css · renderer.js (UI vanilla JS)
├─ src/
│  ├─ chromeProfiles.js # Quét profile
│  ├─ shortcuts.js      # Tạo/xóa .lnk, mở Chrome, findChrome
│  ├─ configStore.js    # config.json (profiles, groups, extPolicy, externalExts, settings)
│  ├─ extensions.js     # Liệt kê/xóa tiện ích, applyExtensionPolicy (force/block)
│  ├─ extHost.js        # Localhost host CRX + /cookies + đóng gói CRX
│  ├─ storage.js        # Cache size / clear
│  ├─ history.js        # Lịch sử duyệt (SQLite)
│  ├─ accounts.js       # Gmail accounts (Preferences)
│  ├─ socialAccounts.js # Kiểm tra đăng nhập social (SQLite cookies)
│  ├─ cookieDecrypt.js  # Giải mã cookie AES/DPAPI
│  └─ utils.js
└─ assets/
   ├─ icon.ico
   ├─ cookie-exporter/      # Extension nội bộ (force-install localhost — thử nghiệm)
   └─ fb-cookie-extension/  # Extension độc lập lấy/nhập cookie FB (khuyến nghị)
```

### Config
`%APPDATA%\Chrome Manager by UP Media\config.json` — chứa `profiles`, `groups`, `groupSubs`, `socialSites`, `extPolicy` (forcelist/blocklist/updateUrls), `externalExts`, `settings`.

### Lưu ý kỹ thuật
- Windows only. Chrome tìm ở `Program Files` / `Program Files (x86)`.
- Chrome 130+ tắt CDP; Chrome 137+ chặn `--load-extension` — không dùng.
- Cookie v20 (App-Bound, Chrome 127+) không giải mã offline được; sự tồn tại = đã đăng nhập.
- Extension `extensions.settings` nằm trong **Secure Preferences** (không phải Preferences).
- Force-install tiện ích: ghi `ExtensionInstallForcelist`/`Blocklist` vào registry HKLM+HKCU + policy JSON.
