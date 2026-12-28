<?php
// Hàm dùng chung cho admin.php và cron.php. Hỗ trợ PHP 7.4 trở lên.

const REPO = 'duongit2795/3cangxsmb';
const API = 'https://xosoapi.online/api/v1/vietnam/draws';
const DATA = __DIR__ . '/data';
const PAGE_SIZE = 100;
// mã giải => [số lượng, số chữ số]: tổng cộng 27 số mỗi kỳ
const PRIZES = ['db' => [1, 5], 'g1' => [1, 5], 'g2' => [2, 5], 'g3' => [6, 5], 'g4' => [4, 4], 'g5' => [6, 4], 'g6' => [3, 3], 'g7' => [4, 2]];
// Các file code mà nút Update được phép ghi. Thư mục data/ không bao giờ bị đụng tới.
const CODE_REQUIRED = ['index.html', 'admin.php', 'cron.php', 'lib.php', 'assets/app.js', 'assets/admin.js', 'assets/stats.js', 'assets/dom.js', 'assets/g7.js', 'assets/cau.js', 'assets/lo.js', 'assets/ai.js', 'assets/style.css'];
const CODE_PATTERN = '~^([a-z0-9-]+\.html|admin\.php|cron\.php|lib\.php|README\.md|assets/[A-Za-z0-9_-]+\.(js|css|svg|png))$~D';

class HttpError extends RuntimeException {}

/** Ghi qua file tạm rồi đổi tên, để người xem không bao giờ đọc phải file dở dang. */
function writeFile(string $path, string $content): void
{
    $tmp = $path . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (@file_put_contents($tmp, $content) !== strlen($content)) {
        @unlink($tmp);
        throw new RuntimeException('Không ghi được vào ' . dirname($path) . '. Kiểm tra chủ sở hữu thư mục phải là www.');
    }
    chmod($tmp, 0644);
    if (!@rename($tmp, $path)) {
        @unlink($tmp);
        throw new RuntimeException("Không ghi được file $path. Kiểm tra chủ sở hữu thư mục phải là www.");
    }
    if (function_exists('opcache_invalidate')) @opcache_invalidate($path, true);
}

function readJson(string $path, array $default): array
{
    if (!is_file($path)) return $default;
    $data = json_decode((string) file_get_contents($path), true);
    if (!is_array($data)) throw new RuntimeException('File bị hỏng: ' . basename($path));
    return $data;
}

function toJson($value, int $flags = 0): string
{
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR | $flags);
}

// Mật khẩu (đã băm) và API key. Dòng PHP đầu file chặn việc mở trực tiếp từ trình duyệt.
const PRIVATE_FILE = DATA . '/private.php';
const PRIVATE_GUARD = "<?php http_response_code(404); exit; ?>\n";

function privateConfig(): array
{
    if (!is_file(PRIVATE_FILE)) return [];
    $data = json_decode(substr((string) file_get_contents(PRIVATE_FILE), strlen(PRIVATE_GUARD)), true);
    if (!is_array($data)) throw new RuntimeException('File data/private.php bị hỏng.');
    return $data;
}

function savePrivate(array $changes): void
{
    // Mã hóa <, > để nội dung không thể tạo thành thẻ PHP.
    writeFile(PRIVATE_FILE, PRIVATE_GUARD . toJson(array_merge(privateConfig(), $changes), JSON_HEX_TAG));
}

function lock()
{
    $h = fopen(DATA . '/.lock', 'c');
    if (!$h) throw new RuntimeException('Không ghi được thư mục data. Kiểm tra chủ sở hữu phải là www.');
    @chmod(DATA . '/.lock', 0666); // cron chạy bằng root, web chạy bằng www
    if (!flock($h, LOCK_EX | LOCK_NB)) throw new RuntimeException('Đang có một lượt cập nhật khác chạy. Thử lại sau.');
    return $h;
}

