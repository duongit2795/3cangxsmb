<?php
// Cài đặt lần đầu: đặt file này vào thư mục gốc của site, mở TENMIEN/install.php rồi bấm Cài đặt.
// Tải toàn bộ code từ GitHub, sau đó tự xóa và chuyển sang admin.php để tạo mật khẩu.

const INSTALL_ZIP = 'https://codeload.github.com/duongit2795/3cangxsmb/zip/HEAD';
const INSTALL_FILES = '~^([a-z0-9-]+\.html|admin\.php|cron\.php|lib\.php|README\.md|assets/[A-Za-z0-9_-]+\.(js|css|svg|png)|data/(results|config)\.json)$~D';
const INSTALL_REQUIRED = ['index.html', 'admin.php', 'cron.php', 'lib.php', 'assets/app.js', 'assets/admin.js', 'assets/stats.js', 'assets/dom.js', 'assets/g7.js', 'assets/cau.js', 'assets/lo.js', 'assets/ai.js', 'assets/style.css', 'data/results.json', 'data/config.json'];

function install()
{
    $c = curl_init(INSTALL_ZIP);
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 90, CURLOPT_USERAGENT => 'xsmb-stats']);
    $body = curl_exec($c);
    $status = curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    if ($body === false) throw new RuntimeException('Không kết nối được GitHub: ' . curl_error($c));
    if ($status !== 200) throw new RuntimeException("GitHub trả về lỗi $status. Repo phải ở chế độ công khai.");

    $tmp = __DIR__ . '/install.' . bin2hex(random_bytes(4)) . '.tmp';
    $files = [];
    try {
        if (@file_put_contents($tmp, $body) !== strlen($body)) throw new RuntimeException('Không ghi được file. Kiểm tra quyền thư mục và dung lượng ổ đĩa.');
        $zip = new ZipArchive();
        if ($zip->open($tmp) !== true) throw new RuntimeException('File tải từ GitHub bị lỗi. Thử lại.');
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $parts = explode('/', $zip->getNameIndex($i), 2); // bỏ thư mục gốc trong zip
            if (isset($parts[1]) && preg_match(INSTALL_FILES, $parts[1])) $files[$parts[1]] = $zip->getFromIndex($i);
        }
        $zip->close();
    } finally {
        @unlink($tmp);
    }
    foreach (INSTALL_REQUIRED as $path) if (empty($files[$path])) throw new RuntimeException("Bản trên GitHub thiếu file $path.");

    foreach (['assets', 'data'] as $dir) if (!is_dir(__DIR__ . "/$dir") && !@mkdir(__DIR__ . "/$dir", 0755)) throw new RuntimeException("Không tạo được thư mục $dir.");
    // Ghi lib.php cuối cùng: có file này nghĩa là đã cài xong.
    uksort($files, function ($a, $b) { return ($a === 'lib.php') <=> ($b === 'lib.php'); });
    foreach ($files as $path => $content) {
        $to = __DIR__ . "/$path";
        if (strpos($path, 'data/') === 0 && is_file($to)) continue; // giữ dữ liệu đã có
        if (@file_put_contents($to, $content) !== strlen($content)) throw new RuntimeException("Không ghi được $path. Kiểm tra chủ sở hữu file phải là www.");
    }
}

$installed = is_file(__DIR__ . '/lib.php');
$problems = [];
if (PHP_VERSION_ID < 70400) $problems[] = 'Cần PHP 7.4 trở lên, site đang dùng PHP ' . PHP_VERSION . '. Đổi trong Website > tên miền > PHP version.';
foreach (['curl', 'zip'] as $ext) if (!extension_loaded($ext)) $problems[] = "PHP thiếu extension $ext. Cài trong App Store > PHP > Install extensions.";
if (!is_writable(__DIR__)) $problems[] = 'PHP không ghi được vào thư mục site. Trong Files, đổi chủ sở hữu thư mục này thành www.';

$error = '';
if (!$installed && !$problems && $_SERVER['REQUEST_METHOD'] === 'POST') {
    @set_time_limit(120);
    try {
        install();
        @unlink(__FILE__);
        header('Location: admin.php', true, 303);
        exit;
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
}
header('Cache-Control: no-store');
?>
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Cài đặt XSMB</title>
  <style>
    :root { color-scheme: light dark; }
    body { font: 16px/1.5 system-ui, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 20px; }
    button { width: 100%; min-height: 54px; border: 0; border-radius: 8px; background: #2370cd; color: #fff; font: 600 18px system-ui, sans-serif; cursor: pointer; }
    button:disabled { opacity: .6; }
    .err { border: 1px solid #dc3c3d; border-radius: 8px; padding: 10px 14px; }
  </style>
</head>
<body>
  <h1>Cài đặt XSMB</h1>
<?php if ($installed): ?>
  <p>Trang đã được cài. Vào <a href="admin.php">trang admin</a>. Bạn có thể xóa file <b>install.php</b>.</p>
<?php elseif ($problems): ?>
  <p>Cần sửa các mục sau rồi tải lại trang:</p>
  <ul class="err"><?php foreach ($problems as $p): ?><li><?= htmlspecialchars($p) ?></li><?php endforeach ?></ul>
<?php else: ?>
  <p>Máy chủ đã đủ điều kiện. Bấm nút để tải code và dữ liệu từ GitHub. Xong sẽ chuyển sang bước tạo mật khẩu.</p>
<?php if ($error !== ''): ?>  <p class="err"><?= htmlspecialchars($error) ?></p><?php endif ?>
  <form method="post" onsubmit="this.b.disabled=true;this.b.textContent='Đang cài đặt…'"><button name="b">Cài đặt</button></form>
<?php endif ?>
</body>
</html>
