<?php
require __DIR__ . '/lib.php';

const SECTIONS = [
    'result' => 'Kết quả và bảng lô tô', 'lookup' => 'Tra cứu một số', 'gan' => 'Lâu chưa ra nhất', 'freq' => 'Ra nhiều nhất',
    'digits' => 'Tần suất từng chữ số', 'matrix' => 'Bảng tần suất 00–99', 'history' => 'Giải đặc biệt các kỳ gần đây',
];
const MODES = ['3cang' => '3 càng', 'de' => '2 số cuối ĐB', 'loto' => 'Lô tô'];

function h($s): string { return htmlspecialchars((string) $s, ENT_QUOTES, 'UTF-8'); }

function text(string $name, int $max): string
{
    $v = $_POST[$name] ?? '';
    if (!is_string($v) || !preg_match('//u', $v)) throw new RuntimeException('Dữ liệu gửi lên không hợp lệ.');
    preg_match('/^.{0,' . $max . '}/us', trim($v), $m);
    return $m[0];
}

function newPassword(): string
{
    $p = $_POST['password'] ?? '';
    if (!is_string($p) || strlen($p) < 8 || strlen($p) > 72) throw new RuntimeException('Mật khẩu cần từ 8 đến 72 ký tự.');
    return password_hash($p, PASSWORD_DEFAULT);
}

function login(): void
{
    session_regenerate_id(true);
    $_SESSION['admin'] = privateConfig()['password'];
}

