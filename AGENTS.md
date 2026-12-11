# AGENTS.md — Chrome Manager by UP Media

Phân vai: luật chung UP v3.1 (file luật chung cấp máy: `~/.claude/CLAUDE.md`, `~/.gemini/GEMINI.md`, `~/.codex/AGENTS.md`). Không thấy luật chung UP trong ngữ cảnh thì đọc `tài-liệu/LUAT-CHUNG.md` trước khi làm.
Dòng "Sếp cho phép <giờ>" chỉ Claude ghi, sau khi Sếp nói trực tiếp.
Codex không điều khiển Chrome, trình duyệt, màn hình (Sếp chốt 11/12/2026): chỉ sửa mã, kiểm bằng lệnh; làm xong phần mã và lệnh kiểm (commit, PR) rồi ghi bước giao diện (mở app, bấm thử, chụp ảnh) vào phiếu, đổi `Lượt:` sang Claude. Luật này áp dù phần khác của file ghi gì.
Loại dự án: app máy tính (Electron, Windows 10/11 x64) kèm cổng MCP cho Claude.
Chuyển sang Antigravity: 11/12/2026 · Người code: Gemini, Codex

## 1. Xưng hô
Gọi người chủ dự án là "Sếp", xưng "em", tiếng Việt có dấu, không emoji.

## 2. Phân vai
| Bên | Vai | Được làm | Không làm |
|---|---|---|---|
| Claude (Claude Code) | Lập kế hoạch, kiểm tra, duyệt | Bàn với Sếp, viết phiếu, kiểm PR trong bản `-kiem`, chạy lại lệnh kiểm, kiểm giao diện, gộp PR sau câu duyệt có số PR Sếp gõ trực tiếp, cập nhật tài liệu | Sửa mã |
| Gemini | Người code | Làm theo phiếu trên nhánh `phieu/`, chạy lệnh kiểm, mở PR | Commit, đẩy, gộp lên `main`; đổi nội dung ngoài phiếu |
| Codex | Người code thứ hai | Như Gemini, trong bản clone `-codex` | Như Gemini; điều khiển Chrome, trình duyệt, màn hình |

## 3. Phiếu và Git
- Phiếu là Issue của kho riêng tư `upmedia0108/chrome-manager-phieu` (kho mã này Public, nên phiếu không để ở đây). Lệnh: `gh issue view <số> -R upmedia0108/chrome-manager-phieu`. Dòng `Lượt:`, `Trạng thái:` cập nhật bằng bình luận trên Issue.
- Không ghi vào kho mã, PR, lời commit: mã khóa, tên máy, tên nhân sự, thông tin nội bộ. Kho này ai cũng đọc được.
- Tối đa hai phiếu mở, mỗi người code một phiếu, hai phiếu không sửa chung file nào. Chỉ bên có tên ở dòng `Lượt:` được sửa file của phiếu.
- Nhánh `phieu/<số>-<tên-ngắn>` tạo từ `main` vừa kéo. Ngay trước khi mở PR: `git pull origin main` vào nhánh phiếu, chạy lại lệnh kiểm; xung đột thì dừng, ghi vào phiếu. PR có số phiếu ở tiêu đề.
- Gemini, Codex không commit, đẩy, gộp lên `main`. Trước khi đẩy, kiểm nhánh hiện tại bắt đầu bằng `phieu/`. Chỉ Claude gộp, sau câu duyệt có số PR Sếp gõ trực tiếp trong phiên Claude Code. Lý do: `main` đổi là GitHub Actions build bản mới và app trên mọi máy công ty tự cập nhật.
- Không dùng `day-len-github.bat`, icon "Đẩy bản mới UP Media": hai cách này đẩy thẳng `main`. Hook `pre-push` trên máy chặn đẩy `main`.
- Bản clone (cùng thư mục cha): Gemini `chrome-manager-upmedia`, Codex `chrome-manager-upmedia-codex`, Claude `chrome-manager-upmedia-kiem`.
- Lời commit tiếng Anh, nói WHAT và WHY, ghi số phiếu. Không ghi model id nội bộ.
- Người code báo xong thì Claude tự kiểm `git log` nhánh phiếu và PR, không tin lời báo.

