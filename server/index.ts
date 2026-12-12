import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  cleanupExpiredRecords,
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
import { db } from './db.js';
import { isSmtpConfigured, sendVerificationEmail } from './mailer.js';

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ensure admin account exists on startup
ensureAdminUser();

// Trust first reverse proxy (Railway, Render, Fly.io, Nginx, etc.)
app.set('trust proxy', 1);

// Security headers via Helmet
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

// Periodically purge expired sessions & codes
cleanupExpiredRecords();
setInterval(cleanupExpiredRecords, 1000 * 60 * 30).unref();

// --- Validation Schemas ---
const emailSchema = z.string().trim().toLowerCase().email('Enter a valid email address.').max(254);
const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password is too long.');
const codeSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code.');

const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

const nameSchema = z.string().trim().max(80, 'Name is too long.');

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

function loadUserFinanceData(userId: string) {
  const userRow = db
    .prepare('SELECT id, email, currency_symbol FROM users WHERE id = ?')
    .get(userId) as { id: string; email: string; currency_symbol: string } | undefined;

  const accountRows = db
    .prepare(
      'SELECT id, name, type, starting_balance, created_at FROM accounts WHERE user_id = ? ORDER BY created_at ASC'
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    type: string;
    starting_balance: number;
    created_at: string;
  }>;

  const categoryRows = db
    .prepare('SELECT id, name, type FROM categories WHERE user_id = ? ORDER BY name ASC')
    .all(userId) as Array<{ id: string; name: string; type: string }>;

  const transactionRows = db
    .prepare(
      `SELECT id, type, amount, date, account_id, to_account_id, category_id, note, created_at
       FROM transactions
       WHERE user_id = ?
       ORDER BY date DESC, created_at DESC`
    )
    .all(userId) as Array<{
    id: string;
    type: string;
    amount: number;
    date: string;
    account_id: string;
    to_account_id: string | null;
    category_id: string | null;
    note: string | null;
    created_at: string;
  }>;

  return {
    version: 1,
    accounts: accountRows.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      startingBalance: a.starting_balance,
      createdAt: a.created_at,
    })),
    categories: categoryRows.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
    })),
    transactions: transactionRows.map((t) => ({
      id: t.id,
      type: t.type,
      amount: t.amount,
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

// Step 1 of Registration: request email verification code
app.post('/api/auth/register/request-code', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
    return;
  }

  const { email } = parsed.data;
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const code = issueVerificationCode(email, 'register');
  try {
    const result = await sendVerificationEmail(email, code, 'register');
    res.json({
      ok: true,
      deliveredViaSmtp: result.deliveredViaSmtp,
      // Only expose devCode locally when SMTP is not configured
      ...(!IS_PROD && !result.deliveredViaSmtp ? { devCode: code } : {}),
    });
  } catch (err) {
    console.error('Failed to send registration email:', err);
    res.status(500).json({ error: 'Failed to send verification email.' });
  }
});

// Step 2 of Registration: verify code & create account
app.post('/api/auth/register/verify', authLimiter, (req, res) => {
  const parsed = registerVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
    return;
  }

  const { email, password, code, name } = parsed.data;
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const check = verifyCode(email, 'register', code);
  if (!check.ok) {
    res.status(400).json({ error: check.error });
    return;
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const passwordHash = hashPassword(password);
  const createdAt = new Date().toISOString();
  const displayName = name?.trim() ?? '';

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, email_verified, currency_symbol, theme, created_at)
     VALUES (?, ?, ?, ?, 'user', 1, '$', 'dark', ?)`
  ).run(userId, email, displayName, passwordHash, createdAt);

  const session = createSession(userId);
  setSessionCookie(res, session.rawToken, session.expiresAt);

  res.status(201).json({
    user: { id: userId, email, name: displayName, role: 'user' },
    data: loadUserFinanceData(userId),
  });
});

// Step 1 of Forgot Password: send verification code
app.post('/api/auth/forgot-password/request-code', authLimiter, async (req, res) => {
  const parsed = forgotRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Enter a valid email.' });
    return;
  }

  const { email } = parsed.data;
  const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(email);

  if (!userRow) {
    // Generic response to avoid leaking whether an email is registered
    res.json({ ok: true, deliveredViaSmtp: isSmtpConfigured });
    return;
  }

  const code = issueVerificationCode(email, 'reset');
  try {
    const result = await sendVerificationEmail(email, code, 'reset');
    res.json({
      ok: true,
      deliveredViaSmtp: result.deliveredViaSmtp,
      ...(!IS_PROD && !result.deliveredViaSmtp ? { devCode: code } : {}),
    });
  } catch (err) {
    console.error('Failed to send reset email:', err);
    res.status(500).json({ error: 'Failed to send verification email.' });
  }
});

// Step 2 of Forgot Password: verify code & set new password
app.post('/api/auth/forgot-password/verify', authLimiter, (req, res) => {
  const parsed = forgotVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input.' });
    return;
  }

  const { email, code, newPassword } = parsed.data;
  const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: string }
    | undefined;

  const check = verifyCode(email, 'reset', code);
  if (!userRow || !check.ok) {
    res.status(400).json({ error: !check.ok ? check.error : 'Verification code is invalid.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    userRow.id
  );
  // Revoke all active sessions after password change
  deleteAllUserSessions(userRow.id);

  res.json({ ok: true });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid email or password.' });
    return;
  }

  const { email, password } = parsed.data;
  const userRow = db
    .prepare('SELECT id, email, name, password_hash, role FROM users WHERE email = ?')
    .get(email) as
    | { id: string; email: string; name: string; password_hash: string; role: string }
    | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const session = createSession(userRow.id);
  setSessionCookie(res, session.rawToken, session.expiresAt);

  res.json({
    user: {
      id: userRow.id,
      email: userRow.email,
      name: userRow.name || '',
      role: userRow.role === 'admin' ? 'admin' : 'user',
    },
    data: loadUserFinanceData(userRow.id),
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionTokenHash) {
    deleteSessionByTokenHash(req.sessionTokenHash);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    data: loadUserFinanceData(user.id),
  });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid name.' });
    return;
  }
  const cleanName = parsed.data.name.trim();
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(cleanName, req.user!.id);
  res.json({
    id: req.user!.id,
    email: req.user!.email,
    name: cleanName,
    role: req.user!.role,
  });
});

// --- Finance Data Routes (All Require Auth & Enforce user_id Isolation) ---
app.get('/api/data', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json(loadUserFinanceData(req.user!.id));
});

// Accounts
app.post('/api/accounts', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = accountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account.' });
    return;
  }

  const id = `acc_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  const { name, type, startingBalance } = parsed.data;

  db.prepare(
    'INSERT INTO accounts (id, user_id, name, type, starting_balance, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, req.user!.id, name, type, startingBalance, createdAt);

  res.status(201).json({ id, name, type, startingBalance, createdAt });
});

app.put('/api/accounts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = accountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid account.' });
    return;
  }

  const { name, type, startingBalance } = parsed.data;
  const result = db
    .prepare(
      'UPDATE accounts SET name = ?, type = ?, starting_balance = ? WHERE id = ? AND user_id = ?'
    )
    .run(name, type, startingBalance, req.params.id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  res.json({ id: req.params.id, name, type, startingBalance });
});