function httpGet(string $url, array $headers = []): string
{
    $c = curl_init($url);
    curl_setopt_array($c, [
        CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
        CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 50,
        CURLOPT_USERAGENT => 'xsmb-stats', CURLOPT_HTTPHEADER => $headers,
    ]);
    $body = curl_exec($c);
    $status = curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    $error = curl_error($c);
    $host = parse_url($url, PHP_URL_HOST);
    if ($body === false) throw new HttpError("Không kết nối được $host: $error");
    if ($status !== 200) throw new HttpError("$host trả về lỗi $status.", $status);
    return $body;
}

/** Trả về "27 số cách nhau bởi dấu cách", hoặc null nếu kỳ quay chưa đủ giải. */
function drawNumbers(array $draw): ?string
{
    $all = [];
    foreach (PRIZES as $code => [$count, $len]) {
        $values = $draw['prizes'][$code] ?? null;
        if (!is_array($values) || count($values) !== $count) return null;
        foreach ($values as $v) {
            if (!is_string($v) || strlen($v) !== $len || !ctype_digit($v)) return null;
            $all[] = $v;
        }
    }
    return implode(' ', $all);
}

/**
 * Lấy một trang kết quả và gộp vào data/results.json.
 * Trả về ['more' => còn trang cần tải, 'latest' => ngày mới nhất, 'total' => số kỳ, 'added' => số kỳ mới].
 */
function updatePage(int $page): array
{
    $key = privateConfig()['api_key'] ?? '';
    if ($key === '') throw new RuntimeException('Chưa có API key. Nhập ở mục API key trong trang admin.');
    $lock = lock();
    try {
        $body = json_decode(httpGet(API . '?region=MB&limit=' . PAGE_SIZE . "&page=$page", ["X-API-Key: $key"]), true);
    } catch (HttpError $e) {
        if (in_array($e->getCode(), [401, 403], true)) throw new HttpError('API key sai hoặc không có quyền.', $e->getCode());
        if ($e->getCode() === 429) throw new HttpError('Đã hết lượt gọi API. Thử lại sau.', 429);
        throw $e;
    }
    if (!is_array($body['data'] ?? null)) throw new RuntimeException('API trả về dữ liệu không đúng định dạng.');

    $old = readJson(DATA . '/results.json', ['updatedAt' => null, 'historyFrom' => null, 'draws' => []]);
    $days = min(max((int) (readJson(DATA . '/config.json', [])['historyDays'] ?? 3650), 30), 10000);
    $cutoff = gmdate('Y-m-d', time() - $days * 86400);
    // historyFrom = null: lịch sử đang tải dở, cần tải tiếp tới hết.
    $complete = $old['historyFrom'] !== null && $old['historyFrom'] <= $cutoff;
    $draws = array_column($old['draws'], 1, 0);
    $before = count($draws);

    $lastDate = '';
    foreach ($body['data'] as $d) {
        $lastDate = substr((string) ($d['date'] ?? ''), 0, 10);
        if (!preg_match('/^\d{4}-\d\d-\d\d$/D', $lastDate)) throw new RuntimeException('API trả về ngày không đúng định dạng.');
        $overlap = isset($draws[$lastDate]);
        $numbers = drawNumbers($d);
        if ($numbers !== null) $draws[$lastDate] = $numbers;
    }
    $added = count($draws) - $before;
    $done = !$body['data'] || ($complete && $overlap) || $lastDate <= $cutoff || $page >= ($body['meta']['last_page'] ?? PHP_INT_MAX);

    krsort($draws);
    $rows = [];
    foreach ($draws as $date => $numbers) if ($date >= $cutoff) $rows[] = [$date, $numbers];
    $historyFrom = !$done ? null : ($complete ? $old['historyFrom'] : $cutoff);
    if ($rows !== $old['draws'] || $historyFrom !== $old['historyFrom']) {
        writeFile(DATA . '/results.json', '{"updatedAt":"' . gmdate('Y-m-d\TH:i:s\Z') . '","historyFrom":' . toJson($historyFrom)
            . ",\"draws\":[\n" . implode(",\n", array_map('toJson', $rows)) . "\n]}\n");
    }
    flock($lock, LOCK_UN);
    return ['more' => !$done, 'latest' => $rows[0][0] ?? null, 'total' => count($rows), 'added' => $added];
}

