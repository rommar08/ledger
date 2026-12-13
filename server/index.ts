import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createSession,
  deleteAllUserSessions,
  deleteSessionByTokenHash,
  ensureAdminUser,
  hashPassword,
  issueVerificationCode,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  verifyCode,
  verifyPassword,
} from './auth.js';
import { getConnectionString, getSql } from './db.js';
import { isSmtpConfigured, sendVerificationEmail } from './mailer.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: IS_PROD
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
            fontSrc: ["'self'", 'https://fonts.gstatic.com'],
            imgSrc: ["'self'", 'data:'],
            connectSrc: ["'self'"],
          },
        }
      : false,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// CSRF defense-in-depth: validate Origin header on state-changing API requests
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const rawHost = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  const host = rawHost?.split(',')[0]?.trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid origin header.' });
      return;
    }
  }
  next();
});

// Rate limiters
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down.' },
});

app.use('/api', apiLimiter);

// Ensure DB schema & admin user exist before handling any /api request
app.use('/api', async (_req, res, next) => {
  if (!getConnectionString()) {
    res.status(503).json({
      error: 'Database is not configured. Connect Neon Postgres (DATABASE_URL) and redeploy.',
    });
    return;
  }
  try {
    await ensureAdminUser();
    next();
  } catch (err) {
    console.error('Database initialization failed:', err);
    res.status(500).json({ error: 'Database connection failed.' });
  }
});

// --- Validation Schemas ---
const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password is too long.');
const codeSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.');
const nameSchema = z.string().trim().max(80, 'Name is too long.');

const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

const registerVerifySchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  code: codeSchema,
  name: nameSchema.optional(),
});

const profileSchema = z.object({
  name: nameSchema,
});

const forgotRequestSchema = z.object({
  email: emailSchema,
});

const forgotVerifySchema = z.object({
  email: emailSchema,
  code: codeSchema,
  newPassword: passwordSchema,
});

const accountSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required.').max(80),
  type: z.enum(['cash', 'bank', 'ewallet', 'savings', 'credit', 'other']),
  startingBalance: z.number().finite(),
});

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(60),
  type: z.enum(['income', 'expense']),
});

const categoryRenameSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(60),
});

const transactionSchema = z.object({
  type: z.enum(['income', 'expense', 'transfer']),
  amount: z.number().finite().positive('Amount must be greater than 0.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD.'),
  accountId: z.string().min(1),
  toAccountId: z.string().min(1).optional(),
  categoryId: z.string().min(1).optional(),
  note: z.string().trim().max(120).optional(),
});

const settingsSchema = z.object({
  currencySymbol: z.string().min(1).max(4).optional(),
});

const importDataSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string().min(1).max(100),
      name: z.string().trim().min(1).max(80),
      type: z.enum(['cash', 'bank', 'ewallet', 'savings', 'credit', 'other']),
      startingBalance: z.number().finite(),
      createdAt: z.string().optional(),
    })
  ),
  categories: z.array(
    z.object({
      id: z.string().min(1).max(100),
      name: z.string().trim().min(1).max(60),
      type: z.enum(['income', 'expense']),
    })
  ),
  transactions: z.array(
    z.object({
      id: z.string().min(1).max(100),
      type: z.enum(['income', 'expense', 'transfer']),
      amount: z.number().finite().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      accountId: z.string().min(1).max(100),
      toAccountId: z.string().min(1).max(100).optional(),
      categoryId: z.string().min(1).max(100).optional(),
      note: z.string().trim().max(120).optional(),
      createdAt: z.string().optional(),
    })
  ),
  settings: settingsSchema.optional(),
});

