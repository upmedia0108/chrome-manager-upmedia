# UP Core PM (up-core-pm, ucp)

Tên cũ: Chrome Manager by UP Media. Kho cũ upmedia0108/chrome-manager-upmedia đã chuyển sang UP-Media-Agency/up-core-pm (12/12/2026).

Phần mềm desktop Windows (Electron) quản lý nhiều Chrome profile: tạo shortcut, phân nhóm, ghim, kiểm tra đăng nhập mạng xã hội, quản lý tiện ích, xuất/nhập Excel, tối ưu dung lượng.

- **Mã nguồn ứng dụng:** thư mục [`chrome-shortcut-manager/`](chrome-shortcut-manager/)
- **Tài liệu kỹ thuật đầy đủ:** [`CLAUDE.md`](CLAUDE.md) (đọc Mục 0 trước)
- **Cổng MCP cho Claude (Claude tìm & mở Chrome theo tên):** [`mcp-server/README.md`](mcp-server/README.md) — file cài `mcp-server/dist/*.mcpb`
- **Phiên bản hiện tại:** v2.3.x (ký bản cài Ed25519, phiếu ucp-2b); số chính xác xem Release mới nhất trên GitHub (app tự cập nhật)

## Đưa thay đổi lên GitHub
Mọi thay đổi đi qua nhánh `phieu/` và PR theo [`AGENTS.md`](AGENTS.md) (mục 2, 5). Không đẩy thẳng `main`.

## Chạy / build cho developer
```bash
cd chrome-shortcut-manager
npm ci
npm start           # chạy thử
npm test            # unit test
npm run build:win   # build .exe (NSIS + Portable) → dist/
```

CI/CD: push lên nhánh `main` → GitHub Actions (windows-latest) tự bump version, `npm ci` + `npm test`, build `.exe`, tạo Release nháp, ký `latest.yml` bằng Ed25519 (secret `UCP_KHOA_KY_ED25519`), công khai Release, gửi Telegram (cần secrets `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`). Chi tiết ký: `CLAUDE.md` Mục 26.
