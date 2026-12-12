# TRẠNG THÁI TRIỂN KHAI — UP Core PM (tên cũ Chrome Manager by UP Media)

> Ghi lại bản nào ĐÃ CÀI & NGHIỆM THU trên máy thật. Cập nhật file này **mỗi lần cài bản mới** để phân biệt "đã build trên CI" (repo/Release) với "đã dùng thật" (máy owner).
> Bản mới nhất trên repo/Release **không đồng nghĩa** đã được nghiệm thu.

## Bản đang dùng thật tại UP Media

| Ngày cài | Version | Commit | Release | Máy | Người nghiệm thu | Kết quả |
|----------|---------|--------|---------|-----|------------------|---------|
| _(chưa ghi)_ | v1.8.49 | _(n/a)_ | v1.8.49 | Máy owner | Sếp | ✅ Đã dùng để force-install cookie extension (Web Store ID) thành công |
| 11/08/2026 | **v1.8.56** | `13a9b25` | v1.8.56 | Máy owner | Sếp | ✅ Đã cài & nghiệm thu — **mọi chức năng đều khả dụng** |
| _(chờ)_ | **v1.9.0** | _(repo mới)_ | _(chờ CI)_ | Máy owner | — | ⏳ CHƯA nghiệm thu — build đầu tiên trên repo riêng `chrome-manager-upmedia`; cần test: ghim profile, box so sánh quét, Basic/Pro, chống mở trùng (Win 11 24H2) |
| 12/12/2026 | **v1.11.10** | `5664a68` | v1.11.10 | Máy công ty | Sếp | Đạt — phiếu 1 (chỉ đổi tài liệu, mã app như v1.11.9) |
| 12/12/2026 | **v2.0.17** | `dd79bbd` | v2.0.17 | Máy chủ | Sếp | Đạt — đã cài và nghiệm thu bản UP Core PM 2.0 |
| 12/12/2026 | **v2.1.18** | `e46555c` | v2.1.18 | Máy chủ | Sếp | Đạt — phiếu ucp-2a (lõi + mô-đun): mở app đủ thẻ, mở Chrome, khóa bằng mã, Social còn sau khi mở lại, xuất Excel |
| 12/12/2026 | **v2.2.19** | `3b57360` | v2.2.19 | Máy chủ | Sếp | Đạt — phiếu ucp-3 (mô-đun Hạn mức hsa): nút Hạn mức hsa hiện ở máy chủ, bảng đọc đủ dòng, "Mở bảng hsa" mở lại bảng ở rìa màn hình |
| _(chờ)_ | **v2.4.x** | _(chờ gộp)_ | _(chờ CI)_ | Máy chủ + một máy con | — | ⏳ CHƯA nghiệm thu — phiếu ucp-8 (mô-đun Thông số máy), xem mục dưới |

## Chờ nghiệm thu: v2.3.0 — mô-đun Thông số máy (phiếu ucp-8)

- [ ] Máy chủ: cập nhật app, thấy nút Thông số máy (biểu tượng màn hình) ở thanh trên; bấm vào tự đọc, hiện đủ nhóm (Máy, Windows, CPU, RAM, Ổ cứng, Phân vùng, Card màn hình, Pin), mức chung hợp lý với máy
- [ ] "Sao chép báo cáo" → dán vào Fiine ra đúng báo cáo (tiếng Việt có dấu, đầu dòng gạch)
- [ ] "Lưu file ra Desktop" → có tệp `Thông số máy - <tên máy> - <ngày>.txt` trên Desktop, mở bằng Notepad đọc đúng dấu
- [ ] Một máy con: cũng thấy nút và đọc được (mô-đun chạy ở cả hai vai trò)

## Hạng mục cần nghiệm thu trên Windows thật (bản v1.8.50 → v1.8.56)

Đánh dấu `[x]` khi đã test đạt trên máy thật. **Nghiệm thu tại v1.8.56 (11/08/2026): mọi chức năng khả dụng.**

- [x] Tự nâng quyền Administrator (UAC hiện lên, chọn Yes → app chạy elevated; chọn No → vẫn chạy thường)
- [x] Gõ tiếng Việt (Unikey) ổn định khi app chạy quyền Admin
- [x] Toàn bộ phím tắt: Ctrl+F/N/O/G/T/L/Q/R/D, Ctrl+~, Esc
- [x] Chống mở trùng Chrome (mở sẵn profile → quét lại / mở lại KHÔNG mở cửa sổ trùng)
- [x] Typeahead nhóm/danh mục con (gõ để lọc + tạo mới, đồng bộ sidebar)
- [x] Bấm vùng trắng thẻ để mở Chrome
- [x] Menu "Chức năng" (Tạo shortcut / Tối ưu dung lượng / Đóng Chrome)
- [x] 2 icon header (Phím tắt hover popover + Tiện ích UP Media mở link Store)
- [x] Copy/Dán trong ô cookie vẫn hoạt động (sau khi rút gọn menu app)
- [ ] Luồng nhập tiện ích ngoài store (self-host CRX) — _chưa test riêng, không nằm trong nhóm nghiệm thu v1.8.56_

## ⚠️ Ghi chú: tag Release cũ trỏ SAI commit (đã biết — quyết định KHÔNG sửa)

Default branch của repo không phải `main` (là một nhánh `claude/*`), nên các tag `v1.8.26`–`v1.8.56` bị GitHub gắn vào **commit ngoài main** (vd commit "Document online quiz…"), không phải commit bump version.

- **File `.exe` đính kèm mỗi Release vẫn ĐÚNG & chạy được** — chỉ "Source code (zip)" trên trang Release là trỏ sai.
- **Commit nguồn ĐÚNG của từng bản = commit `chore: bump version to vX` trên `main`.** Bản đang dùng thật: **v1.8.56 = `13a9b25`** (xem bảng đầu file).
- Đã sửa workflow (`target_commitish` trỏ commit bump trên main) → **từ v1.8.57 trở đi tag tự trỏ đúng.**
- Quyết định (11/08/2026): **giữ nguyên tag cũ** (phương án pragmatic) — không rollback theo tag cũ; nếu cần checkout source bản cũ thì dùng commit bump tương ứng trên `main`, không dùng tag.

## Cách lấy thông tin điền bảng
- **Version/Release:** xem tag Release mới nhất trên GitHub, hoặc số version ở header app (bấm để xem lịch sử).
- **Commit:** `git log -1 --oneline` tại thời điểm build (hoặc dòng cuối trong Release).
