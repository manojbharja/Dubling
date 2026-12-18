import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const dataDir = process.env.VERCEL
  ? path.join('/tmp', 'aurelian-data')
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const db = new DatabaseSync(path.join(dataDir, 'platform.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'super_admin' CHECK (role IN ('super_admin','finance_admin','compliance_admin','support_admin')),
    is_active INTEGER NOT NULL DEFAULT 1,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    mobile_number TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    balance REAL NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked','suspended')),
    block_reason TEXT,
    kyc_status TEXT NOT NULL DEFAULT 'unverified' CHECK (kyc_status IN ('unverified','pending','verified','rejected')),
    withdrawal_fee_status TEXT NOT NULL DEFAULT 'none' CHECK (withdrawal_fee_status IN ('none','pending','approved','rejected')),
    saved_payout_method_id INTEGER,
    saved_bank_name TEXT NOT NULL DEFAULT '',
    saved_account_holder TEXT NOT NULL DEFAULT '',
    saved_account_number TEXT NOT NULL DEFAULT '',
    saved_routing_ifsc TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    admin_id INTEGER,
    session_token_hash TEXT NOT NULL UNIQUE,
    csrf_token TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    remember_me INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS investment_plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    target_audience TEXT NOT NULL DEFAULT '',
    min_amount REAL NOT NULL,
    max_amount REAL NOT NULL,
    return_amount REAL NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 1,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    settlement_rate_pct REAL NOT NULL DEFAULT 4.5,
    risk_level TEXT NOT NULL DEFAULT 'moderate' CHECK (risk_level IN ('low','moderate','elevated','high')),
    risk_disclosure TEXT NOT NULL,
    return_methodology TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS investments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','matured','cancelled')),
    methodology_snapshot TEXT NOT NULL,
    settlement_rate_pct REAL NOT NULL DEFAULT 0,
    return_amount REAL NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    matures_at TEXT NOT NULL,
    settled_amount REAL,
    settled_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES investment_plans(id) ON DELETE RESTRICT
  );

  CREATE TABLE IF NOT EXISTS payment_methods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    method_type TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (method_type IN ('bank_transfer','wire','upi','usdt_trc20','erc20','gateway_pending')),
    account_holder TEXT NOT NULL,
    account_identifier TEXT NOT NULL,
    qr_image_url TEXT NOT NULL DEFAULT '',
    instructions TEXT NOT NULL,
    min_amount REAL NOT NULL DEFAULT 500.00,
    max_amount REAL NOT NULL DEFAULT 1000000.00,
    supports_deposit INTEGER NOT NULL DEFAULT 1,
    supports_withdrawal INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS deposits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    payment_method_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    payment_reference TEXT NOT NULL UNIQUE,
    payer_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    admin_note TEXT,
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE RESTRICT,
    FOREIGN KEY (reviewed_by) REFERENCES admins(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS withdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    payment_method_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    bank_name TEXT NOT NULL,
    account_holder_name TEXT NOT NULL,
    account_number_or_address TEXT NOT NULL,
    routing_or_ifsc TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    admin_note TEXT,
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE RESTRICT,
    FOREIGN KEY (reviewed_by) REFERENCES admins(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('deposit','withdrawal','investment_allocation','investment_settlement','adjustment')),
    reference_id INTEGER,
    reference_code TEXT NOT NULL,
    amount REAL NOT NULL,
    balance_before REAL NOT NULL,
    balance_after REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','rejected','cancelled')),
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS kyc_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    document_type TEXT NOT NULL CHECK (document_type IN ('passport','national_id','drivers_license')),
    document_number TEXT NOT NULL,
    full_legal_name TEXT NOT NULL,
    country TEXT NOT NULL,
    submission_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
    reviewer_note TEXT,
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (reviewed_by) REFERENCES admins(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS website_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS market_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    symbol TEXT NOT NULL,
    interval_tf TEXT NOT NULL,
    candle_time INTEGER NOT NULL,
    open_price REAL NOT NULL,
    high_price REAL NOT NULL,
    low_price REAL NOT NULL,
    close_price REAL NOT NULL,
    volume REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL,
    is_simulated INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(symbol, interval_tf, candle_time)
  );

  CREATE TABLE IF NOT EXISTS admin_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE SET NULL
  );
  CREATE TABLE IF NOT EXISTS fee_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    fee_type TEXT NOT NULL CHECK (fee_type IN ('ekyc_charge','withdrawal_charge')),
    amount REAL NOT NULL,
    payment_method_id INTEGER,
    payment_reference TEXT NOT NULL UNIQUE,
    payer_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    admin_note TEXT,
    reviewed_by INTEGER,
    reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (payment_method_id) REFERENCES payment_methods(id) ON DELETE SET NULL,
    FOREIGN KEY (reviewed_by) REFERENCES admins(id) ON DELETE SET NULL
  );