async function loadUserFinanceData(userId: string) {
  const sql = getSql();
  const [userRows, accountRows, categoryRows, transactionRows] = await Promise.all([
    sql`SELECT id, email, currency_symbol FROM users WHERE id = ${userId} LIMIT 1`,
    sql`
      SELECT id, name, type, starting_balance, created_at
      FROM accounts
      WHERE user_id = ${userId}
      ORDER BY created_at ASC
    `,
    sql`SELECT id, name, type FROM categories WHERE user_id = ${userId} ORDER BY name ASC`,
    sql`
      SELECT id, type, amount, date, account_id, to_account_id, category_id, note, created_at
      FROM transactions
      WHERE user_id = ${userId}
      ORDER BY date DESC, created_at DESC
    `,
  ]);

  const userRow = userRows[0] as { id: string; email: string; currency_symbol: string } | undefined;

  return {
    version: 1,
    accounts: (
      accountRows as Array<{
        id: string;
        name: string;
        type: string;
        starting_balance: number;
        created_at: string;
      }>
    ).map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      startingBalance: Number(a.starting_balance),
      createdAt: a.created_at,
    })),
    categories: (categoryRows as Array<{ id: string; name: string; type: string }>).map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
    })),
    transactions: (
      transactionRows as Array<{
        id: string;
        type: string;
        amount: number;
        date: string;
        account_id: string;
        to_account_id: string | null;
        category_id: string | null;
        note: string | null;
        created_at: string;
      }>
    ).map((t) => ({
      id: t.id,
      type: t.type,
      amount: Number(t.amount),
      date: t.date,
      accountId: t.account_id,
      toAccountId: t.to_account_id ?? undefined,
      categoryId: t.category_id ?? undefined,
      note: t.note ?? undefined,
      createdAt: t.created_at,
    })),
    settings: {
      currencySymbol: userRow?.currency_symbol || '$',
      theme: 'dark' as const,
    },
  };
}

