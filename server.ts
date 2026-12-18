import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { db, runTransaction, seedInitialData, settleMaturedInvestments } from './server/db.ts';
import { getMarketData } from './server/market.ts';
import {
  clearAuthCookie,
  createSession,
  getAuthenticatedAdmin,
  getAuthenticatedUser,
  hashPassword,
  logAdminAction,
  rateLimitMiddleware,
  sanitizeText,
  setAuthCookie,
  validateOriginAndCsrf,
  verifyPassword,
} from './server/security.ts';
import { DEFAULT_CMS_CONTENT } from './src/lib/cmsDefaults.ts';

dotenv.config();
seedInitialData();
settleMaturedInvestments();
if (!process.env.VERCEL) {
  setInterval(() => {
    try {
      settleMaturedInvestments();
    } catch {
      // ignore transient scheduler tick error
    }
  }, 15_000);
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

let lastSettlementTick = Date.now();

// Security headers & periodic settlement trigger for serverless environments
app.use('/api', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  const now = Date.now();
  if (now - lastSettlementTick > 10_000) {
    lastSettlementTick = now;
    try {
      settleMaturedInvestments();
    } catch {
      // ignore transient tick error
    }
  }
  next();
});

// ========================
// PUBLIC SETTINGS & MARKET
// ========================
app.get('/api/dashboard/public-settings', (_req, res) => {
  const rows = db.prepare('SELECT setting_key, setting_value FROM website_settings').all() as Array<{
    setting_key: string;
    setting_value: string;
  }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.setting_key] = r.setting_value;
  let banners: unknown[] = [];
  try {
    banners = JSON.parse(map.banners_json || '[]');
  } catch {
    banners = [];
  }
  let parsedCms: Record<string, string> = {};
  try {
    const raw = JSON.parse(map.cms_json || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsedCms = raw as Record<string, string>;
    }
  } catch {
    parsedCms = {};
  }
  const cms = { ...DEFAULT_CMS_CONTENT };
  for (const key of Object.keys(DEFAULT_CMS_CONTENT) as Array<keyof typeof DEFAULT_CMS_CONTENT>) {
    if (typeof parsedCms[key] === 'string' && parsedCms[key].trim().length > 0) {
      cms[key] = parsedCms[key];
    }
  }
  res.json({
    site_name: map.site_name || 'Aurelian Markets',
    logo_url: map.logo_url || '/src/assets/images/brand_emblem_1797569927050.jpg',
    chart_data_source: map.chart_data_source || 'binance_public',
    default_symbol: map.default_symbol || 'BTCUSDT',
    default_theme: ['vip_dark', 'vip_white', 'royal_emerald'].includes(map.default_theme)
      ? map.default_theme
      : 'vip_dark',
    ekyc_charge_amount: Math.max(0, Number(map.ekyc_charge_amount ?? 499)),
    withdrawal_charge_amount: Math.max(0, Number(map.withdrawal_charge_amount ?? 250)),
    support_email: map.support_email || '',
    support_phone: map.support_phone || '',
    support_telegram: map.support_telegram || '',
    support_whatsapp: map.support_whatsapp || '',
    support_hours: map.support_hours || '',
    banners,
    cms,
  });
});

app.get('/api/market', async (req, res) => {
  try {
    const symbol = typeof req.query.symbol === 'string' ? req.query.symbol : 'BTCUSDT';
    const interval = typeof req.query.interval === 'string' ? req.query.interval : '15m';
    const feed = await getMarketData(symbol, interval);
    res.json(feed);
  } catch {
    res.status(500).json({ error: 'Market feed error' });
  }
});

