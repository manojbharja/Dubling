<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET' && $action === 'bootstrap-status') {
    $count = (int)$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
    jsonResponse(['needs_setup' => $count === 0]);
}

if ($method === 'POST' && $action === 'bootstrap') {
    validateMutationOriginAndCsrf(null);
    $count = (int)$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
    if ($count > 0) {
        jsonResponse(['error' => 'Administrator account is already initialized.'], 403);
    }

    $body = getJsonBody();
    $username = preg_replace('/[^a-zA-Z0-9_.-]/', '', (string)($body['username'] ?? ''));
    $email = filter_var(trim((string)($body['email'] ?? '')), FILTER_VALIDATE_EMAIL);
    $password = (string)($body['password'] ?? '');

    if (strlen($username) < 3 || $email === false || strlen($password) < 8) {
        jsonResponse(['error' => 'Provide a valid username, email, and password (min 8 chars).'], 422);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO admins (username, email, password_hash, role, is_active) VALUES (:u, :e, :h, "super_admin", 1)'
    );
    $stmt->execute([':u' => $username, ':e' => $email, ':h' => password_hash($password, PASSWORD_DEFAULT)]);
    $adminId = (int)$pdo->lastInsertId();
    logAdminAction($pdo, $adminId, 'ADMIN_BOOTSTRAP', 'admin', (string)$adminId, 'Initial super_admin account created.');

    $session = createSessionRecord($pdo, null, $adminId, false);
    setSessionCookie('am_admin_session', $session['token'], $session['ttl']);
    jsonResponse([
        'token' => $session['token'],
        'csrfToken' => $session['csrfToken'],
        'admin' => ['id' => $adminId, 'username' => $username, 'email' => $email, 'role' => 'super_admin'],
    ], 201);
}

if ($method === 'POST' && $action === 'login') {
    checkRateLimit('admin_login:' . getClientIp(), 10, 300);
    validateMutationOriginAndCsrf(null);
    $body = getJsonBody();
    $username = sanitizeText((string)($body['username'] ?? ''), 64);
    $password = (string)($body['password'] ?? '');

    $stmt = $pdo->prepare('SELECT * FROM admins WHERE username = :u LIMIT 1');
    $stmt->execute([':u' => $username]);
    $admin = $stmt->fetch();

    if (!$admin || (int)$admin['is_active'] !== 1 || !password_verify($password, $admin['password_hash'])) {
        jsonResponse(['error' => 'Invalid administrator credentials.'], 401);
    }

    $pdo->prepare('UPDATE admins SET last_login_at = UTC_TIMESTAMP() WHERE id = :id')->execute([':id' => $admin['id']]);
    $session = createSessionRecord($pdo, null, (int)$admin['id'], false);
    setSessionCookie('am_admin_session', $session['token'], $session['ttl']);
    logAdminAction($pdo, (int)$admin['id'], 'ADMIN_LOGIN', 'admin', (string)$admin['id'], 'Admin signed in.');

    jsonResponse([
        'token' => $session['token'],
        'csrfToken' => $session['csrfToken'],
        'admin' => ['id' => (int)$admin['id'], 'username' => $admin['username'], 'email' => $admin['email'], 'role' => $admin['role']],
    ]);
}

if ($method === 'POST' && $action === 'logout') {
    $token = extractBearerOrCookieToken('am_admin_session');
    if ($token !== null) {
        $pdo->prepare('DELETE FROM user_sessions WHERE session_token_hash = :h')->execute([':h' => hash('sha256', $token)]);
    }
    clearSessionCookie('am_admin_session');
    jsonResponse(['message' => 'Admin logged out.']);
}

$admin = requireAuthenticatedAdmin($pdo);
$adminId = (int)$admin['id'];

if ($method === 'GET' && $action === 'me') {
    jsonResponse([
        'csrfToken' => $admin['csrf_token'],
        'admin' => ['id' => $adminId, 'username' => $admin['username'], 'email' => $admin['email'], 'role' => $admin['role']],
    ]);
}

