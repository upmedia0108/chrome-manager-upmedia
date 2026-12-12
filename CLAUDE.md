@AGENTS.md

# Phần riêng của Claude
- Đầu phiên: làm Git trong bản `up-core-pm`. `git fetch`, so `git log origin/main` với các PR đã gộp; thấy commit không qua PR thì báo Sếp ngay kèm mã commit. Đọc phiếu đang mở (`gh issue list -R UP-Media-Agency/up-core-pm-phieu`), `git log` 10 dòng, PR đang mở; phiếu nào dừng dở (hạn mức Codex, đang chờ Sếp) thì làm tiếp hoặc báo Sếp.
- Viết phiếu đủ để Codex không phải hỏi lại: file sẽ sửa, tiêu chí kiểm đo được, dữ liệu thử, có bước nghiệm thu trên máy thật hay không, PR có build hay không.
- Gọi Codex, vòng sửa, Codex hết hạn mức: theo luật chung mục 3 (chi tiết ở `~/.claude/skills/skl-chuyen-antigravity/references/dieu-phoi.md` khi máy có skill). Codex làm trong bản `up-core-pm-codex`.
- Dùng trợ lý con đúng việc: `tro-ly-sonnet` đọc diff dài, chạy kiểm, soát khóa; `tro-ly-haiku` tìm file, đếm, đọc log ngắn; Opus giữ phần chấm và quyết.
- Kiểm trong bản `up-core-pm-kiem`: `git diff origin/main...origin/phieu/...`, chạy lại lệnh kiểm (AGENTS.md mục 3), soát khóa trong diff (`token`, `secret`, `key`, `sk-`, chuỗi dài ngẫu nhiên) và thông tin nội bộ (kho Public). Thấy khóa: không commit, không gộp, không in giá trị, báo Sếp đổi khóa ngay.
- Codex đổi nội dung ngoài phiếu: bỏ phần đó (`git checkout -- <file>` trong bản `-codex`), ghi lỗi, gọi Codex làm lại (một vòng sửa).
- Gọi Gemini (`agy -p`) chỉ khi cần thông tin Google có; ghi nguồn khi dùng kết quả.
- Gộp: kéo `main` lần nữa; `main` đã đổi thì kéo `main` vào nhánh phiếu và chạy lại lệnh kiểm. PR có build thì hỏi Sếp trước (AGENTS.md mục 5). Gộp bằng `gh pr merge <số> --squash`; sau gộp kiểm Actions (`gh run list --limit 3`) và Release mới (`gh release view`), báo Sếp số version để nghiệm thu.

# CHROME MANAGER BY UP MEDIA — Tài liệu kỹ thuật toàn diện

> Tài liệu này dành cho các phiên Claude Code / dev mới để hiểu toàn bộ lịch sử, kiến trúc, vấn đề đã giải quyết và định hướng phát triển của phần mềm này.
> Cập nhật lần cuối: **v1.11.0** (khóa mở Chrome bằng mã + cảnh báo khi mở + phát hiện sửa file — **Mục 20**). Trước đó **v1.10.6** (sửa nhận diện Chrome đang mở theo từng profile + nhảy đúng cửa sổ — Mục 19). Trước đó **v1.10.0** (định vị Chrome đang mở + đồng bộ tên lên Chrome — Mục 17). Trước đó v1.9.4 (sửa bộ lọc "Chưa đặt tên" — Mục 16), v1.9.0 (repo riêng + ghim profile + box so sánh quét + Basic/Pro + chống mở trùng bền trên Win 11 24H2) — Mục 15.
> **Cổng MCP cho Claude Desktop** (Claude tìm & mở Chrome theo tên): thư mục `mcp-server/` — Mục 18 + `mcp-server/README.md`.
> **Repo hiện tại:** `github.com/UP-Media-Agency/up-core-pm` (tên app: **UP Core PM**, v2.0.0 — Mục 23; trước đó `upmedia0108/chrome-manager-upmedia`). Nhánh phát hành vẫn là `main`.
> **Bản mới nhất: v2.4.0** — ký bản cài cập nhật bằng Ed25519 (giai đoạn 1: kiểm và ghi nhật ký, chưa chặn cài; Release nháp rồi CI tự công khai sau khi ký) — **Mục 27**. Trước đó v2.3.0: mô-đun Thông số máy (`modules/thong-so-may/`, mọi máy) — **Mục 26**. Trước đó v2.2.0: mô-đun Hạn mức hsa (`modules/han-muc/`, chỉ máy chủ) — **Mục 25**. Trước đó v2.1.0: app tách thành lõi (`core/`) + mô-đun (`modules/chrome/`), `main.js` chỉ còn khởi tạo — **Mục 24** + `tài-liệu/KIEN-TRUC.md`.

---

## 0. TRẠNG THÁI CHUẨN — ĐỌC TRƯỚC (tính đến v1.8.54)

> Tài liệu này viết bồi đắp theo thời gian nên các mục cũ (1–12) mô tả bản gốc, các mục 13–14 mô tả cập nhật sau. Khi có mâu thuẫn, **Mục 0 + 13 + 14 là bản mới nhất và ĐÚNG**.

**Nguồn chân lý (đọc code, đừng chỉ tin doc):**
- **Bố cục từ v2.1.0 → `tài-liệu/KIEN-TRUC.md`**: `main.js` (vòng đời, cửa sổ, menu, nâng quyền, cập nhật, khởi tạo lõi) · `core/` (vai trò máy, nhật ký, kho trạng thái, nạp mô-đun, kênh lõi) · `modules/chrome/` (mọi kênh quản lý Chrome; trước đây nằm trong `main.js`) · `src/` (thư viện, giữ nguyên). Các mục cũ nhắc "handler trong `main.js`" nay là các tệp trong `modules/chrome/`.
- **Danh sách IPC API đầy đủ & mới nhất → đọc `preload.js`** (đây là hợp đồng renderer↔main; Mục 11 chỉ còn là tổng quan nhóm, KHÔNG liệt kê đủ).
- **Lịch sử tính năng theo bản → `renderer/renderer.js` mảng `CHANGELOG`** và file `CHANGELOG.md`.
- **Bàn giao/định hướng → `HANDOFF_V2.md`**. Quy trình phát hành → `.claude/skills/ship-upmedia/SKILL.md`.
- **Nội dung cũ / tính năng đã gỡ → `HISTORY.md`** (đã tách khỏi tài liệu này).
- **Bản đang cài & nghiệm thu thật → `DEPLOY_STATUS.md`** (repo/Release mới nhất ≠ đã nghiệm thu).
- **Cổng MCP (`mcp-server/`) → `mcp-server/README.md`** (cài đặt, cấu trúc, test, đóng gói `.mcpb`).
- **AI khác không phải Claude (Codex…) → đọc `AGENTS.md` ở repo root** (điểm vào cho agent khác; cùng trỏ về đúng bộ nguồn/quy trình này — giữ 2 file nhất quán khi cập nhật).

**Những điểm đã THAY ĐỔI so với mô tả ở các mục cũ (đừng làm theo mục cũ):**
- **"Dọn tiện ích McAfee/IDM" (Mục 3.7) ĐÃ GỠ**, thay bằng Quản lý tiện ích tổng quát (xóa/nhân bản/bỏ chặn — Mục 13). `EXEMPT_NAMES` (Mục 8.1) **KHÔNG còn hiệu lực bắt buộc**.
- **Cài cookie extension qua Web Store: ĐÃ XONG** (Unlisted, ID `bkdigiggjmpomfoeafbbgpipjennbhen`). Không còn là "định hướng".
- **Chạy Admin, phím tắt, typeahead danh mục, chống mở trùng Chrome, icon header, menu "Chức năng"** → Mục 14.
- **Gói tiện ích thử nghiệm (v1.11.16): nhập gói nhà phát triển, cài/tải lại/gỡ và bấm đúng biểu tượng cho nhóm Chrome đang lọc bằng UI Automation** → Mục 22.
- **Social Cache nay được LƯU qua các lần khởi động lại** (localStorage `upm_social_cache_v1`), không còn "chỉ trong bộ nhớ" như Mục 13.6 và Mục 6 mô tả → Mục 21.

**Điều KHÔNG đổi (constraint vẫn còn hiệu lực):** brand UP Media (Mục 5) · không xóa cookie/mật khẩu khi clear cache (8.2) · Chrome path cứng (8.3) · Windows-only · Chrome 130+ tắt CDP, 137+ chặn `--load-extension`.

**Kiểm thử:**
- **Có test đơn vị cho hàm logic thuần** (`test/*.test.js`, chạy `npm test` — dùng `node:test`, không cần thư viện ngoài): hiện phủ `sanitizeFileName`, `formatBytes`, migration của `configStore`. **Khi thêm/sửa hàm logic thuần, thêm test tương ứng.** CI chạy `npm test` trước khi build.
- **Phần phụ thuộc Windows** (Admin/UAC, cookie SQLite, registry policy, chống mở trùng qua `wmic`, mở Chrome) **chỉ verify được trên Windows + Chrome thật** — sau khi sửa hãy `node --check` các file JS đã đổi, rồi nhờ owner chạy bản build và cập nhật `DEPLOY_STATUS.md`.
- **Dependency:** đã có `package-lock.json`; CI dùng `npm ci` (build tái lập được). Đổi dependency thì commit kèm lockfile mới.

**⚠️ KẾT THÚC PHIÊN — BẮT BUỘC cập nhật tài liệu (cơ chế thủ công theo phiên, không tự động):** sau MỖI phiên có thay đổi, phải đồng bộ tài liệu để phiên sau đủ ngữ cảnh — changelog in-app (`renderer/renderer.js`) + `CHANGELOG.md`; `CLAUDE.md` Mục 0/13-14 (gỡ tính năng → đưa sang `HISTORY.md`); `README.md` (version); `HANDOFF_V2.md` / `DEPLOY_STATUS.md` khi cần. **Checklist đầy đủ: `.claude/skills/ship-upmedia/SKILL.md` Mục 4.** Chưa cập nhật đủ = phiên chưa xong.

---

## 1. TỔNG QUAN SẢN PHẨM

**UP Core PM** (tên cũ Chrome Manager by UP Media) là một ứng dụng desktop Windows (Electron v28) dành cho đội ngũ UP Media Agency — công ty chuyên dịch vụ truyền thông thương hiệu.

**Mục đích cốt lõi:** Quản lý hàng chục đến hàng trăm Chrome profile trên cùng một máy Windows. Mỗi profile là một "tài khoản" riêng biệt — thường dùng cho seeding, quảng cáo (Ads/BM), hoặc khách hàng.

**Repository:** `github.com/UP-Media-Agency/up-core-pm`
**Thư mục app:** `chrome-shortcut-manager/`
**CI/CD:** GitHub Actions → Windows build → GitHub Release → Telegram notification

---

## 2. KIẾN TRÚC TỔNG THỂ

```
chrome-shortcut-manager/
├── main.js                    # Electron main process — tất cả IPC handlers
├── preload.js                 # contextBridge — expose API an toàn cho renderer
├── renderer/
│   ├── index.html             # Shell HTML + modal definitions
│   ├── renderer.js            # Toàn bộ UI logic (~1500 dòng)
│   └── styles.css             # Styling — UP Media brand system
├── src/
│   ├── chromeProfiles.js      # Scan Chrome profiles từ User Data
│   ├── configStore.js         # Lưu/đọc config.json (Electron userData)
│   ├── shortcuts.js           # Tạo/xóa .lnk shortcut + mở profile
│   ├── extensions.js          # Dọn McAfee/IDM khỏi profiles
│   ├── storage.js             # Tính/xóa cache Chrome
│   ├── history.js             # Đọc lịch sử duyệt web (SQLite)
│   ├── accounts.js            # Đọc Gmail accounts từ Preferences
│   ├── socialAccounts.js      # Kiểm tra đăng nhập mạng xã hội (SQLite cookies)
│   ├── cookieDecrypt.js       # Giải mã cookie AES-256-GCM (Chrome 80+)
│   ├── chromeCdp.js           # CDP client (WebSocket) — hiện không dùng được
│   └── utils.js               # sanitizeFileName
└── assets/
    └── icon.ico
```

### Luồng dữ liệu

```
[renderer.js] → window.app.xxx() → [preload.js contextBridge]
    → ipcRenderer.invoke('event') → [main.js ipcMain.handle]
    → [src/*.js modules] → filesystem / SQLite / PowerShell
```

**Bảo mật Electron:** `contextIsolation: true`, `nodeIntegration: false` — renderer không truy cập Node.js trực tiếp.

---

## 3. TÍNH NĂNG CHÍNH

### 3.1 Quét và hiển thị profile
- Tự động tìm `Chrome\User Data` qua nhiều đường dẫn (LOCALAPPDATA, ổ D/E/F, custom path)
- Đọc `Preferences` JSON để lấy tên, avatar, email Google
- Hiển thị grid card — mỗi card là một profile
- Config metadata (tên, nhóm, ghi chú) lưu trong `config.json` tại Electron userData path

### 3.2 Shortcut Desktop
- Tạo file `.lnk` trên Desktop trỏ đến `chrome.exe --profile-directory="Profile N"`
- Tên file được sanitize (loại bỏ ký tự đặc biệt Windows)
- Kiểm tra duplicate tên trước khi tạo

### 3.3 Nhóm & phân loại
- Nhóm mặc định: Seeding, Ads, BM, Khách hàng, Cá nhân, Khác
- Hỗ trợ sub-group (danh mục con trong nhóm)
- Sidebar lọc theo nhóm, sub-group, trạng thái đăng nhập social
- Đổi tên nhóm tự động cập nhật toàn bộ profiles

### 3.4 Mở Chrome
```js
// shortcuts.js — openProfile()
spawn(chromePath, [
  `--profile-directory=${profileDirectory}`,
  '--remote-debugging-port=9223',   // cố gắng bật debug (không dùng được trên Chrome 130+)
  '--remote-allow-origins=*',
  '--no-first-run',
  '--no-default-browser-check',
  `--user-data-dir=${userDataPath}` // nếu không phải đường dẫn mặc định
], { detached: true, stdio: 'ignore' })
```
**Lưu ý:** `--remote-debugging-port` được giữ lại trong code nhưng KHÔNG có tác dụng trên Chrome 130+ consumer build (xem mục 7.2).

### 3.5 Kiểm tra đăng nhập mạng xã hội
Đây là tính năng phức tạp nhất — xem mục 6 và 7.

### 3.6 Tối ưu dung lượng (Cache)
- Tính tổng size: Cache, Code Cache, GPUCache, Service Worker, DawnCache, ShaderCache, WebStorage, blob_storage
- Xóa an toàn: chỉ nội dung thư mục, không xóa thư mục gốc
- Không xóa cookies, mật khẩu, bookmark, đăng nhập

### 3.7 Dọn tiện ích (Extensions) — ĐÃ GỠ BỎ
> Tính năng cũ "Dọn McAfee/IDM" (+ ngoại lệ `EXEMPT_NAMES`) đã được thay bằng **Quản lý tiện ích tổng quát** (Mục 13). Chi tiết bản cũ: xem `HISTORY.md`.

### 3.8 Lịch sử duyệt web
- Đọc `History` SQLite (copy tạm rồi đọc để tránh lock)
- 25 URL gần nhất, convert Chrome epoch (microseconds từ 1601-01-01)

