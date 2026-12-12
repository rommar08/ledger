import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.js';

export const SESSION_COOKIE_NAME = 'ledger_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const CODE_TTL_MS = 1000 * 60 * 10; // 10 minutes
const MAX_CODE_ATTEMPTS = 5;

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  currencySymbol: string;
  theme: 'dark' | 'light';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  sessionTokenHash?: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string): { rawToken: string; expiresAt: Date } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const id = `ses_${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, userId, tokenHash, expiresAt.toISOString(), now.toISOString());

  return { rawToken, expiresAt };
}

export function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export function deleteSessionByTokenHash(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function deleteAllUserSessions(userId: string): void {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function cleanupExpiredRecords(): void {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('DELETE FROM verification_codes WHERE expires_at <= ? OR used = 1').run(now);
}

export function issueVerificationCode(email: string, purpose: 'register' | 'reset'): string {
  const normalizedEmail = email.trim().toLowerCase();
  // Invalidate any previous unused codes for this email & purpose
  db.prepare('DELETE FROM verification_codes WHERE email = ? AND purpose = ?').run(
    normalizedEmail,
    purpose
  );

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashToken(`${normalizedEmail}:${purpose}:${code}`);
  const id = `ver_${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);

  db.prepare(
    `INSERT INTO verification_codes (id, email, purpose, code_hash, expires_at, attempts, used, created_at)
     VALUES (?, ?, ?, ?, ?, 0, 0, ?)`
  ).run(id, normalizedEmail, purpose, codeHash, expiresAt.toISOString(), now.toISOString());

  return code;
}

export function verifyCode(
  email: string,
  purpose: 'register' | 'reset',
  code: string
): { ok: true } | { ok: false; error: string } {
  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, code_hash, expires_at, attempts, used
       FROM verification_codes
       WHERE email = ? AND purpose = ?
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .get(normalizedEmail, purpose) as
    | { id: string; code_hash: string; expires_at: string; attempts: number; used: number }
    | undefined;

  if (!row || row.used === 1) {
    return { ok: false, error: 'Verification code is invalid or expired.' };
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM verification_codes WHERE id = ?').run(row.id);
    return { ok: false, error: 'Verification code has expired. Request a new one.' };
  }

  if (row.attempts >= MAX_CODE_ATTEMPTS) {
    db.prepare('DELETE FROM verification_codes WHERE id = ?').run(row.id);
    return { ok: false, error: 'Too many invalid attempts. Request a new code.' };
  }

  const candidateHash = hashToken(`${normalizedEmail}:${purpose}:${code.trim()}`);
  const match = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(row.code_hash, 'hex')
  );

  if (!match) {
    db.prepare('UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    return { ok: false, error: 'Incorrect verification code.' };
  }

  db.prepare('UPDATE verification_codes SET used = 1 WHERE id = ?').run(row.id);
  return { ok: true };
}

export function ensureAdminUser(): void {
  const adminEmail = (
    process.env.ADMIN_EMAIL || 'samonterommar.aclcdaet@gmail.com'
  )
    .trim()
    .toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Gr@de112024';

  const existing = db
    .prepare('SELECT id, role FROM users WHERE email = ?')
    .get(adminEmail) as { id: string; role: string } | undefined;

  if (!existing) {
    const id = `usr_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, email_verified, currency_symbol, theme, created_at)
       VALUES (?, ?, ?, 'admin', 1, '$', 'dark', ?)`
    ).run(id, adminEmail, hashPassword(adminPassword), new Date().toISOString());
  } else if (existing.role !== 'admin') {
    db.prepare("UPDATE users SET role = 'admin', email_verified = 1 WHERE id = ?").run(existing.id);
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof rawToken !== 'string' || rawToken.length < 32) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.currency_symbol, u.theme, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        id: string;
        email: string;
        name: string;
        role: string;
        currency_symbol: string;
        theme: string;
        expires_at: string;
      }
    | undefined;

  if (!row) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session invalid or expired.' });
    return;
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    deleteSessionByTokenHash(tokenHash);
    clearSessionCookie(res);
    res.status(401).json({ error: 'Session expired.' });
    return;
  }

  req.user = {
    id: row.id,
    email: row.email,
    name: row.name || '',
    role: row.role === 'admin' ? 'admin' : 'user',
    currencySymbol: row.currency_symbol || '$',
    theme: 'dark',
  };
  req.sessionTokenHash = tokenHash;
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