if ($method === 'GET' && $action === 'overview') {
    $stats = [
        'total_users' => (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(),
        'active_users' => (int)$pdo->query('SELECT COUNT(*) FROM users WHERE status = "active"')->fetchColumn(),
        'total_deposits' => (float)$pdo->query('SELECT COALESCE(SUM(amount), 0) FROM deposits WHERE status = "approved"')->fetchColumn(),
        'total_withdrawals' => (float)$pdo->query('SELECT COALESCE(SUM(amount), 0) FROM withdrawals WHERE status = "approved"')->fetchColumn(),
        'pending_withdrawals' => (int)$pdo->query('SELECT COUNT(*) FROM withdrawals WHERE status = "pending"')->fetchColumn(),
        'total_transactions' => (int)$pdo->query('SELECT COUNT(*) FROM transactions')->fetchColumn(),
    ];

    $users = $pdo->query('SELECT id, full_name, mobile_number, email, balance, status, block_reason, kyc_status, withdrawal_fee_status, created_at FROM users ORDER BY created_at DESC')->fetchAll();
    $plans = $pdo->query('SELECT * FROM investment_plans ORDER BY sort_order ASC, id ASC')->fetchAll();
    $deposits = $pdo->query('SELECT d.*, u.full_name AS user_name, u.mobile_number, pm.name AS payment_method_name FROM deposits d INNER JOIN users u ON u.id = d.user_id INNER JOIN payment_methods pm ON pm.id = d.payment_method_id ORDER BY d.created_at DESC')->fetchAll();
    $withdrawals = $pdo->query('SELECT w.*, u.full_name AS user_name, u.mobile_number, pm.name AS payment_method_name FROM withdrawals w INNER JOIN users u ON u.id = w.user_id INNER JOIN payment_methods pm ON pm.id = w.payment_method_id ORDER BY w.created_at DESC')->fetchAll();
    $feeRequests = $pdo->query('SELECT fr.*, u.full_name AS user_name, u.mobile_number, pm.name AS payment_method_name FROM fee_requests fr INNER JOIN users u ON u.id = fr.user_id LEFT JOIN payment_methods pm ON pm.id = fr.payment_method_id ORDER BY fr.created_at DESC')->fetchAll();
    $paymentMethods = $pdo->query('SELECT * FROM payment_methods ORDER BY id ASC')->fetchAll();
    $transactions = $pdo->query('SELECT t.*, u.full_name AS user_name, u.mobile_number FROM transactions t INNER JOIN users u ON u.id = t.user_id ORDER BY t.created_at DESC LIMIT 200')->fetchAll();
    $kyc = $pdo->query('SELECT k.*, u.full_name AS user_name, u.mobile_number FROM kyc_documents k INNER JOIN users u ON u.id = k.user_id ORDER BY k.created_at DESC')->fetchAll();
    $logs = $pdo->query('SELECT l.*, a.username AS admin_username FROM admin_logs l LEFT JOIN admins a ON a.id = l.admin_id ORDER BY l.created_at DESC LIMIT 150')->fetchAll();
    $settingsRows = $pdo->query('SELECT setting_key, setting_value FROM website_settings')->fetchAll();
    $settings = [];
    foreach ($settingsRows as $r) {
        $settings[$r['setting_key']] = $r['setting_value'];
    }

    jsonResponse(compact('stats', 'users', 'plans', 'deposits', 'withdrawals', 'feeRequests', 'paymentMethods', 'transactions', 'kyc', 'logs', 'settings'));
}

if ($method === 'POST' && $action === 'save-plan') {
    $b = getJsonBody();
    $id = (int)($b['id'] ?? 0);
    $minAmt = round((float)($b['min_amount'] ?? 0), 2);
    $maxAmt = round((float)($b['max_amount'] ?? 0), 2);
    $returnAmt = round((float)($b['return_amount'] ?? 0), 2);
    $ratePct = max(0.0, min(10000.0, round((float)($b['settlement_rate_pct'] ?? 4.0), 2)));

    if ($returnAmt > 0 && $minAmt > 0) {
        $ratePct = max(0.0, round((($returnAmt - $minAmt) / $minAmt) * 100, 2));
    } elseif ($minAmt > 0) {
        $returnAmt = round($minAmt * (1 + $ratePct / 100), 2);
    }

    $fields = [
        ':name' => sanitizeText((string)($b['name'] ?? ''), 120),
        ':audience' => sanitizeText((string)($b['target_audience'] ?? ''), 120),
        ':min' => $minAmt,
        ':max' => $maxAmt,
        ':ret' => $returnAmt,
        ':days' => max(1, (int)($b['duration_days'] ?? 1)),
        ':mins' => max(1, (int)($b['duration_minutes'] ?? 30)),
        ':rate' => $ratePct,
        ':risk' => in_array($b['risk_level'] ?? '', ['low', 'moderate', 'elevated', 'high'], true) ? $b['risk_level'] : 'moderate',
        ':disc' => sanitizeText((string)($b['risk_disclosure'] ?? ''), 2000) ?: 'Standard platform settlement terms apply.',
        ':meth' => sanitizeText((string)($b['return_methodology'] ?? ''), 2000),
        ':active' => !empty($b['is_active']) ? 1 : 0,
        ':sort' => (int)($b['sort_order'] ?? 0),
    ];

    if ($id > 0) {
        $fields[':id'] = $id;
        $pdo->prepare('UPDATE investment_plans SET name=:name, target_audience=:audience, min_amount=:min, max_amount=:max, return_amount=:ret, duration_days=:days, duration_minutes=:mins, settlement_rate_pct=:rate, risk_level=:risk, risk_disclosure=:disc, return_methodology=:meth, is_active=:active, sort_order=:sort WHERE id=:id')->execute($fields);
        logAdminAction($pdo, $adminId, 'UPDATE_PLAN', 'investment_plan', (string)$id, 'Updated plan ' . $fields[':name']);
    } else {
        $pdo->prepare('INSERT INTO investment_plans (name, target_audience, min_amount, max_amount, return_amount, duration_days, duration_minutes, settlement_rate_pct, risk_level, risk_disclosure, return_methodology, is_active, sort_order) VALUES (:name, :audience, :min, :max, :ret, :days, :mins, :rate, :risk, :disc, :meth, :active, :sort)')->execute($fields);
        $id = (int)$pdo->lastInsertId();
        logAdminAction($pdo, $adminId, 'CREATE_PLAN', 'investment_plan', (string)$id, 'Created plan ' . $fields[':name']);
    }
    jsonResponse(['id' => $id, 'message' => 'Investment plan saved.']);
}

if ($method === 'POST' && $action === 'delete-plan') {
    $b = getJsonBody();
    $id = (int)($b['id'] ?? 0);
    $pdo->prepare('DELETE FROM investment_plans WHERE id = :id')->execute([':id' => $id]);
    logAdminAction($pdo, $adminId, 'DELETE_PLAN', 'investment_plan', (string)$id, 'Deleted plan #' . $id);
    jsonResponse(['message' => 'Plan deleted.']);
}

if ($method === 'POST' && $action === 'user-status') {
    $b = getJsonBody();
    $uid = (int)($b['user_id'] ?? 0);
    $status = in_array($b['status'] ?? '', ['active', 'blocked', 'suspended'], true) ? $b['status'] : 'active';
    $reason = sanitizeText((string)($b['reason'] ?? ''), 255);
    $pdo->prepare('UPDATE users SET status = :s, block_reason = :r WHERE id = :id')->execute([':s' => $status, ':r' => $reason ?: null, ':id' => $uid]);
    if ($status !== 'active') {
        $pdo->prepare('DELETE FROM user_sessions WHERE user_id = :id')->execute([':id' => $uid]);
    }
    logAdminAction($pdo, $adminId, 'USER_STATUS_' . strtoupper($status), 'user', (string)$uid, $reason ?: 'Status updated to ' . $status);
    jsonResponse(['message' => 'User status updated.']);
}

if ($method === 'POST' && $action === 'review-deposit') {
    $b = getJsonBody();
    $depId = (int)($b['deposit_id'] ?? 0);
    $decision = ($b['decision'] ?? '') === 'approved' ? 'approved' : 'rejected';
    $note = sanitizeText((string)($b['admin_note'] ?? ''), 255);

    $pdo->beginTransaction();
    try {
        $depStmt = $pdo->prepare('SELECT * FROM deposits WHERE id = :id FOR UPDATE');
        $depStmt->execute([':id' => $depId]);
        $dep = $depStmt->fetch();
        if (!$dep || $dep['status'] !== 'pending') {
            $pdo->rollBack();
            jsonResponse(['error' => 'Deposit already reviewed or not found.'], 422);
        }

        $pdo->prepare('UPDATE deposits SET status = :s, admin_note = :n, reviewed_by = :a, reviewed_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute([':s' => $decision, ':n' => $note, ':a' => $adminId, ':id' => $depId]);

        if ($decision === 'approved') {
            $uStmt = $pdo->prepare('SELECT balance FROM users WHERE id = :uid FOR UPDATE');
            $uStmt->execute([':uid' => $dep['user_id']]);
            $before = (float)$uStmt->fetchColumn();
            $after = round($before + (float)$dep['amount'], 2);
            $pdo->prepare('UPDATE users SET balance = :bal WHERE id = :uid')->execute([':bal' => $after, ':uid' => $dep['user_id']]);
            $pdo->prepare('UPDATE transactions SET status = "completed", balance_before = :b, balance_after = :a WHERE type = "deposit" AND reference_id = :rid')
                ->execute([':b' => $before, ':a' => $after, ':rid' => $depId]);
        } else {
            $pdo->prepare('UPDATE transactions SET status = "rejected" WHERE type = "deposit" AND reference_id = :rid')->execute([':rid' => $depId]);
        }

        logAdminAction($pdo, $adminId, 'DEPOSIT_' . strtoupper($decision), 'deposit', (string)$depId, "Deposit {$dep['payment_reference']} {$decision}. {$note}");
        $pdo->commit();
        jsonResponse(['message' => 'Deposit ' . $decision . '.']);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Deposit review failed.'], 500);
    }
}

if ($method === 'POST' && $action === 'review-withdrawal') {
    $b = getJsonBody();
    $wdId = (int)($b['withdrawal_id'] ?? 0);
    $decision = ($b['decision'] ?? '') === 'approved' ? 'approved' : 'rejected';
    $note = sanitizeText((string)($b['admin_note'] ?? ''), 255);

    $pdo->beginTransaction();
    try {
        $wdStmt = $pdo->prepare('SELECT * FROM withdrawals WHERE id = :id FOR UPDATE');
        $wdStmt->execute([':id' => $wdId]);
        $wd = $wdStmt->fetch();
        if (!$wd || $wd['status'] !== 'pending') {
            $pdo->rollBack();
            jsonResponse(['error' => 'Withdrawal already reviewed or not found.'], 422);
        }

        $pdo->prepare('UPDATE withdrawals SET status = :s, admin_note = :n, reviewed_by = :a, reviewed_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute([':s' => $decision, ':n' => $note, ':a' => $adminId, ':id' => $wdId]);

        if ($decision === 'approved') {
            $pdo->prepare('UPDATE transactions SET status = "completed" WHERE type = "withdrawal" AND reference_id = :rid')->execute([':rid' => $wdId]);
        } else {
            $uStmt = $pdo->prepare('SELECT balance FROM users WHERE id = :uid FOR UPDATE');
            $uStmt->execute([':uid' => $wd['user_id']]);
            $before = (float)$uStmt->fetchColumn();
            $after = round($before + (float)$wd['amount'], 2);
            $pdo->prepare('UPDATE users SET balance = :bal WHERE id = :uid')->execute([':bal' => $after, ':uid' => $wd['user_id']]);
            $pdo->prepare('UPDATE transactions SET status = "rejected", balance_after = :a, description = CONCAT(description, " — Refunded") WHERE type = "withdrawal" AND reference_id = :rid')
                ->execute([':a' => $after, ':rid' => $wdId]);
        }

        logAdminAction($pdo, $adminId, 'WITHDRAWAL_' . strtoupper($decision), 'withdrawal', (string)$wdId, "Withdrawal #{$wdId} {$decision}. {$note}");
        $pdo->commit();
        jsonResponse(['message' => 'Withdrawal ' . $decision . '.']);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Withdrawal review failed.'], 500);
    }
}

if ($method === 'POST' && $action === 'review-kyc') {
    $b = getJsonBody();
    $kycId = (int)($b['kyc_id'] ?? 0);
    $decision = ($b['decision'] ?? '') === 'verified' ? 'verified' : 'rejected';
    $note = sanitizeText((string)($b['reviewer_note'] ?? ''), 255);

    $stmt = $pdo->prepare('SELECT user_id FROM kyc_documents WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $kycId]);
    $uid = $stmt->fetchColumn();
    if (!$uid) {
        jsonResponse(['error' => 'KYC document not found.'], 404);
    }

    $pdo->beginTransaction();
    try {
        $pdo->prepare('UPDATE kyc_documents SET status = :s, reviewer_note = :n, reviewed_by = :a, reviewed_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute([':s' => $decision, ':n' => $note, ':a' => $adminId, ':id' => $kycId]);
        $pdo->prepare('UPDATE users SET kyc_status = :s WHERE id = :uid')->execute([':s' => $decision, ':uid' => $uid]);
        $pdo->prepare('UPDATE fee_requests SET status = :fs, admin_note = :n, reviewed_by = :a, reviewed_at = UTC_TIMESTAMP() WHERE user_id = :uid AND fee_type = "ekyc_charge" AND status = "pending"')
            ->execute([':fs' => $decision === 'verified' ? 'approved' : 'rejected', ':n' => $note, ':a' => $adminId, ':uid' => $uid]);
        logAdminAction($pdo, $adminId, 'KYC_' . strtoupper($decision), 'kyc', (string)$kycId, $note ?: 'KYC updated');
        $pdo->commit();
        jsonResponse(['message' => 'KYC ' . $decision . '.']);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'KYC update failed.'], 500);
    }
}

if ($method === 'POST' && $action === 'review-fee-request') {
    $b = getJsonBody();
    $reqId = (int)($b['fee_request_id'] ?? 0);
    $decision = ($b['decision'] ?? '') === 'approved' ? 'approved' : 'rejected';
    $note = sanitizeText((string)($b['admin_note'] ?? ''), 255);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare('SELECT * FROM fee_requests WHERE id = :id FOR UPDATE');
        $stmt->execute([':id' => $reqId]);
        $fr = $stmt->fetch();
        if (!$fr || $fr['status'] !== 'pending') {
            $pdo->rollBack();
            jsonResponse(['error' => 'Fee request already reviewed or not found.'], 422);
        }

        $pdo->prepare('UPDATE fee_requests SET status = :s, admin_note = :n, reviewed_by = :a, reviewed_at = UTC_TIMESTAMP() WHERE id = :id')
            ->execute([':s' => $decision, ':n' => $note, ':a' => $adminId, ':id' => $reqId]);

        if ($fr['fee_type'] === 'ekyc_charge') {
            $kycStatus = $decision === 'approved' ? 'verified' : 'rejected';
            $pdo->prepare('UPDATE users SET kyc_status = :ks WHERE id = :uid')->execute([':ks' => $kycStatus, ':uid' => $fr['user_id']]);
            $pdo->prepare('UPDATE kyc_documents SET status = :ks, reviewer_note = :n, reviewed_by = :a, reviewed_at = UTC_TIMESTAMP() WHERE user_id = :uid AND status = "pending"')
                ->execute([':ks' => $kycStatus, ':n' => $note, ':a' => $adminId, ':uid' => $fr['user_id']]);
        } else {
            $pdo->prepare('UPDATE users SET withdrawal_fee_status = :ws WHERE id = :uid')->execute([':ws' => $decision, ':uid' => $fr['user_id']]);
        }

        logAdminAction($pdo, $adminId, strtoupper($fr['fee_type']) . '_' . strtoupper($decision), 'fee_request', (string)$reqId, "Fee {$fr['payment_reference']} {$decision}. {$note}");
        $pdo->commit();
        jsonResponse(['message' => strtoupper(str_replace('_', ' ', $fr['fee_type'])) . ' ' . $decision . '.']);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Fee review failed.'], 500);
    }
}

if ($method === 'POST' && $action === 'save-payment-method') {
    $b = getJsonBody();
    $id = (int)($b['id'] ?? 0);
    $rawQr = trim((string)($b['qr_image_url'] ?? ''));
    $qrImageUrl = '';
    if ($rawQr !== '') {
        if (preg_match('/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+\/=]+$/i', $rawQr) && strlen($rawQr) <= 350000) {
            $qrImageUrl = $rawQr;
        } elseif (preg_match('/^(https?:\/\/|\/)/i', $rawQr) && strlen($rawQr) <= 500) {
            $qrImageUrl = sanitizeText($rawQr, 500);
        } else {
            jsonResponse(['error' => 'Invalid QR image URL or payload.'], 422);
        }
    }
    $fields = [
        ':name' => sanitizeText((string)($b['name'] ?? ''), 120),
        ':type' => in_array($b['method_type'] ?? '', ['bank_transfer', 'wire', 'upi', 'usdt_trc20', 'erc20', 'gateway_pending'], true) ? $b['method_type'] : 'bank_transfer',
        ':holder' => sanitizeText((string)($b['account_holder'] ?? ''), 120),
        ':ident' => sanitizeText((string)($b['account_identifier'] ?? ''), 190),
        ':qr' => $qrImageUrl,
        ':inst' => sanitizeText((string)($b['instructions'] ?? ''), 1000),
        ':min' => round((float)($b['min_amount'] ?? 50), 2),
        ':max' => round((float)($b['max_amount'] ?? 100000), 2),
        ':dep' => !empty($b['supports_deposit']) ? 1 : 0,
        ':wd' => !empty($b['supports_withdrawal']) ? 1 : 0,
        ':act' => !empty($b['is_active']) ? 1 : 0,
    ];
    if ($id > 0) {
        $fields[':id'] = $id;
        $pdo->prepare('UPDATE payment_methods SET name=:name, method_type=:type, account_holder=:holder, account_identifier=:ident, qr_image_url=:qr, instructions=:inst, min_amount=:min, max_amount=:max, supports_deposit=:dep, supports_withdrawal=:wd, is_active=:act WHERE id=:id')->execute($fields);
    } else {
        $pdo->prepare('INSERT INTO payment_methods (name, method_type, account_holder, account_identifier, qr_image_url, instructions, min_amount, max_amount, supports_deposit, supports_withdrawal, is_active) VALUES (:name, :type, :holder, :ident, :qr, :inst, :min, :max, :dep, :wd, :act)')->execute($fields);
        $id = (int)$pdo->lastInsertId();
    }
    logAdminAction($pdo, $adminId, 'SAVE_PAYMENT_METHOD', 'payment_method', (string)$id, 'Saved payment method ' . $fields[':name']);
    jsonResponse(['id' => $id, 'message' => 'Payment method saved.']);
}

if ($method === 'POST' && $action === 'save-settings') {
    $b = getJsonBody();
    $allowedKeys = ['site_name', 'logo_url', 'chart_data_source', 'default_symbol', 'default_theme', 'ekyc_charge_amount', 'withdrawal_charge_amount', 'support_email', 'support_phone', 'support_telegram', 'support_whatsapp', 'support_hours', 'banners_json', 'cms_json'];
    $stmt = $pdo->prepare('INSERT INTO website_settings (setting_key, setting_value) VALUES (:k, :v) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)');
    foreach ($allowedKeys as $key) {
        if (array_key_exists($key, $b)) {
            if ($key === 'banners_json' || $key === 'cms_json') {
                $val = is_string($b[$key]) ? $b[$key] : json_encode($b[$key]);
            } else {
                $val = (string)$b[$key];
            }
            $stmt->execute([':k' => $key, ':v' => $val]);
        }
    }
    logAdminAction($pdo, $adminId, 'UPDATE_SETTINGS', 'website_settings', 'global', 'Updated platform settings.');
    jsonResponse(['message' => 'Website settings saved.']);
}

jsonResponse(['error' => 'Unknown admin action'], 404);
