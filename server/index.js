/* ---- 1. load env FIRST ---- */
require('dotenv').config();

/* ---- 2. core deps ---- */
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { z } = require('zod');

console.log('[boot] env loaded. MONGODB_URI =', process.env.MONGODB_URI || '(MISSING)');
console.log('[boot] mongoose version =', mongoose.version);

/* ---- 3. import db helpers ---- */
const db = require('./db');
console.log('[boot] db module loaded, connectDB =', typeof db.connectDB);

const app = express();
app.use(cors({
  origin: [
    'http://localhost:5173',
    'https://familybudget-tyjriw.fly.dev',
  ],
  credentials: true,
}));
app.use(express.json());

const BCRYPT_COST = Number(process.env.BCRYPT_COST) || 12;

/* ============================================================
 *  UTILITIES
 * ============================================================ */
function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

function advance(date, frequency) {
  const d = new Date(date);
  switch (frequency) {
    case 'minutely':  d.setUTCMinutes(d.getUTCMinutes() + 1); break;
    case 'weekly':    d.setUTCDate(d.getUTCDate() + 7); break;
    case 'biweekly':  d.setUTCDate(d.getUTCDate() + 14); break;
    case 'monthly':   d.setUTCMonth(d.getUTCMonth() + 1); break;
    case 'quarterly': d.setUTCMonth(d.getUTCMonth() + 3); break;
    case 'yearly':    d.setUTCFullYear(d.getUTCFullYear() + 1); break;
    default: throw new Error(`Unknown frequency: ${frequency}`);
  }
  return d;
}

/* ============================================================
 *  MIDDLEWARE
 * ============================================================ */
async function authenticate(req, res, next) {
  try {
    const [scheme, token] = (req.headers.authorization || '').split(' ');
    if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'Missing token' });
    const { sub } = jwt.verify(token, process.env.JWT_SECRET);
    const user = await db.findUserById(sub);
    if (!user) return res.status(401).json({ error: 'User not found' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

function requireHousehold(role = 'member') {
  return (req, res, next) => {
    const id = req.headers['x-household-id'] || req.params.householdId;
    if (!id) return res.status(400).json({ error: 'Missing x-household-id header' });
    const membership = req.user.memberships.find((m) => String(m.household) === String(id));
    if (!membership) return res.status(403).json({ error: 'Not a member' });
    if (role === 'admin' && membership.role !== 'admin')
      return res.status(403).json({ error: 'Admin required' });
    req.householdId = membership.household;
    req.role = membership.role;
    next();
  };
}

function validate(schema) {
  return (req, res, next) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      res.status(422).json({ error: 'Validation failed', issues: err.issues });
    }
  };
}

/* ============================================================
 *  VALIDATION SCHEMAS
 * ============================================================ */
const id = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');
const schemas = {
  register: z.object({
    name: z.string().min(1),
    email: z.string().email(),
    password: z.string().min(8),
  }),
  login: z.object({ email: z.string().email(), password: z.string().min(1) }),
  household: z.object({ name: z.string().min(1), currency: z.string().default('RWF') }),
  invite: z.object({ email: z.string().email(), role: z.enum(['admin', 'member']).default('member') }),
  join: z.object({ token: z.string().min(1) }),
  category: z.object({
    name: z.string().min(1),
    nameRw: z.string().min(1),
    type: z.enum(['expense', 'income']),
  }),
  account: z.object({ name: z.string().min(1), openingBalanceMinor: z.number().int().min(0).default(0) }),
  transaction: z.object({
    account: id,
    category: id,
    type: z.enum(['income', 'expense']),
    amountMinor: z.number().int().min(1),
    date: z.string().or(z.date()),
    note: z.string().optional().default(''),
    splits: z
      .array(z.object({ category: id, amountMinor: z.number().int().min(1) }))
      .optional()
      .default([]),
  }),
  budget: z.object({
    category: id,
    period: z.object({ year: z.number().int(), month: z.number().int().min(1).max(12) }),
    limitMinor: z.number().int().min(0),
    alertThreshold: z.number().min(0).max(1).default(0.8),
  }),
 recurring: z.object({
  account: id,
  category: id,
  type: z.enum(['income', 'expense']),
  amountMinor: z.number().int().min(1),
  note: z.string().optional().default(''),
  frequency: z.enum(['minutely', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']),
  nextRunDate: z.string().or(z.date()),
  endDate: z.string().or(z.date()).nullable().optional(),
}),
  goal: z.object({ name: z.string().min(1), targetMinor: z.number().int().min(1) }),
  contribute: z.object({ amountMinor: z.number().int().min(1) }),
};

/* ============================================================
 *  AUTH ROUTES
 * ============================================================ */
app.post('/api/auth/register', validate(schemas.register), async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    if (await db.findUserByEmail(email))
      return res.status(409).json({ error: 'Email already registered' });
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    const user = await db.createUser({ name, email, passwordHash });
    res.status(201).json({ token: signToken(user._id), user });
  } catch (e) { next(e); }
});

