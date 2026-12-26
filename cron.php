<?php
// Tự lấy kết quả mỗi tối. Chạy bằng Cron của aaPanel: php cron.php
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/lib.php';

try {
    for ($page = 1, $tries = 0; ; ) {
        try {
            $r = updatePage($page);
        } catch (HttpError $e) {
            if (in_array($e->getCode(), [401, 403], true) || ++$tries >= 3) throw $e;
            echo $e->getMessage(), " Thử lại sau 61 giây.\n";
            sleep(61);
            continue;
        }
        if (!$r['more']) break;
        $page++;
        $tries = 0;
        sleep(7); // gói FREE: 10 request/phút
    }
    echo date('c'), " Xong. Kỳ mới nhất {$r['latest']}, có {$r['total']} kỳ.\n";
} catch (Throwable $e) {
    echo date('c'), ' LỖI: ', $e->getMessage(), "\n";
    exit(1);
}
