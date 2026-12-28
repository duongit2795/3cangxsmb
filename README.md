# Thống kê XSMB

Trang thống kê XSMB chạy bằng PHP (7.4 trở lên), dữ liệu từ [xosoapi.online](https://xosoapi.online/docs).

## Cài trên aaPanel

1. **Website > Add site**: thêm tên miền, chọn PHP 7.4 trở lên, không cần database.
2. **Files**: mở thư mục của site, chọn tải file từ URL (Remote download) và dán:

   `https://raw.githubusercontent.com/duongit2795/3cangxsmb/HEAD/install.php`

   Sau đó mở `https://TENMIEN/install.php` và bấm **Cài đặt**. File này tự xóa khi xong.
3. Trang tự chuyển sang `admin.php`: tạo mật khẩu và nhập API key ngay. Ai mở trước sẽ là người tạo mật khẩu.
4. **Cron**: thêm tác vụ Shell Script chạy mỗi tối, lệnh có sẵn trong trang admin.

Từ lần sau, bấm **Update từ GitHub** trong trang admin.

## Hỏi AI

Mục **Hỏi AI** dùng Claude API để trả lời câu hỏi và nghiên cứu cầu. Tạo key ở [platform.claude.com](https://platform.claude.com/settings/keys) rồi nhập trong trang admin, mục “AI Claude”. Chi phí tính theo lượt dùng, nên chỉ admin đã đăng nhập mới hỏi được.

Hội thoại nằm trong trình duyệt và mất khi tải lại trang. Claude tra số liệu bằng các công cụ trong `assets/ai.js`, chạy trên cùng các hàm của trang thống kê. Key chỉ nằm ở máy chủ, trong `data/private.php`.

## Cấu trúc

- `index.html`, `assets/`: trang thống kê.
- `admin.php`: trang quản trị. `lib.php`: lấy kết quả và cập nhật code. `cron.php`: tự lấy kết quả.
- `data/results.json`, `data/config.json`: kết quả và cài đặt. `data/private.php`: mật khẩu đã băm và các API key, không đưa lên GitHub.

Quên mật khẩu: xóa `data/private.php` rồi mở lại `admin.php`.

Khi sửa file trong `assets/`, tăng số `?v=` ở `index.html`, `admin.php` và các dòng `import`, vì aaPanel cho trình duyệt giữ file js/css cũ 12 giờ.
