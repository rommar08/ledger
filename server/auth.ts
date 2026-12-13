import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ensureSchema, getSql } from './db.js';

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

export async function createSession(userId: string): Promise<{ rawToken: string; expiresAt: Date }> {
  const sql = getSql();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const id = `ses_${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  await sql`
    INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
    VALUES (${id}, ${userId}, ${tokenHash}, ${expiresAt.toISOString()}, ${now.toISOString()})
  `;

  return { rawToken, expiresAt };
}

export function setSessionCookie(res: Response, rawToken: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL),
    path: '/',
  });
}

export async function deleteSessionByTokenHash(tokenHash: string): Promise<void> {
  const sql = getSql();
  await sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
}

export async function deleteAllUserSessions(userId: string): Promise<void> {
  const sql = getSql();
  await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
}

export async function issueVerificationCode(
  email: string,
  purpose: 'register' | 'reset'
): Promise<string> {
  const sql = getSql();
  const normalizedEmail = email.trim().toLowerCase();
  await sql`DELETE FROM verification_codes WHERE email = ${normalizedEmail} AND purpose = ${purpose}`;

  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashToken(`${normalizedEmail}:${purpose}:${code}`);
  const id = `ver_${crypto.randomUUID()}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);

  await sql`
    INSERT INTO verification_codes (id, email, purpose, code_hash, expires_at, attempts, used, created_at)
    VALUES (${id}, ${normalizedEmail}, ${purpose}, ${codeHash}, ${expiresAt.toISOString()}, 0, 0, ${now.toISOString()})
  `;

  return code;
}

export async function verifyCode(
  email: string,
  purpose: 'register' | 'reset',
  code: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sql = getSql();
  const normalizedEmail = email.trim().toLowerCase();
  const rows = (await sql`
    SELECT id, code_hash, expires_at, attempts, used
    FROM verification_codes
    WHERE email = ${normalizedEmail} AND purpose = ${purpose}
    ORDER BY created_at DESC
    LIMIT 1
  `) as Array<{ id: string; code_hash: string; expires_at: string; attempts: number; used: number }>;

  const row = rows[0];
  if (!row || row.used === 1) {
    return { ok: false, error: 'Verification code is invalid or expired.' };
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await sql`DELETE FROM verification_codes WHERE id = ${row.id}`;
    return { ok: false, error: 'Verification code has expired. Request a new one.' };
  }

  if (row.attempts >= MAX_CODE_ATTEMPTS) {
    await sql`DELETE FROM verification_codes WHERE id = ${row.id}`;
    return { ok: false, error: 'Too many invalid attempts. Request a new code.' };
  }

  const candidateHash = hashToken(`${normalizedEmail}:${purpose}:${code.trim()}`);
  const match = crypto.timingSafeEqual(
    Buffer.from(candidateHash, 'hex'),
    Buffer.from(row.code_hash, 'hex')
  );

  if (!match) {
    await sql`UPDATE verification_codes SET attempts = attempts + 1 WHERE id = ${row.id}`;
    return { ok: false, error: 'Incorrect verification code.' };
  }

  await sql`UPDATE verification_codes SET used = 1 WHERE id = ${row.id}`;
  return { ok: true };
}

let _adminInitPromise: Promise<void> | null = null;

export async function ensureAdminUser(): Promise<void> {
  if (!_adminInitPromise) {
    _adminInitPromise = (async () => {
      await ensureSchema();
      const sql = getSql();
      const adminEmail = (
        process.env.ADMIN_EMAIL || 'samonterommar.aclcdaet@gmail.com'
      )
        .trim()
        .toLowerCase();
      const adminPassword = process.env.ADMIN_PASSWORD || 'Gr@de112024';

      const existing = (await sql`
        SELECT id, role FROM users WHERE email = ${adminEmail} LIMIT 1
      `) as Array<{ id: string; role: string }>;

      if (existing.length === 0) {
        const id = `usr_${crypto.randomUUID()}`;
        await sql`
          INSERT INTO users (id, email, name, password_hash, role, email_verified, currency_symbol, theme, created_at)
          VALUES (${id}, ${adminEmail}, '', ${hashPassword(adminPassword)}, 'admin', 1, '$', 'dark', ${new Date().toISOString()})
        `;
      } else if (existing[0].role !== 'admin') {
        await sql`
          UPDATE users SET role = 'admin', email_verified = 1 WHERE id = ${existing[0].id}
        `;
      }
    })().catch((err) => {
      _adminInitPromise = null;
      throw err;
    });
  }
  return _adminInitPromise;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof rawToken !== 'string' || rawToken.length < 32) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const sql = getSql();
    const tokenHash = hashToken(rawToken);
    const rows = (await sql`
      SELECT u.id, u.email, u.name, u.role, u.currency_symbol, u.theme, s.expires_at
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash}
      LIMIT 1
    `) as Array<{
      id: string;
      email: string;
      name: string;
      role: string;
      currency_symbol: string;
      theme: string;
      expires_at: string;
    }>;

    const row = rows[0];
    if (!row) {
      clearSessionCookie(res);
      res.status(401).json({ error: 'Session invalid or expired.' });
      return;
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await deleteSessionByTokenHash(tokenHash);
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
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}
