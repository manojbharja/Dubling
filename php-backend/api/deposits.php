<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$user = requireAuthenticatedUser($pdo);
$userId = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $methods = $pdo->query(
        'SELECT id, name, method_type, account_holder, account_identifier, qr_image_url, instructions, min_amount, max_amount
         FROM payment_methods WHERE is_active = 1 AND supports_deposit = 1 ORDER BY id ASC'
    )->fetchAll();

    $historyStmt = $pdo->prepare(
        'SELECT d.id, d.amount, d.payment_reference, d.payer_note, d.status, d.admin_note, d.created_at, d.reviewed_at,
                pm.name AS payment_method_name
         FROM deposits d
         INNER JOIN payment_methods pm ON pm.id = d.payment_method_id
         WHERE d.user_id = :uid ORDER BY d.created_at DESC'
    );
    $historyStmt->execute([':uid' => $userId]);

    jsonResponse([
        'payment_methods' => $methods,
        'deposits' => $historyStmt->fetchAll(),
    ]);
}

if ($method === 'POST') {
    checkRateLimit('deposit:' . $userId, 15, 300);
    $body = getJsonBody();
    $methodId = (int)($body['payment_method_id'] ?? 0);
    $amount = round((float)($body['amount'] ?? 0), 2);
    $payerNote = sanitizeText((string)($body['payer_note'] ?? ''), 255);

    $pmStmt = $pdo->prepare('SELECT * FROM payment_methods WHERE id = :id AND is_active = 1 AND supports_deposit = 1 LIMIT 1');
    $pmStmt->execute([':id' => $methodId]);
    $pm = $pmStmt->fetch();

    if (!$pm) {
        jsonResponse(['error' => 'Selected payment method is not available.'], 422);
    }
    if ($amount < (float)$pm['min_amount'] || $amount > (float)$pm['max_amount']) {
        jsonResponse(['error' => "Amount must be between {$pm['min_amount']} and {$pm['max_amount']}."], 422);
    }

    $ref = 'DEP-' . strtoupper(bin2hex(random_bytes(5)));
    $pdo->beginTransaction();
    try {
        $ins = $pdo->prepare(
            'INSERT INTO deposits (user_id, payment_method_id, amount, payment_reference, payer_note, status)
             VALUES (:uid, :pmid, :amt, :ref, :note, "pending")'
        );
        $ins->execute([
            ':uid' => $userId,
            ':pmid' => $methodId,
            ':amt' => $amount,
            ':ref' => $ref,
            ':note' => $payerNote,
        ]);
        $depId = (int)$pdo->lastInsertId();

        $tx = $pdo->prepare(
            'INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
             VALUES (:uid, "deposit", :ref_id, :ref_code, :amt, :bal, :bal, "pending", :desc)'
        );
        $tx->execute([
            ':uid' => $userId,
            ':ref_id' => $depId,
            ':ref_code' => $ref,
            ':amt' => $amount,
            ':bal' => (float)$user['balance'],
            ':desc' => 'Deposit request via ' . $pm['name'] . ' (Pending Verification)',
        ]);

        $pdo->commit();
        jsonResponse([
            'id' => $depId,
            'payment_reference' => $ref,
            'status' => 'pending',
            'amount' => $amount,
            'message' => 'Deposit reference generated. Funds will be credited after treasury verification.',
        ], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Failed to create deposit request.'], 500);
    }
}

jsonResponse(['error' => 'Method not allowed'], 405);