app.delete('/api/accounts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = db
    .prepare('DELETE FROM accounts WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  res.json({ ok: true });
});

// Categories
app.post('/api/categories', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category.' });
    return;
  }

  const { name, type } = parsed.data;
  const existing = db
    .prepare(
      'SELECT id, name, type FROM categories WHERE user_id = ? AND lower(name) = lower(?) AND type = ?'
    )
    .get(req.user!.id, name, type) as { id: string; name: string; type: string } | undefined;

  if (existing) {
    res.json(existing);
    return;
  }

  const id = `cat_${crypto.randomUUID()}`;
  db.prepare('INSERT INTO categories (id, user_id, name, type) VALUES (?, ?, ?, ?)').run(
    id,
    req.user!.id,
    name,
    type
  );

  res.status(201).json({ id, name, type });
});

app.put('/api/categories/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = categoryRenameSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid category name.' });
    return;
  }

  const result = db
    .prepare('UPDATE categories SET name = ? WHERE id = ? AND user_id = ?')
    .run(parsed.data.name, req.params.id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }

  res.json({ id: req.params.id, name: parsed.data.name });
});

app.delete('/api/categories/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = db
    .prepare('DELETE FROM categories WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Category not found.' });
    return;
  }

  res.json({ ok: true });
});

// Helper to verify foreign ownership
function verifyOwnership(
  userId: string,
  accountId: string,
  toAccountId?: string,
  categoryId?: string
): string | null {
  const acc = db
    .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
    .get(accountId, userId);
  if (!acc) return 'Selected account does not exist.';

  if (toAccountId) {
    if (toAccountId === accountId) return 'Source and destination accounts must differ.';
    const toAcc = db
      .prepare('SELECT id FROM accounts WHERE id = ? AND user_id = ?')
      .get(toAccountId, userId);
    if (!toAcc) return 'Destination account does not exist.';
  }

  if (categoryId) {
    const cat = db
      .prepare('SELECT id FROM categories WHERE id = ? AND user_id = ?')
      .get(categoryId, userId);
    if (!cat) return 'Selected category does not exist.';
  }

  return null;
}

