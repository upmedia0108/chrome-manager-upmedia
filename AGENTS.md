# AGENTS.md — UP Core PM (up-core-pm, ucp)

Phân vai: luật chung UP v4.0 (file luật chung cấp máy: `~/.claude/CLAUDE.md`, `~/.gemini/GEMINI.md`, `~/.codex/AGENTS.md`). Không thấy luật chung UP trong ngữ cảnh thì đọc `tài-liệu/LUAT-CHUNG.md` trước khi làm (bản chép lúc khởi tạo, ghi số bản ở dòng đầu; cài lại luật chung không tự cập nhật bản này).
Tóm tắt: Claude (Opus) lập kế hoạch, viết phiếu, gọi Codex, kiểm, làm Git và gộp PR; Codex là người code duy nhất, chỉ sửa file và chạy lệnh kiểm khi Claude gọi, không chạy lệnh Git; Gemini chỉ nghiên cứu, không sửa file dự án. Sửa chưa đạt tối đa 2 vòng rồi Claude báo Sếp.
Riêng kho này: gộp PR có build là phát hành bản cài mới tới mọi máy công ty, nên Claude hỏi Sếp trước mỗi lần gộp đó (mục 5, 6).
Codex không điều khiển Chrome, trình duyệt, màn hình (Sếp chốt 11/12/2026): chỉ sửa mã, kiểm bằng lệnh; bước giao diện (mở app, bấm thử, chụp ảnh) ghi vào báo cáo cho Claude kiểm, hoặc thành bước nghiệm thu cho Sếp. Luật này áp dù phần khác của file ghi gì.
Loại dự án: app máy tính (Electron, Windows 10/11 x64) kèm cổng MCP cho Claude.
Khởi tạo: 11/12/2026 (chuyển sang Antigravity), lên mẫu v4.0 ngày 12/12/2026 · Người code: Codex

## 1. Mục tiêu
UP Core PM (tên cũ Chrome Manager by UP Media): phần mềm Windows quản lý nhiều hồ sơ Chrome cho nhân sự UP (tạo lối tắt, phân nhóm, mở đúng hồ sơ, kiểm đăng nhập mạng xã hội, quản lý tiện ích), kèm cổng MCP để Claude tìm và mở Chrome theo tên (theo `README.md`).

## 2. Phiếu và Git
- Phiếu: Issue của kho riêng tư `UP-Media-Agency/up-core-pm-phieu` (kho mã này Public, nên phiếu không để ở đây); nhật ký là lịch sử Issue, PR. Lệnh: `gh issue view <số> -R UP-Media-Agency/up-core-pm-phieu`.
- Không ghi vào kho mã, PR, lời commit: mã khóa, tên máy, tên nhân sự, email, thông tin nội bộ. Kho này ai cũng đọc được.
- Nhánh `phieu/<số>-<tên-ngắn>` Claude tạo từ `main` vừa kéo; Claude commit, đẩy, mở PR có số phiếu ở tiêu đề, gộp theo mục 5. Không ai đẩy thẳng `main`; hook `pre-push` trên máy chặn.
- Bản clone trong `D:\agv` (dời từ `D:\Vibe-coding\chrome-manager-upmedia*` ngày 12/12/2026): `D:\agv\up-core-pm` (bản của Claude), `D:\agv\up-core-pm-codex` (người code sửa file), `D:\agv\up-core-pm-kiem` (Claude kiểm).
- Lời commit tiếng Anh, nói WHAT và WHY, ghi số phiếu. Không ghi model id nội bộ.
- Luồng đẩy cũ (`day-len-github.bat`, `CAI-DAT-LAN-DAU.bat`, icon "Đẩy bản mới UP Media") đã gỡ ở phiếu 2; không dựng lại.

## 3. Lệnh kiểm
- App: `cd chrome-shortcut-manager`, `npm ci`, `npm test`; `node --check` mọi file JS đã đổi.
- Cổng MCP: `cd mcp-server`, `npm ci`, `npm test`. Sửa `chromeProfiles.js`, `accounts.js` của app thì chạy `npm run sync` trong `mcp-server/` rồi test lại.
- Bài `getOpenDirs` của mcp-server giả định máy không mở Chrome, nên lỗi khi Chrome đang mở. Lỗi giống hệt trên `main` thì không tính là lỗi của phiếu.
- PR không có check CI (CI chỉ chạy khi `main` đổi), nên lệnh kiểm trên máy là cửa chặn duy nhất trước khi gộp.
- Phần phụ thuộc Windows thật (UAC, registry, cookie SQLite, mở Chrome, khóa mở Chrome): ghi vào phiếu thành bước giao diện cho Claude, hoặc bước nghiệm thu cho Sếp.