// ========================
// USER AUTHENTICATION
// ========================
app.post('/api/auth/register', rateLimitMiddleware('register', 12, 300_000), (req, res) => {
  const originErr = validateOriginAndCsrf(req, null, true);
  if (originErr) {
    res.status(403).json({ error: originErr });
    return;
  }

  const fullName = sanitizeText(req.body?.full_name, 120);
  const mobile = String(req.body?.mobile_number || '').replace(/[^\d+]/g, '');
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const confirm = String(req.body?.confirm_password || '');
  const terms = Boolean(req.body?.terms_accepted);

  if (fullName.length < 2) {
    res.status(422).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!/^\+?\d{7,15}$/.test(mobile)) {
    res.status(422).json({ error: 'Enter a valid mobile number (7–15 digits).' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(422).json({ error: 'Enter a valid email address.' });
    return;
  }
  if (password.length < 8) {
    res.status(422).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (password !== confirm) {
    res.status(422).json({ error: 'Password and confirmation do not match.' });
    return;
  }
  if (!terms) {
    res.status(422).json({ error: 'You must accept the Terms and Conditions to register.' });
    return;
  }

  const exists = db.prepare('SELECT id FROM users WHERE mobile_number = ? OR email = ? LIMIT 1').get(mobile, email);
  if (exists) {
    res.status(409).json({ error: 'An account with this mobile number or email already exists.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO users (full_name, mobile_number, email, password_hash, balance, status, kyc_status)
       VALUES (?, ?, ?, ?, 0.00, 'active', 'unverified')`,
    )
    .run(fullName, mobile, email, hashPassword(password));

  const userId = Number(info.lastInsertRowid);
  const session = createSession(userId, null, false, req.ip || '', String(req.headers['user-agent'] || ''));
  setAuthCookie(req, res, 'am_user_session', session.token, session.ttl);

  res.status(201).json({
    token: session.token,
    csrfToken: session.csrfToken,
    user: {
      id: userId,
      full_name: fullName,
      mobile_number: mobile,
      email,
      balance: 0,
      status: 'active',
      kyc_status: 'unverified',
      withdrawal_fee_status: 'none',
      saved_payout_method_id: null,
      saved_bank_name: '',
      saved_account_holder: '',
      saved_account_number: '',
      saved_routing_ifsc: '',
    },
  });
});

app.post('/api/auth/login', rateLimitMiddleware('login', 15, 300_000), (req, res) => {
  const originErr = validateOriginAndCsrf(req, null, true);
  if (originErr) {
    res.status(403).json({ error: originErr });
    return;
  }

  const mobile = String(req.body?.mobile_number || '').replace(/[^\d+]/g, '');
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.remember_me);

  const user = db
    .prepare(
      `SELECT id, full_name, mobile_number, email, password_hash, balance, status, block_reason, kyc_status, withdrawal_fee_status,
              saved_payout_method_id, saved_bank_name, saved_account_holder, saved_account_number, saved_routing_ifsc, created_at
       FROM users WHERE mobile_number = ? LIMIT 1`,
    )
    .get(mobile) as
    | {
        id: number;
        full_name: string;
        mobile_number: string;
        email: string;
        password_hash: string;
        balance: number;
        status: string;
        block_reason: string | null;
        kyc_status: string;
        withdrawal_fee_status: string;
        saved_payout_method_id: number | null;
        saved_bank_name: string;
        saved_account_holder: string;
        saved_account_number: string;
        saved_routing_ifsc: string;
        created_at: string;
      }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid mobile number or password.' });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: `Account suspended: ${user.block_reason || 'Contact support.'}` });
    return;
  }

  const session = createSession(user.id, null, rememberMe, req.ip || '', String(req.headers['user-agent'] || ''));
  setAuthCookie(req, res, 'am_user_session', session.token, rememberMe ? session.ttl : 0);

  res.json({
    token: session.token,
    csrfToken: session.csrfToken,
    user: {
      id: user.id,
      full_name: user.full_name,
      mobile_number: user.mobile_number,
      email: user.email,
      balance: Number(user.balance),
      status: user.status,
      kyc_status: user.kyc_status,
      withdrawal_fee_status: user.withdrawal_fee_status || 'none',
      saved_payout_method_id: user.saved_payout_method_id ?? null,
      saved_bank_name: user.saved_bank_name || '',
      saved_account_holder: user.saved_account_holder || '',
      saved_account_number: user.saved_account_number || '',
      saved_routing_ifsc: user.saved_routing_ifsc || '',
      created_at: user.created_at,
    },
  });
});

app.post('/api/auth/forgot-password', rateLimitMiddleware('forgot', 8, 300_000), (req, res) => {
  const mobile = String(req.body?.mobile_number || '').replace(/[^\d+]/g, '');
  if (!mobile) {
    res.status(422).json({ error: 'Mobile number is required.' });
    return;
  }
  res.json({
    message:
      'If an account matches that mobile number, password reset instructions have been queued for the registered email address.',
  });
});

app.get('/api/auth/me', (req, res) => {
  settleMaturedInvestments();
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  res.json({
    csrfToken: auth.user.csrf_token,
    user: {
      id: auth.user.id,
      full_name: auth.user.full_name,
      mobile_number: auth.user.mobile_number,
      email: auth.user.email,
      balance: Number(auth.user.balance),
      status: auth.user.status,
      kyc_status: auth.user.kyc_status,
      withdrawal_fee_status: auth.user.withdrawal_fee_status || 'none',
      saved_payout_method_id: auth.user.saved_payout_method_id ?? null,
      saved_bank_name: auth.user.saved_bank_name || '',
      saved_account_holder: auth.user.saved_account_holder || '',
      saved_account_number: auth.user.saved_account_number || '',
      saved_routing_ifsc: auth.user.saved_routing_ifsc || '',
      created_at: auth.user.created_at,
    },
  });
});

app.post('/api/auth/change-password', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const current = String(req.body?.current_password || '');
  const next = String(req.body?.new_password || '');
  const confirm = String(req.body?.confirm_password || '');
  if (next.length < 8 || next !== confirm) {
    res.status(422).json({ error: 'New password must be at least 8 characters and match confirmation.' });
    return;
  }
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(auth.user.id) as { password_hash: string };
  if (!verifyPassword(current, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    hashPassword(next),
    auth.user.id,
  );
  res.json({ message: 'Password updated successfully.' });
});

app.post('/api/auth/logout', (req, res) => {
  const auth = req.headers.authorization;
  let token: string | null = null;
  if (typeof auth === 'string') {
    const m = auth.trim().match(/^Bearer\s+([a-f0-9]{64})$/i);
    if (m) token = m[1];
  }
  if (!token && req.headers.cookie) {
    const match = req.headers.cookie.match(/am_user_session=([a-f0-9]{64})/i);
    if (match) token = match[1];
  }
  if (token) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    db.prepare('DELETE FROM user_sessions WHERE session_token_hash = ?').run(hash);
  }
  clearAuthCookie(req, res, 'am_user_session');
  res.json({ message: 'Logged out.' });
});

// ========================
// USER DASHBOARD & TREASURY
// ========================
app.get('/api/dashboard/overview', (req, res) => {
  settleMaturedInvestments();
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const uid = auth.user.id;
  const transactions = db
    .prepare(
      'SELECT id, type, reference_code, amount, balance_before, balance_after, status, description, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50',
    )
    .all(uid);

  const investments = db
    .prepare(
      `SELECT i.id, i.plan_id, p.name AS plan_name, p.risk_level, i.amount, i.status, i.methodology_snapshot, i.settlement_rate_pct, i.return_amount, i.started_at, i.matures_at, i.settled_amount, i.settled_at
       FROM investments i INNER JOIN investment_plans p ON p.id = i.plan_id
       WHERE i.user_id = ? ORDER BY i.id DESC`,
    )
    .all(uid) as Array<{ status: string; amount: number }>;

  const activeInvested = investments
    .filter((i) => i.status === 'active')
    .reduce((acc, i) => acc + Number(i.amount), 0);

  const pendingDep = (
    db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM deposits WHERE user_id = ? AND status = 'pending'").get(uid) as {
      total: number;
    }
  ).total;
  const pendingWd = (
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM withdrawals WHERE user_id = ? AND status = 'pending'")
      .get(uid) as { total: number }
  ).total;

  res.json({
    user: {
      id: auth.user.id,
      full_name: auth.user.full_name,
      mobile_number: auth.user.mobile_number,
      email: auth.user.email,
      balance: Number(auth.user.balance),
      kyc_status: auth.user.kyc_status,
      withdrawal_fee_status: auth.user.withdrawal_fee_status || 'none',
      saved_payout_method_id: auth.user.saved_payout_method_id ?? null,
      saved_bank_name: auth.user.saved_bank_name || '',
      saved_account_holder: auth.user.saved_account_holder || '',
      saved_account_number: auth.user.saved_account_number || '',
      saved_routing_ifsc: auth.user.saved_routing_ifsc || '',
      created_at: auth.user.created_at,
    },
    summary: {
      available_balance: Number(auth.user.balance),
      active_invested: Number(activeInvested.toFixed(2)),
      pending_deposits: Number(pendingDep.toFixed(2)),
      pending_withdrawals: Number(pendingWd.toFixed(2)),
    },
    transactions,
    investments,
  });
});

app.get('/api/deposits', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const methods = db
    .prepare(
      'SELECT id, name, method_type, account_holder, account_identifier, qr_image_url, instructions, min_amount, max_amount FROM payment_methods WHERE is_active = 1 AND supports_deposit = 1 ORDER BY id ASC',
    )
    .all();
  const deposits = db
    .prepare(
      `SELECT d.id, d.amount, d.payment_reference, d.payer_note, d.status, d.admin_note, d.created_at, d.reviewed_at, pm.name AS payment_method_name
       FROM deposits d INNER JOIN payment_methods pm ON pm.id = d.payment_method_id
       WHERE d.user_id = ? ORDER BY d.id DESC`,
    )
    .all(auth.user.id);
  res.json({ payment_methods: methods, deposits });
});

app.post('/api/deposits', rateLimitMiddleware('deposit', 15, 300_000), (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const methodId = Number(req.body?.payment_method_id || 0);
  const amount = Math.round(Number(req.body?.amount || 0) * 100) / 100;
  const payerNote = sanitizeText(req.body?.payer_note, 255);

  const pm = db
    .prepare('SELECT * FROM payment_methods WHERE id = ? AND is_active = 1 AND supports_deposit = 1 LIMIT 1')
    .get(methodId) as { id: number; name: string; min_amount: number; max_amount: number } | undefined;

  if (!pm) {
    res.status(422).json({ error: 'Selected payment method is not available.' });
    return;
  }
  if (!Number.isFinite(amount) || amount < pm.min_amount || amount > pm.max_amount) {
    res.status(422).json({ error: `Deposit amount must be between ₹${pm.min_amount} and ₹${pm.max_amount}.` });
    return;
  }

  const ref = `DEP-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const uid = auth.user.id;
  const bal = Number(auth.user.balance);

  const depId = runTransaction(() => {
    const info = db
      .prepare(
        `INSERT INTO deposits (user_id, payment_method_id, amount, payment_reference, payer_note, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
      )
      .run(uid, methodId, amount, ref, payerNote);
    const id = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
       VALUES (?, 'deposit', ?, ?, ?, ?, ?, 'pending', ?)`,
    ).run(uid, id, ref, amount, bal, bal, `Deposit request via ${pm.name} (Pending Verification)`);
    return id;
  });

  res.status(201).json({
    id: depId,
    payment_reference: ref,
    status: 'pending',
    amount,
    message: 'Payment reference generated. Funds will be credited after treasury verification.',
  });
});

function getFeeSettings(): { ekycCharge: number; withdrawalCharge: number } {
  const rows = db
    .prepare("SELECT setting_key, setting_value FROM website_settings WHERE setting_key IN ('ekyc_charge_amount','withdrawal_charge_amount')")
    .all() as Array<{ setting_key: string; setting_value: string }>;
  let ekycCharge = 499;
  let withdrawalCharge = 250;
  for (const r of rows) {
    if (r.setting_key === 'ekyc_charge_amount') ekycCharge = Math.max(0, Number(r.setting_value || 0));
    if (r.setting_key === 'withdrawal_charge_amount') withdrawalCharge = Math.max(0, Number(r.setting_value || 0));
  }
  return {
    ekycCharge: Number.isFinite(ekycCharge) ? ekycCharge : 0,
    withdrawalCharge: Number.isFinite(withdrawalCharge) ? withdrawalCharge : 0,
  };
}

app.get('/api/withdrawals', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const methods = db
    .prepare(
      'SELECT id, name, method_type, min_amount, max_amount FROM payment_methods WHERE is_active = 1 AND supports_withdrawal = 1 ORDER BY id ASC',
    )
    .all();
  const depositMethods = db
    .prepare(
      'SELECT id, name, method_type, account_holder, account_identifier, qr_image_url, instructions, min_amount, max_amount FROM payment_methods WHERE is_active = 1 AND supports_deposit = 1 ORDER BY id ASC',
    )
    .all();
  const withdrawals = db
    .prepare(
      `SELECT w.id, w.amount, w.bank_name, w.account_holder_name, w.account_number_or_address, w.routing_or_ifsc, w.status, w.admin_note, w.created_at, w.reviewed_at, pm.name AS payment_method_name
       FROM withdrawals w INNER JOIN payment_methods pm ON pm.id = w.payment_method_id
       WHERE w.user_id = ? ORDER BY w.id DESC`,
    )
    .all(auth.user.id);
  const feeRequests = db
    .prepare(
      `SELECT fr.*, pm.name AS payment_method_name
       FROM fee_requests fr LEFT JOIN payment_methods pm ON pm.id = fr.payment_method_id
       WHERE fr.user_id = ? ORDER BY fr.id DESC LIMIT 20`,
    )
    .all(auth.user.id);
  const fees = getFeeSettings();
  res.json({
    payment_methods: methods,
    deposit_methods: depositMethods,
    withdrawals,
    fee_requests: feeRequests,
    kyc_status: auth.user.kyc_status,
    withdrawal_fee_status: auth.user.withdrawal_fee_status || 'none',
    ekyc_charge_amount: fees.ekycCharge,
    withdrawal_charge_amount: fees.withdrawalCharge,
    saved_bank: {
      payment_method_id: auth.user.saved_payout_method_id ?? null,
      bank_name: auth.user.saved_bank_name || '',
      account_holder_name: auth.user.saved_account_holder || '',
      account_number_or_address: auth.user.saved_account_number || '',
      routing_or_ifsc: auth.user.saved_routing_ifsc || '',
    },
  });
});

app.post('/api/withdrawals/save-bank-details', rateLimitMiddleware('save_bank', 20, 300_000), (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const payoutMethodId = Number(req.body?.payment_method_id || 0);
  const bankName = sanitizeText(req.body?.bank_name, 120);
  const holder = sanitizeText(req.body?.account_holder_name, 120);
  const accountNo = sanitizeText(req.body?.account_number_or_address, 190);
  const routing = sanitizeText(req.body?.routing_or_ifsc, 80);

  if (!bankName || !holder || !accountNo) {
    res.status(422).json({ error: 'Complete Bank Name, Account Holder Name, and Account No. / UPI ID.' });
    return;
  }

  db.prepare(
    `UPDATE users
     SET saved_payout_method_id = ?, saved_bank_name = ?, saved_account_holder = ?, saved_account_number = ?, saved_routing_ifsc = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(payoutMethodId > 0 ? payoutMethodId : null, bankName, holder, accountNo, routing, auth.user.id);

  res.json({
    saved_bank: {
      payment_method_id: payoutMethodId > 0 ? payoutMethodId : null,
      bank_name: bankName,
      account_holder_name: holder,
      account_number_or_address: accountNo,
      routing_or_ifsc: routing,
    },
    message: 'Withdrawal account details saved.',
  });
});

app.post('/api/withdrawals/ekyc-submit', rateLimitMiddleware('ekyc_fee', 10, 300_000), (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const docType = String(req.body?.document_type || 'national_id');
  const docNumber = sanitizeText(req.body?.document_number, 80);
  const legalName = sanitizeText(req.body?.full_legal_name, 120);
  const country = sanitizeText(req.body?.country || 'India', 80);
  const methodId = Number(req.body?.payment_method_id || 0);
  const payerNote = sanitizeText(req.body?.payer_note, 255);

  const payoutMethodId = Number(req.body?.payout_method_id || 0);
  const bankName = sanitizeText(req.body?.bank_name, 120);
  const holderName = sanitizeText(req.body?.account_holder_name, 120);
  const accountNo = sanitizeText(req.body?.account_number_or_address, 190);
  const routing = sanitizeText(req.body?.routing_or_ifsc, 80);

  if (!['passport', 'national_id', 'drivers_license'].includes(docType)) {
    res.status(422).json({ error: 'Invalid document type.' });
    return;
  }
  if (!docNumber || !legalName || !country) {
    res.status(422).json({ error: 'Full legal name, document number, and country are required for e-KYC.' });
    return;
  }

  const { ekycCharge } = getFeeSettings();
  if (ekycCharge > 0) {
    const pm = db
      .prepare('SELECT id FROM payment_methods WHERE id = ? AND is_active = 1 AND supports_deposit = 1 LIMIT 1')
      .get(methodId);
    if (!pm) {
      res.status(422).json({ error: 'Select a valid payment method for e-KYC charge payment.' });
      return;
    }
    if (!payerNote || payerNote.length < 4) {
      res.status(422).json({ error: `Enter the UTR / payment reference for the ₹${ekycCharge} e-KYC charge.` });
      return;
    }
  }

  const ref = `EKYC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  runTransaction(() => {
    db.prepare(
      `INSERT INTO kyc_documents (user_id, document_type, document_number, full_legal_name, country, submission_note, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(auth.user!.id, docType, docNumber, legalName, country, payerNote || 'e-KYC submission');

    db.prepare(
      `INSERT INTO fee_requests (user_id, fee_type, amount, payment_method_id, payment_reference, payer_note, status)
       VALUES (?, 'ekyc_charge', ?, ?, ?, ?, 'pending')`,
    ).run(auth.user!.id, ekycCharge, methodId > 0 ? methodId : null, ref, payerNote || 'No charge');

    if (bankName && holderName && accountNo) {
      db.prepare(
        `UPDATE users
         SET kyc_status = 'pending',
             saved_payout_method_id = ?, saved_bank_name = ?, saved_account_holder = ?, saved_account_number = ?, saved_routing_ifsc = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
      ).run(payoutMethodId > 0 ? payoutMethodId : null, bankName, holderName, accountNo, routing, auth.user!.id);
    } else {
      db.prepare("UPDATE users SET kyc_status = 'pending', updated_at = datetime('now') WHERE id = ?").run(auth.user!.id);
    }
  });

  res.status(201).json({
    kyc_status: 'pending',
    payment_reference: ref,
    amount: ekycCharge,
    message: 'e-KYC form, account details, and charge payment submitted. Admin will review and approve shortly.',
  });
});

app.post('/api/withdrawals/charge-submit', rateLimitMiddleware('wd_fee', 10, 300_000), (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  if (auth.user.kyc_status !== 'verified') {
    res.status(403).json({ code: 'EKYC_REQUIRED', error: 'Complete e-KYC approval before paying Withdrawal Charge.' });
    return;
  }
  const methodId = Number(req.body?.payment_method_id || 0);
  const payerNote = sanitizeText(req.body?.payer_note, 255);
  const { withdrawalCharge } = getFeeSettings();

  if (withdrawalCharge > 0) {
    const pm = db
      .prepare('SELECT id FROM payment_methods WHERE id = ? AND is_active = 1 AND supports_deposit = 1 LIMIT 1')
      .get(methodId);
    if (!pm) {
      res.status(422).json({ error: 'Select a valid payment method for the Withdrawal Charge.' });
      return;
    }
    if (!payerNote || payerNote.length < 4) {
      res.status(422).json({ error: `Enter the UTR / payment reference for the ₹${withdrawalCharge} Withdrawal Charge.` });
      return;
    }
  }

  const ref = `WDFEE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  runTransaction(() => {
    db.prepare(
      `INSERT INTO fee_requests (user_id, fee_type, amount, payment_method_id, payment_reference, payer_note, status)
       VALUES (?, 'withdrawal_charge', ?, ?, ?, ?, 'pending')`,
    ).run(auth.user!.id, withdrawalCharge, methodId > 0 ? methodId : null, ref, payerNote || 'No charge');

    db.prepare("UPDATE users SET withdrawal_fee_status = 'pending', updated_at = datetime('now') WHERE id = ?").run(
      auth.user!.id,
    );
  });

  res.status(201).json({
    withdrawal_fee_status: 'pending',
    payment_reference: ref,
    amount: withdrawalCharge,
    message: 'Withdrawal Charge payment submitted. Admin approval will unlock your withdrawal submission.',
  });
});

app.post('/api/withdrawals', rateLimitMiddleware('withdraw', 10, 300_000), (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const methodId = Number(req.body?.payment_method_id || 0);
  const amount = Math.round(Number(req.body?.amount || 0) * 100) / 100;
  const bankName = sanitizeText(req.body?.bank_name, 120);
  const holder = sanitizeText(req.body?.account_holder_name, 120);
  const accountNo = sanitizeText(req.body?.account_number_or_address, 190);
  const routing = sanitizeText(req.body?.routing_or_ifsc, 80);

  if (!bankName || !holder || !accountNo) {
    res.status(422).json({ error: 'Complete payout institution, holder name, and account/wallet identifier.' });
    return;
  }

  const fees = getFeeSettings();
  if (auth.user.kyc_status !== 'verified') {
    res.status(403).json({
      code: 'EKYC_REQUIRED',
      kyc_status: auth.user.kyc_status,
      ekyc_charge_amount: fees.ekycCharge,
      error: `e-KYC Verification Required: Please complete the e-KYC form and ₹${fees.ekycCharge.toLocaleString('en-IN')} e-KYC charge payment for Admin approval before withdrawing.`,
    });
    return;
  }

  if (fees.withdrawalCharge > 0 && auth.user.withdrawal_fee_status !== 'approved') {
    res.status(403).json({
      code: 'WITHDRAWAL_CHARGE_REQUIRED',
      withdrawal_fee_status: auth.user.withdrawal_fee_status || 'none',
      withdrawal_charge_amount: fees.withdrawalCharge,
      error: `Withdrawal Charge Error: ₹${fees.withdrawalCharge.toLocaleString('en-IN')} Withdrawal Charge must be paid and approved by Admin before your withdrawal can proceed.`,
    });
    return;
  }

  const pm = db
    .prepare('SELECT * FROM payment_methods WHERE id = ? AND is_active = 1 AND supports_withdrawal = 1 LIMIT 1')
    .get(methodId) as { id: number; name: string; min_amount: number; max_amount: number } | undefined;

  if (!pm) {
    res.status(422).json({ error: 'Selected withdrawal method is unavailable.' });
    return;
  }
  if (!Number.isFinite(amount) || amount < pm.min_amount || amount > pm.max_amount) {
    res.status(422).json({ error: `Withdrawal must be between ₹${pm.min_amount} and ₹${pm.max_amount}.` });
    return;
  }

  const uid = auth.user.id;
  try {
    const result = runTransaction(() => {
      const row = db.prepare('SELECT balance FROM users WHERE id = ?').get(uid) as { balance: number };
      const current = Number(row.balance);
      if (amount <= 0 || amount > current) {
        throw new Error('INSUFFICIENT_BALANCE');
      }
      const next = Math.round((current - amount) * 100) / 100;
      db.prepare(
        `UPDATE users
         SET balance = ?, withdrawal_fee_status = 'none',
             saved_payout_method_id = ?, saved_bank_name = ?, saved_account_holder = ?, saved_account_number = ?, saved_routing_ifsc = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
      ).run(next, methodId, bankName, holder, accountNo, routing, uid);
      const info = db
        .prepare(
          `INSERT INTO withdrawals (user_id, payment_method_id, amount, bank_name, account_holder_name, account_number_or_address, routing_or_ifsc, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
        )
        .run(uid, methodId, amount, bankName, holder, accountNo, routing);
      const wdId = Number(info.lastInsertRowid);
      const ref = `WDR-${String(wdId).padStart(6, '0')}`;
      db.prepare(
        `INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
         VALUES (?, 'withdrawal', ?, ?, ?, ?, ?, 'pending', ?)`,
      ).run(uid, wdId, ref, amount, current, next, `Withdrawal request to ${bankName} (Pending Review)`);
      return { id: wdId, ref, next };
    });

    res.status(201).json({
      id: result.id,
      reference_code: result.ref,
      status: 'pending',
      balance: result.next,
      message: 'Withdrawal request submitted and funds reserved pending compliance review.',
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'INSUFFICIENT_BALANCE') {
      res.status(422).json({ error: 'Insufficient available balance for withdrawal.' });
      return;
    }
    res.status(500).json({ error: 'Failed to process withdrawal request.' });
  }
});

// ========================
// INVESTMENTS & KYC
// ========================
app.get('/api/investments', (req, res) => {
  settleMaturedInvestments();
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const plans = db
    .prepare(
      'SELECT id, name, target_audience, min_amount, max_amount, return_amount, duration_days, duration_minutes, settlement_rate_pct, risk_level, risk_disclosure, return_methodology FROM investment_plans WHERE is_active = 1 ORDER BY sort_order ASC, id ASC',
    )
    .all();
  const investments = db
    .prepare(
      `SELECT i.id, i.plan_id, p.name AS plan_name, p.risk_level, i.amount, i.status, i.methodology_snapshot, i.settlement_rate_pct, i.return_amount, i.started_at, i.matures_at, i.settled_amount, i.settled_at
       FROM investments i INNER JOIN investment_plans p ON p.id = i.plan_id
       WHERE i.user_id = ? ORDER BY i.id DESC`,
    )
    .all(auth.user.id);
  res.json({ plans, investments });
});

app.post('/api/investments', (req, res) => {
  settleMaturedInvestments();
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const planId = Number(req.body?.plan_id || 0);
  const amount = Math.round(Number(req.body?.amount || 0) * 100) / 100;

  const plan = db.prepare('SELECT * FROM investment_plans WHERE id = ? AND is_active = 1 LIMIT 1').get(planId) as
    | {
        id: number;
        name: string;
        min_amount: number;
        max_amount: number;
        return_amount: number;
        duration_days: number;
        duration_minutes: number;
        settlement_rate_pct: number;
        return_methodology: string;
      }
    | undefined;
  if (!plan) {
    res.status(404).json({ error: 'Selected investment plan is unavailable.' });
    return;
  }
  if (!Number.isFinite(amount) || amount < plan.min_amount || amount > plan.max_amount) {
    res.status(422).json({ error: `Allocation must be between ₹${plan.min_amount} and ₹${plan.max_amount}.` });
    return;
  }

  const uid = auth.user.id;
  const durationMins = Math.max(1, Number(plan.duration_minutes || 30));
  const ratePct = Number(plan.settlement_rate_pct || 0);
  let computedReturn = Math.round(amount * (1 + ratePct / 100) * 100) / 100;
  if (Number(plan.return_amount) > 0 && Number(plan.min_amount) > 0) {
    computedReturn =
      Math.abs(amount - Number(plan.min_amount)) < 0.01
        ? Math.round(Number(plan.return_amount) * 100) / 100
        : Math.round(amount * (Number(plan.return_amount) / Number(plan.min_amount)) * 100) / 100;
  }

  try {
    const out = runTransaction(() => {
      const row = db.prepare('SELECT balance FROM users WHERE id = ?').get(uid) as { balance: number };
      const current = Number(row.balance);
      if (amount <= 0 || amount > current) {
        throw new Error('INSUFFICIENT_BALANCE');
      }
      const next = Math.round((current - amount) * 100) / 100;
      db.prepare("UPDATE users SET balance = ?, updated_at = datetime('now') WHERE id = ?").run(next, uid);
      const maturesAt = new Date(Date.now() + durationMins * 60 * 1000)
        .toISOString()
        .replace('T', ' ')
        .slice(0, 19);
      const info = db
        .prepare(
          `INSERT INTO investments (user_id, plan_id, amount, status, methodology_snapshot, settlement_rate_pct, return_amount, matures_at)
           VALUES (?, ?, ?, 'active', ?, ?, ?, ?)`,
        )
        .run(uid, planId, amount, plan.return_methodology, ratePct, computedReturn, maturesAt);
      const invId = Number(info.lastInsertRowid);
      const ref = `INV-${String(invId).padStart(6, '0')}`;
      db.prepare(
        `INSERT INTO transactions (user_id, type, reference_id, reference_code, amount, balance_before, balance_after, status, description)
         VALUES (?, 'investment_allocation', ?, ?, ?, ?, ?, 'completed', ?)`,
      ).run(uid, invId, ref, amount, current, next, `Allocated to ${plan.name} (${durationMins} min cycle)`);
      return { invId, ref, next, maturesAt };
    });

    res.status(201).json({
      id: out.invId,
      reference_code: out.ref,
      balance: out.next,
      matures_at: out.maturesAt,
      message: `₹${amount.toLocaleString('en-IN')} allocated to ${plan.name}. Return of ₹${computedReturn.toLocaleString('en-IN')} settles to wallet in ${durationMins} minutes.`,
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'INSUFFICIENT_BALANCE') {
      res.status(422).json({ error: 'Insufficient available balance for this allocation.' });
      return;
    }
    res.status(500).json({ error: 'Unable to complete investment allocation.' });
  }
});

app.get('/api/kyc', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const submissions = db
    .prepare('SELECT * FROM kyc_documents WHERE user_id = ? ORDER BY id DESC LIMIT 5')
    .all(auth.user.id);
  res.json({ kyc_status: auth.user.kyc_status, submissions });
});

app.post('/api/kyc', (req, res) => {
  const auth = getAuthenticatedUser(req);
  if (!auth.user) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const docType = String(req.body?.document_type || '');
  const docNumber = sanitizeText(req.body?.document_number, 80);
  const legalName = sanitizeText(req.body?.full_legal_name, 120);
  const country = sanitizeText(req.body?.country, 80);
  const note = sanitizeText(req.body?.submission_note, 255);

  if (!['passport', 'national_id', 'drivers_license'].includes(docType)) {
    res.status(422).json({ error: 'Invalid document type.' });
    return;
  }
  if (!docNumber || !legalName || !country) {
    res.status(422).json({ error: 'Legal name, document number, and country are required.' });
    return;
  }

  runTransaction(() => {
    db.prepare(
      `INSERT INTO kyc_documents (user_id, document_type, document_number, full_legal_name, country, submission_note, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(auth.user!.id, docType, docNumber, legalName, country, note);
    db.prepare("UPDATE users SET kyc_status = 'pending', updated_at = datetime('now') WHERE id = ?").run(auth.user!.id);
  });

  res.status(201).json({ kyc_status: 'pending', message: 'KYC submission received for compliance review.' });
});

// ========================
// ADMIN AUTHENTICATION & CONTROLS
// ========================
app.get('/api/admin/bootstrap-status', (_req, res) => {
  const envPassConfigured = Boolean(process.env.ADMIN_BOOTSTRAP_PASS && process.env.ADMIN_BOOTSTRAP_PASS.trim().length > 0);
  const cnt = (db.prepare('SELECT COUNT(*) AS cnt FROM admins').get() as { cnt: number }).cnt;
  res.json({ needs_setup: cnt === 0 && !envPassConfigured, env_configured: envPassConfigured });
});

app.post('/api/admin/bootstrap', rateLimitMiddleware('admin_boot', 5, 300_000), (req, res) => {
  const originErr = validateOriginAndCsrf(req, null, true);
  if (originErr) {
    res.status(403).json({ error: originErr });
    return;
  }
  const envPassConfigured = Boolean(process.env.ADMIN_BOOTSTRAP_PASS && process.env.ADMIN_BOOTSTRAP_PASS.trim().length > 0);
  const cnt = (db.prepare('SELECT COUNT(*) AS cnt FROM admins').get() as { cnt: number }).cnt;
  if (cnt > 0 || envPassConfigured) {
    res.status(403).json({ error: 'Administrator account is already initialized.' });
    return;
  }

  const username = String(req.body?.username || '').replace(/[^a-zA-Z0-9_.-]/g, '');
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (username.length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    res.status(422).json({ error: 'Provide a valid username (min 3 chars), email, and password (min 8 chars).' });
    return;
  }

  const info = db
    .prepare("INSERT INTO admins (username, email, password_hash, role, is_active) VALUES (?, ?, ?, 'super_admin', 1)")
    .run(username, email, hashPassword(password));
  const adminId = Number(info.lastInsertRowid);
  logAdminAction(adminId, 'ADMIN_BOOTSTRAP', 'admin', String(adminId), 'Initial super_admin account created.', req.ip || '');

  const session = createSession(null, adminId, false, req.ip || '', String(req.headers['user-agent'] || ''));
  setAuthCookie(req, res, 'am_admin_session', session.token, session.ttl);
  res.status(201).json({
    token: session.token,
    csrfToken: session.csrfToken,
    admin: { id: adminId, username, email, role: 'super_admin' },
  });
});

app.post('/api/admin/login', rateLimitMiddleware('admin_login', 10, 300_000), (req, res) => {
  const originErr = validateOriginAndCsrf(req, null, true);
  if (originErr) {
    res.status(403).json({ error: originErr });
    return;
  }

  const username = sanitizeText(req.body?.username, 64);
  const password = String(req.body?.password || '');

  // Support configured ADMIN_BOOTSTRAP_PASS override when set in environment
  const envPass = process.env.ADMIN_BOOTSTRAP_PASS?.trim();
  if (envPass && (username === 'admin' || username === 'superadmin')) {
    const aBuf = Buffer.from(password);
    const bBuf = Buffer.from(envPass);
    if (aBuf.length === bBuf.length && crypto.timingSafeEqual(aBuf, bBuf)) {
      let existing = db.prepare('SELECT id, username, email, role FROM admins WHERE username = ? LIMIT 1').get(username) as
        | { id: number; username: string; email: string; role: string }
        | undefined;
      if (!existing) {
        const ins = db
          .prepare("INSERT INTO admins (username, email, password_hash, role, is_active) VALUES (?, ?, ?, 'super_admin', 1)")
          .run(username, `${username}@aurelianmarkets.local`, hashPassword(envPass));
        existing = { id: Number(ins.lastInsertRowid), username, email: `${username}@aurelianmarkets.local`, role: 'super_admin' };
      }
      const session = createSession(null, existing.id, false, req.ip || '', String(req.headers['user-agent'] || ''));
      setAuthCookie(req, res, 'am_admin_session', session.token, session.ttl);
      logAdminAction(existing.id, 'ADMIN_LOGIN', 'admin', String(existing.id), 'Admin signed in via env credential.', req.ip || '');
      res.json({ token: session.token, csrfToken: session.csrfToken, admin: existing });
      return;
    }
  }

  const admin = db.prepare('SELECT * FROM admins WHERE username = ? LIMIT 1').get(username) as
    | { id: number; username: string; email: string; password_hash: string; role: string; is_active: number }
    | undefined;

  if (!admin || admin.is_active !== 1 || !verifyPassword(password, admin.password_hash)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  db.prepare("UPDATE admins SET last_login_at = datetime('now') WHERE id = ?").run(admin.id);
  const session = createSession(null, admin.id, false, req.ip || '', String(req.headers['user-agent'] || ''));
  setAuthCookie(req, res, 'am_admin_session', session.token, session.ttl);
  logAdminAction(admin.id, 'ADMIN_LOGIN', 'admin', String(admin.id), 'Admin signed in.', req.ip || '');

  res.json({
    token: session.token,
    csrfToken: session.csrfToken,
    admin: { id: admin.id, username: admin.username, email: admin.email, role: admin.role },
  });
});

app.post('/api/admin/logout', (req, res) => {
  const auth = req.headers.authorization;
  let token: string | null = null;
  if (typeof auth === 'string') {
    const m = auth.trim().match(/^Bearer\s+([a-f0-9]{64})$/i);
    if (m) token = m[1];
  }
  if (!token && req.headers.cookie) {
    const match = req.headers.cookie.match(/am_admin_session=([a-f0-9]{64})/i);
    if (match) token = match[1];
  }
  if (token) {
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    db.prepare('DELETE FROM user_sessions WHERE session_token_hash = ?').run(hash);
  }
  clearAuthCookie(req, res, 'am_admin_session');
  res.json({ message: 'Admin logged out.' });
});

app.get('/api/admin/me', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  res.json({
    csrfToken: auth.admin.csrf_token,
    admin: { id: auth.admin.id, username: auth.admin.username, email: auth.admin.email, role: auth.admin.role },
  });
});

app.get('/api/admin/overview', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const stats = {
    total_users: (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c,
    active_users: (db.prepare("SELECT COUNT(*) AS c FROM users WHERE status = 'active'").get() as { c: number }).c,
    total_deposits: (db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM deposits WHERE status = 'approved'").get() as { s: number }).s,
    total_withdrawals: (db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM withdrawals WHERE status = 'approved'").get() as { s: number }).s,
    pending_withdrawals: (db.prepare("SELECT COUNT(*) AS c FROM withdrawals WHERE status = 'pending'").get() as { c: number }).c,
    total_transactions: (db.prepare('SELECT COUNT(*) AS c FROM transactions').get() as { c: number }).c,
  };

  const users = db
    .prepare(
      'SELECT id, full_name, mobile_number, email, balance, status, block_reason, kyc_status, withdrawal_fee_status, created_at FROM users ORDER BY id DESC',
    )
    .all();
  const plans = db.prepare('SELECT * FROM investment_plans ORDER BY sort_order ASC, id ASC').all();
  const deposits = db
    .prepare(
      'SELECT d.*, u.full_name AS user_name, u.mobile_number, pm.name AS payment_method_name FROM deposits d INNER JOIN users u ON u.id = d.user_id INNER JOIN payment_methods pm ON pm.id = d.payment_method_id ORDER BY d.id DESC',
    )
    .all();
  const withdrawals = db
    .prepare(
      'SELECT w.*, u.full_name AS user_name, u.mobile_number, pm.name AS payment_method_name FROM withdrawals w INNER JOIN users u ON u.id = w.user_id INNER JOIN payment_methods pm ON pm.id = w.payment_method_id ORDER BY w.id DESC',
    )
    .all();
  const feeRequests = db
    .prepare(
      'SELECT fr.*, u.full_name AS user_name, u.mobile_number, pm.name AS payment_method_name FROM fee_requests fr INNER JOIN users u ON u.id = fr.user_id LEFT JOIN payment_methods pm ON pm.id = fr.payment_method_id ORDER BY fr.id DESC',
    )
    .all();
  const paymentMethods = db.prepare('SELECT * FROM payment_methods ORDER BY id ASC').all();
  const transactions = db
    .prepare(
      'SELECT t.*, u.full_name AS user_name, u.mobile_number FROM transactions t INNER JOIN users u ON u.id = t.user_id ORDER BY t.id DESC LIMIT 200',
    )
    .all();
  const kyc = db
    .prepare(
      'SELECT k.*, u.full_name AS user_name, u.mobile_number FROM kyc_documents k INNER JOIN users u ON u.id = k.user_id ORDER BY k.id DESC',
    )
    .all();
  const logs = db
    .prepare(
      'SELECT l.*, a.username AS admin_username FROM admin_logs l LEFT JOIN admins a ON a.id = l.admin_id ORDER BY l.id DESC LIMIT 150',
    )
    .all();
  const settingsRows = db.prepare('SELECT setting_key, setting_value FROM website_settings').all() as Array<{
    setting_key: string;
    setting_value: string;
  }>;
  const settings: Record<string, string> = {};
  for (const r of settingsRows) settings[r.setting_key] = r.setting_value;

  res.json({
    stats,
    users,
    plans,
    deposits,
    withdrawals,
    feeRequests,
    paymentMethods,
    transactions,
    kyc,
    logs,
    settings,
  });
});

app.post('/api/admin/save-plan', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const b = req.body || {};
  const id = Number(b.id || 0);
  const name = sanitizeText(b.name, 120);
  const audience = sanitizeText(b.target_audience, 120);
  const minAmt = Math.round(Number(b.min_amount || 0) * 100) / 100;
  const maxAmt = Math.round(Number(b.max_amount || 0) * 100) / 100;
  const mins = Math.max(1, Math.floor(Number(b.duration_minutes || 30)));
  const days = Math.max(1, Math.floor(Number(b.duration_days || 1)));

  let returnAmt = Math.round(Number(b.return_amount || 0) * 100) / 100;
  let ratePct = Math.max(0, Math.min(10000, Math.round(Number(b.settlement_rate_pct ?? 4.0) * 100) / 100));
  if (returnAmt > 0 && minAmt > 0) {
    ratePct = Math.max(0, Math.round(((returnAmt - minAmt) / minAmt) * 10000) / 100);
  } else if (minAmt > 0) {
    returnAmt = Math.round(minAmt * (1 + ratePct / 100) * 100) / 100;
  }

  const risk = ['low', 'moderate', 'elevated', 'high'].includes(b.risk_level) ? b.risk_level : 'moderate';
  const disc = sanitizeText(b.risk_disclosure, 2000) || 'Standard platform settlement terms apply.';
  const meth = sanitizeText(b.return_methodology, 2000);
  const active = b.is_active ? 1 : 0;
  const sort = Math.floor(Number(b.sort_order || 0));

  if (!name || minAmt <= 0 || maxAmt < minAmt || returnAmt < minAmt || !meth) {
    res.status(422).json({ error: 'Complete all plan fields with valid invest, max, and return amounts (return >= invest).' });
    return;
  }

  let savedId = id;
  if (id > 0) {
    db.prepare(
      `UPDATE investment_plans SET name=?, target_audience=?, min_amount=?, max_amount=?, return_amount=?, duration_days=?, duration_minutes=?, settlement_rate_pct=?, risk_level=?, risk_disclosure=?, return_methodology=?, is_active=?, sort_order=?, updated_at=datetime('now') WHERE id=?`,
    ).run(name, audience, minAmt, maxAmt, returnAmt, days, mins, ratePct, risk, disc, meth, active, sort, id);
    logAdminAction(
      auth.admin.id,
      'UPDATE_PLAN',
      'investment_plan',
      String(id),
      `Updated plan ${name} (Invest ₹${minAmt} -> Return ₹${returnAmt})`,
      req.ip || '',
    );
  } else {
    const info = db
      .prepare(
        `INSERT INTO investment_plans (name, target_audience, min_amount, max_amount, return_amount, duration_days, duration_minutes, settlement_rate_pct, risk_level, risk_disclosure, return_methodology, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(name, audience, minAmt, maxAmt, returnAmt, days, mins, ratePct, risk, disc, meth, active, sort);
    savedId = Number(info.lastInsertRowid);
    logAdminAction(
      auth.admin.id,
      'CREATE_PLAN',
      'investment_plan',
      String(savedId),
      `Created plan ${name} (Invest ₹${minAmt} -> Return ₹${returnAmt})`,
      req.ip || '',
    );
  }
  res.json({ id: savedId, message: 'Investment plan saved.' });
});

app.post('/api/admin/delete-plan', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const id = Number(req.body?.id || 0);
  const used = db.prepare('SELECT COUNT(*) AS c FROM investments WHERE plan_id = ?').get(id) as { c: number };
  if (used.c > 0) {
    db.prepare("UPDATE investment_plans SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    logAdminAction(auth.admin.id, 'ARCHIVE_PLAN', 'investment_plan', String(id), 'Archived plan with existing allocations', req.ip || '');
    res.json({ message: 'Plan has existing user allocations and was deactivated instead of deleted.' });
    return;
  }
  db.prepare('DELETE FROM investment_plans WHERE id = ?').run(id);
  logAdminAction(auth.admin.id, 'DELETE_PLAN', 'investment_plan', String(id), `Deleted plan #${id}`, req.ip || '');
  res.json({ message: 'Plan deleted.' });
});

app.post('/api/admin/user-status', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const uid = Number(req.body?.user_id || 0);
  const status = ['active', 'blocked', 'suspended'].includes(req.body?.status) ? req.body.status : 'active';
  const reason = sanitizeText(req.body?.reason, 255);
  db.prepare("UPDATE users SET status = ?, block_reason = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    reason || null,
    uid,
  );
  if (status !== 'active') {
    db.prepare('DELETE FROM user_sessions WHERE user_id = ?').run(uid);
  }
  logAdminAction(
    auth.admin.id,
    `USER_STATUS_${status.toUpperCase()}`,
    'user',
    String(uid),
    reason || `Status updated to ${status}`,
    req.ip || '',
  );
  res.json({ message: 'User status updated.' });
});

app.post('/api/admin/review-deposit', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const depId = Number(req.body?.deposit_id || 0);
  const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
  const note = sanitizeText(req.body?.admin_note, 255);

  try {
    runTransaction(() => {
      const dep = db.prepare('SELECT * FROM deposits WHERE id = ?').get(depId) as
        | { id: number; user_id: number; amount: number; payment_reference: string; status: string }
        | undefined;
      if (!dep || dep.status !== 'pending') {
        throw new Error('NOT_PENDING');
      }
      db.prepare(
        "UPDATE deposits SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      ).run(decision, note, auth.admin!.id, depId);

      if (decision === 'approved') {
        const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(dep.user_id) as { balance: number };
        const before = Number(u.balance);
        const after = Math.round((before + Number(dep.amount)) * 100) / 100;
        db.prepare("UPDATE users SET balance = ?, updated_at = datetime('now') WHERE id = ?").run(after, dep.user_id);
        db.prepare(
          "UPDATE transactions SET status = 'completed', balance_before = ?, balance_after = ? WHERE type = 'deposit' AND reference_id = ?",
        ).run(before, after, depId);
      } else {
        db.prepare("UPDATE transactions SET status = 'rejected' WHERE type = 'deposit' AND reference_id = ?").run(depId);
      }

      logAdminAction(
        auth.admin!.id,
        `DEPOSIT_${decision.toUpperCase()}`,
        'deposit',
        String(depId),
        `Deposit ${dep.payment_reference} ${decision}. ${note}`,
        req.ip || '',
      );
    });
    res.json({ message: `Deposit ${decision}.` });
  } catch (e) {
    if (e instanceof Error && e.message === 'NOT_PENDING') {
      res.status(422).json({ error: 'Deposit already reviewed or not found.' });
      return;
    }
    res.status(500).json({ error: 'Deposit review failed.' });
  }
});

app.post('/api/admin/review-withdrawal', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const wdId = Number(req.body?.withdrawal_id || 0);
  const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
  const note = sanitizeText(req.body?.admin_note, 255);

  try {
    runTransaction(() => {
      const wd = db.prepare('SELECT * FROM withdrawals WHERE id = ?').get(wdId) as
        | { id: number; user_id: number; amount: number; status: string }
        | undefined;
      if (!wd || wd.status !== 'pending') {
        throw new Error('NOT_PENDING');
      }
      db.prepare(
        "UPDATE withdrawals SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      ).run(decision, note, auth.admin!.id, wdId);

      if (decision === 'approved') {
        db.prepare("UPDATE transactions SET status = 'completed' WHERE type = 'withdrawal' AND reference_id = ?").run(wdId);
      } else {
        const u = db.prepare('SELECT balance FROM users WHERE id = ?').get(wd.user_id) as { balance: number };
        const before = Number(u.balance);
        const after = Math.round((before + Number(wd.amount)) * 100) / 100;
        db.prepare("UPDATE users SET balance = ?, updated_at = datetime('now') WHERE id = ?").run(after, wd.user_id);
        db.prepare(
          "UPDATE transactions SET status = 'rejected', balance_after = ?, description = description || ' — Refunded' WHERE type = 'withdrawal' AND reference_id = ?",
        ).run(after, wdId);
      }

      logAdminAction(
        auth.admin!.id,
        `WITHDRAWAL_${decision.toUpperCase()}`,
        'withdrawal',
        String(wdId),
        `Withdrawal #${wdId} ${decision}. ${note}`,
        req.ip || '',
      );
    });
    res.json({ message: `Withdrawal ${decision}.` });
  } catch (e) {
    if (e instanceof Error && e.message === 'NOT_PENDING') {
      res.status(422).json({ error: 'Withdrawal already reviewed or not found.' });
      return;
    }
    res.status(500).json({ error: 'Withdrawal review failed.' });
  }
});

app.post('/api/admin/review-kyc', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const kycId = Number(req.body?.kyc_id || 0);
  const decision = req.body?.decision === 'verified' ? 'verified' : 'rejected';
  const note = sanitizeText(req.body?.reviewer_note, 255);

  const row = db.prepare('SELECT user_id FROM kyc_documents WHERE id = ?').get(kycId) as { user_id: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'KYC submission not found.' });
    return;
  }
  runTransaction(() => {
    db.prepare(
      "UPDATE kyc_documents SET status = ?, reviewer_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
    ).run(decision, note, auth.admin!.id, kycId);
    db.prepare("UPDATE users SET kyc_status = ?, updated_at = datetime('now') WHERE id = ?").run(decision, row.user_id);
    db.prepare(
      "UPDATE fee_requests SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE user_id = ? AND fee_type = 'ekyc_charge' AND status = 'pending'",
    ).run(decision === 'verified' ? 'approved' : 'rejected', note, auth.admin!.id, row.user_id);
    logAdminAction(auth.admin!.id, `KYC_${decision.toUpperCase()}`, 'kyc', String(kycId), note || `KYC ${decision}`, req.ip || '');
  });
  res.json({ message: `KYC ${decision}.` });
});

app.post('/api/admin/review-fee-request', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const reqId = Number(req.body?.fee_request_id || 0);
  const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
  const note = sanitizeText(req.body?.admin_note, 255);

  try {
    runTransaction(() => {
      const fr = db.prepare('SELECT * FROM fee_requests WHERE id = ?').get(reqId) as
        | { id: number; user_id: number; fee_type: 'ekyc_charge' | 'withdrawal_charge'; payment_reference: string; status: string }
        | undefined;
      if (!fr || fr.status !== 'pending') {
        throw new Error('NOT_PENDING');
      }
      db.prepare(
        "UPDATE fee_requests SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?",
      ).run(decision, note, auth.admin!.id, reqId);

      if (fr.fee_type === 'ekyc_charge') {
        const kycStatus = decision === 'approved' ? 'verified' : 'rejected';
        db.prepare("UPDATE users SET kyc_status = ?, updated_at = datetime('now') WHERE id = ?").run(kycStatus, fr.user_id);
        db.prepare(
          "UPDATE kyc_documents SET status = ?, reviewer_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now') WHERE user_id = ? AND status = 'pending'",
        ).run(kycStatus, note, auth.admin!.id, fr.user_id);
      } else {
        db.prepare("UPDATE users SET withdrawal_fee_status = ?, updated_at = datetime('now') WHERE id = ?").run(
          decision,
          fr.user_id,
        );
      }

      logAdminAction(
        auth.admin!.id,
        `FEE_${fr.fee_type.toUpperCase()}_${decision.toUpperCase()}`,
        'fee_request',
        String(reqId),
        `${fr.payment_reference} ${decision}. ${note}`,
        req.ip || '',
      );
    });
    res.json({ message: `Request ${decision}.` });
  } catch (e) {
    if (e instanceof Error && e.message === 'NOT_PENDING') {
      res.status(422).json({ error: 'Fee request already reviewed or not found.' });
      return;
    }
    res.status(500).json({ error: 'Fee request review failed.' });
  }
});

app.post('/api/admin/save-payment-method', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const b = req.body || {};
  const id = Number(b.id || 0);
  const name = sanitizeText(b.name, 120);
  const type = ['bank_transfer', 'wire', 'upi', 'usdt_trc20', 'erc20', 'gateway_pending'].includes(b.method_type)
    ? b.method_type
    : 'bank_transfer';
  const holder = sanitizeText(b.account_holder, 120);
  const ident = sanitizeText(b.account_identifier, 190);
  const rawQr = typeof b.qr_image_url === 'string' ? b.qr_image_url.trim() : '';
  let qrImageUrl = '';
  if (rawQr) {
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(rawQr) && rawQr.length <= 350000) {
      qrImageUrl = rawQr;
    } else if (/^(https?:\/\/|\/)/i.test(rawQr) && rawQr.length <= 500) {
      qrImageUrl = sanitizeText(rawQr, 500);
    } else {
      res.status(422).json({ error: 'QR image must be a valid HTTPS URL or PNG/JPG/WEBP image under 250KB.' });
      return;
    }
  }
  const inst = sanitizeText(b.instructions, 1000);
  const minAmt = Math.round(Number(b.min_amount || 50) * 100) / 100;
  const maxAmt = Math.round(Number(b.max_amount || 100000) * 100) / 100;
  const dep = b.supports_deposit ? 1 : 0;
  const wd = b.supports_withdrawal ? 1 : 0;
  const active = b.is_active ? 1 : 0;

  if (!name || !holder || !ident) {
    res.status(422).json({ error: 'Name, account holder, and identifier are required.' });
    return;
  }

  let savedId = id;
  if (id > 0) {
    db.prepare(
      `UPDATE payment_methods SET name=?, method_type=?, account_holder=?, account_identifier=?, qr_image_url=?, instructions=?, min_amount=?, max_amount=?, supports_deposit=?, supports_withdrawal=?, is_active=?, updated_at=datetime('now') WHERE id=?`,
    ).run(name, type, holder, ident, qrImageUrl, inst, minAmt, maxAmt, dep, wd, active, id);
  } else {
    const info = db
      .prepare(
        `INSERT INTO payment_methods (name, method_type, account_holder, account_identifier, qr_image_url, instructions, min_amount, max_amount, supports_deposit, supports_withdrawal, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(name, type, holder, ident, qrImageUrl, inst, minAmt, maxAmt, dep, wd, active);
    savedId = Number(info.lastInsertRowid);
  }
  logAdminAction(auth.admin.id, 'SAVE_PAYMENT_METHOD', 'payment_method', String(savedId), `Saved payment method ${name}`, req.ip || '');
  res.json({ id: savedId, message: 'Payment method saved.' });
});

app.post('/api/admin/save-settings', (req, res) => {
  const auth = getAuthenticatedAdmin(req);
  if (!auth.admin) {
    res.status(auth.status || 401).json({ error: auth.error });
    return;
  }
  const b = req.body || {};
  const allowed = [
    'site_name',
    'logo_url',
    'chart_data_source',
    'default_symbol',
    'default_theme',
    'ekyc_charge_amount',
    'withdrawal_charge_amount',
    'support_email',
    'support_phone',
    'support_telegram',
    'support_whatsapp',
    'support_hours',
    'banners_json',
    'cms_json',
  ];
  const upsert = db.prepare(
    "INSERT INTO website_settings (setting_key, setting_value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')",
  );

  for (const key of allowed) {
    if (key in b) {
      let val = b[key];
      if (key === 'ekyc_charge_amount' || key === 'withdrawal_charge_amount') {
        const num = Math.max(0, Math.round(Number(val || 0) * 100) / 100);
        val = String(Number.isFinite(num) ? num : 0);
      } else if (key === 'banners_json') {
        val = typeof val === 'string' ? val : JSON.stringify(val);
      } else if (key === 'cms_json') {
        let obj: Record<string, unknown> = {};
        if (typeof val === 'string') {
          try {
            obj = JSON.parse(val) || {};
          } catch {
            obj = {};
          }
        } else if (val && typeof val === 'object' && !Array.isArray(val)) {
          obj = val as Record<string, unknown>;
        }
        const cleanCms: Record<string, string> = {};
        for (const cmsKey of Object.keys(DEFAULT_CMS_CONTENT) as Array<keyof typeof DEFAULT_CMS_CONTENT>) {
          if (typeof obj[cmsKey] === 'string') {
            cleanCms[cmsKey] = sanitizeText(obj[cmsKey], 500) || DEFAULT_CMS_CONTENT[cmsKey];
          } else {
            cleanCms[cmsKey] = DEFAULT_CMS_CONTENT[cmsKey];
          }
        }
        val = JSON.stringify(cleanCms);
      } else {
        val = sanitizeText(String(val || ''), 500);
      }
      upsert.run(key, String(val));
    }
  }
  logAdminAction(auth.admin.id, 'UPDATE_SETTINGS', 'website_settings', 'global', 'Updated website & chart settings', req.ip || '');
  res.json({ message: 'Website settings saved.' });
});

app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// ========================
// VITE / STATIC SPA SERVING
// ========================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist/index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.get(['/admin', '/admin/', '/admin/*'], (_req, res) => {
      res.sendFile(indexHtml);
    });
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(indexHtml);
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Aurelian Markets server listening on port ${port}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export { app };
export default app;