### 3.9 Gmail accounts
- Đọc `account_info` từ `Preferences` JSON — không cần SQLite

### 3.10 CI/CD Pipeline
Push lên `main` → GitHub Actions (`windows-latest`) →
1. Bump patch version trong `package.json` + commit `[skip ci]`
2. `npm install` + `npx electron-builder --win`
3. Tạo GitHub Release với 2 file: Setup (NSIS installer) + Portable
4. Thông báo Telegram (bot token + chat ID trong GitHub Secrets)

---

## 4. LƯU TRỮ DỮ LIỆU

### config.json
Đường dẫn THỰC TẾ trên máy (đã kiểm 18/11/2026): `%APPDATA%\chrome-manager-upmedia\config.json` (Electron userData lấy theo `name` trong package.json; thư mục cũ `%APPDATA%\chrome-shortcut-manager` là của bản rất cũ)

```json
{
  "settings": {
    "chromeUserDataPath": "C:\\...\\User Data",
    "lastScanAt": "2026-06-21T..."
  },
  "groups": ["Seeding", "Ads", "BM", "Khách hàng", "Cá nhân", "Khác"],
  "groupSubs": {
    "Seeding": ["Facebook", "TikTok"],
    "Ads": ["Meta", "Google"]
  },
  "profiles": {
    "Profile 1": {
      "shortcutName": "T93 - FB Seeding 01",
      "groups": ["Seeding"],
      "subGroups": { "Seeding": ["Facebook"] },
      "notes": "Tài khoản chính seeding FB"
    }
  },
  "socialSites": [ /* custom override của DEFAULT_SOCIAL_SITES */ ]
}
```

### Chrome data đọc trực tiếp (read-only)
- `Profile N/Preferences` — tên, email, avatar index
- `Profile N/Network/Cookies` — SQLite, đọc cookie đăng nhập social
- `Profile N/History` — SQLite, lịch sử duyệt web
- `User Data/Local State` — AES master key (DPAPI-encrypted)
- `Profile N/Google Profile Picture.png` — ảnh avatar

---

## 5. HỆ THỐNG MÀU SẮC VÀ BRAND (UP Media)

**Quan trọng:** App phải tuân thủ brand guidelines của UP Media.

| Token | Giá trị | Dùng cho |
|---|---|---|
| `--upm-green` | `#0E5A2A` | Primary action, header, card accent, sidebar active |
| `--upm-yellow` | `#FFE66D` | Accent, highlight, stat numbers |
| `--upm-cream` | `#F5F0E8` | Nền chính (có grain texture) |
| `--upm-grey` | `#C7C6B2` | Scrollbar, divider |

**Signature elements bắt buộc:**
- **Thanh caro** (checkerboard) ngay dưới header: CSS `repeating-conic-gradient(#0E5A2A 0% 25%, #FFFFFF 0% 50%)`, `background-size: 20px 20px`
- **Nền texture** `#F5F0E8` với SVG grain (`feTurbulence`)
- **Font Unbounded** (Google Fonts) cho tiêu đề, modal header, sidebar title
- **Font Be Vietnam Pro** cho body text
- **Pill buttons** (`border-radius: 999px`) — tuyệt đối không dùng bo vuông

**Logo rules:**
- Trong text: "UP Media" (có khoảng cách)
- Trong code/logo SVG: "upmedia" (viết thường liền)
- Không viết "UP MEDIA" / "UPmedia" / "Up media"

---

## 6. TÍNH NĂNG SOCIAL LOGIN DETECTION — CHI TIẾT KỸ THUẬT

### 6.1 Tổng quan

Phần mềm kiểm tra xem mỗi Chrome profile có đang đăng nhập vào các mạng xã hội không bằng cách đọc cookie database SQLite.

**File:** `src/socialAccounts.js` (~745 dòng) — file phức tạp nhất trong toàn bộ codebase.

### 6.2 Cấu hình sites (DEFAULT_SOCIAL_SITES)

```js
const DEFAULT_SOCIAL_SITES = [
  { id: 'facebook',  name: 'Facebook',   domains: ['facebook.com'],  cookieNames: ['c_user', 'xs'] },
  { id: 'instagram', name: 'Instagram',  domains: ['instagram.com'], cookieNames: ['sessionid', 'ds_user_id'] },
  { id: 'x',         name: 'X (Twitter)',domains: ['x.com','twitter.com'], cookieNames: ['auth_token','twid'] },
  { id: 'tiktok',    name: 'TikTok',     domains: ['tiktok.com'],    cookieNames: ['sessionid', 'sid_guard'] },
  { id: 'threads',   name: 'Threads',    domains: ['threads.net','instagram.com'], cookieNames: ['sessionid','ds_user_id'] },
  // ^^ Quan trọng: Threads dùng CÙNG cookie với Instagram (cùng Meta auth system)
  //    Cookie lưu dưới domain instagram.com, không phải threads.net
  { id: 'linkedin',  name: 'LinkedIn',   domains: ['linkedin.com'],  cookieNames: ['li_at', 'JSESSIONID'] },
  { id: 'chotot',    name: 'Chợ Tốt',   domains: ['chotot.com'],    cookieNames: ['access_token','acp_uid'] },
];
```

User có thể override trong Settings (lưu vào `config.json.socialSites`).

### 6.3 Đường dẫn cookie database

```
Profile N/Network/Cookies    ← Chrome 96+ (thư mục Network/)
Profile N/Cookies            ← Chrome cũ hơn (fallback)
```

### 6.4 Đọc SQLite với sql.js

Dùng **sql.js** (pure JS/WASM, không cần native bindings) để đọc file SQLite mà không cần cài thêm gì.

```js
const initSqlJs = require('sql.js');
const SQL = await initSqlJs({ locateFile: f => path.join(wasmDir, f) });
const buf = fs.readFileSync(cookieFile);  // đọc toàn bộ file vào RAM
const db = new SQL.Database(buf);
// Query bình thường với db.prepare(), stmt.step(), stmt.getAsObject()
```

**WASM path khác nhau giữa dev và packaged:**
```js
const wasmDir = app.isPackaged
  ? path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist')
  : path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist');
```
`package.json` cấu hình `asarUnpack: ["node_modules/sql.js/dist/**"]` để WASM không bị đóng gói trong asar.

### 6.5 Mã hóa cookie — 3 thế hệ

| Prefix | Chrome version | Cơ chế | Xử lý |
|---|---|---|---|
| (plain text) | < Chrome 80 | Không mã hóa | `row.value` đọc thẳng |
| `v10` / `v11` | Chrome 80–126 | AES-256-GCM, key DPAPI | `cookieDecrypt.decryptCookieValue()` |
| `v20` | Chrome 127+ | **App-Bound Encryption** | Không giải mã được — nhưng **sự tồn tại = đã đăng nhập** |

**App-Bound Encryption (v20) — điểm cốt lõi:**
Chrome 127 giới thiệu ABE — key mã hóa được bind vào Chrome binary, không thể trích xuất qua DPAPI thông thường nữa. Tuy nhiên, **chỉ cần cookie tồn tại và chưa hết hạn là đủ** để kết luận user đang đăng nhập.

```js
// isCookieValueValid() — src/socialAccounts.js
function isCookieValueValid(rawEncrypted, masterKey) {
  const buf = toBuffer(rawEncrypted);
  if (!buf || buf.length < 3) return false;
  const prefix = buf.slice(0, 3).toString('ascii');

  if (prefix === 'v20') return true;  // ← PHẢI check này TRƯỚC khi thử decrypt
  if (masterKey) {
    const decrypted = cookieDecrypt.decryptCookieValue(buf, masterKey);
    return decrypted !== null && decrypted.length > 0;
  }
  return prefix === 'v10' || prefix === 'v11';
}
```

### 6.6 Chrome file lock — vấn đề lớn nhất

**Triệu chứng:** Khi Chrome đang chạy, file `Network/Cookies` BỊ KHÓA.

**Chi tiết cơ chế lock của Chrome 149:**
- Chrome mở file với `FILE_SHARE_READ` (các process khác CÓ THỂ mở file)
- Nhưng Chrome đặt **byte-range lock** lên toàn bộ file
- Kết quả: `fs.openSync()` THÀNH CÔNG, nhưng `fs.readSync()` trả về 0 bytes

**Cách phát hiện lock:**
```js
let isLocked = false;
try {
  const statSz = fs.statSync(cookieFile).size;
  if (statSz > 0) {
    const fd = fs.openSync(cookieFile, 'r');
    try {
      const testBuf = Buffer.alloc(16);
      const n = fs.readSync(fd, testBuf, 0, 16, 0);
      if (n === 0) isLocked = true;  // file mở được nhưng đọc về 0 bytes = bị lock
    } finally { fs.closeSync(fd); }
  }
} catch { isLocked = true; }

if (isLocked) { result._chromeLocked = true; return result; }
```

**Giải pháp — Kill-Read-Reopen flow:**
```
1. taskkill /F /IM chrome.exe /T  (kill all Chrome processes)
2. Wait 800ms  (lock release ngay khi process chết)
3. Đọc SQLite cookie database  (không còn lock)
4. Reopen Chrome với cùng profile  (user ít bị gián đoạn nhất)
```

Được implement trong `main.js` handler `social-status-kill-reopen`.

### 6.7 Chrome 130+ — Remote Debugging bị tắt

**Thực tế quan trọng:** Chrome 130+ consumer build (không phải enterprise) đã **tắt hoàn toàn TCP remote debugging server**, kể cả khi truyền `--remote-debugging-port=9223`.

- Flag `--remote-debugging-port` vẫn được truyền vào Chrome (để tương thích tương lai)
- Nhưng Chrome 130+ consumer KHÔNG MỞ TCP port nào cả
- CDP (Chrome DevTools Protocol) qua WebSocket KHÔNG hoạt động
- `src/chromeCdp.js` vẫn tồn tại trong code nhưng luôn fail silently

**Hệ quả:** Không thể dùng CDP để đọc cookie "live" — phải dùng SQLite file read.

### 6.8 Luồng hoàn chỉnh của getSocialStatus()

```
1. Tìm cookie file (Network/Cookies → Cookies fallback)
2. Probe lock: openSync + readSync(16 bytes) → nếu n=0 → return {_chromeLocked: true}
3. Lấy Chrome master key: cookieDecrypt.getChromeMasterKey(userDataPath)
   (PowerShell + DPAPI, cache theo userDataPath)
4. Đọc file vào Buffer (readFileBypassed với fallback robocopy/PowerShell)
5. sql.js: mở database, tìm cookie table có host_key column
6. Với mỗi site: query cookies theo domain + cookie name
7. Với mỗi cookie row:
   - Kiểm tra expired (expires_utc so với now)
   - Check encrypted_value prefix:
     - v20 → valid (không cần decrypt)
     - v10/v11 + masterKey → thử decrypt → valid nếu thành công
     - plain value → valid
8. Trả về {[siteId]: {loggedIn: bool, cookieFound: bool}}
```

### 6.9 Debug diagnostic (Dò Cookie)

`debugSocialStatus()` chạy tương tự nhưng trả về thông tin chi tiết hơn cho từng cookie row:

```js
rows.push({
  name: row.name,
  host: row.host_key,
  hasPlainValue: bool,
  prefix: 'v10'|'v11'|'v20'|'',
  decryptOk: true|false|null,  // null = không có masterKey, không thử
  expired: bool,
  expires_utc: number,
})
```

**Bug đã fix (quan trọng):** Trong `siteDiag` builder, phải check `prefix === 'v20'` TRƯỚC khi gọi `decryptCookieValue()`. Nếu không, v20 cookie sẽ trả về `decryptOk = false` (decrypt fail) thay vì `decryptOk = true`.

---

## 7. VẤN ĐỀ ĐÃ GẶP VÀ GIẢI PHÁP — CHRONOLOGICAL

### 7.1 "Tables: (none) | No table with host_key found!"
**Nguyên nhân:** Code cứng tên bảng là `cookies` trong SQL query, nhưng SQLite có thể có tên bảng khác.
**Giải pháp:** PRAGMA table_info để discover tên table thực sự trước khi query.

### 7.2 EBUSY: resource busy or locked
**Nguyên nhân:** Dùng `fs.readFileSync()` trực tiếp — Chrome có FILE_SHARE_NONE trên một số version.
**Giải pháp:** Thêm `readFileBypassed()` với 3 fallback: fd-based read → robocopy /B → PowerShell .NET FileStream.

### 7.3 PowerShell $fs.Length = 0 / zero_len
**Nguyên nhân:** Chrome 149 dùng FILE_SHARE_READ (file mở được) nhưng byte-range lock (đọc về 0 bytes). Cả 3 fallback đều thất bại vì lock ở byte level, không phải file level.
**Giải pháp:** Thêm probe lock detection (`readSync(16 bytes)` → n=0 → locked). Chuyển sang Kill-Read-Reopen flow.

### 7.4 CDP port 9223 không bao giờ mở
**Nguyên nhân:** Chrome 130+ consumer build tắt TCP remote debugging server vĩnh viễn — không phải bug, là thiết kế có chủ ý của Google (bảo mật).
**Giải pháp:** Từ bỏ CDP, dựa hoàn toàn vào SQLite file read. Xóa "Mở Chrome Debug" button. Giữ `chromeCdp.js` nhưng không dùng trong main flow.

### 7.5 Threads hiển thị "Chưa đăng nhập" dù đã login
**Nguyên nhân:** Threads dùng cùng hệ thống auth với Instagram. Cookie `sessionid` và `ds_user_id` được lưu dưới domain `instagram.com`, không phải `threads.net`.
**Giải pháp:** `domains: ['threads.net', 'instagram.com']` cho Threads site config.

### 7.6 v20 cookies hiển thị "không hợp lệ" trong panel chính
**Nguyên nhân:** `isCookieValueValid()` cũ thử decrypt trước, v20 không decrypt được → trả về false.
**Giải pháp:** Check `prefix === 'v20'` TRƯỚC và return `true` ngay.

### 7.7 v20 cookies hiển thị "không hợp lệ" trong Dò Cookie diagnostic
**Nguyên nhân:** `siteDiag` builder trong `debugSocialStatus()` có bug riêng — vẫn gọi `decryptCookieValue()` trước khi check prefix, đặt `decryptOk = false`. Renderer check `decryptOk === null && prefix === 'v20'` nên không match.
**Giải pháp (fix cuối):**
```js
// src/socialAccounts.js — siteDiag builder
if (prefix === 'v20') {
  decryptOk = true;  // App-Bound Encryption — presence = valid
} else if (masterKey) {
  const val = cookieDecrypt.decryptCookieValue(buf, masterKey);
  decryptOk = val !== null && val.length > 0;
}
```

### 7.8 --user-data-dir không được truyền vào Chrome
**Nguyên nhân:** `openProfile()` ban đầu không nhận `userDataPath` parameter.
**Giải pháp:** Tất cả IPC handlers mở Chrome đều lấy `userDataPath` từ `configStore.getConfig().settings.chromeUserDataPath` và truyền vào `shortcuts.openProfile(dir, userDataPath)`.

### 7.9 Diagnostic output quá nhiều noise kỹ thuật
**Nguyên nhân:** Panel "Dò Cookie" hiển thị toàn bộ thông tin raw: CDP port, SQLite tables, PowerShell output, Network/ files listing — không cần thiết cho user bình thường.
**Giải pháp:** Thu gọn thành 1 dòng status bar ("Cookie DB: OK (N rows) | DPAPI: OK") + chỉ giữ per-site cookie chips.

