<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$user = requireAuthenticatedUser($pdo);
$userId = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $stmt = $pdo->prepare('SELECT * FROM kyc_documents WHERE user_id = :uid ORDER BY created_at DESC LIMIT 5');
    $stmt->execute([':uid' => $userId]);
    jsonResponse([
        'kyc_status' => $user['kyc_status'],
        'submissions' => $stmt->fetchAll(),
    ]);
}

if ($method === 'POST') {
    $body = getJsonBody();
    $docType = (string)($body['document_type'] ?? '');
    $docNumber = sanitizeText((string)($body['document_number'] ?? ''), 80);
    $legalName = sanitizeText((string)($body['full_legal_name'] ?? ''), 120);
    $country = sanitizeText((string)($body['country'] ?? ''), 80);
    $note = sanitizeText((string)($body['submission_note'] ?? ''), 255);

    if (!in_array($docType, ['passport', 'national_id', 'drivers_license'], true)) {
        jsonResponse(['error' => 'Invalid document type.'], 422);
    }
    if ($docNumber === '' || $legalName === '' || $country === '') {
        jsonResponse(['error' => 'Legal name, document number, and country are required.'], 422);
    }

    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT INTO kyc_documents (user_id, document_type, document_number, full_legal_name, country, submission_note, status)
             VALUES (:uid, :type, :num, :name, :country, :note, "pending")'
        )->execute([
            ':uid' => $userId,
            ':type' => $docType,
            ':num' => $docNumber,
            ':name' => $legalName,
            ':country' => $country,
            ':note' => $note,
        ]);

        $pdo->prepare('UPDATE users SET kyc_status = "pending" WHERE id = :uid')->execute([':uid' => $userId]);
        $pdo->commit();
        jsonResponse(['kyc_status' => 'pending', 'message' => 'KYC submission received for compliance review.'], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Failed to submit KYC verification.'], 500);
    }
}

jsonResponse(['error' => 'Method not allowed'], 405);