const CLAUDE_API = 'https://api.anthropic.com/v1';
const CLAUDE_MODELS = [
    'claude-opus-5-6' => 'Opus 5.6: giỏi nhất ($4 / $20 mỗi triệu token vào / ra)',
    'claude-sonnet-5-6' => 'Sonnet 5.6: cân bằng ($2 / $10)',
    'claude-haiku-5-5' => 'Haiku 5.5: rẻ nhất ($0,1 / $0,5)',
];

function claudeHeaders(string $key): array
{
    return ["x-api-key: $key", 'anthropic-version: 2026-10-21', 'content-type: application/json'];
}

function claudeError(int $status, string $detail): string
{
    $known = [
        401 => 'API key Claude sai hoặc đã bị thu hồi.',
        402 => 'Tài khoản Claude API có vấn đề thanh toán. Kiểm tra mục Billing ở platform.claude.com.',
        403 => 'API key Claude không có quyền dùng model này.',
        404 => 'Tài khoản không dùng được model này. Chọn model khác.',
        429 => 'Đã chạm giới hạn lượt dùng hoặc mức chi của Claude API. Thử lại sau.',
        529 => 'Claude đang quá tải. Thử lại sau ít phút.',
    ];
    return $known[$status] ?? "Claude trả về lỗi $status" . ($detail === '' ? '.' : ": $detail");
}

/** Kiểm tra key và model bằng một lượt gọi không tốn tiền. */
function checkClaude(string $key, string $model): void
{
    try {
        httpGet(CLAUDE_API . "/models/$model", claudeHeaders($key));
    } catch (HttpError $e) {
        if ($e->getCode() === 0) throw $e;
        throw new RuntimeException(claudeError($e->getCode(), ''));
    }
}

/**
 * Chuyển câu hỏi tới Claude và truyền thẳng câu trả lời (SSE) về trình duyệt.
 * Trình duyệt giữ hội thoại và chạy các công cụ thống kê; API key chỉ nằm ở máy chủ.
 */
function streamClaude(string $payload): void
{
    $private = privateConfig();
    if (empty($private['claude_key'])) throw new RuntimeException('Chưa có API key Claude. Nhập trong trang admin.');
    if (strlen($payload) > 3000000) throw new RuntimeException('Hội thoại quá dài. Bấm “Hội thoại mới”.');
    $in = json_decode($payload); // giữ dạng object để {} không bị đổi thành []
    if (!is_object($in) || !is_string($in->system ?? null) || !is_array($in->tools ?? null) || !is_array($in->messages ?? null)) {
        throw new RuntimeException('Dữ liệu gửi lên không hợp lệ.');
    }
    $model = isset(CLAUDE_MODELS[$private['claude_model'] ?? '']) ? $private['claude_model'] : 'claude-opus-5-6';
    $request = [
        'model' => $model, 'max_tokens' => 32000, 'stream' => true,
        'cache_control' => ['type' => 'ephemeral'],
        'output_config' => ['effort' => 'medium'],
        'system' => $in->system, 'tools' => $in->tools, 'messages' => $in->messages,
    ];
    $headers = claudeHeaders($private['claude_key']);
    if ($model !== 'claude-haiku-5-5') { // Haiku không hỗ trợ
        $request['fallbacks'] = 'default';
        $headers[] = 'anthropic-beta: server-side-fallback-2026-07-01';
    }

    @set_time_limit(600);
    ignore_user_abort(true); // để PHP không thoát ngang mà bỏ ngỏ kết nối tới Claude (vẫn bị tính tiền)
    @ini_set('zlib.output_compression', '0');
    while (ob_get_level()) ob_end_clean();
    $error = '';
    $started = false;
    $c = curl_init(CLAUDE_API . '/messages');
    curl_setopt_array($c, [
        CURLOPT_POST => true, CURLOPT_POSTFIELDS => toJson($request), CURLOPT_HTTPHEADER => $headers,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => 600,
        CURLOPT_USERAGENT => 'xsmb-stats',
        CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$error, &$started) {
            if (curl_getinfo($c, CURLINFO_RESPONSE_CODE) !== 200) {
                $error .= $chunk;
                return strlen($chunk);
            }
            if (!$started) {
                $started = true;
                header('Content-Type: text/event-stream; charset=utf-8');
                header('X-Accel-Buffering: no'); // nginx không gom lại rồi mới gửi
            }
            echo $chunk;
            flush();
            return connection_aborted() ? 0 : strlen($chunk); // người dùng bấm Dừng thì ngắt luôn
        },
    ]);
    $ok = curl_exec($c);
    $status = curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    if ($started) exit; // trình duyệt tự nhận ra luồng bị ngắt giữa chừng
    if (!$ok) throw new RuntimeException('Không kết nối được Claude: ' . curl_error($c));
    $detail = json_decode($error, true)['error']['message'] ?? '';
    throw new RuntimeException(claudeError($status, is_string($detail) ? $detail : ''));
}

