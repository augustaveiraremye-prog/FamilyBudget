const mongoose = require('mongoose');

/* ============================================================
 *  CONNECTION
 * ============================================================ */
async function connectDB() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log('[db] connected ->', mongoose.connection.name);
}

/* ============================================================
 *  SCHEMAS & MODELS
 * ============================================================ */

const membershipSchema = new mongoose.Schema(
  {
    household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
  },
  { _id: false }
);

const User = mongoose.model(
  'User',
  new mongoose.Schema(
    {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, unique: true, lowercase: true },
      passwordHash: { type: String, required: true },
      preferredLocale: { type: String, enum: ['en', 'rw'], default: 'en' },
      memberships: { type: [membershipSchema], default: [] },

      // Optional — used by the admin-created-account flow
      mustChangePassword: { type: Boolean, default: false },
      lastLoginAt:        { type: Date,    default: null },
    },
    { timestamps: true }
  )
);

const Household = mongoose.model(
  'Household',
  new mongoose.Schema(
    {
      name: { type: String, required: true },
      currency: { type: String, required: true, default: 'RWF' },
      owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      invites: [
        {
          token: String,
          email: String,
          role: { type: String, enum: ['admin', 'member'], default: 'member' },
          expiresAt: Date,
          acceptedAt: { type: Date, default: null },
        },
      ],
    },
    { timestamps: true }
  )
);

const Category = mongoose.model(
  'Category',
  new mongoose.Schema(
    {
      household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
      name: { type: String, required: true },
      nameRw: { type: String, required: true },
      type: { type: String, enum: ['expense', 'income'], required: true },
    },
    { timestamps: true }
  )
);

const Account = mongoose.model(
  'Account',
  new mongoose.Schema(
    {
      household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
      name: { type: String, required: true },
      openingBalanceMinor: { type: Number, default: 0, min: 0 },
    },
    { timestamps: true }
  )
);

const Transaction = mongoose.model(
  'Transaction',
  new mongoose.Schema(
    {
      household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true, index: true },
      account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
      category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
      type: { type: String, enum: ['income', 'expense'], required: true },
      amountMinor: { type: Number, required: true, min: 1 },
      date: { type: Date, required: true, index: true },
      note: { type: String, default: '' },
      splits: [
        {
          category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
          amountMinor: { type: Number, required: true, min: 1 },
        },
      ],
      createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      recurringItem: { type: mongoose.Schema.Types.ObjectId, ref: 'RecurringItem', default: null },
    },
    { timestamps: true }
  )
);

const Budget = mongoose.model(
  'Budget',
  new mongoose.Schema(
    {
      household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
      category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
      period: { year: Number, month: Number },
      limitMinor: { type: Number, required: true, min: 0 },
      alertThreshold: { type: Number, default: 0.8 },
    },
    { timestamps: true }
  )
);

const RecurringItem = mongoose.model(
  'RecurringItem',
  new mongoose.Schema(
    {
      household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
      account: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
      category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true },
      type: { type: String, enum: ['income', 'expense'], required: true },
      amountMinor: { type: Number, required: true, min: 1 },
      note: { type: String, default: '' },
      frequency: {
  type: String,
  enum: ['minutely', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'],
  required: true,
},
      nextRunDate: { type: Date, required: true },
      lastRunDate: { type: Date, default: null },
      endDate: { type: Date, default: null },
      active: { type: Boolean, default: true },
    },
    { timestamps: true }
  )
);

const Goal = mongoose.model(
  'Goal',
  new mongoose.Schema(
    {
      household: { type: mongoose.Schema.Types.ObjectId, ref: 'Household', required: true },
      name: { type: String, required: true },
      targetMinor: { type: Number, required: true, min: 1 },
      savedMinor: { type: Number, default: 0, min: 0 },
      status: { type: String, enum: ['active', 'achieved'], default: 'active' },
    },
    { timestamps: true }
  )
);

/* ============================================================
 *  DB HELPERS
 * ============================================================ */

async function findUserByEmail(email) {
  return User.findOne({ email });
}

