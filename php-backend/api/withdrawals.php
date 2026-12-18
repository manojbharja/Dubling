<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();
$user = requireAuthenticatedUser($pdo);
$userId = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';

function getFeeSettingsPhp(PDO $pdo): array
{
    $rows = $pdo->query("SELECT setting_key, setting_value FROM website_settings WHERE setting_key IN ('ekyc_charge_amount', 'withdrawal_charge_amount')")->fetchAll();
    $ekyc = 499.0;
    $wdCharge = 250.0;
    foreach ($rows as $r) {
        if ($r['setting_key'] === 'ekyc_charge_amount') {
            $ekyc = max(0.0, (float)$r['setting_value']);
        }
        if ($r['setting_key'] === 'withdrawal_charge_amount') {
            $wdCharge = max(0.0, (float)$r['setting_value']);
        }
    }
    return ['ekyc_charge_amount' => $ekyc, 'withdrawal_charge_amount' => $wdCharge];
}

if ($method === 'GET') {
    $methods = $pdo->query(
        'SELECT id, name, method_type, min_amount, max_amount
         FROM payment_methods WHERE is_active = 1 AND supports_withdrawal = 1 ORDER BY id ASC'
    )->fetchAll();

    $depositMethods = $pdo->query(
        'SELECT id, name, method_type, account_holder, account_identifier, qr_image_url, instructions, min_amount, max_amount
         FROM payment_methods WHERE is_active = 1 AND supports_deposit = 1 ORDER BY id ASC'
    )->fetchAll();

    $historyStmt = $pdo->prepare(
        'SELECT w.id, w.amount, w.bank_name, w.account_holder_name, w.account_number_or_address, w.routing_or_ifsc,
                w.status, w.admin_note, w.created_at, w.reviewed_at, pm.name AS payment_method_name
         FROM withdrawals w
         INNER JOIN payment_methods pm ON pm.id = w.payment_method_id
         WHERE w.user_id = :uid ORDER BY w.created_at DESC'
    );
    $historyStmt->execute([':uid' => $userId]);

    $feeStmt = $pdo->prepare(
        'SELECT fr.*, pm.name AS payment_method_name
         FROM fee_requests fr
         LEFT JOIN payment_methods pm ON pm.id = fr.payment_method_id
         WHERE fr.user_id = :uid ORDER BY fr.created_at DESC LIMIT 20'
    );
    $feeStmt->execute([':uid' => $userId]);

    $fees = getFeeSettingsPhp($pdo);

    jsonResponse([
        'payment_methods' => $methods,
        'deposit_methods' => $depositMethods,
        'withdrawals' => $historyStmt->fetchAll(),
        'fee_requests' => $feeStmt->fetchAll(),
        'kyc_status' => $user['kyc_status'],
        'withdrawal_fee_status' => $user['withdrawal_fee_status'] ?? 'none',
        'ekyc_charge_amount' => $fees['ekyc_charge_amount'],
        'withdrawal_charge_amount' => $fees['withdrawal_charge_amount'],
        'saved_bank' => [
            'payment_method_id' => isset($user['saved_payout_method_id']) ? (int)$user['saved_payout_method_id'] : null,
            'bank_name' => $user['saved_bank_name'] ?? '',
            'account_holder_name' => $user['saved_account_holder'] ?? '',
            'account_number_or_address' => $user['saved_account_number'] ?? '',
            'routing_or_ifsc' => $user['saved_routing_ifsc'] ?? '',
        ],
    ]);
}