---

## 8. CONSTRAINT BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM)

### 8.1 Extension exemption — ĐÃ BỎ (không còn hiệu lực)
> `EXEMPT_NAMES` không còn dùng, không cần bảo vệ khi nâng cấp. Chi tiết bản cũ: xem `HISTORY.md`.

### 8.2 Không xóa cookie/mật khẩu khi clear cache
Tính năng "Tối ưu dung lượng" chỉ xóa các thư mục cache kỹ thuật, KHÔNG được đụng đến Cookies, Login Data, Local Storage, IndexedDB.

### 8.3 Chrome path cứng
```js
const CHROME_PATHS = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
];
```
Chỉ tìm Chrome tại 2 đường dẫn chuẩn Windows — không support Chrome beta/canary/custom install.

---

## 9. GIẢI THÍCH CÁC FILE QUAN TRỌNG

### main.js (394 dòng)
Tất cả IPC handlers. Cấu trúc:
- `scan-profiles`: Scan + merge config data
- `save-profile-config`, `delete-chrome-profile`: CRUD profile metadata
- `kill-all-chrome`: `taskkill /F /IM chrome.exe /T`
- `create-shortcut`, `delete-shortcut`, `open-profile`, `open-profile-url`, `open-profiles-batch`
- `get-groups`, `save-groups`, `get-group-subs`, `save-group-subs`
- `create-chrome-profile`: Tìm next Profile N, mở Chrome để tạo
- `get-avatar-data-url`: Đọc PNG → base64 data URL
- `get-cache-size`, `get-all-cache-sizes`, `clear-cache`, `clear-all-cache`
- `remove-bad-extensions`: Dọn McAfee/IDM (trừ EXEMPT_NAMES)
- `get-profile-history`, `get-google-accounts`
- `get-social-status`, `get-social-status-batch`, `debug-social-status`
- `get-social-sites`, `save-social-sites`
- `social-status-kill-reopen`: Kill Chrome → đọc cookie → reopen
- `kill-and-open-debug`: Kill Chrome → mở với debug flags → poll port (luôn fail trên Chrome 130+)
- `get-version`, `rename-group-in-profiles`

### renderer.js (~1500 dòng)
Single-file frontend. Không dùng framework — vanilla JS thuần.
Các function chính:
- `scanProfiles()`, `renderProfiles()`, `renderCard(profile)` — core display
- `openSocialModal(profile)` — mở modal social, re-fetch mỗi lần mở
- `renderSocialList(data, profile)` — render kết quả social với lock UI
- `runCookieDiagnostic()` — debug panel Dò Cookie
- `openHistoryModal()`, `openGmailModal()` — modals phụ
- `openManageSitesModal()` — quản lý danh sách sites
- Sidebar filtering: nhóm, sub-group, social login status
- `updateStat()` — update header stats (Tổng, Có shortcut, Chưa có, Gmail, Social)

### socialAccounts.js (~745 dòng)
File phức tạp nhất. Có cả CDP flow (disabled) và SQLite flow (active).
Functions:
- `getSocialStatus(profilePath, sites)` — main function, trả về kết quả login
- `debugSocialStatus(profilePath, sites)` — extended diagnostic
- `isCookieValueValid(rawEncrypted, masterKey)` — check v20/v10/v11/plain
- `withDb(profilePath, callback)` — wrapper mở SQLite an toàn
- `readFileBypassed(filePath)` — đọc file với fallback (không cần nữa sau khi có lock detection)
- `getSocialStatusViaCdp()` — luôn trả về null trên Chrome 130+

---

## 10. ĐỊNH HƯỚNG PHÁT TRIỂN TƯƠNG LAI

### Tính năng có thể thêm
1. **Bulk open với delay** — mở nhiều profile với khoảng thời gian giãn cách (hiện có `open-profiles-batch` nhưng delay cứng 350ms)
2. **Profile backup/restore** — export/import config và có thể cả cookies
3. **Tìm kiếm nâng cao** — filter theo social login status cụ thể (đã login Facebook nhưng chưa TikTok)
4. **Thống kê** — báo cáo tổng hợp: bao nhiêu profile mỗi nhóm, social coverage
5. **Auto-refresh** — tự động scan lại sau khoảng thời gian
6. **Dark mode** — hiện chỉ có light mode với nền kem UP Media

### Cần chú ý khi upgrade
- Chrome liên tục thay đổi bảo mật cookie (v10 → v11 → v20 → v30?)
- Chrome 127+ dùng v20 ABE — nếu Chrome thêm v30 với cơ chế khác, cần update `isCookieValueValid()`
- Electron version: hiện v28 — có thể upgrade nhưng test kỹ `shell.writeShortcutLink()` và `app.getPath()`
- sql.js: pure JS nên ổn, nhưng watch out cho SQLite schema changes của Chrome
- CI chỉ trigger trên branch `main` — feature branches không build

### Không nên làm
- Thêm remote debugging qua TCP (Chrome 130+ không support)
- Đọc cookie trực tiếp khi Chrome đang chạy (byte-range lock sẽ fail)
- Thay màu `#0E5A2A` bằng màu xanh khác (brand rule tuyệt đối)
- Bỏ thanh caro (signature element của UP Media)

---

## 11. IPC API — NGUỒN CHÂN LÝ: `preload.js`

> ⚠️ Danh sách liệt kê tay ở đây từng bị lệch với code. **Để có danh sách API đầy đủ & chính xác, luôn đọc `preload.js`** (mỗi `window.app.xxx` = một `ipcRenderer.invoke('event')` khớp với `ipcMain.handle('event', …)` trong `main.js`). Dưới đây chỉ là bản đồ nhóm để định hướng:

- **Profile & shortcut:** `scanProfiles`, `saveProfileConfig`, `checkDuplicateName`, `deleteProfile`, `createShortcut`, `deleteShortcut`, `checkShortcutExists`, `createChromeProfile`, `getAvatarDataUrl`, `pickUserDataFolder`, `getSettings`, `getVersion`.
- **Mở Chrome & chống trùng:** `openProfile(dir, opts)`, `openProfileUrl`, `openProfilesBatch`, `getRunningProfiles`, `killAllChrome`.
- **Nhóm/danh mục:** `getGroups`/`saveGroups`, `getGroupSubs`/`saveGroupSubs`, `renameGroupInProfiles`.
- **Cache:** `getCacheSize`, `getAllCacheSizes`, `clearCache`, `clearAllCache`.
- **Tiện ích (policy):** `listProfileExtensions`, `countAllExtensions`, `deleteExtensionEverywhere`, `copyExtensionToAll`, `getExtPolicy`, `clearExtPolicyEntry`, `installExternalExtension`.
- **Cookie/Web Store:** `zipCookieExtension`, `exportCookieExtension`, `saveCookieStoreId`, `get/setCookieExportEnabled`, `exportFacebookCookies`.
- **Social/Gmail/History:** `getSocialStatus`, `getSocialStatusBatch`, `getSocialSites`/`saveSocialSites`, `getCookiesForDomain`, `debugSocialStatus`, `socialStatusKillReopen`, `getGoogleAccounts`, `getProfileHistory`.
- **Excel:** `exportData`, `importData`, `exportTemplate`.
- **Hệ thống:** `getAutoLaunch`/`setAutoLaunch`, `getAutoElevate`/`setAutoElevate`, `openExternal`.
- **Khóa bằng mã + cảnh báo (v1.11, Mục 20):** `lockStatus`, `lockSetup`, `lockChangeCeo`, `lockEvents`, `lockRecover`, `lockReset`, `lockChrome`, `lockGroup`, `lockRemove`, `lockResetPin`, `lockAddMember`, `lockRemoveMember`, `lockUnlock`, `lockUnlockMany`, `lockRelock`, `warningSet`, `warningsFor`, sự kiện `onLocksChanged`. `saveGroups(groups, code)` và `renameGroupInProfiles(old, new, code)` nhận thêm mã.

> Đã gỡ: `removeBadExtensions` (theo tính năng "Dọn tiện ích" cũ) — không còn trong preload/main.

---

## 12. THÔNG TIN MÔI TRƯỜNG

- **Owner:** UP Media Agency
- **Platform target:** Windows 10/11 x64 ONLY
- **Electron:** v28
- **Node.js:** v24 (CI)
- **Build output:** NSIS installer + Portable .exe
- **GitHub Secrets cần có:** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
- **Chrome support:** Chrome 80+ (cookie decrypt), tested on Chrome 149
- **Không support:** macOS, Linux, Chrome beta/canary/enterprise (paths khác)

---

*Tài liệu này được tạo bởi Claude Sonnet để phục vụ các phiên Claude Code tương lai tiếp tục phát triển Chrome Manager by UP Media.*

---

## 13. CẬP NHẬT v1.8.26 → v1.8.42 (bổ sung sau bản gốc)

> Phần này bổ sung cho các mục 1–12 ở trên (đợt v1.8.26 → v1.8.42). Trạng thái mới nhất xem Mục 0 & 14.

### Module mới trong `src/`
- **`extensions.js`** (mở rộng): `listProfileExtensions(profilePath)` đọc `extensions.settings` từ **Secure Preferences** (KHÔNG phải Preferences) + gộp Preferences; giải mã tên `__MSG_` từ `_locales`. `removeExtensionIdsFromProfile()`, `removeQueueForIds()` (xóa hàng chờ registry + External Extensions). `applyExtensionPolicy(forcelist, blocklist, updateUrls)` ghi `ExtensionInstallForcelist`/`Blocklist` vào registry (HKLM+WOW6432Node+HKCU) + policy JSON managed, rồi **đọc lại registry để verify** → trả `{hkcuOk, hklmOk, idsWritten, allWritten}`. `updateUrls[id]` cho phép self-host (mặc định Web Store `clients2.google.com/service/update2/crx`).
- **`extHost.js`** (mới): localhost http server phục vụ `.crx` + `update.xml` (GET) và nhận cookie (POST `/cookies`); đóng gói thư mục tiện ích thành CRX bằng `chrome.exe --pack-extension` với khóa cố định (ID ổn định); `packAndHost()`, `writeTrigger()`, `rehostAll()`.

### configStore mở rộng
- `getExtPolicy()/saveExtPolicy()` → `{forcelist, blocklist, updateUrls}` (tích lũy, ghi đè toàn bộ mỗi lần).
- `getExternalExtensions()/saveExternalExtensions()` → `[{id, version, folder, name}]` (tiện ích tự host).
- `settings` thêm: `cookieExportEnabled`, `cookieExporterId`, `cookieStoreExtId` (sẽ dùng cho Web Store), lastScanAt...

### Tính năng UI mới
1. **Chế độ hiển thị:** nút chuyển **thẻ ⇄ hàng tinh gọn** (localStorage `upm_view_mode`). Hàng hiện: tên · phân loại · social · mail · **số tiện ích** · **lượt mở**. Bấm cả hàng = mở Chrome.
2. **Sắp xếp theo lượt mở:** localStorage `upm_open_counts`, `bumpOpenCount()` khi mở; `applyFilter()` sort giảm dần.
3. **Bộ lọc mới:** "Chưa có nhóm" (`type:'nogroup'`), "Chưa đặt tên" (`type:'login', loginType:'unnamed'`), `isUnnamed(p)` (từ v1.9.4 gọi `isUnnamedProfile` trong `renderer/nameRules.js` — xem Mục 16).
4. **Tìm kiếm chuẩn hóa:** `normalizeSearch()` bỏ dấu (NFD + đ→d), hoa/thường, ký tự đặc biệt. Click bộ lọc sidebar tự `clearSearchInput()`.
5. **Cache dung lượng:** KHÔNG auto-scan khi render (gây đơ 50 profile). Lưu localStorage `upm_cache_sizes`, mỗi thẻ có nút "Tính", modal "Tối ưu dung lượng" persist kết quả.
6. **Social Cache:** nút "Load Social Cache" (sidebar), tải thủ công, lưu thời gian localStorage `upm_social_cache_time`, tự làm mới >7 ngày. `backgroundScanSocial()` gọi `applyFilter()` để cập nhật cả 2 chế độ.
7. **Cài đặt (modal mới `#modal-settings`):** mở toàn màn hình (`mainWindow.maximize()`), khởi động cùng Windows (`app.setLoginItemSettings`), chọn profile mở mặc định (localStorage `upm_default_open_profile`), Xuất/Nhập Excel + file mẫu, Xuất extension cookie ra Desktop.
8. **Lịch sử phiên bản:** mảng `CHANGELOG` trong renderer.js; bấm số version ở header mở modal (cuộn được).
9. **Quản lý tiện ích (modal `#modal-extensions`):** liệt kê tiện ích/profile; mỗi tiện ích có "Nhân bản ra tất cả" (force-install Web Store) + "Xóa khỏi tất cả"; khối "Đang bị chặn" + nút "Bỏ chặn"; nút "Nhập tiện ích ngoài store (thư mục)".
10. **Xuất/Nhập Excel:** dùng thư viện `xlsx` (SheetJS, đã thêm vào dependencies + `build.files`). Cột: Thư mục / Tên profile / Nhóm / Danh mục con / Ghi chú. Import tạo `Profile N` mới + mở Chrome khởi tạo (giãn 600ms). `pick()` chấp nhận header có dấu/không dấu.
11. **Cookie Facebook:** extension độc lập `assets/fb-cookie-extension/` (manifest MV3 + popup.html + popup.js) — popup có textarea, nút Lấy / Copy / Đăng nhập bằng cookie (chrome.cookies.get/set), khử trùng lặp theo tên (ưu tiên `.facebook.com`). **ĐÃ lên Chrome Web Store (Unlisted), ID `bkdigiggjmpomfoeafbbgpipjennbhen`** — ép cài hàng loạt bằng ID qua handler `copy-extension-to-all` (Cài đặt → "Extension Cookie Facebook qua Web Store"). Vẫn có thể cài thủ công (load unpacked) khi cần dev/test.

### Đã GỠ BỎ
- Tính năng "Dọn tiện ích" (McAfee/IDM) — thay bằng "Xóa 1 tiện ích khỏi tất cả" tổng quát. `EXEMPT_NAMES` không còn được dùng trong luồng chính (constraint cũ ở mục 8.1 không còn hiệu lực bắt buộc).

### IPC handlers mới (main.js)
`list-profile-extensions`, `count-all-extensions`, `delete-extension-everywhere`, `copy-extension-to-all`, `get-ext-policy`, `clear-ext-policy-entry`, `install-external-extension`, `export-data`, `import-data`, `export-template`, `export-cookie-extension`, `get/set-cookie-export-enabled`, `export-facebook-cookies`, `get/set-auto-launch`.

### Constraint mới
- Chrome 137+ chặn `--load-extension`; Chrome 130+ tắt CDP. Force-install self-host localhost KHÔNG được Chrome chấp nhận ổn định → khuyến nghị dùng **Chrome Web Store Unlisted + ExtensionInstallForcelist**.

---

## 14. CẬP NHẬT v1.8.50 → v1.8.54 (phiên nâng cấp UI/UX + Admin + phím tắt)

> Version hiện tại: **v1.8.54+**. Bổ sung cho mục 13.