app.post('/api/auth/login', validate(schemas.login), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await db.findUserByEmail(email);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    // Track the login
    user.lastLoginAt = new Date();
    await user.save();

    const { passwordHash, ...safeUser } = user.toObject();

    res.json({
      token: signToken(user._id),
      user: safeUser,
      mustChangePassword: user.mustChangePassword,
    });
  } catch (e) { next(e); }
});

app.patch('/api/auth/password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (!newPassword || String(newPassword).length < 8) {
      return res.status(422).json({ error: 'New password must be at least 8 characters' });
    }

    // If the user is being forced to change on first login, they already
    // authenticated with the temp password — no need to verify again.
    // Otherwise require the current password for safety.
    if (!req.user.mustChangePassword) {
      if (!currentPassword) {
        return res.status(422).json({ error: 'currentPassword is required' });
      }
      const ok = await bcrypt.compare(currentPassword, req.user.passwordHash);
      if (!ok) return res.status(401).json({ error: 'Current password is incorrect' });
    }

    req.user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    req.user.mustChangePassword = false;
    await req.user.save();

    res.json({ ok: true });
  } catch (e) { next(e); }
});

app.get('/api/auth/me', authenticate, (req, res) => {
  const { passwordHash, ...rest } = req.user.toObject();
  res.json({ user: rest });
});

/* ============================================================
 *  HOUSEHOLD ROUTES
 * ============================================================ */

// Create household (also seeds categories + default account)
app.post('/api/households', authenticate, validate(schemas.household), async (req, res, next) => {
  try {
    const household = await db.createHousehold({ ...req.body, owner: req.user._id });
    await db.addMembership(req.user._id, household._id, 'admin');
    await db.seedDefaultCategories(household._id);
    await db.createAccount({ household: household._id, name: 'Cash', openingBalanceMinor: 0 });
    res.status(201).json({ household });
  } catch (e) { next(e); }
});

// List households the current user is a member of
app.get('/api/households', authenticate, async (req, res, next) => {
  try {
    const ids = req.user.memberships.map((m) => m.household);
    res.json({ households: await db.findHouseholdsByIds(ids) });
  } catch (e) { next(e); }
});

// Get one household with members (Settings page)
app.get('/api/households/:householdId', authenticate, requireHousehold(), async (req, res, next) => {
  try {
    const household = await db.findHouseholdById(req.householdId);
    if (!household) return res.status(404).json({ error: 'Household not found' });

    const users = await db.models.User
      .find({ 'memberships.household': household._id })
      .select('name email memberships');

    const members = users.map((u) => {
      const m = u.memberships.find((x) => String(x.household) === String(household._id));
      return { id: u._id, name: u.name, email: u.email, role: m?.role || 'member' };
    });

    res.json({
      household: {
        _id: household._id,
        name: household.name,
        currency: household.currency,
        owner: household.owner,
      },
      myRole: req.role,
      members,
    });
  } catch (e) { next(e); }
});