async function findUserById(id) {
  return User.findById(id);
}

async function createUser(data) {
  return User.create(data);
}

async function addMembership(userId, householdId, role) {
  return User.updateOne(
    { _id: userId },
    { $push: { memberships: { household: householdId, role } } }
  );
}

async function createHousehold(data) {
  return Household.create(data);
}

async function findHouseholdsByIds(ids) {
  return Household.find({ _id: { $in: ids } });
}

async function findHouseholdById(id) {
  return Household.findById(id);
}

async function findHouseholdByInviteToken(token) {
  return Household.findOne({ 'invites.token': token });
}

async function seedDefaultCategories(householdId) {
  const defaults = [
    { name: 'Food', nameRw: 'Ibiribwa', type: 'expense' },
    { name: 'Transport', nameRw: 'Ingendo', type: 'expense' },
    { name: 'Rent', nameRw: 'Ubukode', type: 'expense' },
    { name: 'Utilities', nameRw: 'Ibikoresho', type: 'expense' },
    { name: 'Health', nameRw: 'Ubuzima', type: 'expense' },
    { name: 'Education', nameRw: 'Uburezi', type: 'expense' },
    { name: 'Clothing', nameRw: 'Imyambaro', type: 'expense' },
    { name: 'Entertainment', nameRw: 'Imyidagaduro', type: 'expense' },
    { name: 'Savings', nameRw: 'Ubwizigame', type: 'expense' },
    { name: 'Other', nameRw: 'Ibindi', type: 'expense' },
    { name: 'Salary', nameRw: 'Umushahara', type: 'income' },
    { name: 'Business', nameRw: 'Ubucuruzi', type: 'income' },
    { name: 'Freelance', nameRw: 'Akazi kigenga', type: 'income' },
    { name: 'Gift', nameRw: 'Impano', type: 'income' },
    { name: 'Other Income', nameRw: 'Izindi nyungu', type: 'income' },
  ];
  return Category.insertMany(defaults.map((c) => ({ ...c, household: householdId })));
}

async function createAccount(data) {
  return Account.create(data);
}

async function listAccounts(householdId) {
  return Account.find({ household: householdId });
}

async function listCategories(householdId) {
  return Category.find({ household: householdId });
}

async function findCategory(householdId, categoryId) {
  return Category.findOne({ _id: categoryId, household: householdId });
}

async function createTransaction(data) {
  return Transaction.create(data);
}

async function spendByCategory(householdId, year, month) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const rows = await Transaction.aggregate([
    { $match: { household: householdId, type: 'expense', date: { $gte: start, $lt: end } } },
    {
      $project: {
        entries: {
          $cond: [
            { $gt: [{ $size: { $ifNull: ['$splits', []] } }, 0] },
            '$splits',
            [{ category: '$category', amountMinor: '$amountMinor' }],
          ],
        },
      },
    },
    { $unwind: '$entries' },
    { $group: { _id: '$entries.category', spentMinor: { $sum: '$entries.amountMinor' } } },
  ]);

  const map = new Map();
  for (const r of rows) map.set(String(r._id), r.spentMinor);
  return map;
}

async function monthlyTotals(householdId, year, month) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  const rows = await Transaction.aggregate([
    { $match: { household: householdId, date: { $gte: start, $lt: end } } },
    { $group: { _id: '$type', total: { $sum: '$amountMinor' } } },
  ]);
  const out = { incomeMinor: 0, expenseMinor: 0 };
  for (const r of rows) {
    if (r._id === 'income') out.incomeMinor = r.total;
    if (r._id === 'expense') out.expenseMinor = r.total;
  }
  out.netMinor = out.incomeMinor - out.expenseMinor;
  return out;
}

async function allTimeTotals(householdId) {
  const rows = await Transaction.aggregate([
    { $match: { household: householdId } },
    { $group: { _id: '$type', total: { $sum: '$amountMinor' } } },
  ]);
  const out = { incomeMinor: 0, expenseMinor: 0 };
  for (const r of rows) {
    if (r._id === 'income')  out.incomeMinor  = r.total;
    if (r._id === 'expense') out.expenseMinor = r.total;
  }
  out.netMinor = out.incomeMinor - out.expenseMinor;
  return out;
}

