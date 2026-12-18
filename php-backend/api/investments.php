<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
sendSecurityHeaders();

$pdo = getDbConnection();

// Auto-settle matured investments before loading/allocating
function settleMaturedInvestmentsPhp(PDO $pdo): void
{
    $due = $pdo->query(
        'SELECT i.id, i.user_id, i.amount, i.settlement_rate_pct, i.return_amount AS inv_return_amount,
                p.name AS plan_name, p.min_amount AS plan_min, p.return_amount AS plan_return_amount, p.settlement_rate_pct AS plan_rate
         FROM investments i
         INNER JOIN investment_plans p ON p.id = i.plan_id
         WHERE i.status = "active" AND i.matures_at <= UTC_TIMESTAMP()'
    )->fetchAll();

    foreach ($due as $item) {
        $pdo->beginTransaction();
        try {
            $lockInv = $pdo->prepare('SELECT status FROM investments WHERE id = :id FOR UPDATE');
            $lockInv->execute([':id' => $item['id']]);
            if ($lockInv->fetchColumn() !== 'active') {
                $pdo->rollBack();
                continue;
            }

            $rate = (float)($item['settlement_rate_pct'] ?: $item['plan_rate']);
            $payout = round((float)$item['amount'] * (1.0 + $rate / 100.0), 2);
            if ((float)($item['inv_return_amount'] ?? 0) > 0) {
                $payout = round((float)$item['inv_return_amount'], 2);
            } elseif ((float)($item['plan_return_amount'] ?? 0) > 0 && (float)($item['plan_min'] ?? 0) > 0) {
                $payout = round((float)$item['amount'] * ((float)$item['plan_return_amount'] / (float)$item['plan_min']), 2);
            }

            $lockUser = $pdo->prepare('SELECT balance FROM users WHERE id = :uid FOR UPDATE');
            $lockUser->execute([':uid' => $item['user_id']]);
            $before = (float)$lockUser->fetchColumn();
            $after = round($before + $payout, 2);

            $pdo->prepare('UPDATE users SET balance = :bal WHERE id = :uid')->execute([':bal' => $after, ':uid' => $item['user_id']]);
            $pdo->prepare('UPDATE investments SET status = "matured", settled_amount = :amt, settled_at = UTC_TIMESTAMP() WHERE id = :id')
                ->execute([':amt' => $payout, ':id' => $item['id']]);

            $ref = 'SET-' . str_pad((string)$item['id'], 6, '0', STR_PAD_LEFT);
            $pdo->prepare(
                'INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
                 VALUES (:uid, "investment_settlement", :rid, :rcode, :amt, :before, :after, "completed", :desc)'
            )->execute([
                ':uid' => $item['user_id'],
                ':rid' => $item['id'],
                ':rcode' => $ref,
                ':amt' => $payout,
                ':before' => $before,
                ':after' => $after,
                ':desc' => $item['plan_name'] . ' matured — Principal + ' . $rate . '% settled to INR wallet',
            ]);
            $pdo->commit();
        } catch (Throwable $e) {
            $pdo->rollBack();
        }
    }
}

settleMaturedInvestmentsPhp($pdo);
$user = requireAuthenticatedUser($pdo);
$userId = (int)$user['id'];
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    $plans = $pdo->query(
        'SELECT id, name, target_audience, min_amount, max_amount, return_amount, duration_days, duration_minutes, settlement_rate_pct, risk_level, risk_disclosure, return_methodology
         FROM investment_plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    )->fetchAll();

    $invStmt = $pdo->prepare(
        'SELECT i.id, i.plan_id, p.name AS plan_name, p.risk_level, i.amount, i.status, i.methodology_snapshot, i.settlement_rate_pct, i.return_amount, i.started_at, i.matures_at, i.settled_amount, i.settled_at
         FROM investments i INNER JOIN investment_plans p ON p.id = i.plan_id
         WHERE i.user_id = :uid ORDER BY i.created_at DESC'
    );
    $invStmt->execute([':uid' => $userId]);

    jsonResponse([
        'plans' => $plans,
        'investments' => $invStmt->fetchAll(),
    ]);
}