if ($method === 'POST' && $action === 'save-bank-details') {
    checkRateLimit('save_bank:' . $userId, 20, 300);
    $body = getJsonBody();
    $payoutMethodId = (int)($body['payment_method_id'] ?? 0);
    $bankName = sanitizeText((string)($body['bank_name'] ?? ''), 120);
    $holder = sanitizeText((string)($body['account_holder_name'] ?? ''), 120);
    $accountNo = sanitizeText((string)($body['account_number_or_address'] ?? ''), 190);
    $routing = sanitizeText((string)($body['routing_or_ifsc'] ?? ''), 80);

    if ($bankName === '' || $holder === '' || $accountNo === '') {
        jsonResponse(['error' => 'Complete Bank Name, Account Holder Name, and Account No. / UPI ID.'], 422);
    }

    $pdo->prepare(
        'UPDATE users
         SET saved_payout_method_id = :pmid, saved_bank_name = :bank, saved_account_holder = :holder,
             saved_account_number = :acct, saved_routing_ifsc = :routing
         WHERE id = :uid'
    )->execute([
        ':pmid' => $payoutMethodId > 0 ? $payoutMethodId : null,
        ':bank' => $bankName,
        ':holder' => $holder,
        ':acct' => $accountNo,
        ':routing' => $routing,
        ':uid' => $userId,
    ]);

    jsonResponse([
        'saved_bank' => [
            'payment_method_id' => $payoutMethodId > 0 ? $payoutMethodId : null,
            'bank_name' => $bankName,
            'account_holder_name' => $holder,
            'account_number_or_address' => $accountNo,
            'routing_or_ifsc' => $routing,
        ],
        'message' => 'Withdrawal account details saved.',
    ]);
}

if ($method === 'POST' && $action === 'ekyc-submit') {
    checkRateLimit('ekyc_fee:' . $userId, 10, 300);
    $body = getJsonBody();
    $docType = (string)($body['document_type'] ?? 'national_id');
    $docNumber = sanitizeText((string)($body['document_number'] ?? ''), 80);
    $legalName = sanitizeText((string)($body['full_legal_name'] ?? ''), 120);
    $country = sanitizeText((string)($body['country'] ?? 'India'), 80);
    $methodId = (int)($body['payment_method_id'] ?? 0);
    $payerNote = sanitizeText((string)($body['payer_note'] ?? ''), 255);
    $payoutMethodId = (int)($body['payout_method_id'] ?? 0);
    $bankName = sanitizeText((string)($body['bank_name'] ?? ''), 120);
    $holderName = sanitizeText((string)($body['account_holder_name'] ?? ''), 120);
    $accountNo = sanitizeText((string)($body['account_number_or_address'] ?? ''), 190);
    $routing = sanitizeText((string)($body['routing_or_ifsc'] ?? ''), 80);

    if (!in_array($docType, ['passport', 'national_id', 'drivers_license'], true)) {
        jsonResponse(['error' => 'Invalid document type.'], 422);
    }
    if ($docNumber === '' || $legalName === '' || $country === '') {
        jsonResponse(['error' => 'Full legal name, document number, and country are required for e-KYC.'], 422);
    }

    $fees = getFeeSettingsPhp($pdo);
    $ekycCharge = $fees['ekyc_charge_amount'];

    if ($ekycCharge > 0) {
        $pmCheck = $pdo->prepare('SELECT id FROM payment_methods WHERE id = :id AND is_active = 1 AND supports_deposit = 1 LIMIT 1');
        $pmCheck->execute([':id' => $methodId]);
        if (!$pmCheck->fetch()) {
            jsonResponse(['error' => 'Select a valid payment method for e-KYC charge payment.'], 422);
        }
        if (mb_strlen($payerNote) < 4) {
            jsonResponse(['error' => "Enter the UTR / payment reference for the ₹{$ekycCharge} e-KYC charge."], 422);
        }
    }

    $ref = 'EKYC-' . strtoupper(bin2hex(random_bytes(4)));
    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT INTO kyc_documents (user_id, document_type, document_number, full_legal_name, country, submission_note, status)
             VALUES (:uid, :dtype, :dnum, :lname, :country, :note, "pending")'
        )->execute([
            ':uid' => $userId,
            ':dtype' => $docType,
            ':dnum' => $docNumber,
            ':lname' => $legalName,
            ':country' => $country,
            ':note' => $payerNote ?: 'e-KYC submission',
        ]);

        $pdo->prepare(
            'INSERT INTO fee_requests (user_id, fee_type, amount, payment_method_id, payment_reference, payer_note, status)
             VALUES (:uid, "ekyc_charge", :amt, :pmid, :ref, :note, "pending")'
        )->execute([
            ':uid' => $userId,
            ':amt' => $ekycCharge,
            ':pmid' => $methodId > 0 ? $methodId : null,
            ':ref' => $ref,
            ':note' => $payerNote ?: 'No charge',
        ]);

        if ($bankName !== '' && $holderName !== '' && $accountNo !== '') {
            $pdo->prepare(
                'UPDATE users
                 SET kyc_status = "pending", saved_payout_method_id = :pmid, saved_bank_name = :bank,
                     saved_account_holder = :holder, saved_account_number = :acct, saved_routing_ifsc = :routing
                 WHERE id = :uid'
            )->execute([
                ':pmid' => $payoutMethodId > 0 ? $payoutMethodId : null,
                ':bank' => $bankName,
                ':holder' => $holderName,
                ':acct' => $accountNo,
                ':routing' => $routing,
                ':uid' => $userId,
            ]);
        } else {
            $pdo->prepare('UPDATE users SET kyc_status = "pending" WHERE id = :uid')->execute([':uid' => $userId]);
        }
        $pdo->commit();

        jsonResponse([
            'kyc_status' => 'pending',
            'payment_reference' => $ref,
            'amount' => $ekycCharge,
            'message' => 'e-KYC form and charge payment submitted. Admin will review and approve shortly.',
        ], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Failed to submit e-KYC request.'], 500);
    }
}

