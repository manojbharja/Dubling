<?php
declare(strict_types=1);

function sendSecurityHeaders(): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '' && hash_equals(CORS_ALLOWED_ORIGIN, $origin)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token, X-Requested-With');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function jsonResponse(array $payload, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        jsonResponse(['error' => 'Invalid JSON payload'], 400);
    }
    return $decoded;
}

function sanitizeText(string $value, int $maxLength = 255): string
{
    $clean = trim(strip_tags($value));
    return mb_substr($clean, 0, $maxLength, 'UTF-8');
}

function getClientIp(): string
{
    return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
}

function checkRateLimit(string $bucketKey, int $maxRequests = 30, int $windowSeconds = 60): void
{
    $dir = sys_get_temp_dir() . '/aurelian_rate_limits';
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }

    $file = $dir . '/' . hash('sha256', $bucketKey) . '.json';
    $now = time();
    $fp = fopen($file, 'c+');
    if (!$fp) {
        return;
    }

    flock($fp, LOCK_EX);
    $contents = stream_get_contents($fp);
    $hits = $contents ? (json_decode($contents, true) ?: []) : [];
    $hits = array_values(array_filter($hits, static fn($ts) => is_int($ts) && ($now - $ts) < $windowSeconds));

    if (count($hits) >= $maxRequests) {
        flock($fp, LOCK_UN);
        fclose($fp);
        jsonResponse(['error' => 'Too many requests. Please wait a moment and try again.'], 429);
    }

    $hits[] = $now;
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($hits));
    flock($fp, LOCK_UN);
    fclose($fp);
}

function validateMutationOriginAndCsrf(?string $expectedCsrf = null): void
{
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        return;
    }

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $rawHost = $_SERVER['HTTP_X_FORWARDED_HOST'] ?? ($_SERVER['HTTP_HOST'] ?? '');
    $host = trim(explode(',', $rawHost)[0]);
    if ($origin !== '') {
        $originHost = parse_url($origin, PHP_URL_HOST);
        $expectedHost = explode(':', $host)[0];
        if ($expectedHost !== '' && $originHost !== $expectedHost && !hash_equals(CORS_ALLOWED_ORIGIN, $origin)) {
            jsonResponse(['error' => 'Invalid request origin'], 403);
        }
    }

    if ($expectedCsrf !== null) {
        $provided = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if ($provided === '' || !hash_equals($expectedCsrf, $provided)) {
            jsonResponse(['error' => 'Invalid or missing CSRF token'], 403);
        }
    }
}
