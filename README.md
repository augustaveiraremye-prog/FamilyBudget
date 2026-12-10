# Family Budget

Bilingual (English / Kinyarwanda) family budgeting app with multi-household support, RBAC, monthly budgets, recurring items, savings goals, and a dashboard.

## Stack

- Frontend: React 18 + Vite + React Router + Recharts + Axios
- Backend: Node.js + Express + Mongoose
- DB: MongoDB 7
- Auth: JWT + bcrypt
- Validation: Zod
- Tests: Vitest + supertest + mongodb-memory-server

## Quick start

1. Prerequisites: Node 18+, MongoDB running (`docker compose up -d`).
2. Install: `npm run install:all`
3. Configure: `cp server/.env.example server/.env` (edit `JWT_SECRET` if needed)
4. Seed: `npm run seed`
5. Run: `npm run dev` → client http://localhost:5173, API http://localhost:4000/api

Demo credentials after seeding:
- Admin: `admin@example.com` / `password123`
- Member: `member@example.com` / `password123`

## Data model

User ─< membership >─ Household ─< Account / Category / Transaction / Budget / RecurringItem / Goal

Money stored as integer minor units (RWF factor 1, USD/EUR factor 100). All conversions via `toMinorUnits` / `fromMinorUnits` in `server/src/services.js`.

## Budget math guarantees

- Expenses aggregated per category for the exact month (UTC boundaries).
- Split transactions contribute split amounts, not parent total.
- Overspend = spent > limit. Remaining clamped at 0.
- Alert = spent/limit >= alertThreshold (default 0.8), never for overspent items.
- Zero-limit budget with spending → overspent with percentUsed = 1.

Covered by `server/tests/budget.service.test.js`.

## Security

Every tenant endpoint requires a valid JWT AND the `x-household-id` header. `requireHousehold()` verifies membership before handlers run. Admin-only: invites, role changes, member removal. Owner cannot be demoted or removed.

## Running tests

```bash
cd server && npm test