// Transactions
app.post('/api/transactions', requireAuth, (req: AuthenticatedRequest, res) => {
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

  const ownershipError = verifyOwnership(req.user!.id, accountId, normalizedTo, normalizedCat);
  if (ownershipError) {
    res.status(400).json({ error: ownershipError });
    return;
  }

  const id = `tx_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO transactions (id, user_id, type, amount, date, account_id, to_account_id, category_id, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    req.user!.id,
    type,
    amount,
    date,
    accountId,
    normalizedTo ?? null,
    normalizedCat ?? null,
    note || null,
    createdAt
  );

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
});

app.put('/api/transactions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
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

  const ownershipError = verifyOwnership(req.user!.id, accountId, normalizedTo, normalizedCat);
  if (ownershipError) {
    res.status(400).json({ error: ownershipError });
    return;
  }

  const result = db
    .prepare(
      `UPDATE transactions
       SET type = ?, amount = ?, date = ?, account_id = ?, to_account_id = ?, category_id = ?, note = ?
       WHERE id = ? AND user_id = ?`
    )
    .run(
      type,
      amount,
      date,
      accountId,
      normalizedTo ?? null,
      normalizedCat ?? null,
      note || null,
      req.params.id,
      req.user!.id
    );

  if (result.changes === 0) {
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
});

app.delete('/api/transactions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const result = db
    .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  res.json({ ok: true });
});

// Settings
app.patch('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings.' });
    return;
  }

  const { currencySymbol } = parsed.data;
  if (currencySymbol !== undefined) {
    db.prepare('UPDATE users SET currency_symbol = ? WHERE id = ?').run(
      currencySymbol,
      req.user!.id
    );
  }

  res.json(loadUserFinanceData(req.user!.id).settings);
});

// --- Admin Routes (Strictly Require Admin Role) ---
app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
  const users = db
    .prepare(
      `SELECT
         u.id,
         u.email,
         u.name,
         u.role,
         u.email_verified,
         u.currency_symbol,
         u.created_at,
         (SELECT COUNT(*) FROM accounts a WHERE a.user_id = u.id) AS account_count,
         (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) AS transaction_count
       FROM users u
       ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.created_at DESC`
    )
    .all() as Array<{
    id: string;
    email: string;
    name: string;
    role: string;
    email_verified: number;
    currency_symbol: string;
    created_at: string;
    account_count: number;
    transaction_count: number;
  }>;

  const statsRow = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM users) AS total_users,
         (SELECT COUNT(*) FROM accounts) AS total_accounts,
         (SELECT COUNT(*) FROM transactions) AS total_transactions,
         (SELECT COUNT(*) FROM sessions WHERE expires_at > ?) AS active_sessions`
    )
    .get(new Date().toISOString()) as {
    total_users: number;
    total_accounts: number;
    total_transactions: number;
    active_sessions: number;
  };

  res.json({
    stats: {
      totalUsers: statsRow.total_users,
      totalAccounts: statsRow.total_accounts,
      totalTransactions: statsRow.total_transactions,
      activeSessions: statsRow.active_sessions,
      smtpConfigured: isSmtpConfigured,
    },
    users: users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name || '',
      role: u.role === 'admin' ? 'admin' : 'user',
      emailVerified: Boolean(u.email_verified),
      currencySymbol: u.currency_symbol || '$',
      createdAt: u.created_at,
      accountCount: u.account_count,
      transactionCount: u.transaction_count,
    })),
  });
});

