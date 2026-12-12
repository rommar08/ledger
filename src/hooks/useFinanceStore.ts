import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AccountType,
  AppSettings,
  AuthUser,
  Category,
  CategoryType,
  FinanceData,
  TransactionType,
} from '../types';
import { ApiError, api } from '../utils/api';
import { getCurrentMonthISO } from '../utils/format';
import { EMPTY_FINANCE_DATA } from '../utils/storage';

export interface CategoryBreakdownItem {
  id: string;
  name: string;
  total: number;
  percentage: number;
  count: number;
}

export function useFinanceStore() {
  const [authStatus, setAuthStatus] = useState<'loading' | 'authenticated' | 'unauthenticated'>(
    'loading'
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [data, setData] = useState<FinanceData>(() => ({
    ...EMPTY_FINANCE_DATA,
    settings: {
      ...EMPTY_FINANCE_DATA.settings,
      theme: 'dark',
    },
  }));

  // Enforce pure dark mode
  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  // Check active session on mount
  useEffect(() => {
    let active = true;
    api
      .me()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        setData(res.data);
        setAuthStatus('authenticated');
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
        setAuthStatus('unauthenticated');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      setUser(null);
      setData((prev) => ({
        ...EMPTY_FINANCE_DATA,
        settings: { ...EMPTY_FINANCE_DATA.settings, theme: prev.settings.theme },
      }));
      setAuthStatus('unauthenticated');
    }
    throw err;
  }, []);

  // Auth actions
  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setUser(res.user);
    setData(res.data);
    setAuthStatus('authenticated');
  }, []);

  const registerVerify = useCallback(
    async (email: string, password: string, code: string, name?: string) => {
      const res = await api.verifyRegister(email, password, code, name);
      setUser(res.user);
      setData(res.data);
      setAuthStatus('authenticated');
    },
    []
  );

  const updateProfileName = useCallback(
    async (name: string) => {
      try {
        const updated = await api.updateProfile(name);
        setUser(updated);
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local state regardless
    }
    setUser(null);
    setData((prev) => ({
      ...EMPTY_FINANCE_DATA,
      settings: { ...EMPTY_FINANCE_DATA.settings, theme: prev.settings.theme },
    }));
    setAuthStatus('unauthenticated');
  }, []);

  // Derived account balances
  const accountBalances = useMemo(() => {
    const balances: Record<string, number> = {};
    for (const acc of data.accounts) {
      balances[acc.id] = acc.startingBalance;
    }
    for (const tx of data.transactions) {
      if (tx.type === 'income') {
        if (balances[tx.accountId] !== undefined) {
          balances[tx.accountId] += tx.amount;
        }
      } else if (tx.type === 'expense') {
        if (balances[tx.accountId] !== undefined) {
          balances[tx.accountId] -= tx.amount;
        }
      } else if (tx.type === 'transfer') {
        if (balances[tx.accountId] !== undefined) {
          balances[tx.accountId] -= tx.amount;
        }
        if (tx.toAccountId && balances[tx.toAccountId] !== undefined) {
          balances[tx.toAccountId] += tx.amount;
        }
      }
    }
    return balances;
  }, [data.accounts, data.transactions]);

  const totalNetBalance = useMemo(() => {
    return Object.values(accountBalances).reduce((sum, val) => sum + val, 0);
  }, [accountBalances]);

  const currentMonth = getCurrentMonthISO();

  const currentMonthStats = useMemo(() => {
    let income = 0;
    let expenses = 0;
    for (const tx of data.transactions) {
      if (!tx.date.startsWith(currentMonth)) continue;
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') expenses += tx.amount;
    }
    return {
      month: currentMonth,
      income,
      expenses,
      net: income - expenses,
    };
  }, [data.transactions, currentMonth]);

  const getCategoryExpenseBreakdown = useCallback(
    (scope: 'month' | 'all'): CategoryBreakdownItem[] => {
      const totals = new Map<string, { total: number; count: number }>();
      let grandTotal = 0;

      for (const tx of data.transactions) {
        if (tx.type !== 'expense') continue;
        if (scope === 'month' && !tx.date.startsWith(currentMonth)) continue;
        const key = tx.categoryId || '__uncategorized__';
        const prev = totals.get(key) ?? { total: 0, count: 0 };
        totals.set(key, { total: prev.total + tx.amount, count: prev.count + 1 });
        grandTotal += tx.amount;
      }

      if (grandTotal <= 0) return [];

      const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));
      const items: CategoryBreakdownItem[] = [];

      for (const [key, value] of totals.entries()) {
        items.push({
          id: key,
          name:
            key === '__uncategorized__'
              ? 'Uncategorized'
              : categoryMap.get(key) ?? 'Uncategorized',
          total: value.total,
          count: value.count,
          percentage: (value.total / grandTotal) * 100,
        });
      }

      return items.sort((a, b) => b.total - a.total);
    },
    [data.transactions, data.categories, currentMonth]
  );

  // Account actions
  const addAccount = useCallback(
    async (input: { name: string; type: AccountType; startingBalance: number }) => {
      try {
        const created = await api.createAccount(input);
        setData((prev) => ({
          ...prev,
          accounts: [...prev.accounts, created],
        }));
        return created;
      } catch (err) {
        return handleApiError(err);
      }
    },
    [handleApiError]
  );

  const updateAccount = useCallback(
    async (id: string, updates: { name: string; type: AccountType; startingBalance: number }) => {
      try {
        await api.updateAccount(id, updates);
        setData((prev) => ({
          ...prev,
          accounts: prev.accounts.map((acc) =>
            acc.id === id
              ? {
                  ...acc,
                  name: updates.name.trim(),
                  type: updates.type,
                  startingBalance: updates.startingBalance,
                }
              : acc
          ),
        }));
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  const deleteAccount = useCallback(
    async (id: string) => {
      try {
        await api.deleteAccount(id);
        setData((prev) => ({
          ...prev,
          accounts: prev.accounts.filter((acc) => acc.id !== id),
          transactions: prev.transactions.filter(
            (tx) => tx.accountId !== id && tx.toAccountId !== id
          ),
        }));
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  // Category actions
  const addCategory = useCallback(
    async (input: { name: string; type: CategoryType }): Promise<Category> => {
      try {
        const created = await api.createCategory(input);
        setData((prev) => {
          if (prev.categories.some((c) => c.id === created.id)) return prev;
          return {
            ...prev,
            categories: [...prev.categories, created],
          };
        });
        return created;
      } catch (err) {
        return handleApiError(err);
      }
    },
    [handleApiError]
  );

  const updateCategory = useCallback(
    async (id: string, name: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      try {
        await api.updateCategory(id, cleanName);
        setData((prev) => ({
          ...prev,
          categories: prev.categories.map((cat) =>
            cat.id === id ? { ...cat, name: cleanName } : cat
          ),
        }));
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      try {
        await api.deleteCategory(id);
        setData((prev) => ({
          ...prev,
          categories: prev.categories.filter((cat) => cat.id !== id),
          transactions: prev.transactions.map((tx) =>
            tx.categoryId === id ? { ...tx, categoryId: undefined } : tx
          ),
        }));
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  // Transaction actions
  const addTransaction = useCallback(
    async (input: {
      type: TransactionType;
      amount: number;
      date: string;
      accountId: string;
      toAccountId?: string;
      categoryId?: string;
      note?: string;
    }) => {
      try {
        const created = await api.createTransaction(input);
        setData((prev) => ({
          ...prev,
          transactions: [created, ...prev.transactions],
        }));
        return created;
      } catch (err) {
        return handleApiError(err);
      }
    },
    [handleApiError]
  );

  const updateTransaction = useCallback(
    async (
      id: string,
      updates: {
        type: TransactionType;
        amount: number;
        date: string;
        accountId: string;
        toAccountId?: string;
        categoryId?: string;
        note?: string;
      }
    ) => {
      try {
        await api.updateTransaction(id, updates);
        setData((prev) => ({
          ...prev,
          transactions: prev.transactions.map((tx) =>
            tx.id === id
              ? {
                  ...tx,
                  type: updates.type,
                  amount: Math.abs(updates.amount),
                  date: updates.date,
                  accountId: updates.accountId,
                  toAccountId: updates.type === 'transfer' ? updates.toAccountId : undefined,
                  categoryId: updates.type === 'transfer' ? undefined : updates.categoryId || undefined,
                  note: updates.note?.trim() || undefined,
                }
              : tx
          ),
        }));
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  const deleteTransaction = useCallback(
    async (id: string) => {
      try {
        await api.deleteTransaction(id);
        setData((prev) => ({
          ...prev,
          transactions: prev.transactions.filter((tx) => tx.id !== id),
        }));
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  // Settings & Data Management
  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      setData((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...partial,
        },
      }));
      if (authStatus === 'authenticated') {
        try {
          await api.updateSettings(partial);
        } catch (err) {
          handleApiError(err);
        }
      }
    },
    [authStatus, handleApiError]
  );

  const adminReplaceAllData = useCallback(
    async (nextData: FinanceData) => {
      try {
        const persisted = await api.adminImportData(nextData);
        setData(persisted);
      } catch (err) {
        handleApiError(err);
      }
    },
    [handleApiError]
  );

  const adminClearOwnData = useCallback(async () => {
    try {
      const cleared = await api.adminClearOwnData();
      setData(cleared);
    } catch (err) {
      handleApiError(err);
    }
  }, [handleApiError]);

  const refreshData = useCallback(async () => {
    try {
      const res = await api.me();
      setUser(res.user);
      setData(res.data);
    } catch (err) {
      handleApiError(err);
    }
  }, [handleApiError]);

  return {
    authStatus,
    user,
    login,
    registerVerify,
    updateProfileName,
    logout,
    data,
    accountBalances,
    totalNetBalance,
    currentMonthStats,
    getCategoryExpenseBreakdown,
    addAccount,
    updateAccount,
    deleteAccount,
    addCategory,
    updateCategory,
    deleteCategory,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    updateSettings,
    adminReplaceAllData,
    adminClearOwnData,
    refreshData,
  };
}
