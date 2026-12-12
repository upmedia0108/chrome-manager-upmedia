# Kiến trúc UP Core PM (ucp) — lõi và mô-đun

Từ v2.1.0 (phiếu ucp-2a), app Electron trong `chrome-shortcut-manager/` chia thành **lõi** và **mô-đun**. Người dùng không thấy khác; mục đích là để thêm mô-đun mới (và sau này dịch vụ nền) mà không đụng phần đang chạy.

## 1. Sơ đồ

```
chrome-shortcut-manager/
├── main.js               Tiến trình chính: vòng đời app, cửa sổ, menu, tự nâng quyền, tự cập nhật, khởi tạo lõi
├── preload.js            Hợp đồng IPC renderer ↔ main (window.app.*) — nguồn chân lý danh sách kênh
├── core/                 LÕI
│   ├── vai-tro.js        Vai trò máy (may-chu | may-con) từ <userData>/vai-tro.json
│   ├── nhat-ky.js        Nhật ký <userData>/nhat-ky/ucp.log (xoay vòng 1 MB → ucp.1.log)
│   ├── kho-trang-thai.js Kho trạng thái dùng chung (API bất đồng bộ)
│   ├── nap-mo-dun.js     Quét modules/*/module.json, nạp, cô lập mô-đun lỗi
│   ├── kenh-loi.js       Kênh IPC của lõi (12 kênh)
│   ├── nang-quyen.js     Tự chạy dưới quyền Administrator (ensureElevated)
│   ├── cap-nhat.js       Tự cập nhật (electron-updater) + gán verifyUpdateCodeSignature kiểm chữ ký bản cài (từ v2.4.0)
│   └── chu-ky-cap-nhat.js Chữ ký Ed25519 bản cài: thông điệp, mã khóa, ký, kiểm, sha512 tệp; khóa công khai nhúng (chỉ crypto, fs)
├── modules/              MÔ-ĐUN
│   └── chrome/           Quản lý Chrome (76 kênh): toàn bộ chức năng có từ bản 2.0
│       ├── module.json, index.js (activate)
│       ├── chung.js      Dùng chung trong mô-đun: dịch vụ khóa, kiểm khóa, User Data, Chrome đang mở, extHost
│       ├── ho-so.js · tien-ich.js · goi-thu.js · excel.js · cookie.js · mang-xa-hoi.js · khoa.js
│   └── han-muc/          Hạn mức hsa (3 kênh, chỉ máy chủ, từ v2.2.0): gọi bang_han_muc.py có sẵn, không chép logic
│       ├── module.json, index.js (activate)
│       └── hsa.js        Hàm thuần (chọn Python, dựng lệnh, tách dòng, cách mở bảng) + dịch vụ chạy tiến trình
│   └── thong-so-may/     Thông số máy (3 kênh, mọi máy, từ v2.3.0): đọc cấu hình bằng PowerShell, chấm Tốt / Trung bình / Yếu
│       ├── module.json, index.js (activate; clipboard, Desktop chỉ nạp Electron khi kênh được gọi)
│       └── thongSo.js    Script PowerShell + hàm thuần (chuẩn hóa, chấm, báo cáo) + dịch vụ chạy tiến trình
├── scripts/              Chạy ngoài app: ky-ban-phat-hanh.js (CI ký latest.yml), tao-khoa-ky.js (tạo cặp khóa, chạy tay)
├── src/                  Thư viện logic (giữ nguyên chỗ, tên; 4 tệp chép sang mcp-server/server/shared/)
└── renderer/             Giao diện (không đổi vì việc tách lõi)
```

Luồng khởi động (`main.js`):

```
app sẵn sàng
  → configStore.init(userData)
  → ensureElevated (core/nang-quyen.js) — có thể mở lại bản Administrator rồi thoát
  → khởi tạo lõi: vai trò máy → nhật ký → kho trạng thái → bộ nạp mô-đun
      → đăng ký kênh lõi (core/kenh-loi.js)
      → nạp mô-đun: modules/chrome activate(ctx)
            → dịch vụ khóa (initLockService) → đăng ký 76 kênh → extHost khởi động nền
         modules/han-muc activate(ctx) (chỉ vai trò may-chu) → đăng ký 3 kênh (không chạy tiến trình nào)
         modules/thong-so-may activate(ctx) (cả hai vai trò) → đăng ký 3 kênh (không chạy tiến trình nào)
  → menu → cửa sổ chính → tự cập nhật (core/cap-nhat.js: chỉ khi app đã đóng gói; kiểm chữ ký bản cài,
    ghi nhật ký [cap-nhat] và kho trạng thái không gian cap-nhat, khóa lan-kiem-cuoi)
```