async function accountBalances(householdId) {
  const accounts = await Account.find({ household: householdId });
  const sums = await Transaction.aggregate([
    { $match: { household: householdId } },
    { $group: { _id: { account: '$account', type: '$type' }, total: { $sum: '$amountMinor' } } },
  ]);
  const byAccount = new Map();
  for (const s of sums) {
    const key = String(s._id.account);
    const cur = byAccount.get(key) || { income: 0, expense: 0 };
    cur[s._id.type] = s.total;
    byAccount.set(key, cur);
  }
  const balances = accounts.map((a) => {
    const s = byAccount.get(String(a._id)) || { income: 0, expense: 0 };
    return {
      accountId: a._id,
      name: a.name,
      balanceMinor: a.openingBalanceMinor + s.income - s.expense,
    };
  });
  const totalBalanceMinor = balances.reduce((acc, b) => acc + b.balanceMinor, 0);
  return { balances, totalBalanceMinor };
}

async function listBudgets(householdId, year, month) {
  return Budget.find({ household: householdId, 'period.year': year, 'period.month': month }).populate('category');
}

async function upsertBudget(householdId, data) {
  return Budget.findOneAndUpdate(
    { household: householdId, category: data.category, 'period.year': data.period.year, 'period.month': data.period.month },
    { $set: { limitMinor: data.limitMinor, alertThreshold: data.alertThreshold, period: data.period } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

async function listRecurring(householdId) {
  return RecurringItem.find({ household: householdId });
}

async function createRecurring(data) {
  return RecurringItem.create(data);
}

async function listGoals(householdId) {
  return Goal.find({ household: householdId });
}

async function createGoal(data) {
  return Goal.create(data);
}

async function findGoal(householdId, id) {
  return Goal.findOne({ _id: id, household: householdId });
}

async function listCategoriesByIds(householdId, ids) {
  return Category.find({ _id: { $in: ids }, household: householdId });
}

async function dailyTotals(householdId, days = 30) {
  const now = new Date();
  const endUtc = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1
  ));
  const startUtc = new Date(endUtc.getTime() - days * 24 * 60 * 60 * 1000);

  const rows = await Transaction.aggregate([
    { $match: { household: householdId, date: { $gte: startUtc, $lt: endUtc } } },
    {
      $group: {
        _id: {
          day: { $dateToString: { format: '%Y-%m-%d', date: '$date' } },
          type: '$type',
        },
        totalMinor: { $sum: '$amountMinor' },
      },
    },
  ]);

  const map = new Map();
  for (const r of rows) {
    const key = r._id.day;
    const cur = map.get(key) || { incomeMinor: 0, expenseMinor: 0 };
    if (r._id.type === 'income')  cur.incomeMinor  = r.totalMinor;
    if (r._id.type === 'expense') cur.expenseMinor = r.totalMinor;
    map.set(key, cur);
  }

  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(endUtc.getTime() - (i + 1) * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const v = map.get(key) || { incomeMinor: 0, expenseMinor: 0 };
    out.push({
      date: key,
      incomeMinor: v.incomeMinor,
      expenseMinor: v.expenseMinor,
    });
  }
  return out;
}

/* ============================================================
 *  EXPORTS
 * ============================================================ */
module.exports = {
  connectDB,
  models: { User, Household, Category, Account, Transaction, Budget, RecurringItem, Goal },
  findUserByEmail,
  findUserById,
  createUser,
  addMembership,
  createHousehold,
  findHouseholdsByIds,
  findHouseholdById,
  findHouseholdByInviteToken,
  seedDefaultCategories,
  createAccount,
  listAccounts,
  listCategories,
  findCategory,
  listCategoriesByIds,
  createTransaction,
  spendByCategory,
  monthlyTotals,
  dailyTotals,
  allTimeTotals,
  accountBalances,
  listBudgets,
  upsertBudget,
  listRecurring,
  createRecurring,
  listGoals,
  createGoal,
  findGoal,
};