### 14.1 Tự chạy dưới quyền Administrator (khắc phục Unikey)
- `main.js`: `isElevated()` chạy `net session` (khác 0 = chưa nâng quyền); `ensureElevated()` relaunch qua PowerShell `Start-Process -FilePath <exe> -ArgumentList '--elevated' -Verb RunAs`. Bấm "No" ở UAC → chạy tiếp bản thường (không mất app). Chỉ áp dụng khi `app.isPackaged`, bỏ qua nếu có `--elevated` hoặc `settings.autoElevate === false`.
- Menu app thay bằng `setupAppMenu()` chỉ còn nhóm "Chỉnh sửa" (undo/redo/cut/copy/paste/selectAll) + `autoHideMenuBar:true` → giải phóng Ctrl+R/Ctrl+Q cho app mà vẫn giữ Copy/Dán.
- IPC: `get-auto-elevate` / `set-auto-elevate`. Toggle trong Cài đặt (`#setting-auto-elevate`). Đổi chế độ cần khởi động lại app.

### 14.2 Phím tắt (renderer.js — mảng `SHORTCUTS`)
Ctrl+F tìm kiếm · Ctrl+N thêm Chrome · Ctrl+O đổi kiểu hiển thị · Ctrl+G nhóm · Ctrl+T dung lượng · Ctrl+L load Social · Ctrl+Q Cài đặt · Ctrl+R quét lại · Ctrl+D xóa bộ lọc / đóng pop-up · Ctrl+~ bảng phím tắt · Esc đóng pop-up. Xử lý trong 1 listener `keydown`; `closeAllModals()` / `anyModalOpen()` / `toggleModalById()`. Ctrl+~ (có Shift) xử lý trước nhánh bail shift.

### 14.3 Icon header + popover
- 2 icon trên **header** (`.header-right > .header-tools`): "Phím tắt" (`#btn-shortcuts`) và "Tiện ích UP Media" (`#btn-upm-exts`). Style nền xanh `.header-icon-btn`, hover vàng. Rê chuột icon Phím tắt → popover `.header-icon-pop` (render từ `SHORTCUTS`).

### 14.4 Tiện ích UP Media trên Store
- Modal `#modal-upm-exts`, dữ liệu mảng `UPMEDIA_EXTENSIONS = [{name, desc, type, url}]` (renderer.js) — thêm tiện ích/tài liệu mới chỉ cần thêm 1 object. Mở link qua IPC `open-external` → `shell.openExternal` (chỉ chấp nhận `https://`). Tiện ích đầu: UP Media - Cookie Facebook (`bkdigiggjmpomfoeafbbgpipjennbhen`).

### 14.5 Typeahead danh mục (nhóm cha + con)
- Helper `addMenuTypeahead(menu, {placeholder, items, onCreate})`: chèn ô input lọc lên đầu menu, Enter/click chọn mục khớp, không khớp → nút "Tạo mới" gọi `onCreate`. Dùng ở `buildGroupTags()` (thẻ) và `buildNewProfileGroupsUI()` (pop-up thêm tài khoản), cho cả nhóm cha lẫn danh mục con. `onCreate` tự `saveGroups`/`saveGroupSubs` + gán vào profile + `renderSidebar()`.

### 14.6 Chống mở trùng Chrome
- `getRunningProfileDirs()` (main.js) parse `wmic process ... get CommandLine` → Set profile-directory đang mở. `open-profile` bỏ qua nếu đang chạy (trả `alreadyOpen:true`, trừ khi `opts.force`); `open-profiles-batch` bỏ qua + đếm `skipped`. IPC phụ `get-running-profiles`. Áp dụng cho mở đơn, mở hàng loạt, và mở profile mặc định lúc khởi động.

### 14.7 Thẻ & toolbar
- Bấm vùng trắng thẻ mở Chrome: `.card-clickable` + handler loại trừ `button, input, textarea, select, a, label, .group-dropdown, .groups-row, .account-badges, .card-actions, .card-form, .cache-info, .notes-section, .card-status`. Helper chung `openProfileFromUI(dir, card)`.
- Dropdown "Chức năng" (`#func-menu-wrap` / `.toolbar-menu`) gộp: Tạo tất cả shortcut, Tối ưu dung lượng, Đóng Chrome (giữ nguyên id nút để binding cũ chạy).
- Pop-up "Tạo tài khoản" thiết kế lại: `.modal-newprofile` (640px) + `.np-*` xếp dọc thoáng.
- Sidebar "Lọc nhóm" đồng bộ theo "Lọc đăng nhập": `.group-dot.gc-*` (chấm màu) + tên thường + count, cùng font. "Tất cả"/"Chưa có nhóm" có icon dẫn đầu.
- Thanh cuộn `.main` dày 12px.

### IPC handlers mới (main.js) — bổ sung
`get-running-profiles`, `get-auto-elevate`, `set-auto-elevate`, `open-external`.

---

## 15. CẬP NHẬT v1.9.0 (repo riêng + 4 tính năng mới)

> Version hiện tại: **v1.9.0**. Bản đầu tiên trên repo riêng `chrome-manager-upmedia`. Bổ sung cho Mục 0/13/14.

### 15.1 Tách repo riêng
- App chuyển sang repo độc lập `github.com/upmedia0108/chrome-manager-upmedia` (giữ nguyên layout: app trong thư mục `chrome-shortcut-manager/`, CI `.github/workflows/build-electron.yml` không đổi).
- Đẩy code: 2 file `.bat` ở gốc repo — `CAI-DAT-LAN-DAU.bat` (một lần) và `day-len-github.bat` (bấm đúp mỗi lần cần đẩy). Xem `HUONG-DAN-GITHUB.txt`.

### 15.2 Ghim profile (mục 1)
- `scanProfiles` map thêm `pinned: saved.pinned || false`. Lưu qua `saveProfileConfig(dir,{pinned})`.
- `applyFilter()` sort: **ghim lên đầu** → lượt mở → displayIndex.
- UI: nút `.pin-toggle` trên thẻ (card-header) và `.row-pin` trên hàng; `togglePin(dir)`; thẻ/hàng ghim có viền vàng.

### 15.3 Box so sánh "Chrome máy vs đã quét" + sửa quét thiếu (mục 4)
- `chromeProfiles.readInfoCache()/getInfoCacheProfiles()` đọc `Local State → profile.info_cache` (nguồn chân lý số Chrome máy có).
- `scanProfiles` **bỏ yêu cầu bắt buộc có file `Preferences`** (nguyên nhân quét thiếu) — vẫn nhận Default/Profile N, lấy tên từ info_cache nếu thiếu Preferences.
- `scanProfiles` trả thêm `machineCount`, `machineProfiles`, `missing` (hàm thuần `computeMissingProfiles` — có unit test).
- UI: `#scan-compare` trên đầu main; `renderScanCompare()` hiện "Chrome máy: X · Đã quét: Y · Thiếu Z" + nút "Xem chi tiết" liệt kê lý do.

### 15.4 Chế độ Basic/Pro + đo tài nguyên (mục 3)
- IPC `get-system-info` (RAM/CPU). Cài đặt hiện cấu hình + khuyến nghị (Basic khi RAM<8GB hoặc >50 Chrome hoặc CPU≤2 nhân).
- `perfMode` lưu localStorage `upm_perf_mode`. Basic: bỏ auto quét Social khi mở app; `buildAvatarEl` không tải ảnh thật; chuyển sang dạng hàng.

### 15.5 Chống mở trùng bền trên Win 11 24H2 (mục 2)
- Win 11 24H2 đã GỠ `wmic`. Thay bằng `getChromeCommandLines()` dùng PowerShell `Get-CimInstance Win32_Process`, fallback `wmic` cho máy cũ. `isChromeRunningForProfile`/`getRunningProfileDirs` nay là async dùng helper này.

### 15.6 Tự động cập nhật + CI đổi mới (QUAN TRỌNG cho phiên sau)
- **Auto-update:** `electron-updater` (prod dep, đã thêm cả cây phụ thuộc vào `build.files`). `main.js setupAutoUpdate()` chạy khi `app.isPackaged`: `checkForUpdates` lúc mở + sự kiện `update-downloaded` → hỏi `quitAndInstall`. IPC `check-for-updates` cho nút "Kiểm tra cập nhật" (Cài đặt). `build.publish` = github; từ v2.3.0 `releaseType:"draft"`: Release nháp (máy khách không thấy), CI tự công khai sau khi ký `latest.yml` (Mục 26). Release còn nháp thì updater không thấy bản đó.
- **Repo PHẢI Public** để updater đọc được release (không cần token nhúng trong app).
- **CI (`.github/workflows/build-electron.yml`) đã viết lại:**
  - KHÔNG còn bump+commit ngược về repo (bỏ hẳn divergence → owner push `day-len-github.bat` lúc nào cũng được).
  - Version build = `<major>.<minor>.<github.run_number>` (ghi vào package.json trong runner, không commit). Muốn nhảy minor (vd 1.10 / 2.0) → sửa major.minor trong `package.json` rồi push.
  - `npm ci` + `npm test` + `electron-builder --win --publish always` (env `GH_TOKEN=secrets.GITHUB_TOKEN`) → tự tạo Release + `latest.yml`.
  - Telegram thành tùy chọn (chỉ chạy nếu có secret `TELEGRAM_BOT_TOKEN`).
- **`day-len-github.bat`** nay `git pull --no-edit` trước khi push (an toàn; với CI mới thì pull hầu như luôn no-op).

### Hạng mục cần nghiệm thu trên Windows thật (v1.9.0)
- [ ] Ghim/bỏ ghim profile (thẻ + hàng), giữ sau khi quét lại
- [ ] Box so sánh hiện đúng số; test case profile thiếu Preferences nay quét ra
- [ ] Chế độ Basic/Pro (đổi mode, khuyến nghị đúng theo RAM)
- [ ] Chống mở trùng vẫn hoạt động trên Win 11 24H2 (không mở chồng khi profile đang mở)
- [ ] Auto-update: build bản mới → máy đã cài tự hiện thông báo cập nhật; nút "Kiểm tra cập nhật" chạy
- [ ] CI: push bằng day-len-github.bat không bị kẹt version; Release có kèm latest.yml

---

## 16. CẬP NHẬT v1.9.4 (sửa bộ lọc "Chưa đặt tên")

### 16.1 Lỗi & nguyên nhân
- Triệu chứng: profile đã có tên (vd Profile 14 "Đặng Thị Mẫu") vẫn nằm trong bộ lọc "Chưa đặt tên".
- Nguyên nhân: `main.js scan-profiles` tự điền `shortcutName = saved.shortcutName || chromeProfileName || profileDirectory`. `isUnnamed()` cũ coi `shortcutName === chromeProfileName` là chưa đặt → không phân biệt được tên Sếp tự gõ trùng tên Chrome với tên app tự điền; profile có tên Chrome là tên thật bị xếp nhầm.

### 16.2 Quy tắc mới — `renderer/nameRules.js` (nguồn chân lý)
- File UMD, nạp bằng `<script src="nameRules.js">` TRƯỚC `renderer.js` (gắn `isUnnamedProfile`, `looksLikeDefaultName` vào `window`); unit test `require('../renderer/nameRules')`.
- `isUnnamedProfile(p)` = chưa đặt khi: tên trống · trùng `profileDirectory` · khớp mẫu tên mặc định Chrome (`Person N`, `User N`, `Người dùng N`, `Người N`, `Hồ sơ N`, `Your Chrome`, `Chrome của bạn`, `Default`) · hoặc trùng `chromeProfileName` **và** `chromeUsingDefaultName === true` **và** không trùng tên tài khoản Google (`chromeGaiaNames`). Còn lại = đã đặt. So sánh chuẩn hóa NFC + gộp khoảng trắng.
- `renderer.js`: `isUnnamed(p)` chỉ gọi `isUnnamedProfile`; `updateStats()` dùng chung (hết trùng lặp logic).
- `chromeProfiles.scanProfiles()` trả thêm `chromeUsingDefaultName` (Local State `profile.info_cache[dir].is_using_default_name`, dự phòng Preferences `profile.using_default_name`; không đọc được = `null`) và `chromeGaiaNames` (`gaia_name`, `gaia_given_name`, Preferences `gaia_name`).

### 16.3 Ô "Tên shortcut" trên thẻ
- Blur chỉ lưu khi tên đổi so với `p.shortcutName` (trước đây chỉ focus rồi blur cũng lưu tên Chrome điền sẵn vào config).
- Sau khi lưu: `updateStats()` + cập nhật tại chỗ `#sidebar-unnamed-count`. KHÔNG gọi `renderSidebar()` trong blur: blur xảy ra lúc mousedown, vẽ lại sidebar sẽ làm mất cú click vào bộ lọc.

### Hạng mục cần nghiệm thu trên Windows thật (v1.9.4)
- [ ] Profile 14 "Đặng Thị Mẫu" không còn trong "Chưa đặt tên" sau khi cập nhật + Quét lại
- [ ] Profile còn tên "Profile N" / tên mặc định Chrome vẫn nằm trong "Chưa đặt tên"
- [ ] Sửa tên trên thẻ → số đếm "Chưa đặt tên" (header + cột trái) đổi ngay

---

## 17. CẬP NHẬT v1.10.0 (định vị Chrome đang mở + đồng bộ tên lên Chrome)

> Version hiện tại: **v1.10.0**. Nhu cầu: nhiều Chrome mở cùng lúc, nhìn 1 cửa sổ không biết là profile nào trong app → nối 2 chiều app ↔ cửa sổ Chrome.

### 17.1 Hướng A — đồng bộ TÊN THÂN THIỆN → tên hiển thị Chrome
- `src/chromeProfiles.js`:
  - `setNameInLocalStateObj(ls, dir, name)` — hàm thuần (có unit test): set `info_cache[dir]` `{name, shortcut_name, is_using_default_name:false}`.
  - `applyProfileName(userDataPath, dir, name)` — ghi Local State (nguồn Chrome hiển thị) + `Preferences → profile.name`/`using_default_name=false` (dự phòng). CHỈ an toàn khi profile đóng (Local State dùng chung).
- `main.js`:
  - `syncChromeNameFor(dir)` đọc `config.profiles[dir].shortcutName` rồi `applyProfileName`. Gọi trước khi mở trong `open-profile`, `open-profile-url`, `open-profiles-batch` (các handler này chỉ mở khi profile chưa chạy → an toàn).
  - IPC `sync-all-profile-names`: taskkill Chrome → chờ 900ms → `scanProfiles` → `applyProfileName` cho mọi profile có `shortcutName`. Nút "Đồng bộ tên" trong Cài đặt (`#btn-sync-names`).
- Kết quả: cửa sổ Chrome hiện tên thân thiện ở nút profile góc phải + taskbar/Alt-Tab (Chrome thêm tên profile vào tiêu đề khi ≥2 profile mở).
- Lưu ý kỹ thuật: tên profile đã đăng nhập Google có thể hiện tên tài khoản là chính; tên local vẫn hiện ở taskbar/menu.