Mọi kênh IPC có sẵn trước khi cửa sổ tải giao diện.

## 2. Vai trò máy

- Tệp `<userData>/vai-tro.json`: `{ "vaiTro": "may-chu" }` hoặc `{ "vaiTro": "may-con" }`.
- Thiếu tệp, tệp hỏng, giá trị lạ: **may-con** (an toàn: máy con không có phần ra lệnh sang máy khác).
- Mô-đun khai báo vai trò được chạy trong `module.json` (`vaiTro`). Bộ nạp chỉ nạp mô-đun có vai trò máy hiện tại.
- Ví dụ: `chrome` và `thong-so-may` (v2.3.0) chạy ở cả hai vai trò; `han-muc` (v2.2.0) chỉ `may-chu`. Ở máy con, 3 kênh `han-muc-*` không được đăng ký và giao diện ẩn nút "Hạn mức hsa" (đọc `getModuleStatus()`).

## 3. Kho trạng thái (`core/kho-trang-thai.js`)

Lớp **duy nhất** đọc, ghi trạng thái của app và các mô-đun (kết quả quét, bộ đếm, bộ nhớ tạm). Cấu hình (`config.json`) và khóa (`locks.json`) **không** đi qua lớp này: đó là cấu hình và khóa, giữ nguyên tên, chỗ, định dạng vì công cụ ngoài app đọc chúng.

### API (mọi hàm trả Promise, trừ `theoDoi`)

| Hàm | Ý nghĩa |
|---|---|
| `doc(khongGian, khoa, macDinh)` | Giá trị đã lưu, hoặc `macDinh` |
| `ghi(khongGian, khoa, giaTri)` | Lưu (giá trị chuyển được sang JSON) |
| `xoa(khongGian, khoa)` | Bỏ khóa |
| `danhSach(khongGian)` | Mảng tên khóa |
| `theoDoi(khongGian, khoa, cb)` | Gọi `cb(giaTriMoi)` mỗi lần khóa đổi; trả hàm hủy |

`khongGian` chỉ nhận chữ thường, số, gạch ngang (chặn đường dẫn lạ).

### Bản cài đặt trên máy (hiện tại)

- Mỗi không gian một tệp `<userData>/trang-thai/<khongGian>.json`.
- Ghi kiểu tệp tạm rồi đổi tên; mọi thao tác trên một không gian xếp hàng tuần tự (ghi dồn không mất dữ liệu).
- Tệp hỏng: chép sang `<khongGian>.hong-<thời điểm>.json`, coi như rỗng, ghi nhật ký.

### Giao diện dùng kho

- Kênh `kho-doc`, `kho-ghi` (preload: `window.app.stateGet`, `window.app.stateSet`) chỉ cho không gian `chrome-giao-dien`; không gian khác bị từ chối.
- Không gian `chrome-giao-dien` có các khóa: `social-cache` (Social Cache), `cache-sizes` (dung lượng bộ nhớ đệm), `open-counts` (số lần mở), `da-chuyen-tu-localstorage` (dấu đã chép dữ liệu cũ).
- Lần đầu chạy v2.1.0: dữ liệu localStorage cũ (`upm_social_cache_v1`, `upm_cache_sizes`, `upm_open_counts`) được chép sang kho; localStorage để nguyên phòng khi quay về bản cũ. Kho lỗi thì giao diện dùng localStorage như cũ. Tùy chọn giao diện (`upm_view_mode`, `upm_perf_mode`…) vẫn ở localStorage.

### Đường sang Cloudflare D1 (sau này)

Viết một bản cài đặt khác **cùng API** (ví dụ `taoKhoD1({ ... })`): mỗi hàm gọi HTTPS tới một Worker làm cổng, Worker đọc ghi D1; Cloudflare Access bảo vệ Worker (chỉ máy, người được phép). Vì mọi hàm đã trả Promise, nơi gọi (lõi, mô-đun, giao diện) không phải đổi; chỉ đổi chỗ tạo kho trong `main.js`.

## 4. Nạp mô-đun (`core/nap-mo-dun.js`)