/** Bản code mới nhất trên nhánh mặc định của GitHub. */
function latestVersion(): array
{
    try {
        $c = json_decode(httpGet('https://api.github.com/repos/' . REPO . '/commits/HEAD', ['Accept: application/vnd.github+json']), true);
    } catch (HttpError $e) {
        if (in_array($e->getCode(), [403, 429], true)) throw new HttpError('GitHub đang giới hạn lượt truy cập. Thử lại sau 1 giờ.');
        if ($e->getCode() === 404) throw new HttpError('Không tìm thấy repo trên GitHub. Repo phải ở chế độ công khai.');
        throw $e;
    }
    if (!preg_match('/^[0-9a-f]{40}$/D', $c['sha'] ?? '')) throw new RuntimeException('GitHub trả về dữ liệu không đúng định dạng.');
    return ['sha' => $c['sha'], 'message' => strtok($c['commit']['message'], "\n"), 'date' => $c['commit']['committer']['date']];
}

/** Tải code từ GitHub và ghi đè các file code. Giữ nguyên data/ (kết quả, cài đặt, mật khẩu). */
function updateCode(): array
{
    if (!class_exists('ZipArchive')) throw new RuntimeException('PHP thiếu extension zip. Cài trong aaPanel: App Store > PHP > Install extensions.');
    $lock = lock();
    $version = latestVersion();
    $tmp = DATA . '/code.' . bin2hex(random_bytes(4)) . '.tmp';
    $files = [];
    try {
        writeFile($tmp, httpGet('https://codeload.github.com/' . REPO . '/zip/' . $version['sha']));
        $zip = new ZipArchive();
        if ($zip->open($tmp) !== true) throw new RuntimeException('File tải từ GitHub bị lỗi.');
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $path = explode('/', $zip->getNameIndex($i), 2)[1] ?? ''; // bỏ thư mục gốc trong zip
            if (!preg_match(CODE_PATTERN, $path)) continue;
            $content = $zip->getFromIndex($i);
            if ($content === false) throw new RuntimeException("Không đọc được $path trong file tải về.");
            $files[$path] = $content;
        }
        $zip->close();
    } finally { @unlink($tmp); }
    foreach (CODE_REQUIRED as $path) if (($files[$path] ?? '') === '') throw new RuntimeException("Bản trên GitHub thiếu file $path nên không cập nhật.");
    foreach ($files as $path => $content) writeFile(__DIR__ . "/$path", $content);
    savePrivate(['version' => $version['sha']]);
    flock($lock, LOCK_UN);
    return $version;
}
