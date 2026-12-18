<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$action = $_GET['action'] ?? 'overview';

if ($action === 'public-settings') {
    $rows = $pdo->query('SELECT setting_key, setting_value FROM website_settings')->fetchAll();
    $settings = [];
    foreach ($rows as $r) {
        $settings[$r['setting_key']] = $r['setting_value'];
    }
    $cms = json_decode($settings['cms_json'] ?? '{}', true);
    jsonResponse([
        'site_name' => $settings['site_name'] ?? 'Aurelian Markets',
        'logo_url' => $settings['logo_url'] ?? '',
        'chart_data_source' => $settings['chart_data_source'] ?? 'binance_public',
        'default_symbol' => $settings['default_symbol'] ?? 'BTCUSDT',
        'default_theme' => $settings['default_theme'] ?? 'vip_dark',
        'ekyc_charge_amount' => max(0.0, (float)($settings['ekyc_charge_amount'] ?? 499)),
        'withdrawal_charge_amount' => max(0.0, (float)($settings['withdrawal_charge_amount'] ?? 250)),
        'support_email' => $settings['support_email'] ?? '',
        'support_phone' => $settings['support_phone'] ?? '',
        'support_telegram' => $settings['support_telegram'] ?? 'aurelian_support',
        'support_whatsapp' => $settings['support_whatsapp'] ?? '+912261280194',
        'support_hours' => $settings['support_hours'] ?? '',
        'banners' => json_decode($settings['banners_json'] ?? '[]', true) ?: [],
        'cms' => is_array($cms) ? $cms : new stdClass(),
    ]);
}

$user = requireAuthenticatedUser($pdo);
$userId = (int)$user['id'];

$txStmt = $pdo->prepare(
    'SELECT id, type, reference_code, amount, balance_before, balance_after, status, description, created_at
     FROM transactions WHERE user_id = :uid ORDER BY created_at DESC LIMIT 50'
);
$txStmt->execute([':uid' => $userId]);

$invStmt = $pdo->prepare(
    'SELECT i.id, i.plan_id, p.name AS plan_name, p.risk_level, i.amount, i.status, i.methodology_snapshot, i.started_at, i.matures_at, i.settled_amount
     FROM investments i
     INNER JOIN investment_plans p ON p.id = i.plan_id
     WHERE i.user_id = :uid ORDER BY i.created_at DESC'
);
$invStmt->execute([':uid' => $userId]);
$investments = $invStmt->fetchAll();

$activeInvested = 0.0;
foreach ($investments as $inv) {
    if ($inv['status'] === 'active') {
        $activeInvested += (float)$inv['amount'];
    }
}

$pendingDepStmt = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM deposits WHERE user_id = :uid AND status = "pending"');
$pendingDepStmt->execute([':uid' => $userId]);
$pendingDeposits = (float)$pendingDepStmt->fetch()['total'];

$pendingWdStmt = $pdo->prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM withdrawals WHERE user_id = :uid AND status = "pending"');
$pendingWdStmt->execute([':uid' => $userId]);
$pendingWithdrawals = (float)$pendingWdStmt->fetch()['total'];

jsonResponse([
    'user' => [
        'id' => $userId,
        'full_name' => $user['full_name'],
        'mobile_number' => $user['mobile_number'],
        'email' => $user['email'],
        'balance' => (float)$user['balance'],
        'kyc_status' => $user['kyc_status'],
        'withdrawal_fee_status' => $user['withdrawal_fee_status'] ?? 'none',
        'saved_payout_method_id' => isset($user['saved_payout_method_id']) ? (int)$user['saved_payout_method_id'] : null,
        'saved_bank_name' => $user['saved_bank_name'] ?? '',
        'saved_account_holder' => $user['saved_account_holder'] ?? '',
        'saved_account_number' => $user['saved_account_number'] ?? '',
        'saved_routing_ifsc' => $user['saved_routing_ifsc'] ?? '',
    ],
    'summary' => [
        'available_balance' => (float)$user['balance'],
        'active_invested' => $activeInvested,
        'pending_deposits' => $pendingDeposits,
        'pending_withdrawals' => $pendingWithdrawals,
    ],
    'transactions' => $txStmt->fetchAll(),
    'investments' => $investments,
]);
