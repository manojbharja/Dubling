<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/security.php';

function isHttpsRequest(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function setSessionCookie(string $cookieName, string $token, int $ttlSeconds): void
{
    setcookie($cookieName, $token, [
        'expires' => $ttlSeconds > 0 ? time() + $ttlSeconds : 0,
        'path' => '/',
        'secure' => isHttpsRequest(),
        'httponly' => true,
        'samesite' => isHttpsRequest() ? 'None' : 'Lax',
    ]);
}

function clearSessionCookie(string $cookieName): void
{
    setcookie($cookieName, '', [
        'expires' => time() - 3600,
        'path' => '/',
        'secure' => isHttpsRequest(),
        'httponly' => true,
        'samesite' => isHttpsRequest() ? 'None' : 'Lax',
    ]);
}

function extractBearerOrCookieToken(string $cookieName): ?string
{
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/^Bearer\s+([a-f0-9]{64})$/i', trim($auth), $m)) {
        return $m[1];
    }
    $cookieVal = $_COOKIE[$cookieName] ?? '';
    return preg_match('/^[a-f0-9]{64}$/i', $cookieVal) ? $cookieVal : null;
}

function createSessionRecord(PDO $pdo, ?int $userId, ?int $adminId, bool $rememberMe): array
{
    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $csrfToken = bin2hex(random_bytes(32));
    $ttl = $rememberMe ? SESSION_LIFETIME_REMEMBER : SESSION_LIFETIME_DEFAULT;
    $expiresAt = gmdate('Y-m-d H:i:s', time() + $ttl);

    $stmt = $pdo->prepare(
        'INSERT INTO user_sessions (user_id, admin_id, session_token_hash, csrf_token, ip_address, user_agent, remember_me, expires_at)
         VALUES (:user_id, :admin_id, :token_hash, :csrf_token, :ip, :ua, :remember, :expires_at)'
    );
    $stmt->execute([
        ':user_id' => $userId,
        ':admin_id' => $adminId,
        ':token_hash' => $tokenHash,
        ':csrf_token' => $csrfToken,
        ':ip' => getClientIp(),
        ':ua' => mb_substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 255),
        ':remember' => $rememberMe ? 1 : 0,
        ':expires_at' => $expiresAt,
    ]);

    return ['token' => $rawToken, 'csrfToken' => $csrfToken, 'ttl' => $ttl];
}

function requireAuthenticatedUser(PDO $pdo): array
{
    $token = extractBearerOrCookieToken('am_user_session');
    if ($token === null) {
        jsonResponse(['error' => 'Authentication required'], 401);
    }

    $stmt = $pdo->prepare(
        'SELECT s.id AS session_id, s.csrf_token, s.expires_at,
                u.id, u.full_name, u.mobile_number, u.email, u.balance, u.status, u.block_reason, u.kyc_status, u.withdrawal_fee_status,
                u.saved_payout_method_id, u.saved_bank_name, u.saved_account_holder, u.saved_account_number, u.saved_routing_ifsc,
                u.created_at
         FROM user_sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.session_token_hash = :hash AND s.expires_at > UTC_TIMESTAMP()
         LIMIT 1'
    );
    $stmt->execute([':hash' => hash('sha256', $token)]);
    $row = $stmt->fetch();

    if (!$row) {
        jsonResponse(['error' => 'Session expired or invalid'], 401);
    }
    if ($row['status'] !== 'active') {
        jsonResponse(['error' => 'Account is restricted: ' . ($row['block_reason'] ?: 'Contact support')], 403);
    }

    // Validate CSRF when using cookie auth on state-changing routes
    if (empty($_SERVER['HTTP_AUTHORIZATION'])) {
        validateMutationOriginAndCsrf($row['csrf_token']);
    }

    return $row;
}

function requireAuthenticatedAdmin(PDO $pdo, array $allowedRoles = []): array
{
    $token = extractBearerOrCookieToken('am_admin_session');
    if ($token === null) {
        jsonResponse(['error' => 'Admin authentication required'], 401);
    }

    $stmt = $pdo->prepare(
        'SELECT s.id AS session_id, s.csrf_token, s.expires_at,
                a.id, a.username, a.email, a.role, a.is_active
         FROM user_sessions s
         INNER JOIN admins a ON a.id = s.admin_id
         WHERE s.session_token_hash = :hash AND s.expires_at > UTC_TIMESTAMP()
         LIMIT 1'
    );
    $stmt->execute([':hash' => hash('sha256', $token)]);
    $row = $stmt->fetch();

    if (!$row || (int)$row['is_active'] !== 1) {
        jsonResponse(['error' => 'Admin session expired or inactive'], 401);
    }

    if ($allowedRoles !== [] && !in_array($row['role'], $allowedRoles, true) && $row['role'] !== 'super_admin') {
        jsonResponse(['error' => 'Insufficient admin role permissions'], 403);
    }

    if (empty($_SERVER['HTTP_AUTHORIZATION'])) {
        validateMutationOriginAndCsrf($row['csrf_token']);
    }

    return $row;
}

function logAdminAction(PDO $pdo, ?int $adminId, string $action, string $targetType, string $targetId, string $details): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO admin_logs (admin_id, action, target_type, target_id, details, ip_address)
         VALUES (:admin_id, :action, :target_type, :target_id, :details, :ip)'
    );
    $stmt->execute([
        ':admin_id' => $adminId,
        ':action' => $action,
        ':target_type' => $targetType,
        ':target_id' => $targetId,
        ':details' => $details,
        ':ip' => getClientIp(),
    ]);
}