if ($method === 'POST' && $action === 'charge-submit') {
    checkRateLimit('wd_fee:' . $userId, 10, 300);
    if ($user['kyc_status'] !== 'verified') {
        jsonResponse(['code' => 'EKYC_REQUIRED', 'error' => 'Complete e-KYC approval before paying Withdrawal Charge.'], 403);
    }

    $body = getJsonBody();
    $methodId = (int)($body['payment_method_id'] ?? 0);
    $payerNote = sanitizeText((string)($body['payer_note'] ?? ''), 255);
    $fees = getFeeSettingsPhp($pdo);
    $wdCharge = $fees['withdrawal_charge_amount'];

    if ($wdCharge > 0) {
        $pmCheck = $pdo->prepare('SELECT id FROM payment_methods WHERE id = :id AND is_active = 1 AND supports_deposit = 1 LIMIT 1');
        $pmCheck->execute([':id' => $methodId]);
        if (!$pmCheck->fetch()) {
            jsonResponse(['error' => 'Select a valid payment method for the Withdrawal Charge.'], 422);
        }
        if (mb_strlen($payerNote) < 4) {
            jsonResponse(['error' => "Enter the UTR / payment reference for the ₹{$wdCharge} Withdrawal Charge."], 422);
        }
    }

    $ref = 'WDFEE-' . strtoupper(bin2hex(random_bytes(4)));
    $pdo->beginTransaction();
    try {
        $pdo->prepare(
            'INSERT INTO fee_requests (user_id, fee_type, amount, payment_method_id, payment_reference, payer_note, status)
             VALUES (:uid, "withdrawal_charge", :amt, :pmid, :ref, :note, "pending")'
        )->execute([
            ':uid' => $userId,
            ':amt' => $wdCharge,
            ':pmid' => $methodId > 0 ? $methodId : null,
            ':ref' => $ref,
            ':note' => $payerNote ?: 'No charge',
        ]);

        $pdo->prepare('UPDATE users SET withdrawal_fee_status = "pending" WHERE id = :uid')->execute([':uid' => $userId]);
        $pdo->commit();

        jsonResponse([
            'withdrawal_fee_status' => 'pending',
            'payment_reference' => $ref,
            'amount' => $wdCharge,
            'message' => 'Withdrawal Charge payment submitted. Admin approval will unlock your withdrawal submission.',
        ], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Failed to submit withdrawal charge request.'], 500);
    }
}

if ($method === 'POST') {
    checkRateLimit('withdraw:' . $userId, 10, 300);
    $body = getJsonBody();
    $methodId = (int)($body['payment_method_id'] ?? 0);
    $amount = round((float)($body['amount'] ?? 0), 2);
    $bankName = sanitizeText((string)($body['bank_name'] ?? ''), 120);
    $holder = sanitizeText((string)($body['account_holder_name'] ?? ''), 120);
    $accountNo = sanitizeText((string)($body['account_number_or_address'] ?? ''), 190);
    $routing = sanitizeText((string)($body['routing_or_ifsc'] ?? ''), 80);

    if ($bankName === '' || $holder === '' || $accountNo === '') {
        jsonResponse(['error' => 'Complete payout institution, holder name, and account/wallet identifier.'], 422);
    }

    $fees = getFeeSettingsPhp($pdo);
    if ($user['kyc_status'] !== 'verified') {
        jsonResponse([
            'code' => 'EKYC_REQUIRED',
            'kyc_status' => $user['kyc_status'],
            'ekyc_charge_amount' => $fees['ekyc_charge_amount'],
            'error' => "e-KYC Verification Required: Please complete the e-KYC form and ₹{$fees['ekyc_charge_amount']} e-KYC charge payment for Admin approval before withdrawing.",
        ], 403);
    }

    if ($fees['withdrawal_charge_amount'] > 0 && ($user['withdrawal_fee_status'] ?? 'none') !== 'approved') {
        jsonResponse([
            'code' => 'WITHDRAWAL_CHARGE_REQUIRED',
            'withdrawal_fee_status' => $user['withdrawal_fee_status'] ?? 'none',
            'withdrawal_charge_amount' => $fees['withdrawal_charge_amount'],
            'error' => "Withdrawal Charge Error: ₹{$fees['withdrawal_charge_amount']} Withdrawal Charge must be paid and approved by Admin before your withdrawal can proceed.",
        ], 403);
    }

    $pmStmt = $pdo->prepare('SELECT * FROM payment_methods WHERE id = :id AND is_active = 1 AND supports_withdrawal = 1 LIMIT 1');
    $pmStmt->execute([':id' => $methodId]);
    $pm = $pmStmt->fetch();
    if (!$pm) {
        jsonResponse(['error' => 'Selected withdrawal method is unavailable.'], 422);
    }
    if ($amount < (float)$pm['min_amount'] || $amount > (float)$pm['max_amount']) {
        jsonResponse(['error' => "Withdrawal must be between {$pm['min_amount']} and {$pm['max_amount']}."], 422);
    }

    $pdo->beginTransaction();
    try {
        $lockUser = $pdo->prepare('SELECT balance FROM users WHERE id = :uid FOR UPDATE');
        $lockUser->execute([':uid' => $userId]);
        $currentBalance = (float)$lockUser->fetchColumn();

        if ($amount <= 0 || $amount > $currentBalance) {
            $pdo->rollBack();
            jsonResponse(['error' => 'Insufficient available balance for withdrawal.'], 422);
        }

        $newBalance = round($currentBalance - $amount, 2);
        $updBal = $pdo->prepare(
            'UPDATE users
             SET balance = :bal, withdrawal_fee_status = "none",
                 saved_payout_method_id = :pmid, saved_bank_name = :bank, saved_account_holder = :holder,
                 saved_account_number = :acct, saved_routing_ifsc = :routing
             WHERE id = :uid'
        );
        $updBal->execute([
            ':bal' => $newBalance,
            ':pmid' => $methodId,
            ':bank' => $bankName,
            ':holder' => $holder,
            ':acct' => $accountNo,
            ':routing' => $routing,
            ':uid' => $userId,
        ]);

        $ins = $pdo->prepare(
            'INSERT INTO withdrawals (user_id, payment_method_id, amount, bank_name, account_holder_name, account_number_or_address, routing_or_ifsc, status)
             VALUES (:uid, :pmid, :amt, :bank, :holder, :acct, :routing, "pending")'
        );
        $ins->execute([
            ':uid' => $userId,
            ':pmid' => $methodId,
            ':amt' => $amount,
            ':bank' => $bankName,
            ':holder' => $holder,
            ':acct' => $accountNo,
            ':routing' => $routing,
        ]);
        $wdId = (int)$pdo->lastInsertId();
        $ref = 'WDR-' . str_pad((string)$wdId, 6, '0', STR_PAD_LEFT);

        $tx = $pdo->prepare(
            'INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
             VALUES (:uid, "withdrawal", :ref_id, :ref_code, :amt, :before, :after, "pending", :desc)'
        );
        $tx->execute([
            ':uid' => $userId,
            ':ref_id' => $wdId,
            ':ref_code' => $ref,
            ':amt' => $amount,
            ':before' => $currentBalance,
            ':after' => $newBalance,
            ':desc' => 'Withdrawal request to ' . $bankName . ' (Pending Review)',
        ]);

        $pdo->commit();
        jsonResponse([
            'id' => $wdId,
            'reference_code' => $ref,
            'status' => 'pending',
            'balance' => $newBalance,
            'message' => 'Withdrawal request submitted and funds reserved pending compliance review.',
        ], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Failed to process withdrawal request.'], 500);
    }
}

jsonResponse(['error' => 'Method not allowed'], 405);
