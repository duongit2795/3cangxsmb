# Thống kê XSMB

Trang tĩnh chạy trên GitHub Pages, dữ liệu từ [xosoapi.online](https://xosoapi.online/docs).

- `index.html`: xem kết quả và thống kê (3 càng, 2 số cuối đặc biệt, lô tô).
- `admin.html`: nút Update và cài đặt trang.
- `.github/workflows/update.yml`: lấy dữ liệu, lưu vào `data/results.json`, xuất bản trang. Chạy khi bấm Update và tự chạy mỗi tối.

## Cài đặt một lần

1. **API key**: Settings > Secrets and variables > Actions > New repository secret. Tên `XOSO_API_KEY`, giá trị là key của bạn.
2. **Pages**: Settings > Pages > Source chọn **GitHub Actions**.
3. **Token cho trang admin**: tạo [fine-grained token](https://github.com/settings/personal-access-tokens/new), chỉ chọn repo này, quyền **Actions** và **Contents** là *Read and write*.
4. Mở `admin.html` trên trang Pages, đăng nhập bằng token, bấm **Update**.

Không ghi API key hoặc token vào code: repo này công khai.

## Chạy thử trên máy

```sh
XOSO_API_KEY=... node scripts/update.mjs
python3 -m http.server 8000
```