// Invite
app.post(
  '/api/households/invites',
  authenticate,
  requireHousehold('admin'),
  validate(schemas.invite),
  async (req, res, next) => {
    try {
      const household = await db.findHouseholdById(req.householdId);
      const token = crypto.randomBytes(24).toString('hex');
      household.invites.push({
        token,
        email: req.body.email,
        role: req.body.role,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      await household.save();
      res.status(201).json({ token });
    } catch (e) { next(e); }
  }
);

/* ---- Invite with registration: admin creates the account ---- */
app.post(
  '/api/households/members',
  authenticate,
  requireHousehold('admin'),
  async (req, res, next) => {
    try {
      const { name, email, password, role = 'member' } = req.body || {};

      if (!name || !email || !password) {
        return res.status(422).json({ error: 'name, email, and password are required' });
      }
      if (String(password).length < 8) {
        return res.status(422).json({ error: 'password must be at least 8 characters' });
      }
      if (!['admin', 'member'].includes(role)) {
        return res.status(422).json({ error: 'role must be admin or member' });
      }

      const emailLower = String(email).toLowerCase().trim();

      // ---- Existing user? → just add membership ----
      let user = await db.findUserByEmail(emailLower);

      if (user) {
        const already = user.memberships.some(
          (m) => String(m.household) === String(req.householdId)
        );
        if (already) {
          return res.status(409).json({ error: 'This user is already a member' });
        }
        await db.addMembership(user._id, req.householdId, role);
        return res.status(200).json({
          created: false,
          user: { _id: user._id, name: user.name, email: user.email },
        });
      }

      // ---- New user → create with mustChangePassword: true ----
      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      user = await db.createUser({
        name,
        email: emailLower,
        passwordHash,
        mustChangePassword: true,       // ← force change on first login
      });
      await db.addMembership(user._id, req.householdId, role);

      res.status(201).json({
        created: true,
        user: { _id: user._id, name: user.name, email: user.email },
      });
    } catch (e) { next(e); }
  }
);

// Join via invite token
app.post('/api/households/join', authenticate, validate(schemas.join), async (req, res, next) => {
  try {
    const household = await db.findHouseholdByInviteToken(req.body.token);
    if (!household) return res.status(404).json({ error: 'Invite not found' });
    const invite = household.invites.find((i) => i.token === req.body.token);
    if (invite.acceptedAt) return res.status(409).json({ error: 'Already accepted' });
    if (invite.expiresAt < new Date()) return res.status(410).json({ error: 'Expired' });
    const already = req.user.memberships.some((m) => String(m.household) === String(household._id));
    if (!already) await db.addMembership(req.user._id, household._id, invite.role);
    invite.acceptedAt = new Date();
    await household.save();
    res.json({ household });
  } catch (e) { next(e); }
});

/* ============================================================
 *  CATEGORY / ACCOUNT ROUTES
 * ============================================================ */
app.get('/api/categories', authenticate, requireHousehold(), async (req, res, next) => {
  try { res.json({ categories: await db.listCategories(req.householdId) }); }
  catch (e) { next(e); }
});

app.post(
  '/api/categories',
  authenticate,
  requireHousehold('admin'),
  validate(schemas.category),
  async (req, res, next) => {
    try {
      const created = await db.models.Category.create({ ...req.body, household: req.householdId });
      res.status(201).json({ category: created });
    } catch (e) { next(e); }
  }
);

app.get('/api/accounts', authenticate, requireHousehold(), async (req, res, next) => {
  try { res.json({ accounts: await db.listAccounts(req.householdId) }); }
  catch (e) { next(e); }
});

app.post(
  '/api/accounts',
  authenticate,
  requireHousehold('admin'),
  validate(schemas.account),
  async (req, res, next) => {
    try {
      const acc = await db.createAccount({ ...req.body, household: req.householdId });
      res.status(201).json({ account: acc });
    } catch (e) { next(e); }
  }
);

app.delete('/api/accounts/:id', authenticate, requireHousehold('admin'), async (req, res, next) => {
  try {
    // Prevent deleting an account that has transactions
    const used = await db.models.Transaction.countDocuments({
      _id: req.params.id,
      household: req.householdId,
    });
    if (used > 0)
      return res.status(409).json({ error: 'Cannot delete: account has transactions' });

    const result = await db.models.Account.deleteOne({
      _id: req.params.id,
      household: req.householdId,
    });
    if (result.deletedCount === 0)
      return res.status(404).json({ error: 'Account not found' });

    res.json({ ok: true });
  } catch (e) { next(e); }
});

/* ============================================================
 *  TRANSACTIONS
 * ============================================================ */

// Create
app.post(
  '/api/transactions',
  authenticate,
  requireHousehold(),
  validate(schemas.transaction),
  async (req, res, next) => {
    try {
      const { account, category, type, amountMinor, date, note, splits } = req.body;

      const mainCategory = await db.findCategory(req.householdId, category);
      if (!mainCategory) return res.status(422).json({ error: 'Category not in household' });

      if (splits.length > 0) {
        const sum = splits.reduce((a, s) => a + s.amountMinor, 0);
        if (sum !== amountMinor)
          return res.status(422).json({ error: `Splits sum ${sum} != amountMinor ${amountMinor}` });
        const ids = splits.map((s) => s.category);
        const found = await db.listCategoriesByIds(req.householdId, ids);
        if (found.length !== new Set(ids.map(String)).size)
          return res.status(422).json({ error: 'Split category outside household' });
      }

      const tx = await db.createTransaction({
        household: req.householdId,
        account,
        category,
        type,
        amountMinor,
        date: new Date(date),
        note,
        splits,
        createdBy: req.user._id,
      });

      const populated = await db.models.Transaction
        .findById(tx._id)
        .populate('category')
        .populate('account');

      res.status(201).json({ transaction: populated });
    } catch (e) { next(e); }
  }
);

// List
app.get('/api/transactions', authenticate, requireHousehold(), async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const items = await db.models.Transaction
      .find({ household: req.householdId })
      .sort({ date: -1, createdAt: -1 })
      .limit(limit)
      .populate('category')
      .populate('account')
      .populate('createdBy', 'name email');
    res.json({ transactions: items });
  } catch (e) { next(e); }
});

