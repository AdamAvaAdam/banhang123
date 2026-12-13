# Trang bán hàng Việt Tuấn (banhang.workshub.cloud)

Tra tồn – giá (ghép 3 tab Google Sheets như app Sales Pro cũ), lọc, copy báo giá Zalo và tạo **link báo giá riêng có hạn** cho từng khách.

## Chạy trên VPS
Trong Terminal (root) của máy chủ:

    curl -fsSL https://raw.githubusercontent.com/AdamAvaAdam/banhang123/main/deploy/install.sh | bash

Bộ cài: kiểm thử → cài vào `/opt/vt-banhang` (dịch vụ `vt-banhang`, cổng 127.0.0.1:8790) → thêm khối `banhang.workshub.cloud` vào Caddy → in **mã cài đặt lần đầu**. Chạy lại lệnh để cập nhật; dữ liệu ở `/var/lib/vt-banhang` được giữ.

Cần bản ghi DNS A `banhang` → IP máy chủ (Mắt Bão → workshub.cloud).

## Lần đầu
1. Mở https://banhang.workshub.cloud → nhập mã cài đặt, tạo tài khoản quản trị.
2. Quản trị → Nguồn dữ liệu: dán 3 link Sheets "Xuất bản lên web → CSV" (Giá–chương trình, Tồn, Thông số).
3. Quản trị → Tài khoản: thêm nhân viên bán hàng (máy tạo mật khẩu tạm).

## Nguồn dữ liệu
- Giá–chương trình: 9 cột Bravo `Mã | Tên | Model | Giá gốc | Chiết khấu | Giá cuối | Ngày | Mã CT | Ghi chú` (dò theo tiêu đề nếu có).
- Tồn: cột A mã, cột D tồn. Thông số: cột A mã, cột C thông số.
- Máy chủ đọc lại sau mỗi 5 phút (chỉnh được); lỗi thì dùng dữ liệu lần trước và báo trên trang.

## Link báo giá riêng
- Giá trong link = giá lúc tạo, lấy từ dữ liệu máy chủ (không tin giá trình duyệt gửi).
- Hết hạn / thu hồi: máy chủ không trả giá nữa (HTTP 410). Tên khách in chìm khắp trang.
- Ghi chú "Không gửi giá cho khách" bị chặn; "Báo mồm" hỏi xác nhận, phần chữ "báo mồm" không hiện cho khách. Mã nội bộ không hiện cho khách.
- Ghi lượt mở (giờ, IP, điện thoại/máy tính, trong Zalo).

## Kiểm thử
    cd server && node --test test/*.test.mjs