// Update any user's display name (Admin only)
app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid name.' });
    return;
  }

  const cleanName = parsed.data.name.trim();
  const result = db
    .prepare('UPDATE users SET name = ? WHERE id = ?')
    .run(cleanName, req.params.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  res.json({ id: req.params.id, name: cleanName });
});

// Delete a user (cannot delete self or other admins)
app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetId = req.params.id;
  if (targetId === req.user!.id) {
    res.status(400).json({ error: 'Cannot delete your own admin account.' });
    return;
  }

  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId) as
    | { id: string; role: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  if (target.role === 'admin') {
    res.status(400).json({ error: 'Cannot delete an admin account.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  res.json({ ok: true });
});

// Clear a specific user's ledger data
app.delete('/api/admin/users/:id/data', requireAuth, requireAdmin, (req, res) => {
  const targetId = req.params.id;
  const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM transactions WHERE user_id = ?').run(targetId);
    db.prepare('DELETE FROM categories WHERE user_id = ?').run(targetId);
    db.prepare('DELETE FROM accounts WHERE user_id = ?').run(targetId);
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to clear user data.' });
    return;
  }

  res.json({ ok: true });
});

// Export a specific user's full JSON data
app.get('/api/admin/users/:id/export', requireAuth, requireAdmin, (req, res) => {
  const targetId = req.params.id;
  const target = db.prepare('SELECT id, email FROM users WHERE id = ?').get(targetId) as
    | { id: string; email: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  res.json({
    email: target.email,
    data: loadUserFinanceData(target.id),
  });
});

// Admin bulk import into admin's ledger
app.put('/api/admin/data/import', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const parsed = importDataSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid import payload.' });
    return;
  }

  const userId = req.user!.id;
  const { accounts, categories, transactions, settings } = parsed.data;

  const accIdMap = new Map<string, string>();
  const catIdMap = new Map<string, string>();

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM transactions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM categories WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM accounts WHERE user_id = ?').run(userId);

    const insertAcc = db.prepare(
      'INSERT INTO accounts (id, user_id, name, type, starting_balance, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const acc of accounts) {
      const freshId = `acc_${crypto.randomUUID()}`;
      accIdMap.set(acc.id, freshId);
      insertAcc.run(
        freshId,
        userId,
        acc.name,
        acc.type,
        acc.startingBalance,
        acc.createdAt || new Date().toISOString()
      );
    }

    const insertCat = db.prepare(
      'INSERT INTO categories (id, user_id, name, type) VALUES (?, ?, ?, ?)'
    );
    for (const cat of categories) {
      const freshId = `cat_${crypto.randomUUID()}`;
      catIdMap.set(cat.id, freshId);
      insertCat.run(freshId, userId, cat.name, cat.type);
    }

    const insertTx = db.prepare(
      `INSERT INTO transactions (id, user_id, type, amount, date, account_id, to_account_id, category_id, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const tx of transactions) {
      const mappedAcc = accIdMap.get(tx.accountId);
      if (!mappedAcc) continue;
      const mappedTo =
        tx.type === 'transfer' && tx.toAccountId ? accIdMap.get(tx.toAccountId) : undefined;
      if (tx.type === 'transfer' && (!mappedTo || mappedTo === mappedAcc)) continue;
      const mappedCat =
        tx.type !== 'transfer' && tx.categoryId ? catIdMap.get(tx.categoryId) : undefined;

      insertTx.run(
        `tx_${crypto.randomUUID()}`,
        userId,
        tx.type,
        tx.amount,
        tx.date,
        mappedAcc,
        mappedTo ?? null,
        mappedCat ?? null,
        tx.note ?? null,
        tx.createdAt || new Date().toISOString()
      );
    }

    if (settings?.currencySymbol) {
      db.prepare('UPDATE users SET currency_symbol = ? WHERE id = ?').run(
        settings.currencySymbol,
        userId
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Import failed:', err);
    res.status(500).json({ error: 'Failed to import data.' });
    return;
  }

  res.json(loadUserFinanceData(userId));
});

// Admin clear own ledger data
app.delete('/api/admin/data', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM transactions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM categories WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM accounts WHERE user_id = ?').run(userId);
    db.exec('COMMIT');
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to clear data.' });
    return;
  }
  res.json(loadUserFinanceData(userId));
});

// Serve built frontend in production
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