// Update
app.patch('/api/transactions/:id', authenticate, requireHousehold(), async (req, res, next) => {
  try {
    const tx = await db.models.Transaction.findOne({
      _id: req.params.id,
      household: req.householdId,
    });
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });

    const { note, category, amountMinor, date } = req.body;
    if (note !== undefined) tx.note = note;
    if (category !== undefined) tx.category = category;
    if (amountMinor !== undefined) tx.amountMinor = amountMinor;
    if (date !== undefined) tx.date = new Date(date);

    await tx.save();
    res.json({ transaction: tx });
  } catch (e) { next(e); }
});

// Delete
app.delete('/api/transactions/:id', authenticate, requireHousehold(), async (req, res, next) => {
  try {
    const result = await db.models.Transaction.deleteOne({
      _id: req.params.id,
      household: req.householdId,
    });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Transaction not found' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

/* ============================================================
 *  BUDGETS
 * ============================================================ */
app.get('/api/budgets', authenticate, requireHousehold(), async (req, res, next) => {
  try {
    const year = Number(req.query.year) || new Date().getUTCFullYear();
    const month = Number(req.query.month) || new Date().getUTCMonth() + 1;

    const [budgets, spend] = await Promise.all([
      db.listBudgets(req.householdId, year, month),
      db.spendByCategory(req.householdId, year, month),
    ]);

    const result = budgets.map((b) => {
      const spentMinor = spend.get(String(b.category._id)) || 0;
      const limitMinor = b.limitMinor;
      const percentUsed = limitMinor === 0 ? (spentMinor > 0 ? 1 : 0) : spentMinor / limitMinor;
      const overspent = spentMinor > limitMinor;
      const alert = !overspent && percentUsed >= b.alertThreshold;
      return {
        budgetId: b._id,
        category: { _id: b.category._id, name: b.category.name, nameRw: b.category.nameRw },
        spentMinor,
        limitMinor,
        remainingMinor: Math.max(0, limitMinor - spentMinor),
        percentUsed,
        overspent,
        alert,
      };
    });
    res.json({ budgets: result });
  } catch (e) { next(e); }
});

app.post(
  '/api/budgets',
  authenticate,
  requireHousehold('admin'),
  validate(schemas.budget),
  async (req, res, next) => {
    try {
      const budget = await db.upsertBudget(req.householdId, req.body);
      res.status(201).json({ budget });
    } catch (e) { next(e); }
  }
);

// ─────────────────────────────────────────────
// DELETE a budget
// ─────────────────────────────────────────────
app.delete('/api/budgets/:id', authenticate, requireHousehold('admin'), async (req, res, next) => {
  try {
    const result = await db.models.Budget.deleteOne({
      _id: req.params.id,
      household: req.householdId,
    });

    if (result.deletedCount === 0) {
      return res.status(404).json({ error: 'Budget not found' });
    }

    res.json({ ok: true });
  } catch (e) { next(e); }
});
/* ============================================================
 *  DASHBOARD
 * ============================================================ */
app.get('/api/dashboard', authenticate, requireHousehold(), async (req, res, next) => {
  try {
    const year  = Number(req.query.year)  || new Date().getUTCFullYear();
    const month = Number(req.query.month) || new Date().getUTCMonth() + 1;
    const days  = Math.min(Math.max(Number(req.query.days) || 30, 1), 180);

    const [totals, allTimeTotals, balances, budgets, spend, daily] = await Promise.all([
      db.monthlyTotals(req.householdId, year, month),   // this month
      db.allTimeTotals(req.householdId),                // everything ever
      db.accountBalances(req.householdId),
      db.listBudgets(req.householdId, year, month),
      db.spendByCategory(req.householdId, year, month),
      db.dailyTotals(req.householdId, days),
    ]);

    const budgetRows = budgets.map((b) => {
      const spentMinor = spend.get(String(b.category._id)) || 0;
      const limitMinor = b.limitMinor;
      const percentUsed = limitMinor === 0
        ? (spentMinor > 0 ? 1 : 0)
        : spentMinor / limitMinor;
      const overspent = spentMinor > limitMinor;
      const alert = !overspent && percentUsed >= b.alertThreshold;
      return {
        category: { name: b.category.name, nameRw: b.category.nameRw },
        spentMinor,
        limitMinor,
        percentUsed,
        overspent,
        alert,
      };
    });

    const periods = [];
    let y = year;
    let m = month;
    for (let i = 0; i < 6; i += 1) {
      periods.unshift({ year: y, month: m });
      m -= 1;
      if (m === 0) { m = 12; y -= 1; }
    }
    const monthlyTrend = [];
    for (const p of periods) {
      const t = await db.monthlyTotals(req.householdId, p.year, p.month);
      monthlyTrend.push({
        period: p,
        incomeMinor: t.incomeMinor,
        expenseMinor: t.expenseMinor,
      });
    }

    res.json({
      period: { year, month },
      days,
      totals,                                        // current month — backward compat
      allTimeTotals,                                 // all-time totals for the cards
      totalBalanceMinor: balances.totalBalanceMinor,
      accounts: balances.balances,
      budgets: budgetRows,
      alertBudgets: budgetRows.filter((b) => b.alert),
      overspentBudgets: budgetRows.filter((b) => b.overspent),
      monthlyTrend,
      daily,
    });
  } catch (e) { next(e); }
});
/* ============================================================
/* ============================================================
 *  RECURRING
 * ============================================================ */

// List
app.get('/api/recurring', authenticate, requireHousehold(), async (req, res, next) => {
  try { res.json({ items: await db.listRecurring(req.householdId) }); }
  catch (e) { next(e); }
});

// Create
app.post(
  '/api/recurring',
  authenticate,
  requireHousehold('admin'),
  validate(schemas.recurring),
  async (req, res, next) => {
    try {
      const now = new Date();

      // Start from the user's nextRunDate, or now if none given
      let next = new Date(req.body.nextRunDate || now);

      // ---- Guardrail 1: endDate must be after start ----
      const endDate = req.body.endDate ? new Date(req.body.endDate) : null;
      if (endDate && endDate <= next) {
        return res.status(422).json({
          error: 'endDate must be after nextRunDate',
        });
      }

      // ---- Guardrail 2: if start is in the past, advance it forward ----
      // Cap the catch-up to 100 iterations so a bad date can't lock the request.
      // We don't auto-generate catch-up transactions at creation time — that
      // only happens when the cron runs. This just avoids storing an item
      // whose nextRunDate is months in the past, which would make the cron
      // generate dozens/hundreds of transactions on its first tick.
      let iterations = 0;
      while (next < now && iterations < 100) {
        next = advance(next, req.body.frequency);
        iterations += 1;
      }

      // If we hit the cap, it means the caller passed a start date far in the past.
      // Reject so they can fix it rather than silently generating a flood later.
      if (next < now) {
        return res.status(422).json({
          error: 'nextRunDate is too far in the past. Please choose a recent start date.',
        });
      }

      // ---- Guardrail 3: don't allow scheduling beyond endDate ----
      if (endDate && next > endDate) {
        return res.status(422).json({
          error: 'After advancing, the next run would be after endDate',
        });
      }

      const item = await db.createRecurring({
        household: req.householdId,
        account: req.body.account,
        category: req.body.category,
        type: req.body.type,
        amountMinor: req.body.amountMinor,
        note: req.body.note || '',
        frequency: req.body.frequency,
        nextRunDate: next,
        lastRunDate: null,
        endDate,
        active: true,
      });

      res.status(201).json({ item });
    } catch (e) {
      // Mongoose validation error → friendlier message
      if (e.name === 'ValidationError') {
        return res.status(422).json({
          error: 'Validation failed',
          details: Object.keys(e.errors).map((k) => `${k}: ${e.errors[k].message}`),
        });
      }
      next(e);
    }
  }
);

// Run due now (manual, per-household)
app.post('/api/recurring/run', authenticate, requireHousehold('admin'), async (req, res, next) => {
  try {
    const items = await db.listRecurring(req.householdId);
    const now = new Date();
    let created = 0;

    for (const item of items) {
      if (!item.active) continue;
      let next = new Date(item.nextRunDate);
      let last = item.lastRunDate ? new Date(item.lastRunDate) : null;
      let count = 0;

      while (next <= now && (!item.endDate || next <= item.endDate)) {
        await db.createTransaction({
          household: req.householdId,
          account: item.account,
          category: item.category,
          type: item.type,
          amountMinor: item.amountMinor,
          date: next,
          note: item.note,
          createdBy: req.user._id,
          recurringItem: item._id,
        });
        last = next;
        next = advance(next, item.frequency);
        created += 1;
        count += 1;
      }

      if (count > 0) {
        item.nextRunDate = next;
        item.lastRunDate = last;
        await item.save();
      }
    }
    res.json({ created });
  } catch (e) { next(e); }
});

// Run due now (all households — for cron)
async function runAllRecurring() {
  const households = await db.models.Household.find({});
  const now = new Date();
  let totalCreated = 0;
  const details = [];

  for (const hh of households) {
    const items = await db.listRecurring(hh._id);

    for (const item of items) {
      if (!item.active) continue;

      let next = new Date(item.nextRunDate);
      let last = item.lastRunDate ? new Date(item.lastRunDate) : null;
      let count = 0;

      while (next <= now && (!item.endDate || next <= item.endDate)) {
        await db.createTransaction({
          household: hh._id,
          account: item.account,
          category: item.category,
          type: item.type,
          amountMinor: item.amountMinor,
          date: next,
          note: item.note,
          createdBy: hh.owner,
          recurringItem: item._id,
        });
        last = next;
        next = advance(next, item.frequency);
        count++;
        totalCreated++;
      }

      if (count > 0) {
        item.nextRunDate = next;
        item.lastRunDate = last;
        await item.save();
        details.push({
          itemId: item._id,
          note: item.note,
          frequency: item.frequency,
          count,
          nextRunDate: next,
        });
      }
    }
  }

  return { households: households.length, created: totalCreated, details };
}

// Internal endpoint (cron / Task Scheduler)
app.post('/api/internal/run-recurring', async (req, res, next) => {
  try {
    if (req.headers['x-internal-key'] !== process.env.INTERNAL_KEY) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const result = await runAllRecurring();
    res.json({ ...result, ranAt: new Date() });
  } catch (e) { next(e); }
});

// Update (pause/resume/edit)
app.patch('/api/recurring/:id', authenticate, requireHousehold('admin'), async (req, res, next) => {
  try {
    const item = await db.models.RecurringItem.findOne({
      _id: req.params.id,
      household: req.householdId,
    });
    if (!item) return res.status(404).json({ error: 'Recurring item not found' });

    if (req.body.active !== undefined) item.active = !!req.body.active;
    if (req.body.amountMinor !== undefined) item.amountMinor = req.body.amountMinor;
    if (req.body.note !== undefined) item.note = req.body.note;
    if (req.body.frequency !== undefined) item.frequency = req.body.frequency;
    if (req.body.nextRunDate !== undefined) item.nextRunDate = new Date(req.body.nextRunDate);
    if (req.body.endDate !== undefined) item.endDate = req.body.endDate ? new Date(req.body.endDate) : null;

    await item.save();
    res.json({ item });
  } catch (e) { next(e); }
});

// Delete
app.delete('/api/recurring/:id', authenticate, requireHousehold('admin'), async (req, res, next) => {
  try {
    const result = await db.models.RecurringItem.deleteOne({
      _id: req.params.id,
      household: req.householdId,
    });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Recurring item not found' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
/* ============================================================
 *  GOALS
 * ============================================================ */
app.get('/api/goals', authenticate, requireHousehold(), async (req, res, next) => {
  try { res.json({ goals: await db.listGoals(req.householdId) }); }
  catch (e) { next(e); }
});

app.post(
  '/api/goals',
  authenticate,
  requireHousehold('admin'),
  validate(schemas.goal),
  async (req, res, next) => {
    try {
      const goal = await db.createGoal({ ...req.body, household: req.householdId });
      res.status(201).json({ goal });
    } catch (e) { next(e); }
  }
);

app.post(
  '/api/goals/:id/contribute',
  authenticate,
  requireHousehold(),
  validate(schemas.contribute),
  async (req, res, next) => {
    try {
      const goal = await db.findGoal(req.householdId, req.params.id);
      if (!goal) return res.status(404).json({ error: 'Goal not found' });
      goal.savedMinor = Math.min(goal.targetMinor, goal.savedMinor + req.body.amountMinor);
      if (goal.savedMinor >= goal.targetMinor) goal.status = 'achieved';
      await goal.save();
      res.json({ goal });
    } catch (e) { next(e); }
  }
);

/* ============================================================
 *  HEALTH + ERROR
 * ============================================================ */
app.get('/health', (_, res) => res.json({ ok: true }));

app.use((err, req, res, next) => {
  console.error('[error]', err);
  if (err.code === 11000) return res.status(409).json({ error: 'Duplicate', fields: err.keyValue });
  if (err.name === 'CastError') return res.status(400).json({ error: `Invalid ${err.path}` });
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

/* ============================================================
 *  BOOT
 * ============================================================ */
const PORT = process.env.PORT || 4000;

console.log('[boot] calling db.connectDB…');

db.connectDB()
  .then(() => {
    console.log('[boot] db connected, starting http listener');
    app.listen(PORT, '0.0.0.0', () => console.log(`[server] listening on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('[db] connection failed:', err.message);
    console.error(err);
    process.exit(1);
  });



module.exports = app;