## 4. Khóa và dữ liệu
- Không có khóa trong kho. Khóa Telegram nằm ở GitHub Secrets. Không commit `.env`, `credentials.json`, `token.json`, file cấu hình của app (`%APPDATA%\chrome-manager-upmedia\`), dữ liệu hồ sơ Chrome.
- Không nhúng mã CEO, mã khóa nào vào mã nguồn.

## 5. Lên bản thật
- Gộp PR vào `main` có đổi file ngoài tài liệu là phát hành: GitHub Actions đặt version `<major>.<minor>.<số lần chạy>`, chạy `npm test`, build .exe, tạo Release, electron-updater đưa bản mới tới mọi máy đã cài. PR chỉ đổi tài liệu (`**.md`, `.claude/**`) không build (`paths-ignore` trong workflow).
- PR có build: Claude hỏi Sếp trước khi gộp (một lượt, kèm đề xuất). PR chỉ đổi tài liệu: Claude tự gộp khi kiểm đạt.
- Trước khi gộp: Claude ghi bản Release đang chạy vào phiếu mục 8. Sau khi gộp: Claude kiểm lần chạy Actions đạt và Release mới có đủ Setup, Portable, `latest.yml`. Release mới phải có khối `ucpChuKy` trong `latest.yml` và không còn nháp. Sếp nghiệm thu trên một máy; phiếu cập nhật `chrome-shortcut-manager/DEPLOY_STATUS.md`.
- Bản mới hỏng: Claude mở PR hoàn tác (`git revert` commit gộp, nhánh `phieu/<số>-hoan-tac`), gộp ngay rồi báo Sếp. Bản hoàn tác có version cao hơn nên các máy tự cập nhật sang. Không đẩy thẳng `main`.
- Cổng MCP: Codex chạy `npm run pack` trong `mcp-server/` theo phiếu; Sếp tự tải file `.mcpb` lên Organization settings, Connectors.

## 6. Quy tắc riêng của loại
- Loại app máy tính chưa có bộ riêng. Mọi bước build, ký, phát hành bản cài là việc không đảo ngược được: Claude soạn bước, Sếp đồng ý từng lần (luật chung mục 4). Ở kho này bước đó là gộp PR có build (mục 5).
- `tài-liệu/GHI-CHÉP-LOẠI-MỚI.md`: mỗi lần làm một bước lần đầu (cài công cụ, build, ký, phát hành), Claude thêm một dòng trên nhánh của phiếu đang làm: ngày, bước, lệnh, nguồn tài liệu, kết quả, lỗi gặp.

## 7. Kỹ thuật (nguồn chân lý, không chép lại ở đây)
1. `CLAUDE.md` Mục 0 (trạng thái chuẩn) và các mục cập nhật mới nhất (13 trở đi). Khi mâu thuẫn, mục mới nhất đúng.
2. `chrome-shortcut-manager/preload.js`: danh sách IPC API (hợp đồng renderer và main).
3. `chrome-shortcut-manager/HANDOFF_V2.md`, `CHANGELOG.md`, `HISTORY.md`, `DEPLOY_STATUS.md`.
4. `mcp-server/README.md` và `CLAUDE.md` Mục 18 cho cổng MCP.
5. Checklist tài liệu cuối phiếu: `.claude/skills/ship-upmedia/SKILL.md` Mục 4 (phần commit, đẩy `main` ở skill đó không còn dùng).
6. `tài-liệu/KIEN-TRUC.md`: lõi, mô-đun, vai trò máy, kho trạng thái, cách thêm mô-đun (từ v2.1.0).

## 8. Ràng buộc không được vi phạm
- Brand UP Media trong app: xanh `#0E5A2A`, vàng `#FFE66D`, kem `#F5F0E8`; nút bo tròn; thanh caro dưới header; font Unbounded (tiêu đề) và Be Vietnam Pro (nội dung).
- Không xóa cookie, mật khẩu khi "Tối ưu dung lượng".
- Windows only; đường dẫn Chrome cứng (`Program Files`, `Program Files (x86)`).
- Chrome 130+ tắt CDP; Chrome 137+ chặn `--load-extension`.
- Khóa mở Chrome: lỗi đọc, ghi file khóa thì khóa toàn bộ, không bao giờ mở (CLAUDE.md Mục 20).

## 9. Xong một phiếu
Đủ khi: lệnh kiểm đạt; tài liệu đồng bộ theo checklist ở mục 7 (changelog trong app và `CHANGELOG.md`, `CLAUDE.md`, `README.md`, `HANDOFF_V2.md`, `DEPLOY_STATUS.md` khi cần); hàm logic mới có test trong `chrome-shortcut-manager/test/`.
