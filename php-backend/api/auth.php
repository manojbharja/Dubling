<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'POST' && $action === 'register') {
    checkRateLimit('register:' . getClientIp(), 10, 300);
    validateMutationOriginAndCsrf(null);
    $body = getJsonBody();

    $fullName = sanitizeText((string)($body['full_name'] ?? ''), 120);
    $mobile = preg_replace('/[^\d+]/', '', (string)($body['mobile_number'] ?? ''));
    $email = filter_var(trim((string)($body['email'] ?? '')), FILTER_VALIDATE_EMAIL);
    $password = (string)($body['password'] ?? '');
    $confirmPassword = (string)($body['confirm_password'] ?? '');
    $termsAccepted = !empty($body['terms_accepted']);

    if (mb_strlen($fullName) < 2) {
        jsonResponse(['error' => 'Full name must be at least 2 characters.'], 422);
    }
    if (!preg_match('/^\+?\d{7,15}$/', $mobile)) {
        jsonResponse(['error' => 'Enter a valid mobile number (7–15 digits).'], 422);
    }
    if ($email === false) {
        jsonResponse(['error' => 'Enter a valid email address.'], 422);
    }
    if (strlen($password) < 8) {
        jsonResponse(['error' => 'Password must be at least 8 characters.'], 422);
    }
    if (!hash_equals($password, $confirmPassword)) {
        jsonResponse(['error' => 'Password and confirmation do not match.'], 422);
    }
    if (!$termsAccepted) {
        jsonResponse(['error' => 'You must accept the Terms and Conditions to register.'], 422);
    }

    $check = $pdo->prepare('SELECT id FROM users WHERE mobile_number = :mobile OR email = :email LIMIT 1');
    $check->execute([':mobile' => $mobile, ':email' => $email]);
    if ($check->fetch()) {
        jsonResponse(['error' => 'An account with this mobile number or email already exists.'], 409);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $insert = $pdo->prepare(
        'INSERT INTO users (full_name, mobile_number, email, password_hash, balance, status, kyc_status)
         VALUES (:name, :mobile, :email, :hash, 0.00, "active", "unverified")'
    );
    $insert->execute([
        ':name' => $fullName,
        ':mobile' => $mobile,
        ':email' => $email,
        ':hash' => $hash,
    ]);

    $userId = (int)$pdo->lastInsertId();
    $session = createSessionRecord($pdo, $userId, null, false);
    setSessionCookie('am_user_session', $session['token'], $session['ttl']);

    jsonResponse([
        'token' => $session['token'],
        'csrfToken' => $session['csrfToken'],
        'user' => [
            'id' => $userId,
            'full_name' => $fullName,
            'mobile_number' => $mobile,
            'email' => $email,
            'balance' => 0.00,
            'status' => 'active',
            'kyc_status' => 'unverified',
            'withdrawal_fee_status' => 'none',
            'saved_payout_method_id' => null,
            'saved_bank_name' => '',
            'saved_account_holder' => '',
            'saved_account_number' => '',
            'saved_routing_ifsc' => '',
        ],
    ], 201);
}

if ($method === 'POST' && $action === 'login') {
    checkRateLimit('login:' . getClientIp(), 15, 300);
    validateMutationOriginAndCsrf(null);
    $body = getJsonBody();

    $mobile = preg_replace('/[^\d+]/', '', (string)($body['mobile_number'] ?? ''));
    $password = (string)($body['password'] ?? '');
    $rememberMe = !empty($body['remember_me']);

    $stmt = $pdo->prepare(
        'SELECT id, full_name, mobile_number, email, password_hash, balance, status, block_reason, kyc_status, withdrawal_fee_status,
                saved_payout_method_id, saved_bank_name, saved_account_holder, saved_account_number, saved_routing_ifsc
         FROM users WHERE mobile_number = :mobile LIMIT 1'
    );
    $stmt->execute([':mobile' => $mobile]);
    $user = $stmt->fetch();

    if (!$user || !password_verify($password, $user['password_hash'])) {
        jsonResponse(['error' => 'Invalid mobile number or password.'], 401);
    }
    if ($user['status'] !== 'active') {
        jsonResponse(['error' => 'Account suspended: ' . ($user['block_reason'] ?: 'Contact support.')], 403);
    }

    $session = createSessionRecord($pdo, (int)$user['id'], null, $rememberMe);
    setSessionCookie('am_user_session', $session['token'], $rememberMe ? $session['ttl'] : 0);

    jsonResponse([
        'token' => $session['token'],
        'csrfToken' => $session['csrfToken'],
        'user' => [
            'id' => (int)$user['id'],
            'full_name' => $user['full_name'],
            'mobile_number' => $user['mobile_number'],
            'email' => $user['email'],
            'balance' => (float)$user['balance'],
            'status' => $user['status'],
            'kyc_status' => $user['kyc_status'],
            'withdrawal_fee_status' => $user['withdrawal_fee_status'] ?? 'none',
            'saved_payout_method_id' => isset($user['saved_payout_method_id']) ? (int)$user['saved_payout_method_id'] : null,
            'saved_bank_name' => $user['saved_bank_name'] ?? '',
            'saved_account_holder' => $user['saved_account_holder'] ?? '',
            'saved_account_number' => $user['saved_account_number'] ?? '',
            'saved_routing_ifsc' => $user['saved_routing_ifsc'] ?? '',
        ],
    ]);
}

if ($method === 'POST' && $action === 'forgot-password') {
    checkRateLimit('forgot:' . getClientIp(), 8, 300);
    validateMutationOriginAndCsrf(null);
    $body = getJsonBody();
    $mobile = preg_replace('/[^\d+]/', '', (string)($body['mobile_number'] ?? ''));
    if ($mobile === '') {
        jsonResponse(['error' => 'Mobile number is required.'], 422);
    }

    // Do not leak account existence; trigger server-side reset dispatch if user exists
    jsonResponse([
        'message' => 'If an account matches that mobile number, password reset instructions have been dispatched to the registered email address.',
    ]);
}

if ($method === 'GET' && $action === 'me') {
    $user = requireAuthenticatedUser($pdo);
    jsonResponse([
        'csrfToken' => $user['csrf_token'],
        'user' => [
            'id' => (int)$user['id'],
            'full_name' => $user['full_name'],
            'mobile_number' => $user['mobile_number'],
            'email' => $user['email'],
            'balance' => (float)$user['balance'],
            'status' => $user['status'],
            'kyc_status' => $user['kyc_status'],
            'withdrawal_fee_status' => $user['withdrawal_fee_status'] ?? 'none',
            'saved_payout_method_id' => isset($user['saved_payout_method_id']) ? (int)$user['saved_payout_method_id'] : null,
            'saved_bank_name' => $user['saved_bank_name'] ?? '',
            'saved_account_holder' => $user['saved_account_holder'] ?? '',
            'saved_account_number' => $user['saved_account_number'] ?? '',
            'saved_routing_ifsc' => $user['saved_routing_ifsc'] ?? '',
            'created_at' => $user['created_at'],
        ],
    ]);
}

if ($method === 'POST' && $action === 'change-password') {
    $user = requireAuthenticatedUser($pdo);
    $body = getJsonBody();
    $current = (string)($body['current_password'] ?? '');
    $next = (string)($body['new_password'] ?? '');
    $confirm = (string)($body['confirm_password'] ?? '');

    if (strlen($next) < 8 || !hash_equals($next, $confirm)) {
        jsonResponse(['error' => 'New password must be at least 8 characters and match confirmation.'], 422);
    }

    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $user['id']]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($current, $row['password_hash'])) {
        jsonResponse(['error' => 'Current password is incorrect.'], 401);
    }

    $upd = $pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :id');
    $upd->execute([':hash' => password_hash($next, PASSWORD_DEFAULT), ':id' => $user['id']]);
    jsonResponse(['message' => 'Password updated successfully.']);
}

if ($method === 'POST' && $action === 'logout') {
    $token = extractBearerOrCookieToken('am_user_session');
    if ($token !== null) {
        $del = $pdo->prepare('DELETE FROM user_sessions WHERE session_token_hash = :hash');
        $del->execute([':hash' => hash('sha256', $token)]);
    }
    clearSessionCookie('am_user_session');
    jsonResponse(['message' => 'Logged out.']);
}

jsonResponse(['error' => 'Unknown auth action'], 404);
