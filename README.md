Ledger — Minimalist Personal Finance Tracker

A minimalist, personal finance tracker

## Requirements
- Node.js 22.5+ (uses built-in `node:sqlite`)

## Local Development
```bash
npm install
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

## Production Hosting (VPS, Railway, Render, Fly.io)
```bash
npm install
npm run build
NODE_ENV=production PORT=3001 DATABASE_PATH=./data/ledger.db npm run start
```
