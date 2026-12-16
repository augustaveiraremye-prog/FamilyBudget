import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import api, { setToken, setHousehold } from './api';

/* ============================================================
 *  AUTH CONTEXT
 * ============================================================ */

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser]                       = useState(null);
  const [households, setHouseholds]           = useState([]);
  const [activeHousehold, setActiveHousehold] = useState(null);
  const [loading, setLoading]                 = useState(true);

  // ---- On boot: if we have a token, restore the session ----
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }

    api.get('/api/auth/me')
      .then((r) => setUser(r.data.user))
      .catch(() => {
        setToken(null);
        setHousehold(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // ---- After we know the user, load their households ----
  useEffect(() => {
    if (!user) return;

    api.get('/api/households')
      .then((r) => {
        const list = r.data.households || [];
        setHouseholds(list);

        if (list.length > 0) {
          const savedId = localStorage.getItem('householdId');
          const picked  = list.find((h) => h._id === savedId) || list[0];
          setActiveHousehold(picked);
          setHousehold(picked._id);
        } else {
          setActiveHousehold(null);
          setHousehold(null);
        }
      })
      .catch(() => {
        setHouseholds([]);
        setActiveHousehold(null);
      });
  }, [user]);

  // ---- Register ----
  const register = useCallback(async (name, email, password, preferredLocale = 'en') => {
    const res = await api.post('/api/auth/register', { name, email, password });
    setToken(res.data.token);
    setUser(res.data.user);
    return res.data;
  }, []);

  // ---- Login ----
 const login = useCallback(async (email, password) => {
  const res = await api.post('/api/auth/login', { email, password });
  setToken(res.data.token);

  // Re-fetch user
  const me = await api.get('/api/auth/me');
  setUser(me.data.user);

  // Fetch households + set the header NOW (before login() returns)
  const hhRes = await api.get('/api/households');
  const list = hhRes.data.households || [];
  setHouseholds(list);

  if (list.length > 0) {
    const savedId = localStorage.getItem('householdId');
    const picked = list.find((h) => h._id === savedId) || list[0];
    setActiveHousehold(picked);
    setHousehold(picked._id);      // ← persists to localStorage
  } else {
    setActiveHousehold(null);
    setHousehold(null);
  }

  return {
    ...res.data,
    mustChangePassword: me.data.user?.mustChangePassword || false,
  };
}, []);

  // ---- Logout ----
  const logout = useCallback(async () => {
    setToken(null);
    setHousehold(null);
    setUser(null);
    setHouseholds([]);
    setActiveHousehold(null);
  }, []);

  // ---- Create household ----
  const createHousehold = useCallback(async (name, currency = 'RWF') => {
    const res = await api.post('/api/households', { name, currency });
    const hh  = res.data.household;

    setHouseholds((prev) => [...prev, hh]);
    setActiveHousehold(hh);
    setHousehold(hh._id);

    // Refresh user so memberships are up to date
    try {
      const me = await api.get('/api/auth/me');
      setUser(me.data.user);
    } catch { /* ignore */ }

    return hh;
  }, []);

  // ---- Switch household ----
  const switchHousehold = useCallback((id) => {
    setHouseholds((current) => {
      const next = current.find((h) => h._id === id);
      if (next) {
        setActiveHousehold(next);
        setHousehold(next._id);
      }
      return current;
    });
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      households,
      activeHousehold,
      login,
      register,
      logout,
      createHousehold,
      switchHousehold,
    }),
    [user, loading, households, activeHousehold, login, register, logout, createHousehold, switchHousehold]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/* ============================================================
 *  LOCALE CONTEXT (EN / RW)
 * ============================================================ */

const DICT = {
  en: {
    'app.name': 'Family Budget',
    'nav.dashboard': 'Dashboard',
    'nav.transactions': 'Transactions',
    'nav.budgets': 'Budgets',
    'nav.recurring': 'Recurring',
    'nav.goals': 'Goals',
    'nav.settings': 'Settings',
    'nav.logout': 'Log out',
    'auth.login': 'Log in',
    'auth.register': 'Create account',
    'auth.email': 'Email',
    'auth.password': 'Password',
    'auth.name': 'Name',
    'auth.noAccount': 'No account? Register',
    'auth.haveAccount': 'Already have an account? Log in',
    'onboarding.title': 'Create your household',
    'onboarding.householdName': 'Household name',
    'dashboard.income': 'Income',
    'dashboard.expenses': 'Expenses',
    'dashboard.net': 'Net',
    'dashboard.balance': 'Balance',
    'dashboard.trend': 'Last 6 months',
    'dashboard.accounts': 'Accounts',
    'dashboard.alerts': 'Budget alerts',
    'dashboard.overspent': 'Overspent',
    'txn.add': 'Add transaction',
    'txn.empty': 'No transactions yet',
    'txn.category': 'Category',
    'budget.add': 'Add budget',
    'budget.spent': 'Spent',
    'budget.limit': 'Limit',
    'budget.remaining': 'Remaining',
    'budget.overspent': 'Overspent!',
    'budget.alert': 'Almost at limit',
    'recurring.run': 'Run due now',
    'goal.add': 'Add goal',
    'goal.target': 'Target',
    'settings.household': 'Household',
    'settings.members': 'Members',
    'settings.invite': 'Invite a member',
    'common.loading': 'Loading…',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
  },
  rw: {
    'app.name': 'Ingengo y’Imari y’Umuryango',
    'nav.dashboard': 'Imbonerahamwe',
    'nav.transactions': 'Ibikorwa',
    'nav.budgets': 'Ingengo y’imari',
    'nav.recurring': 'Bisubiramo',
    'nav.goals': 'Intego',
    'nav.settings': 'Igenamiterere',
    'nav.logout': 'Sohoka',
    'auth.login': 'Injira',
    'auth.register': 'Fungura konti',
    'auth.email': 'Imeyili',
    'auth.password': 'Ijambobanga',
    'auth.name': 'Amazina',
    'auth.noAccount': 'Nta konti? Iyandikishe',
    'auth.haveAccount': 'Usanzwe ufite konti? Injira',
    'onboarding.title': 'Kora umuryango wawe',
    'onboarding.householdName': 'Izina ry’umuryango',
    'dashboard.income': 'Amafaranga yinjiye',
    'dashboard.expenses': 'Amafaranga yasohotse',
    'dashboard.net': 'Asigaye',
    'dashboard.balance': 'Amafaranga ariho',
    'dashboard.trend': 'Amezi 6 ashize',
    'dashboard.accounts': 'Konti',
    'dashboard.alerts': 'Iburira ry’ingengo',
    'dashboard.overspent': 'Byarenze',
    'txn.add': 'Ongeraho igikorwa',
    'txn.empty': 'Nta bikorwa birahari',
    'txn.category': 'Icyiciro',
    'budget.add': 'Ongeraho ingengo',
    'budget.spent': 'Byakoreshejwe',
    'budget.limit': 'Umupaka',
    'budget.remaining': 'Bisigaye',
    'budget.overspent': 'Byarenze umupaka!',
    'budget.alert': 'Hafi kugera ku mupaka',
    'recurring.run': 'Koresha ubu',
    'goal.add': 'Ongeraho intego',
    'goal.target': 'Intego',
    'settings.household': 'Umuryango',
    'settings.members': 'Abanyamuryango',
    'settings.invite': 'Tumira umunyamuryango',
    'common.loading': 'Biratunganywa…',
    'common.save': 'Bika',
    'common.cancel': 'Hagarika',
  },
};

const LocaleContext = createContext(null);

export function LocaleProvider({ children }) {
  const [locale, setLocaleState] = useState(
    localStorage.getItem('locale') || 'en'
  );

  const setLocale = useCallback((next) => {
    setLocaleState(next);
    localStorage.setItem('locale', next);
  }, []);

  const t = useCallback(
    (key) => DICT[locale]?.[key] || DICT.en[key] || key,
    [locale]
  );

  const value = useMemo(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used inside <LocaleProvider>');
  return ctx;
}

/* ============================================================
 *  NAMED EXPORTS
 * ============================================================ */

export { AuthContext, LocaleContext };
export default AuthProvider;
