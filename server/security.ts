import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function sanitizeText(value: unknown, maxLength = 255): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').trim().slice(0, maxLength);
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

export function setAuthCookie(req: Request, res: Response, name: string, value: string, ttlSeconds: number): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly'];
  if (ttlSeconds > 0) {
    parts.push(`Max-Age=${ttlSeconds}`);
  }
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAuthCookie(req: Request, res: Response, name: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function extractToken(req: Request, cookieName: string): { token: string | null; viaBearer: boolean } {
  const auth = req.headers.authorization;
  if (typeof auth === 'string') {
    const match = auth.trim().match(/^Bearer\s+([a-f0-9]{64})$/i);
    if (match) return { token: match[1], viaBearer: true };
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieVal = cookies[cookieName];
  if (cookieVal && /^[a-f0-9]{64}$/i.test(cookieVal)) {
    return { token: cookieVal, viaBearer: false };
  }
  return { token: null, viaBearer: false };
}

export function createSession(
  userId: number | null,
  adminId: number | null,
  rememberMe: boolean,
  ip: string,
  ua: string,
): { token: string; csrfToken: string; ttl: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const ttl = rememberMe ? 86400 * 30 : 86400;
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString().replace('T', ' ').slice(0, 19);

  db.prepare(`
    INSERT INTO user_sessions (user_id, admin_id, session_token_hash, csrf_token, ip_address, user_agent, remember_me, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, adminId, tokenHash, csrfToken, ip, ua.slice(0, 255), rememberMe ? 1 : 0, expiresAt);

  return { token, csrfToken, ttl };
}

const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(bucketKey: string, maxRequests = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const existing = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (existing.length >= maxRequests) {
    return false;
  }
  existing.push(now);
  rateBuckets.set(bucketKey, existing);
  return true;
}

export function rateLimitMiddleware(prefix: string, maxRequests = 20, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${prefix}:${req.ip || 'unknown'}`;
    if (!checkRateLimit(key, maxRequests, windowMs)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    next();
  };
}

export function validateOriginAndCsrf(req: Request, expectedCsrf: string | null, viaBearer: boolean): string | null {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return null;
  const origin = req.headers.origin;
  const rawHost = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  const host = rawHost.split(',')[0].trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (host && originHost !== host) {
        return 'Origin mismatch';
      }
    } catch {
      return 'Invalid origin';
    }
  }
  if (!viaBearer && expectedCsrf) {
    const provided = req.headers['x-csrf-token'];
    if (typeof provided !== 'string' || provided.length !== expectedCsrf.length) {
      return 'Missing or invalid CSRF token';
    }
    if (!crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expectedCsrf))) {
      return 'Invalid CSRF token';
    }
  }
  return null;
}

export interface AuthedUser {
  id: number;
  full_name: string;
  mobile_number: string;
  email: string;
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
  csrf_token: string;
}

export interface AuthedAdmin {
  id: number;
  username: string;
  email: string;
  role: string;
  is_active: number;
  csrf_token: string;
}

export function getAuthenticatedUser(req: Request): { user?: AuthedUser; error?: string; status?: number } {
  const { token, viaBearer } = extractToken(req, 'am_user_session');
  if (!token) return { error: 'Authentication required', status: 401 };
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const row = db
    .prepare(`
      SELECT s.csrf_token, u.id, u.full_name, u.mobile_number, u.email, u.balance, u.status, u.block_reason,
             u.kyc_status, u.withdrawal_fee_status, u.saved_payout_method_id, u.saved_bank_name,
             u.saved_account_holder, u.saved_account_number, u.saved_routing_ifsc, u.created_at
      FROM user_sessions s
      INNER JOIN users u ON u.id = s.user_id
      WHERE s.session_token_hash = ? AND s.expires_at > datetime('now')
      LIMIT 1
    `)
    .get(tokenHash) as AuthedUser | undefined;

  if (!row) return { error: 'Session expired or invalid', status: 401 };
  if (row.status !== 'active') {
    return { error: `Account restricted: ${row.block_reason || 'Contact support'}`, status: 403 };
  }

  const csrfErr = validateOriginAndCsrf(req, row.csrf_token, viaBearer);
  if (csrfErr) return { error: csrfErr, status: 403 };

  return { user: row };
}

export function getAuthenticatedAdmin(req: Request): { admin?: AuthedAdmin; error?: string; status?: number } {
  const { token, viaBearer } = extractToken(req, 'am_admin_session');
  if (!token) return { error: 'Admin authentication required', status: 401 };
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const row = db
    .prepare(`
      SELECT s.csrf_token, a.id, a.username, a.email, a.role, a.is_active
      FROM user_sessions s
      INNER JOIN admins a ON a.id = s.admin_id
      WHERE s.session_token_hash = ? AND s.expires_at > datetime('now')
      LIMIT 1
    `)
    .get(tokenHash) as AuthedAdmin | undefined;

  if (!row || row.is_active !== 1) return { error: 'Admin session expired or inactive', status: 401 };

  const csrfErr = validateOriginAndCsrf(req, row.csrf_token, viaBearer);
  if (csrfErr) return { error: csrfErr, status: 403 };

  return { admin: row };
}

export function logAdminAction(
  adminId: number | null,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
  ip: string,
): void {
  db.prepare(`
    INSERT INTO admin_logs (admin_id, action, target_type, target_id, details, ip_address)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(adminId, action, targetType, targetId, details, ip);
}
