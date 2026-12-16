import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend,
} from 'recharts';
import { api } from './api';
import { useAuth, useLocale } from './context';

import { Money, ProgressBar, Modal, TransactionForm, BudgetForm, RecurringForm } from './components';

// ─────────────────────────────────────────────
// Login
// ─────────────────────────────────────────────
export function Login() {
  const { login } = useAuth();
  const { t } = useLocale();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await login(email, password);
      if (res?.mustChangePassword) {
        navigate('/change-password', { replace: true });
      } else {
        navigate('/', { replace: true });

        // Refresh the page after 1s so api.js re-initializes with
        // x-household-id from localStorage before any fetch fires.
        setTimeout(() => {
          window.location.reload();
        }, 1000);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <form onSubmit={submit} className="auth-card">
        <h1>{t('app.name')}</h1>
        <h2>{t('auth.login')}</h2>

        <label>
          {t('auth.email')}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>

        <label>
          {t('auth.password')}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>

        {error && <div className="error">{error}</div>}

        <button className="btn primary" disabled={loading}>
          {loading ? '…' : t('auth.login')}
        </button>

        <Link to="/register">{t('auth.noAccount')}</Link>
      </form>
    </div>
  );
}
// ─────────────────────────────────────────────
// Register
// ─────────────────────────────────────────────
export function Register() {
  const { register } = useAuth();
  const { t, locale } = useLocale();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await register(form.name, form.email, form.password, locale);
      navigate('/onboarding');
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed');
    }
  };

  return (
    <div className="auth-page">
      <form onSubmit={submit} className="auth-card">
        <h1>{t('app.name')}</h1>
        <h2>{t('auth.register')}</h2>
        <label>
          {t('auth.name')}
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
        </label>
        <label>
          {t('auth.email')}
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
        </label>
        <label>
          {t('auth.password')}
          <input
            type="password"
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary">{t('auth.register')}</button>
        <Link to="/login">{t('auth.haveAccount')}</Link>
      </form>
    </div>
  );
}

// ─────────────────────────────────────────────
// Onboarding
// ─────────────────────────────────────────────
export function Onboarding() {
  const { createHousehold, households } = useAuth();
  const { t } = useLocale();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState('RWF');
  const [error, setError] = useState('');

  useEffect(() => {
    if (households.length > 0) navigate('/', { replace: true });
  }, [households, navigate]);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await createHousehold(name, currency);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed');
    }
  };

  return (
    <div className="auth-page">
      <form onSubmit={submit} className="auth-card">
        <h1>{t('onboarding.title')}</h1>
        <label>
          {t('onboarding.householdName')}
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label>
          Currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="RWF">RWF</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
          </select>
        </label>
        {error && <div className="error">{error}</div>}
        <button className="btn primary">{t('common.save')}</button>
      </form>
    </div>
  );
}

