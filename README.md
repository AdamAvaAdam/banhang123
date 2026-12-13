# Tra cứu hàng hóa Việt Tuấn

Trang tĩnh (GitHub Pages, tên miền banhang.workshub.cloud): tìm kiếm, bộ lọc, thông số và chương trình giá.

- Nguồn: 3 tab Google Sheets đã xuất bản (Tồn, Giá–chương trình, Thông số) như app Sales Pro cũ. Link được mã hóa bằng mật khẩu đăng nhập (BOX trong `assets/app.js`, cách mã hóa ở `assets/lock.mjs`); đổi link hoặc mật khẩu thì tạo lại BOX bằng `seal()`.
- Nhập đúng mật khẩu một lần thì máy đó nhớ đến khi bấm Đăng xuất.
- Ghép theo mã: tồn cột D, thông số cột C, bảng giá mẫu 9 cột Bravo (Mã | Tên | Model | Giá gốc | CK | Giá cuối | Ngày | Mã CT | Ghi chú).
- Không đọc được Sheets thì hiện dữ liệu lần trước lưu trên máy.
- Kiểm thử: `node --test test/*.test.mjs`