### 17.2 Hướng B — Chrome đang mở + nhảy tới cửa sổ
> ⚠️ Cách dò & nhảy cửa sổ mô tả dưới đây ĐÃ THAY ở v1.10.6 (chỉ thấy 1 Chrome, nhảy nhầm) — xem **Mục 19**. Phần renderer (nhãn, bộ lọc, làm mới 4 giây) vẫn đúng.
- `main.js` IPC `focus-profile-window`: PowerShell `Get-CimInstance Win32_Process` lọc `chrome.exe` theo `--profile-directory=` (khớp cả dạng có/không dấu ngoặc kép) → `SetForegroundWindow` MainWindowHandle.
- `renderer.js`: `runningSet` + `refreshRunning()` (gọi `get-running-profiles`) cập nhật mỗi 4 giây (`setInterval`) + sau quét + sau khi mở profile. `updateRunningBadges()` bật/tắt `.running-badge` + class `.is-running` + số đếm bộ lọc. Bộ lọc sidebar `{type:'running'}` trong `applyFilter`. Thẻ + hàng có `data-profileDir` sẵn.
- `.running-badge` là `<button>` (nằm trong danh sách loại trừ của card-clickable nên không mở Chrome khi bấm); bấm → `focusProfileWindow`.

### IPC mới (preload.js): `syncAllProfileNames`, `focusProfileWindow` (và `getRunningProfiles` có sẵn).

### Hạng mục cần nghiệm thu trên Windows thật (v1.10.0)
- [ ] Mở 1 profile qua app → cửa sổ Chrome + taskbar hiện đúng tên thân thiện
- [ ] Bấm "Đồng bộ tên" (Cài đặt) → đóng Chrome, mở lại thấy tên trên mọi cửa sổ
- [ ] Nhãn "● Đang mở" hiện đúng profile đang chạy, tự tắt khi đóng Chrome (trong ~4s)
- [ ] Bộ lọc "Đang mở" ở cột trái lọc đúng
- [ ] Bấm nhãn "Đang mở" → cửa sổ Chrome đó nhảy lên trước màn hình

---

## 18. CỔNG MCP CHO CLAUDE DESKTOP (`mcp-server/`, v1.3.0)

> Nhu cầu: Sếp nói với Claude "mở Chrome <tên>" → Claude tự tìm đúng profile và mở. Claude trên mây KHÔNG gọi được API localhost của máy, nên làm **MCP server chạy local qua stdio**, đóng gói **Desktop Extension `.mcpb`** cài 1 lần vào app Claude (Claude Desktop có sẵn Node, không cần cài thêm). Chat Claude trên mây đã liên kết máy cũng gọi được (qua cầu nối thiết bị).

### 18.1 Kiến trúc
- Thư mục **`mcp-server/`** (độc lập với app, KHÔNG nằm trong `chrome-shortcut-manager/`, CI build app không đụng tới).
- `server/index.js`: 4 lệnh MCP (SDK `@modelcontextprotocol/sdk` 1.32.2 + `zod` 4) — `tim_chrome` (chỉ đọc), `mo_chrome`, `mo_link`, `mo_nhom` + hướng dẫn (instructions) cho Claude.
- `server/core.js`: logic thuần — đọc `%APPDATA%\chrome-manager-upmedia\config.json` (dò cả `Chrome Manager by UP Media`) (tên, nhóm, danh mục con, ghi chú, ghim), quét Chrome User Data, khớp tên (không dấu, ưu tiên khớp chặt → lỏng; trùng nhiều trả danh sách), mở Chrome (`spawn` chrome.exe, không `--remote-debugging-port`), dò Chrome đang mở + đưa cửa sổ lên trước bằng module chung `chromeWindows.js` (từ MCP v1.1.0 — Mục 19).
- `server/shared/`: **bản sao** `chromeProfiles.js`, `accounts.js`, `chromeWindows.js`, `locks.js` của app. **Sửa 4 file này trong `chrome-shortcut-manager/src` → chạy `cd mcp-server && npm run sync`**; test đối chiếu báo đỏ nếu lệch.
- Không cần mở app; cache quét 20 giây.

### 18.2 An toàn
- Chỉ đọc + mở: không ghi vào config/Chrome, không xóa, không đọc cookie/mật khẩu.
- ⚠️ **Ghi chú của app có thể chứa mật khẩu / 2FA / cookie** (thấy khi test thật 19/11/2026 — MCP 1.1.0 trả nguyên văn). Từ 1.2.0: `safeNote()` chỉ gửi đoạn đầu (trước xuống dòng/tab/`|`, ≤80 ký tự), đoạn trông như thông tin đăng nhập (`pass`, `2fa`, `cookie`, `c_user`, `xs=`, token dài, từ trộn hoa-thường-số ≥8 ký tự…) → ẩn hẳn; tìm kiếm cũng chỉ trên đoạn đầu an toàn (`searchableNote`). Dữ liệu profile gửi cho Claude KHÔNG còn trường ghi chú gốc.
- Tên khớp nhiều → không mở, trả danh sách để Claude hỏi lại. Mở nhóm > 5 Chrome → cần `xac_nhan=true`.
- `mo_link` chỉ nhận http/https (chuẩn hóa qua `URL`, không chèn được tham số dòng lệnh Chrome).
- **Khóa bằng mã (MCP 1.3.0, app v1.11 — Mục 20):** mỗi lệnh đọc mới `locks.json` + bản dự phòng + dấu niêm phong registry (chỉ đọc). Chrome có khóa → không mở, không đưa cửa sổ lên, ẩn ghi chú/email, trả trường `khoa`; cổng không hỏi, không nhận mã. Chrome/nhóm có cảnh báo → lần đầu chỉ trả cảnh báo + mã xác nhận 6 ký tự (suy ra từ nội dung cảnh báo), gọi lại với `ma_canh_bao=<mã>` mới mở (Claude phải đọc cảnh báo cho người dùng trước). Khóa tính theo cả file chính lẫn bản dự phòng; dấu niêm phong lệch, hoặc còn `lock.key` mà mất cả 2 file → khóa toàn bộ.

### 18.3 Test & đóng gói
- `cd mcp-server && npm install && npm test` — 33 test (1.3.0): lõi + đầu-cuối bằng client MCP chính thức (chạy khô `UPM_MCP_DRY_RUN=1`).
- `npm run pack` — sync → test → `mcpb validate` → `mcpb pack` → **giải nén gói ra thư mục tạm và chạy thử** (`scripts/smoke-bundle.js`) → `dist/Chrome-Manager-UP-Media-MCP-<version>.mcpb` (`dist/` không lên Git). Nâng version: sửa cả `package.json` + `manifest.json`.
- ⚠️ `.mcpbignore` phải dùng mẫu có `/` đầu dòng (`/dist/`, `/test/`): mẫu `dist/` chung chung từng xóa nhầm `node_modules/@modelcontextprotocol/sdk/dist` → gói hỏng (bước chạy thử sau đóng gói sẽ chặn lỗi này).
- Lưu ý môi trường Cowork: shell trên máy Sếp không xóa được file trong thư mục kết nối → `npm ci` ở đó lỗi EPERM; đóng gói ở máy khác/cloud rồi chép `.mcpb` về.

### 18.4 Khác app / giới hạn đã biết
- Không đồng bộ tên lên Chrome trước khi mở như app v1.10.0 (`syncChromeNameFor`) — cổng chỉ đọc.
- Đang mở: MCP **1.2.0** gộp khóa file + danh sách cửa sổ (`listChromeWindows`) vì test thật cho thấy Chrome VỪA MỞ chưa khóa file → khóa file một mình bỏ sót. `mo_chrome` luôn tìm cửa sổ của profile trước (có → đưa lên, không → mở). Từ MCP **1.1.0** dùng chung `chromeWindows.js` với app v1.10.6 (Mục 19). MCP 1.0.0 dò theo dòng lệnh → chỉ thấy profile mở đầu tiên (đã xác nhận trên máy thật, đã bỏ). `mo_chrome`: đang mở → nhảy cửa sổ; chạy ngầm không có cửa sổ → mở cửa sổ mới.

### Hạng mục cần nghiệm thu trên Windows thật (MCP v1.1.0)
- [ ] Cài `.mcpb` vào Claude Desktop thành công, Claude thấy 4 lệnh
- [ ] "Mở Chrome <tên>" (có dấu / không dấu / "Profile N") mở đúng profile
- [ ] Tên trùng nhiều → Claude hỏi lại; nhóm > 5 → Claude hỏi xác nhận
- [ ] "Mở <trang> trong Chrome <tên>" mở đúng trang trong đúng profile
- [ ] Profile đang mở → cửa sổ nhảy lên trước, không mở chồng
- [ ] Trường hợp Chrome đang chạy do Chrome Manager (quyền Administrator) mở trước

---

## 19. CẬP NHẬT v1.10.6 (Chrome đang mở THEO TỪNG PROFILE + nhảy đúng cửa sổ)

### 19.1 Chẩn đoán trên máy thật (18/11/2026, công cụ `_chan-doan/` — không lên Git)
- Mở 3 Chrome (Default, Profile 1, Profile 33) → chỉ có **1 tiến trình trình duyệt** chrome.exe (47 tiến trình con `--type=`), dòng lệnh chỉ có `--profile-directory=Default` → cách cũ chỉ thấy 1 Chrome (đúng lỗi Sếp báo).
- Mỗi cửa sổ Chrome mang thuộc tính Windows (shell property store, `PKEY_AppUserModel_*`):
  - `RelaunchCommand` = `"…\chrome.exe" --profile-directory="Profile 33"` (Default: `--profile-directory=Default`)
  - `AppUserModelID` = `Chrome.UserData.Profile33` · Default = `Chrome` · cửa sổ app PWA = `Chrome._crx_<id>.UserData.Profile1` (không có RelaunchCommand)