if ($method === 'POST') {
    $body = getJsonBody();
    $planId = (int)($body['plan_id'] ?? 0);
    $amount = round((float)($body['amount'] ?? 0), 2);

    $planStmt = $pdo->prepare('SELECT * FROM investment_plans WHERE id = :id AND is_active = 1 LIMIT 1');
    $planStmt->execute([':id' => $planId]);
    $plan = $planStmt->fetch();
    if (!$plan) {
        jsonResponse(['error' => 'Selected investment plan is unavailable.'], 404);
    }
    if ($amount < (float)$plan['min_amount'] || $amount > (float)$plan['max_amount']) {
        jsonResponse(['error' => "Allocation must be between ₹{$plan['min_amount']} and ₹{$plan['max_amount']}."], 422);
    }

    $durationMins = max(1, (int)($plan['duration_minutes'] ?? 30));
    $ratePct = (float)($plan['settlement_rate_pct'] ?? 0);
    $computedReturn = round($amount * (1.0 + $ratePct / 100.0), 2);
    if ((float)($plan['return_amount'] ?? 0) > 0 && (float)$plan['min_amount'] > 0) {
        $computedReturn = abs($amount - (float)$plan['min_amount']) < 0.01
            ? round((float)$plan['return_amount'], 2)
            : round($amount * ((float)$plan['return_amount'] / (float)$plan['min_amount']), 2);
    }

    $pdo->beginTransaction();
    try {
        $lock = $pdo->prepare('SELECT balance FROM users WHERE id = :uid FOR UPDATE');
        $lock->execute([':uid' => $userId]);
        $currentBalance = (float)$lock->fetchColumn();

        if ($amount <= 0 || $amount > $currentBalance) {
            $pdo->rollBack();
            jsonResponse(['error' => 'Insufficient available balance for this allocation.'], 422);
        }

        $newBalance = round($currentBalance - $amount, 2);
        $pdo->prepare('UPDATE users SET balance = :bal WHERE id = :uid')->execute([':bal' => $newBalance, ':uid' => $userId]);

        $startedAt = gmdate('Y-m-d H:i:s');
        $maturesAt = gmdate('Y-m-d H:i:s', time() + ($durationMins * 60));
        $ins = $pdo->prepare(
            'INSERT INTO investments (user_id, plan_id, amount, status, methodology_snapshot, settlement_rate_pct, return_amount, started_at, matures_at)
             VALUES (:uid, :pid, :amt, "active", :meth, :rate, :ret, :start, :matures)'
        );
        $ins->execute([
            ':uid' => $userId,
            ':pid' => $planId,
            ':amt' => $amount,
            ':meth' => $plan['return_methodology'],
            ':rate' => $ratePct,
            ':ret' => $computedReturn,
            ':start' => $startedAt,
            ':matures' => $maturesAt,
        ]);
        $invId = (int)$pdo->lastInsertId();
        $ref = 'INV-' . str_pad((string)$invId, 6, '0', STR_PAD_LEFT);

        $pdo->prepare(
            'INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
             VALUES (:uid, "investment_allocation", :ref_id, :ref_code, :amt, :before, :after, "completed", :desc)'
        )->execute([
            ':uid' => $userId,
            ':ref_id' => $invId,
            ':ref_code' => $ref,
            ':amt' => $amount,
            ':before' => $currentBalance,
            ':after' => $newBalance,
            ':desc' => 'Allocated to ' . $plan['name'] . ' (' . $durationMins . ' min cycle)',
        ]);

        $pdo->commit();
        jsonResponse([
            'id' => $invId,
            'reference_code' => $ref,
            'balance' => $newBalance,
            'matures_at' => $maturesAt,
            'message' => "Allocated to {$plan['name']}. Return settles to wallet in {$durationMins} minutes.",
        ], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        jsonResponse(['error' => 'Unable to complete investment allocation.'], 500);
    }
}

jsonResponse(['error' => 'Method not allowed'], 405);
