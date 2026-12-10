import React, { useEffect, useState } from 'react';
import { NavLink, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth, useLocale } from './context';
import { api } from './api';

// ─────────────────────────────────────────────
// Layout
// ─────────────────────────────────────────────
export function Layout({ children }) {
  const { activeHousehold, households, switchHousehold, logout } = useAuth();
  const { t, locale, setLocale } = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // Close menu whenever the route changes
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Lock body scroll while the drawer is open
  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [menuOpen]);

  const links = [
    ['/', 'nav.dashboard'],
    ['/transactions', 'nav.transactions'],
    ['/budgets', 'nav.budgets'],
    ['/recurring', 'nav.recurring'],
    ['/goals', 'nav.goals'],
    ['/settings', 'nav.settings'],
  ];

  return (
    <div className="app-shell">
      {menuOpen && (
        <button
          type="button"
          className="sidebar-backdrop visible"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`sidebar${menuOpen ? ' open' : ''}`}>
        <button
          type="button"
          className="sidebar-close"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        >
          ✕
        </button>

        <div className="brand">{t('app.name')}</div>
        <nav>
          {links.map(([to, key]) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              {t(key)}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <select
            value={activeHousehold?._id || ''}
            onChange={(e) => switchHousehold(e.target.value)}
          >
            {households.map((h) => (
              <option key={h._id} value={h._id}>{h.name}</option>
            ))}
          </select>
          <select value={locale} onChange={(e) => setLocale(e.target.value)}>
            <option value="en">English</option>
            <option value="rw">Kinyarwanda</option>
          </select>
          <button className="btn ghost" onClick={() => { logout(); navigate('/login'); }}>
            {t('nav.logout')}
          </button>
        </div>
      </aside>

      <main className="main-content">
        <button
          type="button"
          className="menu-toggle"
          aria-label="Open menu"
          onClick={() => setMenuOpen(true)}
        >
          ☰
        </button>
        {children}
      </main>
    </div>
  );
}

// ─────────────────────────────────────────────
// ProtectedRoute
// ─────────────────────────────────────────────
export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="page">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

// ─────────────────────────────────────────────
// Money
// ─────────────────────────────────────────────
const MINOR_FACTOR = { RWF: 1, USD: 100, EUR: 100 };

export function Money({ minor, currency }) {
  const { activeHousehold, user } = useAuth();
  const cur = currency || activeHousehold?.currency || user?.currency || 'RWF';
  const factor = MINOR_FACTOR[cur] || 1;
  const value = (minor || 0) / factor;
  const formatted = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: cur,
    maximumFractionDigits: factor === 1 ? 0 : 2,
  }).format(value);
  return <span>{formatted}</span>;
}

// ─────────────────────────────────────────────
// ProgressBar
// ─────────────────────────────────────────────
export function ProgressBar({ percent, overspent, alert }) {
  const clamped = Math.min(Math.max(percent || 0, 0), 1);
  const color = overspent ? '#ef4444' : alert ? '#f59e0b' : '#10b981';
  return (
    <div className="progress-track">
      <div
        className="progress-fill"
        style={{ width: `${clamped * 100}%`, backgroundColor: color }}
      />
    </div>
  );
}