- File dữ liệu của profile đang mở bị khóa: `Network\Cookies` không mở được (độc quyền), `Local Storage\leveldb\LOCK` đọc báo lỗi; `History` KHÔNG khóa. Khớp đúng 3/3 profile đang mở, 0 profile đóng bị báo nhầm.
- Chrome chạy KHÔNG quyền Admin (dòng lệnh đọc được từ tiến trình thường) dù app chạy Admin.
- `config.json` của app thật nằm ở `%APPDATA%\chrome-manager-upmedia\` (không phải `Chrome Manager by UP Media`).

### 19.2 Module mới `src/chromeWindows.js` (chép sang `mcp-server/server/shared/` — `npm run sync`)
- `getLoadedProfileDirs(userDataPath)` → Set profile-directory (chữ thường) đang mở = khóa file (`isProfileLoaded` / `isFileLocked`: mở lỗi → khóa; mở được nhưng đọc lỗi hoặc đọc ra 0 byte khi file > 0 → khóa vùng byte). Node thuần, có `fsi` thay thế để test.
- `windowProfileDir(aumid, relaunch)` + hằng `RELAUNCH_DIR_RE`, `AUMID_PROFILE_RE` — mẫu dùng chung cho JS (test) và PowerShell (chạy thật).
- `buildFocusScript(dir)` / `focusProfileWindow(dir)`: PowerShell `-EncodedCommand` + C# (`EnumWindows`, `SHGetPropertyStoreForWindow`) → chọn cửa sổ của đúng profile (ưu tiên cửa sổ trình duyệt hơn PWA) → `IsIconic` thì `SW_RESTORE`, `SetForegroundWindow` (+ mẹo phím Alt). Trả `{success}` / `{notFound}` / `{blocked}`.
- `main.js`: `getRunningProfileDirs`/`isChromeRunningForProfile` dùng `getLoadedProfileDirs` (gỡ `getChromeCommandLines` + wmic); `focus-profile-window` gọi module; `open-profile` profile đang mở → focus, `notFound` → mở cửa sổ mới.
- `renderer.js`: `refreshRunning` chỉ cập nhật khi tập đang mở đổi.

### 19.3 Còn cần nghiệm thu trên Windows thật (v1.10.6)
- [ ] Mở 3–4 Chrome → nhãn "● Đang mở" + bộ lọc "Đang mở" hiện ĐỦ, đóng 1 Chrome → nhãn tắt trong ~4 giây (nếu không tắt: Chrome giữ profile chạy ngầm sau khi đóng cửa sổ → cân nhắc kết hợp thêm danh sách cửa sổ)
- [ ] ⚠️ Đã biết (test cổng MCP 19/11/2026): Chrome VỪA MỞ (mới trang trống) có thể CHƯA khóa file → nhãn "Đang mở" hiện chậm tới khi profile duyệt web. Nếu nghiệm thu thấy rõ: cho app gộp thêm `listChromeWindows()` (đã có sẵn trong `chromeWindows.js`, ~1 giây PowerShell/lần — chạy thưa, vd mỗi 15 giây hoặc ngay sau khi mở Chrome, KHÔNG chạy mỗi 4 giây)
- [ ] Bấm nhãn "Đang mở" của Profile 1 khi Profile 14 cũng mở → nhảy đúng Profile 1; cửa sổ phóng to giữ nguyên; cửa sổ thu nhỏ được bung ra
- [ ] Bấm mở 1 Chrome đang mở → cửa sổ đó nhảy lên trước (toast "đã đưa cửa sổ lên trước")

---

## 20. CẬP NHẬT v1.11.0 (khóa mở Chrome bằng mã + cảnh báo khi mở)

> Nhu cầu (Sếp, 11/2026): máy dùng chung ở công ty — khóa mở Chrome trên app bằng mã; CEO cấp mã cho từng nhóm nhân sự tạo (gửi tay qua Fiine); mã riêng của CEO là "cửa sau" mở được mọi khóa; cảnh báo pop-up mỗi lần mở (nhân sự tự đặt, có mã bật/tắt, CEO reset được); phát hiện file bị sửa để kiểm soát.

### 20.1 Quy tắc đã chốt với Sếp
- Mã CEO ≥ 8 ký tự, đặt trên **từng máy** lần đầu bật (Cài đặt → "Khóa Chrome bằng mã"), kèm **mã khẩn cấp** 20 ký tự hiện 1 lần (quên mã CEO / khôi phục khi khóa toàn bộ). **Không bao giờ** đưa mã CEO hay mã băm vào repo (repo Public).
- Khóa **nhóm** (nhóm cha có sẵn) hoặc khóa **riêng 1 Chrome**; **1 Chrome chỉ 1 lớp khóa** (`ONE_LAYER`). Khóa nhóm = khóa các Chrome đang gắn nhóm đó lúc khóa; Chrome vào/ra nhóm khóa sau đó phải qua mã nhóm (`lock-add-member` / `lock-remove-member`, tự đồng bộ `config.json`).
- Mã nhóm/mã riêng: app tự tạo 6 số (hoặc CEO tự nhập), hiện 1 lần + tin nhắn Fiine. Chỉ lưu bản băm scrypt (N=16384).
- Mở khóa **tới khi tắt Chrome đó**: `lockService.tick()` — 45 giây đầu không xét; sau đó đọc danh sách cửa sổ Chrome (`listChromeWindows`, tối đa 15 giây/lần): không còn cửa sổ của profile **2 lần liên tiếp** → khóa lại (Chrome chạy ngầm vẫn giữ file nhưng đã đóng cửa sổ cũng tính là tắt). Không đọc được cửa sổ thì dựa vào khóa file (`getLoadedProfileDirs`). Trạng thái mở khóa chỉ nằm trong bộ nhớ app: tắt app hoặc "Đóng tất cả Chrome" = khóa lại hết (cửa sổ Chrome đang mở vẫn dùng tiếp được); nhập đúng mã mà Hủy ở pop-up cảnh báo → khóa lại ngay.
- Cảnh báo cho từng Chrome / từng nhóm, nhân sự tự đặt kèm mã cảnh báo (4–32 ký tự). Sửa/tắt: mã cảnh báo, mã khóa của chính mục đó, hoặc mã CEO. Cảnh báo nhóm áp cho Chrome đang gắn nhóm đó (theo `config.json`) + nhóm khóa của Chrome.
- Chrome đang khóa (chưa mở khóa): ẩn ghi chú, Gmail/email, lịch sử, cookie/mạng xã hội; không đổi tên/ghi chú/nhóm (chỉ ghim được); không xóa profile, không tạo shortcut Desktop (khóa thì xóa shortcut); cổng MCP không mở được.
- Chrome có khóa / cảnh báo đang bật chỉ mở bằng nút "Mở" (hoặc bấm hàng ở dạng hàng tinh gọn); bấm vùng trắng của thẻ chỉ hiện nhắc (`profileNeedsGate`). Sếp chốt 19/11/2026.
- Sai mã 5 lần / mục → chặn mục đó 5 phút (`TOO_MANY`), tính riêng theo nhóm, Chrome, mã CEO, cảnh báo; sai tổng 15 lần mọi mục → chặn mọi lần nhập mã 5 phút (mã CEO mở được mọi mục nên không dò được bằng cách đổi mục). Chưa nhập mã (vd xóa nhóm khóa lần đầu) không tính là sai.
- Cảnh báo MỚI trên mục chưa khóa luôn phải kèm mã cảnh báo (kể cả CEO) — kiểm trước khi kiểm mã, để lệnh cảnh báo không thành chỗ dò mã CEO. Mã nhóm là mã khóa của các Chrome trong nhóm (sửa được cảnh báo riêng của chúng). Xóa nhóm có cảnh báo có mã cần mã cảnh báo hoặc mã CEO; không đổi tên nhóm đè/gộp vào nhóm đang khóa hoặc có cảnh báo.

### 20.2 Kiến trúc
- `src/locks.js` — lõi **thuần** (chép sang `mcp-server/server/shared/`, `npm run sync`): băm/kiểm mã, thao tác trạng thái (trả trạng thái MỚI), `lockOf`, `checkOpenCode`, `warningsFor`, `publicView` (không có mã băm), `fiineMessage`, niêm phong (`canonical` + HMAC-SHA256), `createLockStore` (đọc/ghi/kiểm/khôi phục), `evaluateUnverified` (kiểm không có khóa bí mật — dùng cho MCP).
- `src/lockService.js` — dịch vụ cho app (không require Electron, test được): giữ trạng thái đã nạp, danh sách Chrome đang mở khóa, bộ chặn đoán mã, `redactProfile`, đồng bộ nhóm khóa ↔ `config.json`.
- `main.js` — `initLockService()` (sau `ensureElevated`), `lockKeyStore` (khóa bí mật + bản neo trong `<userData>/lock.key`, mã hóa `safeStorage` = DPAPI), `lockSealStore` (`reg query/add` giá trị `LockSeal` = `counter:mac`), `lockedBlock(dir)`. Cửa sổ chặn chuyển trang / mở cửa sổ mới (`will-navigate`, `setWindowOpenHandler`). Mọi IPC nhận thư mục/đường dẫn profile đều kiểm khóa (kiểm cả thư mục suy từ đường dẫn — `blockedAny`; so thư mục không phân biệt hoa thường) (mở, đưa cửa sổ lên, mở link, mở hàng loạt, lịch sử, Gmail, cookie, social, debug, xóa, tạo shortcut, lưu cấu hình, xuất Excel ẩn ghi chú, tạo profile bỏ nhóm khóa).
- `renderer/locksUi.js` (nạp TRƯỚC `renderer.js`) — hộp thoại chung `upmDialog` / `askCode`, `saveProfileCfg` (thay mọi `window.app.saveProfileConfig`, tự hỏi mã nhóm khi đụng nhóm khóa), cổng mở `openGate` / `batchGate`, hộp thoại "Bảo vệ" cho Chrome (nút khiên trên thẻ) và cho nhóm (nút khiên cạnh tên nhóm ở cột trái), mục Cài đặt, thanh vàng/đỏ, làm mới khi có sự kiện `locks-changed`.

### 20.3 Lưu trữ + phát hiện sửa file
- 4 nơi: file chính `%APPDATA%\chrome-manager-upmedia\locks.json` · bản dự phòng `%LOCALAPPDATA%\UP Media\Chrome Manager\locks-backup.json` (2 bản này ký HMAC-SHA256) · **bản neo** = toàn bộ trạng thái mới nhất cất cùng khóa bí mật trong `<userData>/lock.key` (chuỗi JSON `{v:2,k,s}`, mã hóa `safeStorage` = DPAPI) · dấu niêm phong registry `HKCU\Software\UP Media\Chrome Manager\LockSeal` = `counter:mac` (chỉ để cổng MCP kiểm, vì MCP không giải mã được DPAPI). Mỗi lần ghi: tăng bộ đếm → file chính → dự phòng → bản neo → registry.
- Khi nạp (`createLockStore().load()`, không bao giờ ném lỗi): bản mới nhất đáng tin = bản neo (hoặc file có chữ ký đúng mới hơn — máy tắt giữa lúc ghi). File nào lệch → ghi lại từ bản đó, sự kiện `tamper-restored`, thanh vàng. Registry mới hơn cả bản neo (chép đè bản cũ ở mọi nơi) → khóa toàn bộ, mã CEO lấy từ bản neo. Mất khóa bí mật → khóa toàn bộ; chỉ tin mã CEO trong file khi 2 bản giống hệt và khớp registry, không thì `canReset` → "Đặt lại từ đầu" (`lock-reset`: mã CEO mới, bỏ khóa cũ, giữ nhật ký + `tamper-reset`).
- Khôi phục (`lock-recover`) KHÔNG BAO GIỜ kiểm mã bằng mã CEO trong file chưa kiểm được (kiểm tra độc lập 19/11/2026 bắt được lỗi này ở bản nháp: sửa file cài mã CEO giả rồi khôi phục bằng mã giả). Lỗi đọc/ghi bất ngờ → `lockService.reload()` khóa toàn bộ (`loadError`), không bao giờ coi như chưa bật.

### 20.4 Test
- `test/locks.test.js` (20) + `test/lockService.test.js` (10) — `npm test` của app: 56 test.
- Giao diện: kịch bản Playwright 21 bước chạy `renderer/` thật với phần nền giả lập theo `main.js` + lõi khóa thật (không nằm trong repo; dựng lại khi cần: nạp `index.html` qua `file://`, `addInitScript` tạo `window.app` gọi về Node qua `exposeFunction`).
- Cổng MCP 1.3.0: 33 test (Mục 18).
- Kiểm tra độc lập (19/11/2026, trợ lý riêng chỉ đọc đặc tả, không đọc báo cáo của người làm): 4 lỗi nặng + 8 lỗi vừa đã sửa và có test; các điểm còn lại ghi ở 20.5.

### 20.5 Giới hạn đã biết
- **Khóa mềm:** app chặn mở qua app, qua shortcut Desktop (xóa khi khóa) và qua Claude; KHÔNG chặn được người mở Chrome trực tiếp rồi chọn profile trong menu hồ sơ / bộ chọn hồ sơ của Chrome, danh sách nhảy trên taskbar, hay chạy `chrome.exe --profile-directory`. Muốn cách ly cứng: tách tài khoản Windows cho từng người, hoặc (nâng cấp sau) để Chrome khóa trong thư mục User Data riêng để không hiện trong menu hồ sơ.
- Cùng tài khoản Windows, người rành kỹ thuật đọc được file khóa và dò mã 6 số offline trong vài giờ; giải mã được DPAPI để giả bản neo; xóa sạch cả 4 nơi thì app về "chưa bật" (Sếp nhận ra vì mã CEO không còn dùng được, Cài đặt hiện "Bật khóa"). Ghi chú gốc vẫn nằm trong `config.json` (ẩn trên giao diện, không mã hóa).
- Bộ chặn đoán mã nằm trong bộ nhớ: tắt mở lại app thì đếm lại từ đầu.
- Gỡ một Chrome khỏi nhóm CHƯA khóa thì Chrome đó hết nhận cảnh báo của nhóm (cảnh báo là nhắc nhở; muốn chặn thì khóa nhóm).
- Mỗi máy (mỗi tài khoản Windows) có dữ liệu khóa + mã CEO riêng; không đồng bộ giữa các máy.
- Shortcut Desktop chỉ xóa theo tên hiện tại; shortcut đặt tên cũ hoặc Chrome tự tạo ("… - Chrome.lnk") có thể còn. Ép cài tiện ích (nhân bản ra tất cả) vẫn tới Chrome đang khóa.
- Cổng MCP không đọc được `lock.key` (DPAPI) nên chỉ so dấu niêm phong + lấy khóa theo cả 2 file; không biết Chrome nào đang được mở khóa trong app → luôn từ chối Chrome có khóa.

### 20.6 Cần nghiệm thu trên Windows thật (v1.11.0)
- [ ] Cài đặt → Bật khóa → đặt mã CEO → hiện mã khẩn cấp; tắt mở lại app vẫn "Đang bật" (DPAPI + registry chạy đúng)
- [ ] Khóa 1 nhóm → hiện mã 6 số + tin Fiine; shortcut Desktop của các Chrome trong nhóm bị xóa
- [ ] Bấm Mở Chrome trong nhóm → hỏi mã → mở; đóng hẳn cửa sổ Chrome đó → khoảng 1 phút sau thẻ trở lại khóa
- [ ] "Mở tất cả" trong nhóm khóa → hỏi mã 1 lần cho cả nhóm
- [ ] Sai mã 5 lần → báo chờ 5 phút
- [ ] Cảnh báo nhóm + cảnh báo Chrome → pop-up mỗi lần mở; tắt cần mã cảnh báo
- [ ] Tắt app, xóa `locks.json` (hoặc sửa bằng Notepad) → mở lại app → thanh vàng "đã khôi phục", khóa còn nguyên
- [ ] Tắt app, đổi tên `lock.key` thành `lock.key.bak` → mở lại → thanh đỏ, khóa toàn bộ → nhập mã CEO → khôi phục, khóa cũ còn (sau đó xóa `lock.key.bak`)
- [ ] Cổng MCP 1.3.0: "Mở Chrome <tên Chrome đang khóa>" → Claude báo đang khóa, không mở; Chrome có cảnh báo → Claude đọc cảnh báo trước khi mở

## 21. CẬP NHẬT v1.11.12 (nhớ kết quả Social Cache)

> Nhu cầu (Sếp chốt 12/12/2026, phiếu 3): sau khi app tự cập nhật hay bấm "Quét lại", số Social không được về 0 trong khi "Lần cuối" vẫn ghi giờ cũ.

- `renderer/socialCacheStore.js` (nạp trước `locksUi.js`): hàm thuần `sitesKey`, `serializeCache`, `parseStore` (module.exports cho test, gắn `window` cho renderer). Mỗi trang chỉ lưu `{ loggedIn, name, id }` — không cookie, mã, email, ghi chú.
- `renderer.js`: khóa localStorage `upm_social_cache_v1`; `persistSocialCache()` (ghi, gộp với bản cũ) và `restoreSocialCache()` (đọc). `scanProfiles()` khôi phục thay vì gán `{}`, rồi gọi `updateSocialStats()` + `renderSidebar()` + `applyFilter()`. Gọi `persistSocialCache()` sau: `backgroundScanSocial`, tải theo lô khi bấm "Có Social", mở modal Social, "Đóng Chrome, đọc cookie, mở lại", xóa tài khoản. `saveSocialSites()` xóa bản lưu.
- Luật: Chrome đang khóa bằng mã không được lưu/khôi phục (`softRescanForLocks` trong `locksUi.js` cũng gọi lại `persistSocialCache()`); mục `_chromeLocked` (Chrome đang mở khóa file cookie) không ghi đè kết quả cũ; đổi danh sách trang Social thì bản lưu bị bỏ (`sitesKey` khác). Luật tự quét 7 ngày và `upm_social_cache_time` không đổi.
- Test: thêm 8 bài `socialCacheStore` vào `test/unit.test.js`.
- Cần nghiệm thu trên Windows thật: bấm "Load Social Cache" thấy số; tắt mở lại app số vẫn còn; bấm "Quét lại" số vẫn còn; khóa một Chrome bằng mã thì Chrome đó không hiện Social.

## 22. CẬP NHẬT v1.11.13 (gói tiện ích thử nghiệm: tự cài, tải lại, gỡ)

> Nhu cầu (Sếp chốt 12/12/2026, phiếu 4b): cài cho một nhóm Chrome đã lọc một gói tiện ích nhà phát triển gửi (chưa lên chợ), cập nhật hoặc gỡ gói trước khi phát hành. Chrome 137+ chặn `--load-extension` và không mở `chrome://extensions` từ dòng lệnh, nên app điều khiển trang Tiện ích bằng UI Automation.

