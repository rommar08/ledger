# Ledger — Minimalist Personal Finance Tracker

A minimalist, pure dark-mode personal finance tracker with email-verified accounts, password reset codes, an Admin control panel, and server-side SQLite persistence.

## Requirements
- Node.js 22.5+ (uses built-in `node:sqlite`)

## Local Development
```bash
npm install
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

When SMTP is not configured locally, 6-digit verification codes are printed to the server console and shown in the local dev UI so you can test registration and password resets immediately.

## Production Hosting (VPS, Railway, Render, Fly.io)
```bash
npm install
npm run build
NODE_ENV=production PORT=3001 DATABASE_PATH=./data/ledger.db npm run start
```

### Environment Variables
| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | Set to `production` when hosting (enables HTTPS-only `Secure` cookies & strict CSP) |
| `PORT` | Server port (default `3001`) |
| `DATABASE_PATH` | Path to persistent SQLite file (e.g. `/data/ledger.db`) |
| `ADMIN_EMAIL` | Admin login email |
| `ADMIN_PASSWORD` | Initial admin password |
| `SMTP_HOST` | SMTP host for sending real verification emails (e.g. `smtp.gmail.com`) |
| `SMTP_PORT` | SMTP port (`587` or `465`) |
| `SMTP_USER` | SMTP username / email |
| `SMTP_PASS` | SMTP password or App Password |
| `SMTP_FROM` | Sender address (e.g. `"Ledger <you@yourdomain.com>"`) |