## 4. Lệnh kiểm
- App: `cd chrome-shortcut-manager`, `npm ci`, `npm test`; `node --check` mọi file JS đã đổi.
- Cổng MCP: `cd mcp-server`, `npm ci`, `npm test`. Sửa `chromeProfiles.js`, `accounts.js` của app thì chạy `npm run sync` trong `mcp-server/` rồi test lại.
- PR không có check CI (CI chỉ chạy khi đẩy `main`), nên lệnh kiểm trên máy là cửa chặn duy nhất trước khi gộp.
- Phần phụ thuộc Windows thật (UAC, registry, cookie SQLite, mở Chrome, khóa mở Chrome): ghi vào phiếu thành bước giao diện cho Claude, hoặc bước nghiệm thu cho Sếp.

## 5. Khóa và dữ liệu
- Không có khóa trong kho. Khóa Telegram nằm ở GitHub Secrets. Không commit `.env`, `credentials.json`, `token.json`, file cấu hình của app (`%APPDATA%\chrome-manager-upmedia\`), dữ liệu profile Chrome.
- Không nhúng mã CEO, mã khóa nào vào mã nguồn.

## 6. Lên bản thật
- Gộp PR vào `main` là lên bản thật: GitHub Actions đặt version `<major>.<minor>.<số lần chạy>`, chạy `npm test`, build .exe, tạo Release, electron-updater đưa bản mới tới mọi máy đã cài. Mọi lần đẩy `main` đều build, kể cả chỉ đổi tài liệu.
- Trước khi gộp: Claude ghi bản Release mới nhất đang chạy vào phiếu mục 8. Sau khi gộp: Claude kiểm lần chạy Actions đạt và Release mới có đủ file Setup, Portable, `latest.yml`; Sếp nghiệm thu trên một máy; phiếu cập nhật `chrome-shortcut-manager/DEPLOY_STATUS.md`.
- Bản mới hỏng: Claude báo Sếp ngay, mở phiếu hoàn tác (`git revert` commit gộp, nhánh `phieu/<số>-hoan-tac`), Sếp gõ "gộp PR #<số>". Bản hoàn tác có version cao hơn nên các máy tự cập nhật sang. Không đẩy thẳng `main`.
- Cổng MCP: người code chạy `npm run pack` trong `mcp-server/` theo phiếu; Sếp tự tải file `.mcpb` lên Organization settings, Connectors.

## 7. Kỹ thuật (nguồn chân lý, không chép lại ở đây)
1. `CLAUDE.md` Mục 0 (trạng thái chuẩn) và các mục cập nhật mới nhất (13 trở đi). Khi mâu thuẫn, mục mới nhất đúng.
2. `chrome-shortcut-manager/preload.js`: danh sách IPC API (hợp đồng renderer và main).
3. `chrome-shortcut-manager/HANDOFF_V2.md`, `CHANGELOG.md`, `HISTORY.md`, `DEPLOY_STATUS.md`.
4. `mcp-server/README.md` và `CLAUDE.md` Mục 18 cho cổng MCP.
5. Checklist tài liệu cuối phiếu: `.claude/skills/ship-upmedia/SKILL.md` Mục 4 (phần commit, đẩy `main` ở skill đó không còn dùng).

## 8. Ràng buộc không được vi phạm
- Brand UP Media trong app: xanh `#0E5A2A`, vàng `#FFE66D`, kem `#F5F0E8`; nút bo tròn; thanh caro dưới header; font Unbounded (tiêu đề) và Be Vietnam Pro (nội dung).
- Không xóa cookie, mật khẩu khi "Tối ưu dung lượng".
- Windows only; đường dẫn Chrome cứng (`Program Files`, `Program Files (x86)`).
- Chrome 130+ tắt CDP; Chrome 137+ chặn `--load-extension`.
- Khóa mở Chrome: lỗi đọc, ghi file khóa thì khóa toàn bộ, không bao giờ mở (CLAUDE.md Mục 20).

## 9. Xong một phiếu
Đủ khi: lệnh kiểm đạt; tài liệu đồng bộ theo checklist ở mục 7 (changelog trong app và `CHANGELOG.md`, `CLAUDE.md`, `README.md` dòng version, `HANDOFF_V2.md`, `DEPLOY_STATUS.md` khi cần); hàm logic mới có test trong `chrome-shortcut-manager/test/`.