- File: `src/devPackages.js` (hàm thuần `slugify`, `validateManifest`, `findUnpackedInstall`, các hàm danh sách gói; đọc ghi: `importPackage`, `readMergedSettings`, `detectInstalled`), `src/extAutomation.js` (sinh script PowerShell, `psQuote`, `parseResultLine`, `pickProfileWindow`, `runOnChrome`; KHÔNG require `electron`), `renderer/devPkgUi.js` (modal), `configStore` khóa `devPackages`.
- Gói nằm ở `%LOCALAPPDATA%\UP Media\Chrome Manager\goi-tien-ich\<slug>\`. Cập nhật ghi đè CÙNG thư mục (giữ mã tiện ích; tên trong manifest phải trùng gói cũ). Danh sách gói + trạng thái từng Chrome (`da-cai`, `can-lam-tay`, `loi`) lưu trong `config.json` → `devPackages`.
- IPC (nguồn: `preload.js`): `dev-pkg-list`, `dev-pkg-import` (kind `folder`|`zip`), `dev-pkg-update`, `dev-pkg-delete` (từ chối khi còn Chrome `da-cai` trừ khi `force`), `dev-pkg-run` (slug, `install`|`reload`|`remove`, danh sách dir; chạy LẦN LƯỢT, một lượt tại một thời điểm), `dev-pkg-stop`; sự kiện `dev-pkg-progress`.
- Mỗi Chrome: bỏ qua Chrome đang khóa; tìm cửa sổ đúng profile qua `chromeWindows.listChromeWindows` (AppUserModelID, RelaunchCommand), chưa mở thì mở bằng `shortcuts.openProfile` rồi chờ cửa sổ (20 giây); đưa cửa sổ lên trước, chỉ gửi phím khi cửa sổ đó đang ở trước; đóng tab có tên chứa `Claude.ai` (hằng `CLAUDE_TAB_PATTERNS`); gõ `chrome://extensions` vào ô địa chỉ (UIA `OmniboxViewViews`), kiểm giá trị ô địa chỉ, thử lại 3 lần; chỉ dùng mã phần tử `devMode`, `loadUnpacked`, `searchInput`, `dev-reload-button`, `removeButton`; hộp chọn thư mục `#32770` ô id 1152, nút id 1. Kiểm lại bằng ô tìm (đúng 1 thẻ). Chrome do app mở thì đóng êm bằng WindowPattern.Close, chờ thoát tối đa 15 giây, KHÔNG diệt tiến trình.
- Chốt chặn hồ sơ (sự cố thử 12/12/2026: hồ sơ Chrome tạm làm cài nhầm vào Chrome thật): `pickProfileWindow` không bao giờ lùi sang cửa sổ của user-data-dir khác (AUMID mặc định `Chrome`/`Chrome.UserData.*`, tùy chỉnh `Chrome.<tên thư mục cuối bỏ khoảng trắng>.*`, hoặc relaunch khớp đường dẫn); script PowerShell còn đọc dòng lệnh tiến trình sở hữu cửa sổ và dừng với `sai-ho-so-chrome` nếu `--user-data-dir` không đúng (`$udExpect`, `$udDefault`), trước mọi thao tác kể cả đóng cửa sổ.
- Cập nhật v1.11.14 (phiếu 4c) THAY phần nhận diện bằng tên ở trên: tiện ích nhận diện theo MÃ. `devPackages.unpackedExtensionId(folder)` (SHA-256 của đường dẫn tuyệt đối UTF-16LE, ổ đĩa HOA, 32 ký tự hex đầu đổi 0-f thành a-p), `extensionIdFromKey` (key base64), `packageExtId(pkg)`; bản ghi gói lưu `extId`. Script dùng `Open-Detail` (gõ `chrome://extensions/?id=<mã>`, có mặt khi có `closeButton` VÀ Text đúng bằng mã): cài báo `da-co-san` nếu đã có; tải lại bấm `dev-reload-button` ở trang chi tiết; gỡ bấm Hyperlink trong `remove-extension` rồi bấm nút `MdTextButton` MỚI đầu tiên (hộp xác nhận nằm trong cửa sổ chính). Kết quả kèm `version` (nhãn trong `VERSION_LABELS`), `versionMatch`, `dupIds` (bản trùng tên, quét ở trang danh sách theo Text mã). Thao tác `remove-dups` (nút riêng, chỉ khi người dùng chọn) chỉ gỡ khi Text `name` đúng bằng tên gói và có Hyperlink đường dẫn `~\\` hoặc `X:\\`; mã đưa vào script phải khớp `^[a-p]{32}$` và không bao giờ là mã của gói. Chờ Chrome thoát khi đóng êm: 30 giây, quá hạn chỉ ghi chú.
- Chuỗi người dùng đưa vào script chỉ qua `psQuote` (nháy đơn nhân đôi, cả 4 nháy cong của PowerShell). Script quá dài thì ghi file .ps1 tạm rồi chạy `-File`.
- Giới hạn đã biết: cần máy để yên (chuột và bàn phím) trong lúc chạy; Chế độ nhà phát triển của Chrome đó bị bật (để lại bật, tắt có thể làm Chrome tắt gói giải nén); tiện ích cài dạng giải nén, Chrome có thể hiện cảnh báo "tiện ích chế độ nhà phát triển"; mọi tab có chữ Claude.ai trong Chrome đó bị đóng (kể cả tab người dùng tự mở); gỡ và tải lại tìm theo TÊN nên cần lọc ra đúng 1 thẻ (có tiện ích khác trùng tên thì dừng, báo cần làm tay); gói không có `key` thì mã tiện ích khác nhau giữa các máy; gói nhập riêng trên từng máy, chưa tải gói từ link.
- Test: các bài `devPackages` và `extAutomation` trong `test/devPackages.test.js` (hàm thuần). Phần UI Automation thật chỉ kiểm được trên Windows + Chrome thật (Claude kiểm bằng script ngoài kho trên hồ sơ Chrome tạm).
- Cần nghiệm thu trên Windows thật: nhập một gói, cài cho 2 đến 3 Chrome đã lọc, cập nhật bản mới rồi tải lại, gỡ; Chrome ngoài nhóm không bị đụng; Chrome khóa bị bỏ qua.
- Cập nhật v1.11.15 (phiếu 4d): script PowerShell phát `UPMSTEP|<mã>` tại từng bước, JSON kết quả vẫn là dòng cuối; `runScript` dùng `spawn` để đọc stdout theo dòng và gọi `onStep`. `runAction` / `runOnChrome` truyền callback bước; các bước mở/đóng Chrome phát từ Node. Không đổi logic UI Automation đã nghiệm thu.
- Tiến trình `dev-pkg-progress` có `step`, `stepLabel`, `doneCount`, `total`, `startedAt`, `elapsedMs`, `etaMs`, `etaIsGuess`, `chromeStartedAt`, `durationMs`. ETA ban đầu: cài 25 giây, tải lại 18 giây, gỡ 20 giây, gỡ bản trùng 25 giây; có Chrome hoàn thành thì dùng trung bình thời gian thực tế.
- `renderer/devPkgOverlay.html`: khung khoảng 440×240, không viền, `alwaysOnTop` mức `screen-saver`, `focusable: false`, `showInactive()` ở góc dưới phải; không lấy focus khỏi Chrome. Hiện tiến độ, bước, ETA và cảnh báo không dùng máy; xong tổng kết rồi tự đóng sau 8 giây. Taskbar có tiến độ; kết thúc bỏ tiến độ, nháy cửa sổ và gửi Notification Windows.
- Cập nhật v1.11.16 (phiếu 4e): thao tác `click-icon` nhận `clicks` (mặc định 2, 1–10), `intervalMs` (mặc định 10000, 3000–120000) và `keepOpen`. Giao diện chỉ chọn các Chrome đang lọc có trạng thái `da-cai`, chạy lần lượt, ETA mặc định 35 giây/Chrome.
- Script mở chi tiết theo mã để xác nhận tiện ích có mặt và bật nút ghim theo nhãn `Pin to toolbar` / `Ghim vào thanh công cụ`, rồi mở tab mới. Trên thanh công cụ phải có đúng một `ToolbarActionView` có Name bằng tên tiện ích; mỗi lần bấm lấy tâm, kiểm `AutomationElement.FromPoint` khớp lại ClassName + Name rồi mới `SetCursorPos` + `mouse_event`. Không gọi `InvokePattern` trên biểu tượng, không thao tác trong popup.
- Sau mỗi lần bấm chờ 2 giây và ghi `{ at, popupOpen }`; chỉ dò Document/Pane có tên trong các cửa sổ cấp cao cùng ProcessId, lỗi đọc ghi `null`. Giữa các lần bấm giữ đúng khoảng cách yêu cầu. Sau lần cuối chờ 3 giây; Chrome do app mở được đóng êm nếu `keepOpen=false`, Chrome mở sẵn giữ nguyên. Các bước mới: `ghim-bieu-tuong`, `bam-lan-N`, `cho`; kết quả bước `bam-bieu-tuong`. Luồng `install`, `reload`, `remove`, `remove-dups` không đổi.

## 23. Đổi tên thành UP Core PM (v2.0.0, 12/12/2026)

> Phiếu ucp-1. Bản cầu nối: máy đang chạy 1.11.x tự lên 2.0.0, từ đó cập nhật từ kho mới.

- Tên hiển thị mới: **UP Core PM** (up-core-pm, ucp). Tên cũ: Chrome Manager by UP Media. Đổi ở tiêu đề cửa sổ, `index.html`, `build.productName`, câu hướng dẫn trong `locks.js`, cổng MCP (`display_name`, lời hướng dẫn, mô tả công cụ), tin Telegram.
- Kho mới: `github.com/UP-Media-Agency/up-core-pm` (`build.publish`, `repository.url`). Kho phiếu mới: `UP-Media-Agency/up-core-pm-phieu`.
- GIỮ NGUYÊN, không đổi:
  - `name` của `package.json` (`chrome-manager-upmedia`): thư mục dữ liệu `%APPDATA%\chrome-manager-upmedia` lấy theo trường này, công cụ khác đọc thư mục đó.
  - `build.appId` (`com.upmedia.chromemanager`): đổi sẽ coi là app khác, mất cập nhật tại chỗ.
  - `build.executableName` (`Chrome Manager by UP Media`): giữ tên tệp chạy và thư mục cài cũ để mục tự khởi động và biểu tượng ghim không hỏng.
  - `name` trong `manifest.json` của cổng MCP, và `APP_DIR_NAMES` trong `mcp-server/server/core.js`.
  - Đường dẫn dữ liệu `UP Media\Chrome Manager` (khóa dự phòng, gói tiện ích) và khóa registry `HKCU\Software\UP Media\Chrome Manager`.
- GitHub chuyển hướng đường cũ (releases.atom, `latest.yml` ra 200) nên bản 1.11.x vẫn tự cập nhật. KHÔNG được tạo lại kho `upmedia0108/chrome-manager-upmedia`: tạo lại sẽ cắt chuyển hướng và các máy cũ ngừng cập nhật.

## 24. Lõi và mô-đun (v2.1.0, 12/12/2026)

> Phiếu ucp-2a. Chuyển chỗ mã, không viết lại logic; người dùng không thấy khác ngoài số phiên bản. Chi tiết: **`tài-liệu/KIEN-TRUC.md`**.

- `main.js` (dưới 150 dòng) chỉ còn: vòng đời app, cửa sổ, menu, tự nâng quyền (`core/nang-quyen.js`, logic như cũ), tự cập nhật, khởi tạo lõi. Không còn `ipcMain.handle` trực tiếp.
- `core/`: `vai-tro.js` (`<userData>/vai-tro.json`, mặc định `may-con`), `nhat-ky.js` (`<userData>/nhat-ky/ucp.log`, xoay vòng 1 MB), `kho-trang-thai.js` (API bất đồng bộ `doc/ghi/xoa/danhSach/theoDoi`, mỗi không gian một tệp `<userData>/trang-thai/<khongGian>.json`), `nap-mo-dun.js` (mô-đun lỗi tự tắt riêng, kênh của nó trả lỗi "đang tắt"), `kenh-loi.js` (12 kênh lõi).
- Kênh lõi: `check-for-updates`, `get-version`, `get-system-info`, `open-external`, `get-settings`, `get-auto-launch`, `set-auto-launch`, `get-auto-elevate`, `set-auto-elevate` + mới `core-trang-thai-mo-dun` (preload `getModuleStatus`), `kho-doc`, `kho-ghi` (preload `stateGet`, `stateSet`; chỉ không gian `chrome-giao-dien`).
- `modules/chrome/` (76 kênh, chuyển nguyên văn): `ho-so.js` 28, `tien-ich.js` 7, `goi-thu.js` 6, `excel.js` 3, `cookie.js` 6, `mang-xa-hoi.js` 9, `khoa.js` 17; `chung.js` giữ dịch vụ khóa, `lockedBlock`, `currentUserDataPath`, extHost. `activate` khởi tạo dịch vụ khóa (sau `ensureElevated`, như cũ), đăng ký kênh, rồi khởi động extHost nền. Tài nguyên dựng từ gốc app (`GOC_APP`), cửa sổ chính lấy qua `ctx.layCuaSoChinh()`.
- Giao diện: Social Cache, dung lượng bộ nhớ đệm, số lần mở đọc ghi qua kho (không gian `chrome-giao-dien`, khóa `social-cache`, `cache-sizes`, `open-counts`); lần đầu chép từ localStorage (để nguyên localStorage), kho lỗi thì dùng localStorage. Nạp kho trước `scanProfiles()`.
- `config.json`, `locks.json` không đổi tên, chỗ, định dạng; không đi qua kho trạng thái. `src/` giữ nguyên.
- Test: `test/core.test.js` (vai trò, nạp mô-đun, kho, nhật ký), `test/hop-dong-ipc.test.js` (bài chặn: giả lập electron, nạp lõi + mô-đun, mọi kênh preload đăng ký đúng một lần, đủ 85 + 3). Thêm kênh mới phải cập nhật số trong bài này.
- Cần nghiệm thu trên Windows thật: mở app thấy đủ thẻ Chrome, mở Chrome, khóa bằng mã, gói tiện ích thử nghiệm (khung nổi tiến trình), xuất nhập Excel, Social Cache còn số sau khi tắt mở lại app; thư mục `<userData>/trang-thai/` và `<userData>/nhat-ky/ucp.log` được tạo.

## 25. Mô-đun Hạn mức hsa (v2.2.0, 12/12/2026)

> Phiếu ucp-3. Máy chủ xem bảng hạn mức hsa ngay trong app và mở bảng hsa ở rìa màn hình khi đang tắt. Không chép logic hsa: `~/.claude/cong-cu` giữ nguyên, app chỉ gọi `bang_han_muc.py`.

- `modules/han-muc/`: `module.json` (`vaiTro: ["may-chu"]`, `chayO: "giao-dien"`, `batMacDinh: true`), `index.js` (`activate` chỉ đăng ký 3 kênh, không chạy tiến trình, không ném lỗi khi máy không có hsa; `electron` và `core/nang-quyen` chỉ nạp khi kênh được gọi), `hsa.js` (hàm thuần + dịch vụ `taoDichVuHsa`, mọi phụ thuộc nhận qua tham số để test).
- Đường dẫn: script `%USERPROFILE%\.claude\cong-cu\bang_han_muc.py`; lối tắt `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Bảng hạn mức Codex (UP).lnk`; hsa giữ một bản bằng cổng `127.0.0.1:47613`.
- Kênh (preload): `hanMucTrangThai` → `han-muc-trang-thai` → `{ coScript, coPython, bangDangChay, coLoiTat }` (cổng 47613: thử kết nối TCP 500 ms, không gửi dữ liệu). `hanMucDoc` → `han-muc-doc`: chạy `python.exe <script> --in` (cwd thư mục script, ẩn cửa sổ, `PYTHONIOENCODING=utf-8`, hết hạn 60 giây thì `taskkill /PID <pid> /T /F`), trả `{ ok, dong, luc }` hoặc `{ ok:false, loi }`; gọi chồng trả cùng Promise; nhật ký chỉ ghi số dòng, thời gian, mã thoát (không ghi stdout). `hanMucMoBang` → `han-muc-mo-bang`: đang chạy → `{ ok, daChay:true }`; có lối tắt → `explorer.exe "<.lnk>"` (chạy theo quyền Explorer, không mang quyền Administrator); không lối tắt + app thường → `pythonw.exe <script>` tách rời; không lối tắt + app Administrator (`isElevated` của `core/nang-quyen.js`) → từ chối "Không mở bảng hsa dưới quyền Administrator: thiếu lối tắt khởi động". Sau khi mở chờ tối đa 5 giây xem cổng nghe chưa → `{ ok, moi:true, dangChay }`.
- Tìm Python (`python.exe` + `pythonw.exe` cùng thư mục): thư mục đích lối tắt Startup (`shell.readShortcutLink`) → `%LOCALAPPDATA%\Programs\Python\Python3*\` (bản mới trước) → `where python` (bỏ bản giả `WindowsApps`).
- Giao diện `renderer/hanMucUi.js` (nạp sau `devPkgUi.js`): nút biểu đồ trong `.header-tools` (`#hanmuc-btn-wrap`) chỉ hiện khi `getModuleStatus()` có `han-muc` đang `chay`; modal `#modal-hanmuc`: dòng trạng thái, "Làm mới", "Mở bảng hsa" (ẩn khi bảng đang chạy), khối chữ đơn cách đưa vào bằng `textContent` (dòng bắt đầu `* ` tô đậm = tài khoản đang dùng), giờ đọc lần cuối. Mở modal tự đọc một lần, không chạy định kỳ; Esc/Ctrl+D đóng như modal khác.
- Test: `test/hanMuc.test.js` (hàm thuần, dịch vụ với tiến trình/cổng giả, bộ nạp thật: không nạp ở `may-con`, nạp ở `may-chu`; giao diện không dùng `innerHTML`). `test/hop-dong-ipc.test.js` nay nạp ở vai trò `may-chu`: 91 kênh (12 lõi + 76 chrome + 3 han-muc).
- Bật máy chủ: tạo `%APPDATA%\chrome-manager-upmedia\vai-tro.json` = `{ "vaiTro": "may-chu" }` rồi mở lại app. Máy không có tệp này là máy con, không thấy nút.
- Cần nghiệm thu trên Windows thật: máy chủ thấy nút, "Làm mới" ra đủ dòng như `python bang_han_muc.py --in`; tắt hsa rồi bấm "Mở bảng hsa" thấy bảng lên và tiến trình `pythonw` không ở mức Administrator; máy con không thấy nút.

