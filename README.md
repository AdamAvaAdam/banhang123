# Tra cứu hàng hóa Việt Tuấn

Trang tĩnh (GitHub Pages, tên miền banhang.workshub.cloud): tìm kiếm, bộ lọc, thông số và chương trình giá.

- Nguồn: 3 tab Google Sheets đã xuất bản (Tồn, Giá–chương trình, Thông số) như app Sales Pro cũ. Link được mã hóa bằng mật khẩu đăng nhập (BOX trong `assets/app.js`, cách mã hóa ở `assets/lock.mjs`); đổi link hoặc mật khẩu thì tạo lại BOX bằng `seal()`.
- Nhập đúng mật khẩu một lần thì máy đó nhớ đến khi bấm Đăng xuất.
- Ghép theo mã: tồn cột D, thông số cột C, bảng giá mẫu 9 cột Bravo (Mã | Tên | Model | Giá gốc | CK | Giá cuối | Ngày | Mã CT | Ghi chú).
- Không đọc được Sheets thì hiện dữ liệu lần trước lưu trên máy.
- Kiểm thử: `node --test test/*.test.mjs`

## Link xem giá cho khách (Google Apps Script)
- Mã ở `apps-script/` (Code.gs + Xem.html), cài vào file Google Sheets: Tiện ích mở rộng → Apps Script → Triển khai → Ứng dụng web (Thực thi: Tôi; Truy cập: Bất kỳ ai). Dán địa chỉ /exec vào `LINK_API` trong `assets/app.js`.
- `KHOA` trong Code.gs = mã suy ra từ mật khẩu đăng nhập (không ghi mật khẩu); bản trong repo để trống.
- Khách thấy ngay tên hàng + giá (chuyển app thì che). Chưa mở: đóng sau 5 tiếng; đã mở: đóng sau 20 phút.
