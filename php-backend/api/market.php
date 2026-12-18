<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$allowedSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
$allowedIntervals = ['1m', '5m', '15m', '1h', '4h', '1d'];

$symbol = strtoupper((string)($_GET['symbol'] ?? 'BTCUSDT'));
$interval = (string)($_GET['interval'] ?? '15m');
if (!in_array($symbol, $allowedSymbols, true)) {
    $symbol = 'BTCUSDT';
}
if (!in_array($interval, $allowedIntervals, true)) {
    $interval = '15m';
}

$srcStmt = $pdo->prepare('SELECT setting_value FROM website_settings WHERE setting_key = "chart_data_source" LIMIT 1');
$srcStmt->execute();
$sourceSetting = $srcStmt->fetchColumn() ?: 'binance_public';

$candles = [];
$isSimulated = false;
$activeSource = 'Demo Simulated Feed';

if ($sourceSetting === 'binance_public') {
    $url = "https://api.binance.com/api/v3/klines?symbol=" . urlencode($symbol) . "&interval=" . urlencode($interval) . "&limit=80";
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_USERAGENT => 'AurelianMarkets/1.0',
    ]);
    $raw = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($raw !== false && $httpCode === 200) {
        $rows = json_decode($raw, true);
        if (is_array($rows) && count($rows) > 0) {
            foreach ($rows as $r) {
                $candles[] = [
                    'time' => (int)$r[0],
                    'open' => (float)$r[1],
                    'high' => (float)$r[2],
                    'low' => (float)$r[3],
                    'close' => (float)$r[4],
                    'volume' => (float)$r[5],
                ];
            }
            $activeSource = 'Binance Public Market Data API';
        }
    }
}

if ($candles === []) {
    $isSimulated = true;
    $activeSource = $sourceSetting === 'demo_simulated'
        ? 'Demo Mode (Configured by Admin)'
        : 'Demo Mode (Upstream API Unreachable)';

    $base = match ($symbol) {
        'ETHUSDT' => 3240.0,
        'SOLUSDT' => 178.0,
        default => 92450.0,
    };
    $stepSec = match ($interval) {
        '1m' => 60,
        '5m' => 300,
        '15m' => 900,
        '1h' => 3600,
        '4h' => 14400,
        '1d' => 86400,
    };
    $now = time();
    $price = $base;
    for ($i = 79; $i >= 0; $i--) {
        $ts = ($now - $i * $stepSec) * 1000;
        $seed = crc32($symbol . ':' . $interval . ':' . intdiv($now - $i * $stepSec, $stepSec));
        $delta = (($seed % 200) - 98) / 10000.0 * $price;
        $open = $price;
        $close = max($price * 0.5, $open + $delta);
        $wick = abs($open - $close) * 0.65 + $price * 0.0012;
        $candles[] = [
            'time' => $ts,
            'open' => round($open, 2),
            'high' => round(max($open, $close) + $wick, 2),
            'low' => round(min($open, $close) - $wick, 2),
            'close' => round($close, 2),
            'volume' => round(120 + ($seed % 400), 2),
        ];
        $price = $close;
    }
}

$first = $candles[0];
$last = $candles[count($candles) - 1];
$changePct = $first['open'] > 0 ? (($last['close'] - $first['open']) / $first['open']) * 100 : 0;

jsonResponse([
    'symbol' => $symbol,
    'interval' => $interval,
    'source' => $activeSource,
    'is_simulated' => $isSimulated,
    'price' => $last['close'],
    'change_pct' => round($changePct, 2),
    'high_24h' => max(array_column($candles, 'high')),
    'low_24h' => min(array_column($candles, 'low')),
    'candles' => $candles,
]);