// ─────────────────────────────────────────────
// Modal
// ─────────────────────────────────────────────
export function Modal({ title, children, onClose }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
          <button className="btn ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// TransactionForm
// ─────────────────────────────────────────────
export function TransactionForm({ onCancel, onSaved }) {
  const { t } = useLocale();
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts]     = useState([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState('');
  const [saving, setSaving]         = useState(false);

  const [form, setForm] = useState({
    type: 'expense',
    account: '',
    category: '',
    amountMajor: '',          // user types major units (RWF whole francs, USD dollars)
    date: new Date().toISOString().slice(0, 10),
    note: '',
  });

  // ---- Load both lists in parallel on mount ----
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        const [catRes, accRes] = await Promise.all([
          api.get('/api/categories'),
          api.get('/api/accounts'),
        ]);
        if (cancelled) return;

        // Backend returns { categories: [...] } and { accounts: [...] }
        const cats = catRes.data.categories || [];
        const accs = accRes.data.accounts   || [];

        setCategories(cats);
        setAccounts(accs);

        // Auto-select the first matching category and first account
        const firstCat = cats.find((c) => c.type === form.type);
        setForm((f) => ({
          ...f,
          category: firstCat?._id || '',
          account:  accs[0]?._id || '',
        }));
      } catch (e) {
        if (!cancelled) setError(e.response?.data?.error || 'Failed to load form data');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Category dropdown is filtered by selected type ----
  const filteredCategories = categories.filter((c) => c.type === form.type);

  // ---- Submit ----
  async function submit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      // Convert "850" (major) → 850 (RWF) or 85000 (USD cents)
      // Backend stores integer minor units, currency-aware.
      const currency = (accounts[0] && accounts[0].currency) || 'RWF';
      const factor   = currency === 'RWF' ? 1 : 100;
      const amountMinor = Math.round(Number(form.amountMajor) * factor);

      if (!Number.isInteger(amountMinor) || amountMinor < 1) {
        throw new Error('Amount must be at least 1');
      }

      await api.post('/api/transactions', {
        account:     form.account,
        category:    form.category,
        type:        form.type,
        amountMinor,
        date:        form.date,
        note:        form.note,
        splits:      [],
      });

      onSaved?.();
    } catch (e) {
      setError(e.response?.data?.error || e.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  // ---- Render ----
  if (loading) {
    return (
      <div className="form-loading">
        <p>{t('common.loading')}</p>
      </div>
    );
  }

  // Hard fail — no categories or no accounts means the backend didn't seed
  if (categories.length === 0 || accounts.length === 0) {
    return (
      <div className="form-error">
        <p style={{ color: 'red', marginBottom: 12 }}>
          {categories.length === 0
            ? 'No categories found for this household. Re-seed the backend or create a category first.'
            : 'No accounts found. Create an account first.'}
        </p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onCancel}>Close</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="form">
      {/* Type */}
      <label>
        Type
        <select
          value={form.type}
          onChange={(e) => {
            const nextType = e.target.value;
            const firstMatch = categories.find((c) => c.type === nextType);
            setForm((f) => ({
              ...f,
              type: nextType,
              category: firstMatch?._id || '',
            }));
          }}
        >
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </label>

      {/* Category — filtered by type */}
      <label>
        Category
        <select
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          required
        >
          <option value="">—</option>
          {filteredCategories.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}{c.nameRw ? ` (${c.nameRw})` : ''}
            </option>
          ))}
        </select>
        {filteredCategories.length === 0 && (
          <small style={{ color: 'orange' }}>
            No {form.type} categories for this household.
          </small>
        )}
      </label>

      {/* Account */}
      <label>
        Account
        <select
          value={form.account}
          onChange={(e) => setForm({ ...form, account: e.target.value })}
          required
        >
          <option value="">—</option>
          {accounts.map((a) => (
            <option key={a._id} value={a._id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>

      {/* Amount */}
      <label>
        Amount
        <input
          type="number"
          min="1"
          step="any"
          value={form.amountMajor}
          onChange={(e) => setForm({ ...form, amountMajor: e.target.value })}
          placeholder="e.g. 5000"
          required
        />
      </label>

      {/* Date */}
      <label>
        Date
        <input
          type="date"
          value={form.date}
          onChange={(e) => setForm({ ...form, date: e.target.value })}
          required
        />
      </label>

      {/* Note */}
      <label>
        Note
        <input
          type="text"
          maxLength={200}
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          placeholder="optional"
        />
      </label>

      {error && (
        <div style={{ color: 'red', padding: '8px 0' }}>{error}</div>
      )}

      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────
// BudgetForm
// ─────────────────────────────────────────────
export function BudgetForm({ onSaved, onCancel }) {
  const { t } = useLocale();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading]       = useState(true);
  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState('');

  const [form, setForm] = useState({
    category: '',
    limit: '',
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
  });

  // Load expense categories only
  useEffect(() => {
    let cancelled = false;
    api.get('/api/categories')
      .then((r) => {
        if (cancelled) return;
        const cats = (r.data.categories || []).filter((c) => c.type === 'expense');
        setCategories(cats);
        if (cats[0]) setForm((f) => ({ ...f, category: cats[0]._id }));
      })
      .catch((e) => {
        if (!cancelled) setError(e.response?.data?.error || 'Failed to load categories');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await api.post('/api/budgets', {
        category: form.category,
        period:   { year: Number(form.year), month: Number(form.month) },
        limitMinor: Math.round(Number(form.limit)),
        alertThreshold: 0.8,
      });
      onSaved?.();
    } catch (e) {
      setError(e.response?.data?.error || 'Failed to save budget');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="form-loading"><p>{t('common.loading')}</p></div>;
  if (categories.length === 0)
    return (
      <div className="form-error">
        <p style={{ color: 'red', marginBottom: 12 }}>
          No expense categories for this household. Create one first.
        </p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onCancel}>Close</button>
        </div>
      </div>
    );

  return (
    <form onSubmit={submit} className="form">
      <label>
        {t('txn.category')}
        <select
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          required
        >
          <option value="">—</option>
          {categories.map((c) => (
            <option key={c._id} value={c._id}>{c.name}</option>
          ))}
        </select>
      </label>

      <label>
        {t('budget.limit')}
        <input
          type="number"
          min="0"
          value={form.limit}
          onChange={(e) => setForm({ ...form, limit: e.target.value })}
          required
        />
      </label>

      <div className="row">
        <label>
          Month
          <input
            type="number"
            min="1"
            max="12"
            value={form.month}
            onChange={(e) => setForm({ ...form, month: e.target.value })}
            required
          />
        </label>
        <label>
          Year
          <input
            type="number"
            value={form.year}
            onChange={(e) => setForm({ ...form, year: e.target.value })}
            required
          />
        </label>
      </div>

      {error && <div style={{ color: 'red', padding: '8px 0' }}>{error}</div>}

      <div className="form-actions">
        <button type="button" className="btn ghost" onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="btn primary" disabled={saving}>
          {saving ? 'Saving…' : t('common.save')}
        </button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────
// RecurringForm
// ─────────────────────────────────────────────
export function RecurringForm({ onSaved, onCancel }) {
  const { t } = useLocale();
  const [accounts, setAccounts]   = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [error, setError]         = useState('');

  const [form, setForm] = useState({
    type: 'expense',
    account: '',
    category: '',
    amountMajor: '',
    note: '',
    frequency: 'monthly',
    nextRunDate: new Date().toISOString().slice(0, 10),
    endless: true,
    endDate: '',
  });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api.get('/api/accounts'),
      api.get('/api/categories'),
    ]).then(([accRes, catRes]) => {
      if (cancelled) return;
      const accs = accRes.data.accounts   || [];
      const cats = catRes.data.categories || [];
      setAccounts(accs);
      setCategories(cats);

      const firstCat = cats.find((c) => c.type === form.type);
      setForm((f) => ({
        ...f,
        account:  accs[0]?._id || '',
        category: firstCat?._id || '',
      }));
    }).catch((e) => {
      if (!cancelled) setError(e.response?.data?.error || 'Failed to load form data');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  const filteredCategories = categories.filter((c) => c.type === form.type);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const amountMinor = Math.round(Number(form.amountMajor));
      if (!Number.isInteger(amountMinor) || amountMinor < 1) {
        throw new Error('Amount must be at least 1');
      }

      const payload = {
        account:     form.account,
        category:    form.category,
        type:        form.type,
        amountMinor,
        note:        form.note,
        frequency:   form.frequency,
        nextRunDate: form.nextRunDate,
        endDate:     form.endless ? null : form.endDate || null,
      };

      await api.post('/api/recurring', payload);
      onSaved?.();
    } catch (e) {
      setError(e.response?.data?.error || e.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="form-loading"><p>{t('common.loading')}</p></div>;

  if (accounts.length === 0 || categories.length === 0) {
    return (
      <div className="form-error">
        <p style={{ color: 'red', marginBottom: 12 }}>
          {accounts.length === 0
            ? 'You need at least one account first.'
            : 'You need at least one category first.'}
        </p>
        <div className="form-actions">
          <button type="button" className="btn" onClick={onCancel}>Close</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="form">
      <label>
        Type
        <select
          value={form.type}
          onChange={(e) => {
            const nextType = e.target.value;
            const firstMatch = categories.find((c) => c.type === nextType);
            setForm((f) => ({ ...f, type: nextType, category: firstMatch?._id || '' }));
          }}
        >
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
      </label>

      <label>
        Category
        <select
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
          required
        >
          <option value="">—</option>
          {filteredCategories.map((c) => (
            <option key={c._id} value={c._id}>{c.name}</option>
          ))}
        </select>
      </label>

      <label>
        Account
        <select
          value={form.account}
          onChange={(e) => setForm({ ...form, account: e.target.value })}
          required
        >
          <option value="">—</option>
          {accounts.map((a) => (
            <option key={a._id} value={a._id}>{a.name}</option>
          ))}
        </select>
      </label>

      <label>
        Amount (each run)
        <input
          type="number"
          min="1"
          step="any"
          value={form.amountMajor}
          onChange={(e) => setForm({ ...form, amountMajor: e.target.value })}
          placeholder="e.g. 100000"
          required
        />
      </label>

      <label>
        Description (optional)
        <input
          type="text"
          value={form.note}
          onChange={(e) => setForm({ ...form, note: e.target.value })}
          placeholder="e.g. Monthly rent"
        />
      </label>

      <label>
        Frequency
        <select
          value={form.frequency}
          onChange={(e) => setForm({ ...form, frequency: e.target.value })}
        >
          <option value="minutely">Every 1 minute (testing)</option>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Every 2 weeks</option>
          <option value="monthly">Monthly</option>
          <option value="quarterly">Every 3 months</option>
          <option value="yearly">Yearly</option>
        </select>
      </label>

      <label>
        Start date (first run)
        <input
          type="date"
          value={form.nextRunDate}
          onChange={(e) => setForm({ ...form, nextRunDate: e.target.value })}
          required
        />
      </label>

      <label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <input
          type="checkbox"
          checked={form.endless}
          onChange={(e) => setForm({ ...form, endless: e.target.checked })}
        />
        Runs forever (no end date)
      </label>

      {!form.endless && (
        <label>
          End date
          <input
            type="date"
            value={form.endDate}
            onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            min={form.nextRunDate}
            required
          />
        </label>
      )}

      {error && <div style={{ color: 'red', padding: '8px 0' }}>{error}</div>}

      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="btn primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}