// --- Auth Routes ---
app.post('/api/auth/register/request-code', authLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
      return;
    }

    const sql = getSql();
    const { email } = parsed.data;
    const existing = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const code = await issueVerificationCode(email, 'register');
    const result = await sendVerificationEmail(email, code, 'register');
    res.json({
      ok: true,
      deliveredViaSmtp: result.deliveredViaSmtp,
      ...(!IS_PROD && !result.deliveredViaSmtp ? { devCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/register/verify', authLimiter, async (req, res, next) => {
  try {
    const parsed = registerVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
      return;
    }

    const sql = getSql();
    const { email, password, code, name } = parsed.data;
    const existing = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const check = await verifyCode(email, 'register', code);
    if (!check.ok) {
      res.status(400).json({ error: check.error });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    const passwordHash = hashPassword(password);
    const createdAt = new Date().toISOString();
    const displayName = name?.trim() ?? '';

    await sql`
      INSERT INTO users (id, email, name, password_hash, role, email_verified, currency_symbol, theme, created_at)
      VALUES (${userId}, ${email}, ${displayName}, ${passwordHash}, 'user', 1, '$', 'dark', ${createdAt})
    `;

    const session = await createSession(userId);
    setSessionCookie(res, session.rawToken, session.expiresAt);

    res.status(201).json({
      user: { id: userId, email, name: displayName, role: 'user' },
      data: await loadUserFinanceData(userId),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/forgot-password/request-code', authLimiter, async (req, res, next) => {
  try {
    const parsed = forgotRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Enter a valid email.' });
      return;
    }

    const sql = getSql();
    const { email } = parsed.data;
    const rows = await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`;

    if (rows.length === 0) {
      res.json({ ok: true, deliveredViaSmtp: isSmtpConfigured });
      return;
    }

    const code = await issueVerificationCode(email, 'reset');
    const result = await sendVerificationEmail(email, code, 'reset');
    res.json({
      ok: true,
      deliveredViaSmtp: result.deliveredViaSmtp,
      ...(!IS_PROD && !result.deliveredViaSmtp ? { devCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/forgot-password/verify', authLimiter, async (req, res, next) => {
  try {
    const parsed = forgotVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
      return;
    }

    const sql = getSql();
    const { email, code, newPassword } = parsed.data;
    const rows = (await sql`SELECT id FROM users WHERE email = ${email} LIMIT 1`) as Array<{
      id: string;
    }>;

    const check = await verifyCode(email, 'reset', code);
    if (rows.length === 0 || !check.ok) {
      res.status(400).json({ error: !check.ok ? check.error : 'Verification code is invalid.' });
      return;
    }

    await sql`UPDATE users SET password_hash = ${hashPassword(newPassword)} WHERE id = ${rows[0].id}`;
    await deleteAllUserSessions(rows[0].id);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/login', authLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid email or password.' });
      return;
    }

    const sql = getSql();
    const { email, password } = parsed.data;
    const rows = (await sql`
      SELECT id, email, name, password_hash, role FROM users WHERE email = ${email} LIMIT 1
    `) as Array<{ id: string; email: string; name: string; password_hash: string; role: string }>;

    const userRow = rows[0];
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const session = await createSession(userRow.id);
    setSessionCookie(res, session.rawToken, session.expiresAt);

    res.json({
      user: {
        id: userRow.id,
        email: userRow.email,
        name: userRow.name || '',
        role: userRow.role === 'admin' ? 'admin' : 'user',
      },
      data: await loadUserFinanceData(userRow.id),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    if (req.sessionTokenHash) {
      await deleteSessionByTokenHash(req.sessionTokenHash);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user!;
    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role },
      data: await loadUserFinanceData(user.id),
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/auth/profile', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid name.' });
      return;
    }
    const sql = getSql();
    const cleanName = parsed.data.name.trim();
    await sql`UPDATE users SET name = ${cleanName} WHERE id = ${req.user!.id}`;
    res.json({
      id: req.user!.id,
      email: req.user!.email,
      name: cleanName,
      role: req.user!.role,
    });
  } catch (err) {
    next(err);
  }
});

// --- Finance Data Routes ---
app.get('/api/data', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    res.json(await loadUserFinanceData(req.user!.id));
  } catch (err) {
    next(err);
  }
});

// Accounts
app.post('/api/accounts', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = accountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account.' });
      return;
    }

    const sql = getSql();
    const id = `acc_${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const { name, type, startingBalance } = parsed.data;

    await sql`
      INSERT INTO accounts (id, user_id, name, type, starting_balance, created_at)
      VALUES (${id}, ${req.user!.id}, ${name}, ${type}, ${startingBalance}, ${createdAt})
    `;

    res.status(201).json({ id, name, type, startingBalance, createdAt });
  } catch (err) {
    next(err);
  }
});

app.put('/api/accounts/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = accountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account.' });
      return;
    }

    const sql = getSql();
    const { name, type, startingBalance } = parsed.data;
    const rows = await sql`
      UPDATE accounts
      SET name = ${name}, type = ${type}, starting_balance = ${startingBalance}
      WHERE id = ${req.params.id} AND user_id = ${req.user!.id}
      RETURNING id
    `;

    if (rows.length === 0) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    res.json({ id: req.params.id, name, type, startingBalance });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/accounts/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const sql = getSql();
    const rows = await sql`
      DELETE FROM accounts WHERE id = ${req.params.id} AND user_id = ${req.user!.id} RETURNING id
    `;
    if (rows.length === 0) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Categories
app.post('/api/categories', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category.' });
      return;
    }

    const sql = getSql();
    const { name, type } = parsed.data;
    const existing = (await sql`
      SELECT id, name, type FROM categories
      WHERE user_id = ${req.user!.id} AND lower(name) = lower(${name}) AND type = ${type}
      LIMIT 1
    `) as Array<{ id: string; name: string; type: string }>;

    if (existing.length > 0) {
      res.json(existing[0]);
      return;
    }

    const id = `cat_${crypto.randomUUID()}`;
    await sql`
      INSERT INTO categories (id, user_id, name, type)
      VALUES (${id}, ${req.user!.id}, ${name}, ${type})
    `;

    res.status(201).json({ id, name, type });
  } catch (err) {
    next(err);
  }
});