// ─────────────────────────────────────────────
// Dashboard
// ─────────────────────────────────────────────
export function Dashboard() {
  const { t } = useLocale();
  const [data, setData]     = useState(null);
  const [error, setError]   = useState('');

  // Initial + reactive fetch
  useEffect(() => {
    let cancelled = false;
    api.get('/api/dashboard')
      .then((r) => { if (!cancelled) setData(r.data); })
      .catch((e) => { if (!cancelled) setError(e.response?.data?.error || 'Failed'); });
    return () => { cancelled = true; };
  }, []);

  // Refresh every 60s
useEffect(() => {
  const id = setInterval(() => {
    if (document.visibilityState === 'visible') {
      api.get('/api/dashboard')
        .then((r) => setData(r.data))
        .catch(() => {});
    }
  }, 60 * 1000);
  return () => clearInterval(id);
}, []);

  if (error) return <div className="page error">{error}</div>;
  if (!data) return <div className="page">{t('common.loading')}</div>;

  // Defensive defaults
  const totals            = data.allTimeTotals      || { incomeMinor: 0, expenseMinor: 0, netMinor: 0 };
  const totalBalanceMinor = data.totalBalanceMinor  ?? 0;
  const accounts          = data.accounts           || [];
  const budgets           = data.budgets            || [];
  const alertBudgets      = data.alertBudgets       || [];
  const overspentBudgets  = data.overspentBudgets   || [];
  const monthlyTrend      = data.monthlyTrend       || [];

  const dailyRows = (data.daily || []).map((d) => ({
    label:   d.date.slice(5),    // "11-27"
    date:    d.date,             // full "2026-11-27" for tooltip
    income:  d.incomeMinor,
    expense: d.expenseMinor,
  }));

  return (
    <div className="page">
      <div className="summary-grid">
        <div className="card">
          <div className="card-label">{t('dashboard.income')}</div>
          <div className="card-value income"><Money minor={totals.incomeMinor} /></div>
        </div>
        <div className="card">
          <div className="card-label">{t('dashboard.expenses')}</div>
          <div className="card-value expense"><Money minor={totals.expenseMinor} /></div>
        </div>
        <div className="card">
          <div className="card-label">{t('dashboard.net')}</div>
          <div className={`card-value ${totals.netMinor >= 0 ? 'income' : 'expense'}`}>
            <Money minor={totals.netMinor} />
          </div>
        </div>
        <div className="card">
          <div className="card-label">{t('dashboard.balance')}</div>
          <div className="card-value"><Money minor={totalBalanceMinor} /></div>
        </div>
      </div>

      {overspentBudgets.length > 0 && (
        <div className="alert-banner danger">
          <strong>{t('dashboard.overspent')}:</strong>{' '}
          {overspentBudgets.map((b) => b.category?.name).filter(Boolean).join(', ')}
        </div>
      )}
      {alertBudgets.length > 0 && (
        <div className="alert-banner warning">
          <strong>{t('dashboard.alerts')}:</strong>{' '}
          {alertBudgets.map((b) => b.category?.name).filter(Boolean).join(', ')}
        </div>
      )}

      <div className="card">
        <h3>{t('dashboard.trend')}</h3>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={dailyRows}>
            <XAxis dataKey="label" />
            <YAxis />
            <Tooltip labelFormatter={(_, payload) => payload?.[0]?.payload?.date || ''} />
            <Legend />
            <Line type="monotone" dataKey="income"  stroke="#10b981" name="Income" />
            <Line type="monotone" dataKey="expense" stroke="#ef4444" name="Expense" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="two-col">
        <div className="card">
          <h3>{t('dashboard.accounts')}</h3>
          <ul className="list">
            {accounts.map((a) => (
              <li key={a.accountId || a._id || a.id}>
                <span>{a.name}</span>
                <Money minor={a.balanceMinor} />
              </li>
            ))}
            {accounts.length === 0 && <li className="empty">No accounts</li>}
          </ul>
        </div>

        <div className="card">
          <h3>{t('nav.budgets')}</h3>
          {budgets.map((b) => (
            <div key={b.budgetId || b._id || b.category?._id} className="budget-row">
              <div className="budget-row-header">
                <span>{b.category?.icon} {b.category?.name}</span>
                <span>
                  <Money minor={b.spentMinor} /> / <Money minor={b.limitMinor} />
                </span>
              </div>
              <ProgressBar percent={b.percentUsed} overspent={b.overspent} alert={b.alert} />
            </div>
          ))}
          {budgets.length === 0 && <div className="empty">No budgets for this month</div>}
        </div>
      </div>
    </div>
  );
}