`);

// Safe forward migrations for existing databases
function ensureColumn(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('users', 'withdrawal_fee_status', "TEXT NOT NULL DEFAULT 'none'");
ensureColumn('users', 'saved_payout_method_id', 'INTEGER');
ensureColumn('users', 'saved_bank_name', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'saved_account_holder', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'saved_account_number', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'saved_routing_ifsc', "TEXT NOT NULL DEFAULT ''");
ensureColumn('investment_plans', 'duration_minutes', 'INTEGER NOT NULL DEFAULT 30');
ensureColumn('investment_plans', 'settlement_rate_pct', 'REAL NOT NULL DEFAULT 4.5');
ensureColumn('investment_plans', 'return_amount', 'REAL NOT NULL DEFAULT 0');
ensureColumn('investments', 'settlement_rate_pct', 'REAL NOT NULL DEFAULT 0');
ensureColumn('investments', 'return_amount', 'REAL NOT NULL DEFAULT 0');
ensureColumn('payment_methods', 'qr_image_url', "TEXT NOT NULL DEFAULT ''");
db.exec('UPDATE investment_plans SET return_amount = ROUND(min_amount * (1.0 + settlement_rate_pct / 100.0), 2) WHERE return_amount <= 0');

export function seedInitialData(): void {
  // Upgrade initial USD defaults to INR + 30-min settlement if untouched
  const oldUsdCheck = db
    .prepare("SELECT COUNT(*) AS cnt FROM payment_methods WHERE name = 'Corporate Bank Wire (USD)'")
    .get() as { cnt: number };
  const anyDeposits = (db.prepare('SELECT COUNT(*) AS cnt FROM deposits').get() as { cnt: number }).cnt;
  const anyInvestments = (db.prepare('SELECT COUNT(*) AS cnt FROM investments').get() as { cnt: number }).cnt;

  if (oldUsdCheck.cnt > 0 && anyDeposits === 0) {
    db.exec('DELETE FROM payment_methods');
  }
  if (anyInvestments === 0) {
    const oldPlanCheck = db
      .prepare("SELECT COUNT(*) AS cnt FROM investment_plans WHERE name = 'Capital Preservation Reserve'")
      .get() as { cnt: number };
    if (oldPlanCheck.cnt > 0) {
      db.exec('DELETE FROM investment_plans');
    }
  }

  const planCount = (db.prepare('SELECT COUNT(*) AS cnt FROM investment_plans').get() as { cnt: number }).cnt;
  if (planCount === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO investment_plans (name, target_audience, min_amount, max_amount, return_amount, duration_days, duration_minutes, settlement_rate_pct, risk_level, risk_disclosure, return_methodology, is_active, sort_order)
      VALUES (?, ?, ?, ?, ROUND(? * (1.0 + ? / 100.0), 2), 1, ?, ?, ?, ?, ?, 1, ?)
    `);
    const plans = [
      [
        'VIP Express Liquid Desk',
        '30-Min Rapid Settlement',
        500,
        25000,
        30,
        2.5,
        'low',
        'Short-duration intraday liquidity allocation. Settlement depends on market execution conditions and platform reserve policy.',
        'Executes 30-minute intraday INR liquidity provisioning; principal plus configured settlement rate credits automatically to wallet upon maturity.',
        1,
      ],
      [
        'Prime Treasury 30M Mandate',
        'Balanced 30-Min Cycle',
        2500,
        100000,
        30,
        4.0,
        'moderate',
        'Subject to short-window spread compression and market volatility. Historical settlement performance does not assure future cycles.',
        'Captures short-horizon INR/USDT spread arbitrage over a 30-minute window with automated wallet settlement at cycle close.',
        2,
      ],
      [
        'Executive Momentum Desk',
        'Active 30-Min Execution',
        10000,
        250000,
        30,
        5.5,
        'moderate',
        'Intraday momentum exposure may incur adverse price swings during sudden liquidity events.',
        'Applies automated 30-minute breakout and order-book imbalance execution; realized proceeds settle directly into your INR wallet.',
        3,
      ],
      [
        'VIP Digital Arbitrage Sleeve',
        'High-Velocity Liquidity',
        25000,
        500000,
        30,
        7.0,
        'elevated',
        'Carries exchange venue risk, slippage risk, and rapid basis widening during high volatility.',
        'Runs delta-hedged cross-venue liquidity arbitrage across 30-minute intervals with instant wallet credit on maturity.',
        4,
      ],
      [
        'Private Wealth Index Desk',
        'Extended 60-Min Mandate',
        50000,
        1500000,
        60,
        9.5,
        'elevated',
        'Larger ticket allocation with extended 60-minute exposure; capital loss is possible during macroeconomic shocks.',
        'Allocates across multi-venue index futures and liquidity pools over 60 minutes, settling principal and realized return to wallet.',
        5,
      ],
      [
        'Black-Tier Sovereign Alpha',
        'Institutional VIP Desk',
        100000,
        5000000,
        30,
        11.0,
        'high',
        'High-risk quantitative mandate designed for experienced capital. Drawdowns can occur during sharp market dislocations.',
        'High-frequency statistical execution sleeve running 30-minute settlement epochs with automated wallet crediting upon completion.',
        6,
      ],
    ];
    for (const p of plans) {
      const [name, audience, minAmt, maxAmt, mins, rate, risk, disc, meth, sort] = p as [
        string,
        string,
        number,
        number,
        number,
        number,
        string,
        string,
        string,
        number,
      ];
      insertPlan.run(name, audience, minAmt, maxAmt, minAmt, rate, mins, rate, risk, disc, meth, sort);
    }
  }

  const pmCount = (db.prepare('SELECT COUNT(*) AS cnt FROM payment_methods').get() as { cnt: number }).cnt;
  if (pmCount === 0) {
    const insertPm = db.prepare(`
      INSERT INTO payment_methods (name, method_type, account_holder, account_identifier, instructions, min_amount, max_amount, supports_deposit, supports_withdrawal, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1, 1)
    `);
    insertPm.run(
      'UPI Instant Pay (GPay / PhonePe / Paytm)',
      'upi',
      'Aurelian Markets Treasury Pvt Ltd',
      'aurelian.treasury@icici',
      'Pay via any UPI app using the generated Payment Reference in the remarks/note field. Enter your 12-digit UTR number below for instant verification.',
      500,
      100000,
    );
    insertPm.run(
      'IMPS / NEFT Bank Transfer (INR)',
      'bank_transfer',
      'Aurelian Markets Custody Pvt Ltd',
      'Acct: 918020048192044 · IFSC: UTIB0000412 (Axis Bank)',
      'Transfer INR via IMPS or NEFT from your KYC-matched Indian bank account and include your Payment Reference + UTR.',
      1000,
      1000000,
    );
    insertPm.run(
      'RTGS Corporate Settlement (INR)',
      'wire',
      'Aurelian Private Wealth Clearing',
      'Acct: 000405118923 · IFSC: ICIC0000004 (ICICI Bank)',
      'Dedicated high-value RTGS clearing rail for VIP deposits and payouts. Treasury confirmation completes promptly.',
      25000,
      5000000,
    );
  }

  const defaultSettings: Array<[string, string]> = [
    ['site_name', 'Aurelian Markets VIP'],
    ['logo_url', '/src/assets/images/brand_emblem_1797569927050.jpg'],
    ['chart_data_source', 'binance_public'],
    ['default_symbol', 'BTCUSDT'],
    ['default_theme', 'vip_dark'],
    ['ekyc_charge_amount', '499'],
    ['withdrawal_charge_amount', '250'],
    ['support_email', 'concierge@aurelianmarkets.example'],
    ['support_phone', '+91 22 6128 0194'],
    ['support_telegram', 'aurelian_support'],
    ['support_whatsapp', '+912261280194'],
    ['support_hours', '24×7 VIP Treasury Desk (IST)'],
    [
      'banners_json',
      JSON.stringify([
        {
          id: 'b1',
          title: 'INR Treasury & 30-Minute Mandate Settlement',
          message: 'All deposits via UPI/IMPS/RTGS are verified by treasury. Matured 30-minute investment allocations settle automatically into your INR wallet.',
          tone: 'emerald',
          active: true,
        },
      ]),
    ],
  ];
  const insertSetting = db.prepare('INSERT OR IGNORE INTO website_settings (setting_key, setting_value) VALUES (?, ?)');
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v);
  }
  // Upgrade untouched initial defaults to VIP INR settings without overriding Admin edits
  db.prepare("UPDATE website_settings SET setting_value = 'Aurelian Markets VIP' WHERE setting_key = 'site_name' AND setting_value = 'Aurelian Markets'").run();
  db.prepare("UPDATE website_settings SET setting_value = '+91 22 6128 0194' WHERE setting_key = 'support_phone' AND setting_value = '+1 (212) 555-0194'").run();
  db.prepare("UPDATE website_settings SET setting_value = '24×7 VIP Treasury Desk (IST)' WHERE setting_key = 'support_hours' AND setting_value = 'Mon–Fri 08:00–20:00 UTC'").run();
  db.prepare("UPDATE website_settings SET setting_value = ? WHERE setting_key = 'banners_json' AND setting_value LIKE '%Manual compliance review prior to ledger settlement%'").run(defaultSettings[7][1]);
}