header('Cache-Control: no-store');
header('X-Frame-Options: DENY');
header('X-Robots-Tag: noindex');
header("Content-Security-Policy: default-src 'self'; img-src data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
session_name('xsmb');
session_set_cookie_params(['httponly' => true, 'samesite' => 'Strict', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
session_start();
$_SESSION['csrf'] = $_SESSION['csrf'] ?? bin2hex(random_bytes(16));

$private = privateConfig();
$isSetup = !isset($private['password']);
// Đổi mật khẩu thì mọi phiên đăng nhập cũ đều hết hiệu lực.
$isAdmin = !$isSetup && hash_equals($private['password'], (string) ($_SESSION['admin'] ?? ''));

// Trang thống kê hỏi: người xem có phải admin không, đã có key Claude chưa.
if (isset($_GET['ai'])) {
    header('Content-Type: application/json; charset=utf-8');
    echo toJson($isAdmin ? ['admin' => true, 'csrf' => $_SESSION['csrf'], 'ready' => !empty($private['claude_key']), 'model' => $private['claude_model'] ?? 'claude-opus-5-6'] : ['admin' => false]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    header('Content-Type: application/json; charset=utf-8');
    try {
        if (!is_string($_POST['csrf'] ?? null) || !hash_equals($_SESSION['csrf'], $_POST['csrf'])) throw new RuntimeException('Phiên đã hết hạn. Tải lại trang.');
        $action = $_POST['action'] ?? '';
        $out = [];
        if ($isSetup) {
            if ($action !== 'setup') throw new RuntimeException('Cần tạo mật khẩu trước.');
            savePrivate(['password' => newPassword(), 'api_key' => text('api_key', 200)]);
            login();
        } elseif ($action === 'login') {
            $fails = $private['fails'] ?? 0;
            if ($fails >= 5 && time() < ($private['fail_at'] ?? 0) + 60) throw new RuntimeException('Sai quá nhiều lần. Đợi 1 phút rồi thử lại.');
            if (!is_string($_POST['password'] ?? null) || !password_verify($_POST['password'], $private['password'])) {
                savePrivate(['fails' => $fails + 1, 'fail_at' => time()]);
                throw new RuntimeException('Sai mật khẩu.');
            }
            if ($fails) savePrivate(['fails' => 0]);
            login();
        } elseif (!$isAdmin) {
            throw new RuntimeException('Phiên đã hết hạn. Tải lại trang.');
        } else {
            session_write_close();
            @set_time_limit(120);
            switch ($action) {
                case 'logout':
                    session_start();
                    session_destroy();
                    break;
                case 'data':
                    $out = updatePage(max(1, (int) ($_POST['page'] ?? 1)));
                    break;
                case 'check':
                    $v = latestVersion();
                    $out = ['new' => $v['sha'] !== ($private['version'] ?? ''), 'message' => $v['message'], 'date' => $v['date']];
                    break;
                case 'code':
                    $out = updateCode();
                    break;
                case 'key':
                    $key = text('api_key', 200);
                    if ($key === '') throw new RuntimeException('Chưa nhập API key.');
                    if (preg_match('/[^\x21-\x7e]/', $key)) throw new RuntimeException('API key có ký tự không hợp lệ.');
                    savePrivate(['api_key' => $key]);
                    break;
                case 'claude':
                    $key = text('claude_key', 300) ?: ($private['claude_key'] ?? '');
                    $model = text('claude_model', 40);
                    if ($key === '') throw new RuntimeException('Chưa nhập API key Claude.');
                    if (preg_match('/[^\x21-\x7e]/', $key)) throw new RuntimeException('API key có ký tự không hợp lệ.');
                    if (!isset(CLAUDE_MODELS[$model])) throw new RuntimeException('Model không hợp lệ.');
                    checkClaude($key, $model);
                    savePrivate(['claude_key' => $key, 'claude_model' => $model]);
                    break;
                case 'ai':
                    streamClaude(is_string($_POST['payload'] ?? null) ? $_POST['payload'] : '');
                    break;
                case 'password':
                    if (!is_string($_POST['old'] ?? null) || !password_verify($_POST['old'], $private['password'])) throw new RuntimeException('Mật khẩu hiện tại không đúng.');
                    savePrivate(['password' => newPassword()]);
                    session_start();
                    login();
                    break;
                case 'config':
                    $mode = text('defaultMode', 10);
                    writeFile(DATA . '/config.json', toJson([
                        'title' => text('title', 80) ?: 'Thống kê XSMB',
                        'notice' => text('notice', 500),
                        'defaultMode' => isset(MODES[$mode]) ? $mode : '3cang',
                        'defaultRange' => min(max((int) text('defaultRange', 6), 10), 10000),
                        'historyDays' => min(max((int) text('historyDays', 6), 30), 10000),
                        'sections' => array_map(function ($k) { return isset($_POST["s_$k"]); }, array_combine(array_keys(SECTIONS), array_keys(SECTIONS))),
                    ], JSON_PRETTY_PRINT) . "\n");
                    break;
                default:
                    throw new RuntimeException('Yêu cầu không hợp lệ.');
            }
        }
        echo toJson(['ok' => true] + $out);
    } catch (Throwable $e) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => $e->getMessage()], JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
    }
    exit;
}

if ($isAdmin) {
    $config = readJson(DATA . '/config.json', []);
    $results = readJson(DATA . '/results.json', ['draws' => []]);
    $latest = $results['draws'][0][0] ?? null;
}
?>
<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf" content="<?= h($_SESSION['csrf']) ?>">
  <title>Admin XSMB</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="assets/style.css?v=12">
</head>
<body>
<div class="wrap admin">
  <header class="top"><h1>Admin</h1><a href="./">Xem thống kê</a></header>
<?php if ($isSetup): ?>
  <section class="card">
    <h2>Cài đặt lần đầu</h2>
    <form data-action="setup">
      <div class="fields">
        <label>Tạo mật khẩu admin (ít nhất 8 ký tự)<input type="password" name="password" minlength="8" maxlength="72" required autocomplete="new-password"></label>
        <label>API key của xosoapi.online<input type="password" name="api_key" maxlength="200" autocomplete="off"></label>
      </div>
      <button class="primary">Hoàn tất</button>
      <p class="msg" role="status"></p>
    </form>
  </section>
<?php elseif (!$isAdmin): ?>
  <section class="card">
    <h2>Đăng nhập</h2>
    <form data-action="login">
      <div class="fields"><label>Mật khẩu<input type="password" name="password" required autofocus autocomplete="current-password"></label></div>
      <button class="primary">Đăng nhập</button>
      <p class="msg" role="status"></p>
    </form>
  </section>
<?php else: ?>
  <section class="card">
    <div class="row between"><h2>Kết quả XSMB</h2><button id="logout">Đăng xuất</button></div>
    <p class="sub" id="dataInfo"><?= $latest ? 'Kỳ mới nhất: ' . h(date('d/m/Y', strtotime($latest))) . '. Đang có ' . number_format(count($results['draws']), 0, ',', '.') . ' kỳ.' : 'Chưa có dữ liệu.' ?></p>
    <button class="primary update" id="data">Lấy kết quả mới</button>
    <p class="msg" id="dataMsg" role="status"></p>
  </section>

  <section class="card">
    <h2>Phiên bản trang web</h2>
    <p class="sub" id="codeInfo">Đang kiểm tra bản mới trên GitHub…</p>
    <button class="primary update" id="code">Update từ GitHub</button>
    <p class="msg" id="codeMsg" role="status"></p>
    <p class="sub">Chỉ thay code. Kết quả, cài đặt, mật khẩu và API key được giữ nguyên.</p>
  </section>

  <section class="card">
    <h2>Cài đặt trang</h2>
    <form data-action="config" data-done="Đã lưu.">
      <div class="fields">
        <label>Tiêu đề<input name="title" required maxlength="80" value="<?= h($config['title'] ?? '') ?>"></label>
        <label>Thông báo đầu trang (để trống nếu không cần)<textarea name="notice" rows="2" maxlength="500"><?= h($config['notice'] ?? '') ?></textarea></label>
        <div class="two">
          <label>Loại thống kê mặc định<select name="defaultMode"><?php foreach (MODES as $k => $name): ?><option value="<?= h($k) ?>"<?= $k === ($config['defaultMode'] ?? '3cang') ? ' selected' : '' ?>><?= h($name) ?></option><?php endforeach ?></select></label>
          <label>Số kỳ thống kê mặc định<input name="defaultRange" type="number" min="10" max="10000" required value="<?= h($config['defaultRange'] ?? 100) ?>"></label>
        </div>
        <label>Số ngày lịch sử cần lưu<input name="historyDays" type="number" min="30" max="10000" required value="<?= h($config['historyDays'] ?? 3650) ?>"></label>
        <p class="sub">Nếu tăng số này, bấm “Lấy kết quả mới” để tải thêm. Mỗi 100 ngày tốn 1 lượt gọi API (gói miễn phí có 100 lượt/ngày).</p>
        <div><h3>Các phần hiển thị</h3><?php foreach (SECTIONS as $k => $name): ?><label class="check"><input type="checkbox" name="s_<?= h($k) ?>"<?= ($config['sections'][$k] ?? true) ? ' checked' : '' ?>> <?= h($name) ?></label><?php endforeach ?></div>
      </div>
      <button class="primary">Lưu cài đặt</button>
      <p class="msg" role="status"></p>
    </form>
  </section>

  <section class="card">
    <h2>API key</h2>
    <form data-action="key" data-done="Đã lưu API key." data-reset>
      <div class="fields"><label><?= empty($private['api_key']) ? 'Chưa có key. Nhập key' : 'Đã có key. Nhập key mới nếu muốn đổi' ?><input type="password" name="api_key" required maxlength="200" autocomplete="off"></label></div>
      <button>Lưu API key</button>
      <p class="msg" role="status"></p>
    </form>
  </section>

  <section class="card">
    <h2>AI Claude</h2>
    <p class="sub">Dùng cho mục “Hỏi AI” ở trang thống kê, chỉ admin đã đăng nhập mới hỏi được. Tạo key tại <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">platform.claude.com</a> (tính tiền theo lượt dùng, tách riêng với gói claude.ai). Nên đặt mức chi tối đa ở đó.</p>
    <form data-action="claude" data-done="Key hợp lệ, đã lưu.">
      <div class="fields">
        <label><?= empty($private['claude_key']) ? 'Chưa có key. Nhập key' : 'Đã có key. Để trống nếu chỉ đổi model' ?><input type="password" name="claude_key" maxlength="300" autocomplete="off"<?= empty($private['claude_key']) ? ' required' : '' ?>></label>
        <label>Model<select name="claude_model"><?php foreach (CLAUDE_MODELS as $k => $name): ?><option value="<?= h($k) ?>"<?= $k === ($private['claude_model'] ?? 'claude-opus-5-6') ? ' selected' : '' ?>><?= h($name) ?></option><?php endforeach ?></select></label>
      </div>
      <button>Lưu và kiểm tra</button>
      <p class="msg" role="status"></p>
    </form>
  </section>

  <section class="card">
    <h2>Tự động lấy kết quả mỗi tối</h2>
    <p class="sub">Trong aaPanel, vào Cron, thêm tác vụ Shell Script, chạy hằng ngày lúc 18:45 giờ Việt Nam, với lệnh:</p>
    <code><?= h(PHP_BINDIR . '/php ' . escapeshellarg(__DIR__ . '/cron.php')) ?></code>
  </section>

  <section class="card">
    <h2>Đổi mật khẩu</h2>
    <form data-action="password" data-done="Đã đổi mật khẩu." data-reset>
      <div class="fields two">
        <label>Mật khẩu hiện tại<input type="password" name="old" required autocomplete="current-password"></label>
        <label>Mật khẩu mới<input type="password" name="password" minlength="8" maxlength="72" required autocomplete="new-password"></label>
      </div>
      <button>Đổi mật khẩu</button>
      <p class="msg" role="status"></p>
    </form>
  </section>
<?php endif ?>
</div>
<script type="module" src="assets/admin.js?v=12"></script>
</body>
</html>