function AccountsManager() {
  const { t } = useLocale();
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState({ name: '', opening: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () =>
    api.get('/api/accounts')
      .then((r) => setAccounts(r.data.accounts || []))
      .catch((e) => setError(e.response?.data?.error || 'Failed'))
      .finally(() => setLoading(false));

  useEffect(() => { load(); }, []);

  async function create(e) {
    e.preventDefault();
    setError('');
    try {
      await api.post('/api/accounts', {
        name: form.name,
        openingBalanceMinor: Math.round(Number(form.opening || 0)),
      });
      setForm({ name: '', opening: '' });
      load();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to create account');
    }
  }

  async function remove(id) {
    if (!confirm('Delete this account?')) return;
    try {
      await api.delete(`/api/accounts/${id}`);
      load();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to delete');
    }
  }

  if (loading) return <div className="card"><p>{t('common.loading')}</p></div>;

  return (
    <div className="card">
      <h3>Accounts</h3>
      <ul className="list">
        {accounts.map((a) => (
          <li key={a._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{a.name} — <Money minor={a.openingBalanceMinor} /> (opening)</span>
            <button className="btn ghost small" onClick={() => remove(a._id)}>✕</button>
          </li>
        ))}
        {accounts.length === 0 && <li className="empty">No accounts</li>}
      </ul>

      <form onSubmit={create} className="inline-form" style={{ marginTop: 12 }}>
        <input
          placeholder="Account name (e.g. Bank, MoMo)"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          required
        />
        <input
          type="number"
          min="0"
          placeholder="Opening balance (minor units)"
          value={form.opening}
          onChange={(e) => setForm({ ...form, opening: e.target.value })}
        />
        <button className="btn primary">+ Add account</button>
      </form>

      {error && <div style={{ color: 'red', marginTop: 8 }}>{error}</div>}
    </div>
  );
    useEffect(() => {
    const id = setInterval(() => {
      api.get(`/api/dashboard?days=${rangeDays}`)
        .then((r) => setData(r.data))
        .catch(() => {}); // silent — keep the last good data
    }, 10 * 1000);       // 10 s — matches your every10s frequency
    return () => clearInterval(id);
  }, [rangeDays]);

}
// ─────────────────────────────────────────────
// Transactions
// ─────────────────────────────────────────────
export function Transactions() {
  const { t } = useLocale();
  const [items, setItems] = useState([]);
  const [showForm, setShowForm] = useState(false);

  const load = () =>
    api.get('/api/transactions')
      .then((r) => setItems(r.data.transactions || []))
      .catch(() => setItems([]));

  useEffect(() => { load(); }, []);

  const remove = async (id) => {
    if (!confirm('Delete this transaction?')) return;
    await api.delete(`/api/transactions/${id}`);
    load();
  };

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('nav.transactions')}</h1>
        <button className="btn primary" onClick={() => setShowForm(true)}>
          + {t('txn.add')}
        </button>
      </div>

      {items.length === 0 && <div className="empty">{t('txn.empty')}</div>}

      <div className="list-card">
        {items.map((tx) => (
          <div key={tx._id} className={`txn-row ${tx.type}`}>
            <div>
              <div className="txn-category">
                {tx.category?.icon} {tx.category?.name}
              </div>
              <div className="txn-meta">
                {new Date(tx.date).toLocaleDateString()} · {tx.account?.name}
                {tx.note ? ` · ${tx.note}` : ''}
              </div>
            </div>
            <div className={`txn-amount ${tx.type}`}>
              {tx.type === 'expense' ? '-' : '+'}
              <Money minor={tx.amountMinor} />
              <button className="btn ghost small" onClick={() => remove(tx._id)}>✕</button>
            </div>
          </div>
        ))}
      </div>

      {showForm && (
        <Modal title={t('txn.add')} onClose={() => setShowForm(false)}>
          <TransactionForm
            onCancel={() => setShowForm(false)}
            onSaved={() => { setShowForm(false); load(); }}
          />
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Budgets
// ─────────────────────────────────────────────
export function Budgets() {
  const { t } = useLocale();
  const [data, setData] = useState({ budgets: [] });
  const [showForm, setShowForm] = useState(false);

  const load = () =>
    api.get('/api/budgets')
      .then((r) => setData(r.data || { budgets: [] }))
      .catch(() => setData({ budgets: [] }));

  useEffect(() => { load(); }, []);

  const remove = async (id) => {
    if (!confirm('Delete budget?')) return;
    await api.delete(`/api/budgets/${id}`);
    load();
  };

  const budgets = data.budgets || [];

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('nav.budgets')}</h1>
        <button className="btn primary" onClick={() => setShowForm(true)}>
          + {t('budget.add')}
        </button>
      </div>

      {budgets.length === 0 && <div className="empty">No budgets yet</div>}

      {budgets.map((b) => {
        const key = b.budgetId || b._id || b.category?._id;
        return (
          <div key={key} className="card budget-card">
            <div className="budget-row-header">
              <strong>{b.category?.icon} {b.category?.name}</strong>
              <button className="btn ghost small" onClick={() => remove(key)}>✕</button>
            </div>
            <ProgressBar percent={b.percentUsed} overspent={b.overspent} alert={b.alert} />
            <div className="budget-meta">
              <span>{t('budget.spent')}: <Money minor={b.spentMinor} /></span>
              <span>{t('budget.limit')}: <Money minor={b.limitMinor} /></span>
              <span>{t('budget.remaining')}: <Money minor={b.remainingMinor} /></span>
            </div>
            {b.overspent && <div className="error">{t('budget.overspent')}</div>}
            {b.alert && !b.overspent && <div className="warning-text">{t('budget.alert')}</div>}
          </div>
        );
      })}

      {showForm && (
        <Modal title={t('budget.add')} onClose={() => setShowForm(false)}>
          <BudgetForm
            onCancel={() => setShowForm(false)}
            onSaved={() => { setShowForm(false); load(); }}
          />
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Recurring
// ─────────────────────────────────────────────
export function Recurring() {
  const { t } = useLocale();
  const [items, setItems]       = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [error, setError]       = useState('');

  const load = () =>
    api.get('/api/recurring')
      .then((r) => setItems(r.data.items || []))
      .catch(() => setItems([]));

  useEffect(() => { load(); }, []);

  return (
    <div className="page">
      <div className="page-header">
        <h1>{t('nav.recurring')}</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn primary" onClick={() => setShowForm(true)}>
            + Add recurring
          </button>
        </div>
      </div>

      {error && <div style={{ color: 'red' }}>{error}</div>}

      {items.length === 0 && <div className="empty">No recurring items yet</div>}

      {items.map((it) => (
        <div key={it._id} className="card">
          <div className="budget-row-header">
            <strong>
              {it.type === 'income' ? '+' : '−'} {it.note || it.category?.name || 'Recurring'}
            </strong>
            <Money minor={it.amountMinor} />
          </div>
          <div className="txn-meta">
            {it.frequency} ·
            Next: {new Date(it.nextRunDate).toLocaleDateString()} ·
            {it.endDate
              ? ` Ends: ${new Date(it.endDate).toLocaleDateString()}`
              : ' Endless'}
          </div>
        </div>
      ))}

      {showForm && (
        <Modal title="Add recurring item" onClose={() => setShowForm(false)}>
          <RecurringForm
            onCancel={() => setShowForm(false)}
            onSaved={() => { setShowForm(false); load(); }}
          />
        </Modal>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// Goals
// ─────────────────────────────────────────────
export function Goals() {
  const { t } = useLocale();
  const [goals, setGoals] = useState([]);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');

  const load = () =>
    api.get('/api/goals')
      .then((r) => setGoals(r.data.goals || []))
      .catch(() => setGoals([]));

  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    await api.post('/api/goals', { name, targetMinor: Math.round(Number(target)) });
    setName('');
    setTarget('');
    load();
  };

  const contribute = async (id, amount) => {
    await api.post(`/api/goals/${id}/contribute`, { amountMinor: Math.round(Number(amount)) });
    load();
  };

  return (
    <div className="page">
      <h1>{t('nav.goals')}</h1>
      <form className="inline-form" onSubmit={create}>
        <input placeholder="Goal name" value={name} onChange={(e) => setName(e.target.value)} required />
        <input type="number" placeholder={t('goal.target')} value={target} onChange={(e) => setTarget(e.target.value)} required />
        <button className="btn primary">{t('goal.add')}</button>
      </form>

      {goals.length === 0 && <div className="empty">No goals yet</div>}

      {goals.map((g) => {
        const percent = g.targetMinor ? g.savedMinor / g.targetMinor : 0;
        return (
          <div key={g._id} className="card">
            <div className="budget-row-header">
              <strong>{g.name}</strong>
              <span><Money minor={g.savedMinor} /> / <Money minor={g.targetMinor} /></span>
            </div>
            <ProgressBar percent={percent} />
            <ContributeInline onContribute={(amt) => contribute(g._id, amt)} />
          </div>
        );
      })}
    </div>
  );
}

function ContributeInline({ onContribute }) {
  const [amt, setAmt] = useState('');
  return (
    <div className="inline-form">
      <input type="number" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} />
      <button className="btn" onClick={() => { if (amt) { onContribute(amt); setAmt(''); } }}>
        Contribute
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────
// Settings
// ─────────────────────────────────────────────
// ─────────────────────────────────────────────
// Settings
// ─────────────────────────────────────────────
export function Settings() {
  const { activeHousehold } = useAuth();
  const { t } = useLocale();

  const [data, setData]   = useState(null);
  const [error, setError] = useState('');

  // Add-member form state
  const [memberForm, setMemberForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'member',
  });
  const [memberError, setMemberError]     = useState('');
  const [addingMember, setAddingMember]   = useState(false);
  const [newMemberInfo, setNewMemberInfo] = useState(null);

  const load = () =>
    api.get(`/api/households/${activeHousehold._id}`)
      .then((r) => setData(r.data))
      .catch((e) => setError(e.response?.data?.error || 'Failed to load household'));

  useEffect(() => { if (activeHousehold) load(); }, [activeHousehold]);

  const addMember = async (e) => {
    e.preventDefault();
    setMemberError('');
    setNewMemberInfo(null);
    setAddingMember(true);
    try {
      const res = await api.post('/api/households/members', memberForm);
      setNewMemberInfo({
        email: memberForm.email,
        password: memberForm.password,
        created: res.data.created,
      });
      setMemberForm({ name: '', email: '', password: '', role: 'member' });
      load();
    } catch (e) {
      setMemberError(e.response?.data?.error || 'Failed to add member');
    } finally {
      setAddingMember(false);
    }
  };

  if (error) return <div className="page error">{error}</div>;
  if (!data)  return <div className="page">{t('common.loading')}</div>;

  const members   = data.members   || [];
  const myRole    = data.myRole    || 'member';
  const household = data.household || activeHousehold || {};

  return (
    <div className="page">
      <h1>{t('nav.settings')}</h1>

      <div className="card">
        <h3>{t('settings.household')}</h3>
        <p>{household.name} · {household.currency}</p>
        <p>Your role: {myRole}</p>
      </div>

      <div className="card">
        <h3>{t('settings.members')}</h3>
        <ul className="list">
          {members.map((m) => (
            <li key={m.id || m._id || m.email}>
              <span>{m.name} ({m.email}) — {m.role}</span>
            </li>
          ))}
          {members.length === 0 && <li className="empty">No members</li>}
        </ul>
      </div>

      {myRole === 'admin' && (
        <div className="card">
          <h3>{t('settings.invite')}</h3>

          <form onSubmit={addMember} className="form">
            <label>
              Full name
              <input
                type="text"
                value={memberForm.name}
                onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })}
                required
              />
            </label>

            <label>
              Email
              <input
                type="email"
                value={memberForm.email}
                onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                required
              />
            </label>

            <label>
              Password
              <input
                type="text"
                minLength={8}
                value={memberForm.password}
                onChange={(e) => setMemberForm({ ...memberForm, password: e.target.value })}
                required
              />
              <small>
                Min 8 chars. Share with them after saving — they'll log in with this.
              </small>
            </label>

            <label>
              Role
              <select
                value={memberForm.role}
                onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
              >
                <option value="member">member</option>
                <option value="admin">admin</option>
              </select>
            </label>

            {memberError && (
              <div style={{ color: 'red', padding: '8px 0' }}>{memberError}</div>
            )}

            <div className="form-actions">
              <button className="btn primary" type="submit" disabled={addingMember}>
                {addingMember ? 'Adding…' : 'Add member'}
              </button>
            </div>
          </form>

          {newMemberInfo && (
            <div className="invite-box" style={{ marginTop: 12 }}>
              {newMemberInfo.created ? (
                <>
                  <strong>Account created.</strong>
                  <p>Give these credentials to the new member:</p>
                  <p>Email: <code>{newMemberInfo.email}</code></p>
                  <p>Password: <code>{newMemberInfo.password}</code></p>
                  <p style={{ color: 'orange', marginTop: 8 }}>
                    Ask them to change the password after first login.
                  </p>
                </>
              ) : (
                <>
                  <strong>Existing user added.</strong>
                  <p>
                    {newMemberInfo.email} already had an account — they can log in
                    with their existing password.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export function ChangePassword() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirm) {
      setError('Passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setSaving(true);
    try {
      await api.patch('/api/auth/password', { newPassword });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to change password');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="auth-page">
      <form onSubmit={submit} className="auth-card">
        <h1>{t('app.name')}</h1>
        <h2>Change your password</h2>
        <p style={{ color: '#666', marginBottom: 12 }}>
          For security, please choose a new password before continuing.
        </p>

        <label>
          New password
          <input
            type="password"
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
          />
        </label>

        <label>
          Confirm new password
          <input
            type="password"
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </label>

        {error && <div className="error">{error}</div>}

        <button className="btn primary" disabled={saving}>
          {saving ? 'Saving…' : 'Set new password'}
        </button>
      </form>
    </div>
  );
}
