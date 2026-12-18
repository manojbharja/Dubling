<?php
/**
 * One-time CLI script to create the initial Super Admin account on cPanel SSH.
 * Usage: php setup_admin.php <username> <email>
 * You will be prompted interactively or via stdin for the password.
 * Alternatively, visit https://yourdomain.com/admin in your browser on a fresh database
 * to complete the one-time Initial Admin Setup form.
 */
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI execution only.\n");
}

require_once __DIR__ . '/config/database.php';

$username = $argv[1] ?? '';
$email = $argv[2] ?? '';
if ($username === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    exit("Usage: php setup_admin.php <username> <email>\n");
}

$pdo = getDbConnection();
$exists = (int)$pdo->query('SELECT COUNT(*) FROM admins')->fetchColumn();
if ($exists > 0) {
    exit("An admin account already exists. Use the Admin Panel to manage accounts.\n");
}

echo "Enter strong admin password (min 8 chars): ";
$password = trim((string)fgets(STDIN));
if (strlen($password) < 8) {
    exit("Password must be at least 8 characters.\n");
}

$stmt = $pdo->prepare('INSERT INTO admins (username, email, password_hash, role, is_active) VALUES (:u, :e, :h, "super_admin", 1)');
$stmt->execute([
    ':u' => $username,
    ':e' => $email,
    ':h' => password_hash($password, PASSWORD_DEFAULT),
]);

echo "Super Admin '{$username}' created successfully.\n";