app.put('/api/categories/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = categoryRenameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category name.' });
      return;
    }

    const sql = getSql();
    const rows = await sql`
      UPDATE categories SET name = ${parsed.data.name}
      WHERE id = ${req.params.id} AND user_id = ${req.user!.id}
      RETURNING id
    `;

    if (rows.length === 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    res.json({ id: req.params.id, name: parsed.data.name });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/categories/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const sql = getSql();
    const rows = await sql`
      DELETE FROM categories WHERE id = ${req.params.id} AND user_id = ${req.user!.id} RETURNING id
    `;
    if (rows.length === 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

async function verifyOwnership(
  userId: string,
  accountId: string,
  toAccountId?: string,
  categoryId?: string
): Promise<string | null> {
  const sql = getSql();
  const acc = await sql`
    SELECT id FROM accounts WHERE id = ${accountId} AND user_id = ${userId} LIMIT 1
  `;
  if (acc.length === 0) return 'Selected account does not exist.';

  if (toAccountId) {
    if (toAccountId === accountId) return 'Source and destination accounts must differ.';
    const toAcc = await sql`
      SELECT id FROM accounts WHERE id = ${toAccountId} AND user_id = ${userId} LIMIT 1
    `;
    if (toAcc.length === 0) return 'Destination account does not exist.';
  }

  if (categoryId) {
    const cat = await sql`
      SELECT id FROM categories WHERE id = ${categoryId} AND user_id = ${userId} LIMIT 1
    `;
    if (cat.length === 0) return 'Selected category does not exist.';
  }

  return null;
}

// Transactions
app.post('/api/transactions', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = transactionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transaction.' });
      return;
    }

    const { type, amount, date, accountId, toAccountId, categoryId, note } = parsed.data;
    if (type === 'transfer' && !toAccountId) {
      res.status(400).json({ error: 'Transfer requires a destination account.' });
      return;
    }

    const normalizedTo = type === 'transfer' ? toAccountId : undefined;
    const normalizedCat = type === 'transfer' ? undefined : categoryId;

    const ownershipError = await verifyOwnership(req.user!.id, accountId, normalizedTo, normalizedCat);
    if (ownershipError) {
      res.status(400).json({ error: ownershipError });
      return;
    }

    const sql = getSql();
    const id = `tx_${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    await sql`
      INSERT INTO transactions (id, user_id, type, amount, date, account_id, to_account_id, category_id, note, created_at)
      VALUES (${id}, ${req.user!.id}, ${type}, ${amount}, ${date}, ${accountId}, ${normalizedTo ?? null}, ${normalizedCat ?? null}, ${note || null}, ${createdAt})
    `;

    res.status(201).json({
      id,
      type,
      amount,
      date,
      accountId,
      toAccountId: normalizedTo,
      categoryId: normalizedCat,
      note: note || undefined,
      createdAt,
    });
  } catch (err) {
    next(err);
  }
});

app.put('/api/transactions/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = transactionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid transaction.' });
      return;
    }

    const { type, amount, date, accountId, toAccountId, categoryId, note } = parsed.data;
    if (type === 'transfer' && !toAccountId) {
      res.status(400).json({ error: 'Transfer requires a destination account.' });
      return;
    }

    const normalizedTo = type === 'transfer' ? toAccountId : undefined;
    const normalizedCat = type === 'transfer' ? undefined : categoryId;

    const ownershipError = await verifyOwnership(req.user!.id, accountId, normalizedTo, normalizedCat);
    if (ownershipError) {
      res.status(400).json({ error: ownershipError });
      return;
    }

    const sql = getSql();
    const rows = await sql`
      UPDATE transactions
      SET type = ${type},
          amount = ${amount},
          date = ${date},
          account_id = ${accountId},
          to_account_id = ${normalizedTo ?? null},
          category_id = ${normalizedCat ?? null},
          note = ${note || null}
      WHERE id = ${req.params.id} AND user_id = ${req.user!.id}
      RETURNING id
    `;

    if (rows.length === 0) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }

    res.json({
      id: req.params.id,
      type,
      amount,
      date,
      accountId,
      toAccountId: normalizedTo,
      categoryId: normalizedCat,
      note: note || undefined,
    });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/transactions/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const sql = getSql();
    const rows = await sql`
      DELETE FROM transactions WHERE id = ${req.params.id} AND user_id = ${req.user!.id} RETURNING id
    `;
    if (rows.length === 0) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Settings
app.patch('/api/settings', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings.' });
      return;
    }

    const sql = getSql();
    const { currencySymbol } = parsed.data;
    if (currencySymbol !== undefined) {
      await sql`UPDATE users SET currency_symbol = ${currencySymbol} WHERE id = ${req.user!.id}`;
    }

    res.json((await loadUserFinanceData(req.user!.id)).settings);
  } catch (err) {
    next(err);
  }
});

// --- Admin Routes ---
app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const sql = getSql();
    const nowIso = new Date().toISOString();

    const [users, statsRows] = await Promise.all([
      sql`
        SELECT
          u.id,
          u.email,
          u.name,
          u.role,
          u.email_verified,
          u.currency_symbol,
          u.created_at,
          (SELECT COUNT(*)::int FROM accounts a WHERE a.user_id = u.id) AS account_count,
          (SELECT COUNT(*)::int FROM transactions t WHERE t.user_id = u.id) AS transaction_count
        FROM users u
        ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.created_at DESC
      `,
      sql`
        SELECT
          (SELECT COUNT(*)::int FROM users) AS total_users,
          (SELECT COUNT(*)::int FROM accounts) AS total_accounts,
          (SELECT COUNT(*)::int FROM transactions) AS total_transactions,
          (SELECT COUNT(*)::int FROM sessions WHERE expires_at > ${nowIso}) AS active_sessions
      `,
    ]);

    const statsRow = statsRows[0] as {
      total_users: number;
      total_accounts: number;
      total_transactions: number;
      active_sessions: number;
    };

    res.json({
      stats: {
        totalUsers: Number(statsRow.total_users),
        totalAccounts: Number(statsRow.total_accounts),
        totalTransactions: Number(statsRow.total_transactions),
        activeSessions: Number(statsRow.active_sessions),
        smtpConfigured: isSmtpConfigured,
      },
      users: (
        users as Array<{
          id: string;
          email: string;
          name: string;
          role: string;
          email_verified: number;
          currency_symbol: string;
          created_at: string;
          account_count: number;
          transaction_count: number;
        }>
      ).map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name || '',
        role: u.role === 'admin' ? 'admin' : 'user',
        emailVerified: Boolean(u.email_verified),
        currencySymbol: u.currency_symbol || '$',
        createdAt: u.created_at,
        accountCount: Number(u.account_count),
        transactionCount: Number(u.transaction_count),
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid name.' });
      return;
    }

    const sql = getSql();
    const cleanName = parsed.data.name.trim();
    const rows = await sql`
      UPDATE users SET name = ${cleanName} WHERE id = ${req.params.id} RETURNING id
    `;

    if (rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({ id: req.params.id, name: cleanName });
  } catch (err) {
    next(err);
  }
});

app.delete(
  '/api/admin/users/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const targetId = req.params.id;
      if (targetId === req.user!.id) {
        res.status(400).json({ error: 'Cannot delete your own admin account.' });
        return;
      }

      const sql = getSql();
      const targetRows = (await sql`
        SELECT id, role FROM users WHERE id = ${targetId} LIMIT 1
      `) as Array<{ id: string; role: string }>;

      if (targetRows.length === 0) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (targetRows[0].role === 'admin') {
        res.status(400).json({ error: 'Cannot delete an admin account.' });
        return;
      }

      await sql`DELETE FROM users WHERE id = ${targetId}`;
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

app.delete('/api/admin/users/:id/data', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const sql = getSql();
    const targetId = req.params.id;
    const target = await sql`SELECT id FROM users WHERE id = ${targetId} LIMIT 1`;
    if (target.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await sql.transaction([
      sql`DELETE FROM transactions WHERE user_id = ${targetId}`,
      sql`DELETE FROM categories WHERE user_id = ${targetId}`,
      sql`DELETE FROM accounts WHERE user_id = ${targetId}`,
    ]);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

app.get('/api/admin/users/:id/export', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const sql = getSql();
    const targetId = req.params.id;
    const rows = (await sql`SELECT id, email FROM users WHERE id = ${targetId} LIMIT 1`) as Array<{
      id: string;
      email: string;
    }>;

    if (rows.length === 0) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    res.json({
      email: rows[0].email,
      data: await loadUserFinanceData(rows[0].id),
    });
  } catch (err) {
    next(err);
  }
});

app.put(
  '/api/admin/data/import',
  requireAuth,
  requireAdmin,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const parsed = importDataSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid import payload.' });
        return;
      }

      const sql = getSql();
      const userId = req.user!.id;
      const { accounts, categories, transactions, settings } = parsed.data;

      const accIdMap = new Map<string, string>();
      const catIdMap = new Map<string, string>();

      const queries = [
        sql`DELETE FROM transactions WHERE user_id = ${userId}`,
        sql`DELETE FROM categories WHERE user_id = ${userId}`,
        sql`DELETE FROM accounts WHERE user_id = ${userId}`,
      ];

      for (const acc of accounts) {
        const freshId = `acc_${crypto.randomUUID()}`;
        accIdMap.set(acc.id, freshId);
        queries.push(
          sql`
            INSERT INTO accounts (id, user_id, name, type, starting_balance, created_at)
            VALUES (${freshId}, ${userId}, ${acc.name}, ${acc.type}, ${acc.startingBalance}, ${acc.createdAt || new Date().toISOString()})
          `
        );
      }

      for (const cat of categories) {
        const freshId = `cat_${crypto.randomUUID()}`;
        catIdMap.set(cat.id, freshId);
        queries.push(
          sql`
            INSERT INTO categories (id, user_id, name, type)
            VALUES (${freshId}, ${userId}, ${cat.name}, ${cat.type})
          `
        );
      }

      for (const tx of transactions) {
        const mappedAcc = accIdMap.get(tx.accountId);
        if (!mappedAcc) continue;
        const mappedTo =
          tx.type === 'transfer' && tx.toAccountId ? accIdMap.get(tx.toAccountId) : undefined;
        if (tx.type === 'transfer' && (!mappedTo || mappedTo === mappedAcc)) continue;
        const mappedCat =
          tx.type !== 'transfer' && tx.categoryId ? catIdMap.get(tx.categoryId) : undefined;

        queries.push(
          sql`
            INSERT INTO transactions (id, user_id, type, amount, date, account_id, to_account_id, category_id, note, created_at)
            VALUES (${`tx_${crypto.randomUUID()}`}, ${userId}, ${tx.type}, ${tx.amount}, ${tx.date}, ${mappedAcc}, ${mappedTo ?? null}, ${mappedCat ?? null}, ${tx.note ?? null}, ${tx.createdAt || new Date().toISOString()})
          `
        );
      }

      if (settings?.currencySymbol) {
        queries.push(
          sql`UPDATE users SET currency_symbol = ${settings.currencySymbol} WHERE id = ${userId}`
        );
      }

      await sql.transaction(queries);
      res.json(await loadUserFinanceData(userId));
    } catch (err) {
      next(err);
    }
  }
);

app.delete(
  '/api/admin/data',
  requireAuth,
  requireAdmin,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const sql = getSql();
      const userId = req.user!.id;
      await sql.transaction([
        sql`DELETE FROM transactions WHERE user_id = ${userId}`,
        sql`DELETE FROM categories WHERE user_id = ${userId}`,
        sql`DELETE FROM accounts WHERE user_id = ${userId}`,
      ]);
      res.json(await loadUserFinanceData(userId));
    } catch (err) {
      next(err);
    }
  }
);

// Global JSON error handler for /api
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API Error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// Serve built frontend when running standalone Node server (not Vercel)
if (!process.env.VERCEL) {
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Ledger server listening on http://localhost:${PORT}`);
  });
}

export default app;