- Quét `modules/*/module.json`. Chỉ nạp mô-đun có `chayO` đúng tiến trình (tiến trình giao diện nạp `giao-dien`), `batMacDinh: true`, và vai trò máy nằm trong `vaiTro`.
- Gọi `require(<thư mục>/index.js).activate(ctx)` trong try/catch.
- **Mô-đun lỗi tự tắt riêng**: lỗi khi đọc `module.json`, khi `activate`, hoặc đăng ký trùng kênh → mô-đun chuyển `loi`, các kênh nó đã đăng ký được gỡ và thay bằng kênh ném lỗi "Mô-đun <tên hiển thị> đang tắt do lỗi khi khởi động" (giao diện nhận lỗi rõ thay vì treo), ghi nhật ký; mô-đun khác vẫn chạy.
- Hai mô-đun trùng kênh: mô-đun sau lỗi, kênh giữ của mô-đun trước. Mô-đun không được đăng ký trùng kênh lõi.
- `trangThaiMoDun()` (kênh `core-trang-thai-mo-dun`, preload `getModuleStatus()`): `[{ ten, tenHienThi, phienBan, trangThai: 'chay' | 'loi' | 'tat', loi }]`.

### `ctx` truyền cho `activate`

| Trường | Ý nghĩa |
|---|---|
| `ipc.handle(kenh, fn)` | Đăng ký kênh IPC; lỗi trong `fn` được ghi nhật ký kèm tên mô-đun và kênh rồi ném lại nguyên lỗi |
| `nhatKy` | Nhật ký đã gắn tên mô-đun (`info`, `warn`, `error`) |
| `kho` | Kho trạng thái |
| `vaiTro` | Vai trò máy |
| `app` | Đối tượng `app` của Electron |
| `layCuaSoChinh()` | Cửa sổ chính (có thể chưa có lúc `activate`) |
| `thuMucDuLieu` | Thư mục dữ liệu của app (`app.getPath('userData')`) |
| `thuMucMoDun` | Thư mục của chính mô-đun |

## 5. Thêm một mô-đun mới

1. Tạo thư mục `chrome-shortcut-manager/modules/<ten>/` (`ten`: chữ thường, số, gạch ngang).
2. Viết `module.json`:
   ```json
   { "ten": "vi-du", "tenHienThi": "Ví dụ", "phienBan": "1.0.0",
     "chayO": "giao-dien", "vaiTro": ["may-chu", "may-con"], "batMacDinh": true }
   ```
3. Viết `index.js`:
   ```js
   async function activate(ctx) {
     ctx.ipc.handle('vi-du-lay', async () => ctx.kho.doc('vi-du', 'dem', 0));
     ctx.nhatKy.info('Đã khởi động');
   }
   module.exports = { activate };
   ```
   Đường dẫn tài nguyên dựng từ gốc app `path.join(__dirname, '..', '..')`, không từ `__dirname` của mô-đun. Lấy cửa sổ chính qua `ctx.layCuaSoChinh()` lúc dùng, không giữ từ lúc `activate`.
4. Kênh mới cho giao diện: thêm vào `preload.js` (không đổi kênh cũ). Bài `test/hop-dong-ipc.test.js` khẳng định mọi kênh preload gọi được đăng ký đúng một lần (bài nạp ở vai trò `may-chu` để có đủ mô-đun), nên cập nhật số kênh trong bài đó (v2.3.0: 94 = 12 lõi + 76 chrome + 3 han-muc + 3 thong-so-may). Mô-đun chỉ chạy ở một vai trò: giao diện kiểm `getModuleStatus()` trước khi hiện nút gọi kênh của nó.
5. Trạng thái của mô-đun: dùng `ctx.kho` với không gian riêng; giao diện muốn đọc ghi trực tiếp thì thêm không gian vào danh sách cho phép `KHONG_GIAN_RENDERER` trong `core/kenh-loi.js`.
6. Thêm test vào `chrome-shortcut-manager/test/`, chạy `npm test`. Thư mục `modules/**/*` đã có trong `build.files`.

## 6. Quy tắc

- Mô-đun lỗi tự tắt riêng; không làm hỏng lõi hay mô-đun khác.
- Không ghi mã khóa, PIN, cookie, mật khẩu vào nhật ký (lớp nhật ký che thêm các mẫu dễ lộ cho chắc).
- Mô-đun dùng lại thư viện trong `src/` bằng `require`; không chuyển, không đổi tên tệp `src/` (cổng MCP chép 4 tệp trong đó).
- Mô-đun chạy ở dịch vụ nền (`chayO: "dich-vu"`) sẽ có ở phiếu sau; hiện tiến trình giao diện bỏ qua các mô-đun này.