export function runTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/**
 * Automatically settles matured active investments into the user's INR wallet
 * once their configured duration (e.g., 30 minutes) has elapsed.
 */
export function settleMaturedInvestments(): number {
  const due = db
    .prepare(
      `SELECT i.id, i.user_id, i.amount, i.settlement_rate_pct, i.return_amount AS inv_return_amount,
              p.name AS plan_name, p.min_amount AS plan_min, p.return_amount AS plan_return_amount, p.settlement_rate_pct AS plan_rate
       FROM investments i
       INNER JOIN investment_plans p ON p.id = i.plan_id
       WHERE i.status = 'active' AND i.matures_at <= datetime('now')`,
    )
    .all() as Array<{
    id: number;
    user_id: number;
    amount: number;
    settlement_rate_pct: number;
    inv_return_amount: number;
    plan_name: string;
    plan_min: number;
    plan_return_amount: number;
    plan_rate: number;
  }>;

  if (due.length === 0) return 0;

  let settledCount = 0;
  for (const item of due) {
    runTransaction(() => {
      const fresh = db.prepare("SELECT status FROM investments WHERE id = ? AND status = 'active'").get(item.id);
      if (!fresh) return;

      const rate = Number(item.settlement_rate_pct || item.plan_rate || 0);
      let payout = Math.round(Number(item.amount) * (1 + rate / 100) * 100) / 100;
      if (Number(item.inv_return_amount) > 0) {
        payout = Math.round(Number(item.inv_return_amount) * 100) / 100;
      } else if (Number(item.plan_return_amount) > 0 && Number(item.plan_min) > 0) {
        payout = Math.round(Number(item.amount) * (Number(item.plan_return_amount) / Number(item.plan_min)) * 100) / 100;
      }

      const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(item.user_id) as { balance: number } | undefined;
      if (!u) return;

      const before = Number(u.balance);
      const after = Math.round((before + payout) * 100) / 100;

      db.prepare("UPDATE users SET balance = ?, updated_at = datetime('now') WHERE id = ?").run(after, item.user_id);
      db.prepare(
        "UPDATE investments SET status = 'matured', settled_amount = ?, settled_at = datetime('now') WHERE id = ?",
      ).run(payout, item.id);

      const ref = `SET-${String(item.id).padStart(6, '0')}`;
      db.prepare(
        `INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
         VALUES (?, 'investment_settlement', ?, ?, ?, ?, ?, 'completed', ?)`,
      ).run(
        item.user_id,
        item.id,
        ref,
        payout,
        before,
        after,
        `${item.plan_name} matured — ₹${payout.toLocaleString('en-IN')} settled to INR wallet`,
      );
      settledCount++;
    });
  }
  return settledCount;
}
