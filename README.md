# Thống kê XSMB

Trang thống kê XSMB chạy bằng PHP (7.4 trở lên), dữ liệu từ [xosoapi.online](https://xosoapi.online/docs).

## Cài trên aaPanel

1. **Website > Add site**: thêm tên miền, chọn PHP 7.4 trở lên, không cần database.
2. **Terminal**: chạy lệnh sau, thay `TENMIEN` bằng tên thư mục của site.

   ```sh
   cd /www/wwwroot/TENMIEN && curl -fsSL https://github.com/duongit2795/3cangxsmb/archive/HEAD.tar.gz | tar xz --strip-components=1 && chown -R www:www assets data *.php *.html . 2>/dev/null; ls
   ```

3. Mở ngay `https://TENMIEN/admin.php` để tạo mật khẩu và nhập API key. Ai mở trước sẽ là người tạo mật khẩu.
4. **Cron**: thêm tác vụ Shell Script chạy mỗi tối, lệnh có sẵn trong trang admin.

Lệnh ở bước 2 chỉ dùng cho lần cài đầu, vì nó ghi đè `data/`. Từ lần sau, bấm **Update từ GitHub** trong trang admin.

## Cấu trúc

- `index.html`, `assets/`: trang thống kê.
- `admin.php`: trang quản trị. `lib.php`: lấy kết quả và cập nhật code. `cron.php`: tự lấy kết quả.
- `data/results.json`, `data/config.json`: kết quả và cài đặt. `data/private.php`: mật khẩu đã băm và API key, không đưa lên GitHub.

Quên mật khẩu: xóa `data/private.php` rồi mở lại `admin.php`.
