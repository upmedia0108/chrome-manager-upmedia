# Ghi chép loại mới: app máy tính (Electron)

Theo `~/.claude/khung-antigravity/loai-chua-co-bo.md`: mỗi lần làm một bước lần đầu (cài công cụ, build, ký, phát hành), Claude thêm một dòng ở cuối bảng. File này là nguồn để Skill Lab viết bộ riêng cho loại app máy tính.

| Ngày | Bước | Lệnh | Nguồn | Kết quả | Lỗi gặp |
|---|---|---|---|---|---|
| 12/12/2026 | Phát hành bản cài lần đầu theo luồng nhánh `phieu/` và PR (phiếu 1) | `gh pr merge 1 --squash`; GitHub Actions "Build Chrome Manager" tự chạy khi `main` đổi | `.github/workflows/build-electron.yml` (electron-builder, electron-updater) | v1.11.10 có Setup, Portable, `latest.yml`; Sếp nghiệm thu đạt trên một máy | Không |
| 12/12/2026 | Chuyển kho sang tổ chức, đổi tên hiển thị, bản cầu nối 2.0.0 | giữ appId, name, executableName; publish trỏ kho mới | GitHub chuyển hướng đường cũ | đã kiểm releases.atom, latest.yml ra 200 | Không |