## 26. Mô-đun Thông số máy (v2.3.0, 12/12/2026)

> Phiếu ucp-8. Mỗi máy tự đọc cấu hình, hiện trong app, chấm Tốt / Trung bình / Yếu kèm lý do; nhân sự "Sao chép báo cáo" gửi Sếp qua Fiine hoặc "Lưu file ra Desktop". Gom tự động về máy chủ để phiếu ucp-4 (Mô-đun Máy con).

- `modules/thong-so-may/`: `module.json` (`vaiTro: ["may-chu", "may-con"]`, `chayO: "giao-dien"`, `batMacDinh: true`), `index.js` (`activate` chỉ đăng ký 3 kênh, không chạy tiến trình; `electron` chỉ nạp khi kênh được gọi), `thongSo.js` (script PowerShell + hàm thuần `buildScript`, `chuanHoa`, `danhGia`, `nhomThongSo`, `baoCaoVanBan`, `tenTepBaoCao`, `layJsonCuoi` + dịch vụ `taoDichVuThongSo`, `taoChayPowerShell`; phụ thuộc nhận qua tham số để test).
- Đọc: một script `powershell.exe -NoProfile -NonInteractive -EncodedCommand` (ẩn cửa sổ, không stdin, không cần quyền Administrator) in đúng một dòng JSON cuối; mỗi phần bọc try/catch riêng, lỗi thì null. Quá 40 giây: `taskkill /PID <pid> /T /F`, trả lỗi. Gọi chồng trả cùng Promise. Máy chủ hiện tại đọc mất khoảng 17 giây (lần đầu PowerShell nạp mô-đun Storage).
- Nguồn: Win32_ComputerSystem (tên máy, hãng, model), Win32_OperatingSystem + registry `DisplayVersion` (Windows, khởi động lúc, ổ hệ thống, RAM tổng/trống), Win32_Processor (nhân, luồng, xung, `LoadPercentage`, dự phòng `Win32_PerfFormattedData_PerfOS_Processor`), Win32_PhysicalMemory + Win32_PhysicalMemoryArray (thanh, số khe), `Get-PhysicalDisk` (dự phòng Win32_DiskDrive, loại "không rõ") + `Get-Partition` để biết ổ chứa Windows, Win32_LogicalDisk DriveType 3 (phân vùng), Win32_VideoController + registry `HardwareInformation.qwMemorySize` (VRAM chính xác; không có thì AdapterRAM, ≥ 4 GB thì ghi chú "Windows chỉ báo tối đa 4 GB"), Win32_Battery + root\wmi `BatteryFullChargedCapacity`/`BatteryStaticData` (không Administrator thường lỗi) → dự phòng `powercfg /batteryreport /xml` ra tệp tạm `%TEMP%\ucp-pin-*.xml`, đọc 2 số dung lượng rồi xóa ngay. Ổ NVMe chưa rõ loại coi là SSD.
- KHÔNG thu: tên người dùng Windows, số sê-ri, MAC, IP, danh sách phần mềm, lịch sử (bài test kiểm script không chứa các lớp, trường này).
- Chấm (`danhGia`): RAM < 8 GB yếu, 8 đến dưới 16 trung bình, ≥ 16 tốt (tổng các thanh; lấy từ Windows thì bù 0,5 GB vì Windows trừ phần dành riêng); RAM dùng > 85% cảnh báo; ổ chứa Windows HDD yếu, SSD tốt, không rõ không chấm; ổ hệ thống trống < 10% hoặc < 15 GB yếu, < 20% hoặc < 30 GB cảnh báo; CPU ≤ 2 nhân yếu, 3–5 trung bình, ≥ 6 tốt; tải > 80% cảnh báo; chạy liên tục > 7 ngày cảnh báo; pin còn < 60% dung lượng thiết kế cảnh báo; Windows 10 (bản dựng < 22000) cảnh báo hết hỗ trợ 14/10/2025; ổ cứng báo tình trạng khác "tốt" cảnh báo. Luật Basic (RAM < 8 GB, > 50 hồ sơ Chrome, CPU ≤ 2 nhân) là ý "gợi ý", không đổi mức chung; `soHoSoChrome` do giao diện gửi (`allProfiles.length`), chỉ nhận số nguyên 0–10000. Mức chung: có yếu → Yếu; có trung bình/cảnh báo → Trung bình; còn lại → Tốt; không có ý nào chấm được → "Không đủ dữ liệu".
- Kênh (preload): `thongSoMayDoc({ soHoSoChrome })` → `thong-so-may-doc` → `{ ok, thongSo, danhGia, vanBan, bang, luc }` (`bang` = các nhóm đã định dạng để giao diện hiện) hoặc `{ ok:false, loi }`. `thongSoMaySaoChep()` → `thong-so-may-sao-chep`: `clipboard.writeText` báo cáo lần đọc gần nhất. `thongSoMayLuu()` → `thong-so-may-luu`: ghi `.txt` UTF-8 có BOM, CRLF ra `app.getPath('desktop')`, tên `Thông số máy - <tên máy> - <yyyy-mm-dd>.txt` qua `sanitizeFileName`. Chưa đọc thì 2 kênh này trả `{ ok:false, loi }`; giao diện không gửi chữ xuống.
- Nhật ký: chỉ "thành công/lỗi, thời gian ms, mã thoát"; không ghi nội dung thông số.
- Giao diện `renderer/thongSoMayUi.js` (nạp sau `hanMucUi.js`): nút màn hình trong `.header-tools` (`#thongsomay-btn-wrap`) chỉ hiện khi `getModuleStatus()` có `thong-so-may` đang `chay`; modal `#modal-thongsomay`: viên mức chung (Tốt nền xanh chữ trắng; Trung bình nền vàng chữ đen; Yếu viền và chữ xanh đậm), danh sách lý do, bảng các nhóm, nút "Đọc lại", "Sao chép báo cáo", "Lưu file ra Desktop", dòng "Đang đọc thông số (khoảng 5–20 giây)". Mở modal tự đọc một lần, không chạy định kỳ; Esc/Ctrl+D đóng như modal khác; chỉ `textContent`.
- Test: `test/thongSoMay.test.js` (script, `chuanHoa` đủ/thiếu/null, mọi ngưỡng `danhGia` ở biên, báo cáo không có "undefined"/"null"/"NaN", dịch vụ gọi chồng một lần, quá hạn diệt cây tiến trình, bộ nạp thật nạp ở cả `may-chu` lẫn `may-con`, giao diện không dùng `innerHTML`). `test/hop-dong-ipc.test.js`: 94 kênh (12 lõi + 76 chrome + 3 han-muc + 3 thong-so-may).
- Cần nghiệm thu trên Windows thật: bấm nút Thông số máy thấy đủ nhóm, mức chung hợp lý; "Sao chép báo cáo" dán vào Fiine; "Lưu file ra Desktop" ra tệp trên Desktop; thử thêm một máy con.

## 27. Ký bản cài cập nhật bằng Ed25519 (v2.4.0, 12/12/2026)

> Phiếu ucp-2b, giai đoạn 1: ký mọi bản cài cập nhật trong CI, app kiểm chữ ký trước khi cài và ghi nhật ký. KHÔNG BAO GIỜ chặn cài ở giai đoạn này, kể cả khi hàm kiểm lỗi.

- Thông điệp ký (UTF-8, xuống dòng LF): `ucp-ban-cai-v1\n<version>\n<tên tệp Setup>\n<sha512 base64 của tệp Setup>`. Tên tệp Setup là trường `path` của `latest.yml` (tên có gạch ngang như GitHub lưu, ví dụ `UP-Core-PM-Setup-2.4.0.exe`; tệp trong `dist/` có dấu cách, script tự tìm tệp khớp).
- Khối nối vào CUỐI `latest.yml` (không viết lại phần trên): `ucpChuKy:` với `thuatToan: ed25519`, `khoa: <mã khóa>`, `chuKy: <base64>`. Mã khóa = 16 ký tự hex đầu (chữ thường) của sha256 khóa công khai dạng DER SPKI. `latest.yml` đã có `ucpChuKy` thì script từ chối (không ký chồng).
- Tệp:
  - `core/chu-ky-cap-nhat.js` (chỉ `crypto`, `fs`): hằng `KHOA_CONG_KHAI = { chinh, 'du-phong' }` (PEM SPKI), `cacKhoaNhung()`, `thongDiepKy`, `maKhoa`, `kyThongDiep`, `kiemChuKy` (không bao giờ ném; kết quả `dung`, `thieu-chu-ky`, `khoa-la`, `sai-chu-ky`, `loi`), `sha512Tep` (đọc bằng luồng).
  - `core/cap-nhat.js`: tự cập nhật tách khỏi `main.js`. `taoCapNhat` nhớ `info` của `update-available` và gán `autoUpdater.verifyUpdateCodeSignature` = `taoKiemChuKyCapNhat(...)`: tính sha512 tệp đã tải, kiểm chữ ký, ghi nhật ký `[cap-nhat] chu-ky <ketQua> version=<v> khoa=<mã>`, ghi kho trạng thái không gian `cap-nhat`, khóa `lan-kiem-cuoi` `{ luc, version, ketQua, khoa }`, gắn `chuKy` vào trạng thái cập nhật (kênh `check-for-updates` trả kèm trong `state`). Hằng `CHAN_KHI_SAI_CHU_KY = false` → hàm luôn trả `null` (cho cài). Không thêm kênh IPC.
  - `scripts/ky-ban-phat-hanh.js` (CI): đọc `dist/latest.yml` bằng `js-yaml`, tự tính sha512 tệp Setup và so với yml, ký bằng khóa riêng ở biến môi trường `UCP_KHOA_KY_ED25519` (PEM PKCS8), tự kiểm lại bằng khóa công khai nhúng trong app (khác `dung`, kể cả khi chưa dán khóa → lỗi "Khóa riêng không khớp khóa công khai nhúng trong app"), nối khối, đọc lại. Lỗi: một dòng tiếng Việt, thoát 1. Không in khóa riêng hay chữ ký.
  - `scripts/tao-khoa-ky.js --ra <tệp>` (chạy tay): tạo cặp khóa, ghi khóa riêng ra tệp; từ chối khi thiếu `--ra`, tệp đã có, hoặc tệp nằm trong kho git. Chỉ in khóa công khai và mã khóa.
- Vì sao electron-updater gọi hàm của ta: `NsisUpdater` sau khi tải và kiểm sha512 gọi `verifyUpdateCodeSignature(publisherNames, tệp)` chỉ khi `app-update.yml` của bản ĐANG CÀI có `publisherName`. `build.publish` nay có `publisherName: ["UP Media"]` (không phải chứng thư Windows: electron-builder chỉ ghi giá trị này vào `app-update.yml`; việc ký Authenticode dựa vào chứng thư `certificateFile`, `WIN_CSC_LINK`, `certificateSubjectName`, kho không có nên build không ký). Hệ quả: bản 2.3.x trở về trước không kiểm; kiểm bắt đầu từ lần cập nhật đầu tiên SAU khi máy đã chạy 2.4.x.
- CI (`.github/workflows/build-electron.yml`): build `--publish always` ra Release NHÁP (`releaseType: "draft"`) → bước "Ký bản phát hành" (`node scripts/ky-ban-phat-hanh.js`, Secret `UCP_KHOA_KY_ED25519`) → bước "Đưa latest.yml đã ký lên và công khai Release" (`gh release upload v<version> dist/latest.yml --clobber`, `gh release edit v<version> --draft=false --latest`; tag `v<version>` do electron-builder đặt) → Telegram. Bước nào lỗi thì Release còn nháp, máy khách không thấy.
- Khóa ở đâu: khóa công khai (chính + dự phòng) dán vào `KHOA_CONG_KHAI` trong `core/chu-ky-cap-nhat.js` (công khai, lên kho được). Khóa riêng chính chỉ ở GitHub Secret `UCP_KHOA_KY_ED25519`. Khóa riêng dự phòng Sếp cất ngoài máy. Không bao giờ commit khóa riêng; tạo khóa bằng `tao-khoa-ky.js` ra thư mục ngoài kho.
- Lần đầu bật (cần Sếp đồng ý): chạy `node scripts/tao-khoa-ky.js --ra <tệp ngoài kho>` hai lần (chính, dự phòng) → dán 2 khóa công khai vào `KHOA_CONG_KHAI` → đặt nội dung tệp khóa chính vào Secret `UCP_KHOA_KY_ED25519` → xóa tệp khóa chính trên máy sau khi đặt Secret; cất tệp dự phòng ngoài máy. Chưa dán khóa hoặc chưa đặt Secret thì bước ký lỗi và Release còn nháp (không phát hành).
- Xoay khóa: khóa chính lộ hoặc cần đổi → đặt khóa dự phòng làm Secret (các máy đã nhúng sẵn khóa dự phòng nên kiểm `dung` ngay), phát hành một bản thay `KHOA_CONG_KHAI.chinh` bằng khóa mới và bỏ khóa cũ, rồi đổi Secret về khóa chính mới; tạo khóa dự phòng mới ở bản sau. Không bao giờ bỏ khỏi app khóa đang ký bản phát hành hiện hành.
- Giai đoạn 2 (phiếu sau): đặt `CHAN_KHI_SAI_CHU_KY = true` (hàm trả chuỗi lỗi → electron-updater không cài) chỉ khi đã có ≥2 lần cập nhật liên tiếp trên máy thật kiểm ra `dung` (xem `nhat-ky/ucp.log` dòng `[cap-nhat] chu-ky dung` và `trang-thai/cap-nhat.json`).
- Test: `test/chuKyCapNhat.test.js` (ký, kiểm các trường hợp, `maKhoa`, `kyLatestYml` trên dist giả, dòng lệnh thiếu biến môi trường thoát 1, `namTrongKho`, tạo khóa ra tệp ngoài kho), `test/capNhat.test.js` (hàm kiểm với autoUpdater giả: đúng → `null` + `dung`; thiếu → `null` + `thieu-chu-ky`; hàm kiểm ném → `null` + `loi`; nhật ký, kho ném vẫn không ném). Khóa thử tạo trong bài, tệp thử trong thư mục tạm.
- Cần nghiệm thu: Release đầu tiên sau khi gộp có khối `ucpChuKy` trong `latest.yml` và không còn nháp; máy đang chạy 2.4.x cập nhật lên bản kế tiếp thì `ucp.log` có dòng `[cap-nhat] chu-ky dung`.
