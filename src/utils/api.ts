import {
  Account,
  AccountType,
  AdminOverview,
  AppSettings,
  AuthUser,
  Category,
  CategoryType,
  FinanceData,
  Transaction,
  TransactionType,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof body?.error === 'string' ? body.error : 'Request failed.',
      res.status
    );
  }
  return body as T;
}

export const api = {
  // Auth
  me: () => request<{ user: AuthUser; data: FinanceData }>('/api/auth/me'),

  requestRegisterCode: (email: string, password: string) =>
    request<{ ok: boolean; deliveredViaSmtp: boolean; devCode?: string }>(
      '/api/auth/register/request-code',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }
    ),

  verifyRegister: (email: string, password: string, code: string, name?: string) =>
    request<{ user: AuthUser; data: FinanceData }>('/api/auth/register/verify', {
      method: 'POST',
      body: JSON.stringify({ email, password, code, name }),
    }),

  updateProfile: (name: string) =>
    request<AuthUser>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  requestForgotPasswordCode: (email: string) =>
    request<{ ok: boolean; deliveredViaSmtp: boolean; devCode?: string }>(
      '/api/auth/forgot-password/request-code',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    ),

  verifyForgotPassword: (email: string, code: string, newPassword: string) =>
    request<{ ok: boolean }>('/api/auth/forgot-password/verify', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword }),
    }),

  login: (email: string, password: string) =>
    request<{ user: AuthUser; data: FinanceData }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Accounts
  createAccount: (input: { name: string; type: AccountType; startingBalance: number }) =>
    request<Account>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateAccount: (
    id: string,
    input: { name: string; type: AccountType; startingBalance: number }
  ) =>
    request<Account>(`/api/accounts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  deleteAccount: (id: string) =>
    request<{ ok: boolean }>(`/api/accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Categories
  createCategory: (input: { name: string; type: CategoryType }) =>
    request<Category>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateCategory: (id: string, name: string) =>
    request<Category>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
  deleteCategory: (id: string) =>
    request<{ ok: boolean }>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Transactions
  createTransaction: (input: {
    type: TransactionType;
    amount: number;
    date: string;
    accountId: string;
    toAccountId?: string;
    categoryId?: string;
    note?: string;
  }) =>
    request<Transaction>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateTransaction: (
    id: string,
    input: {
      type: TransactionType;
      amount: number;
      date: string;
      accountId: string;
      toAccountId?: string;
      categoryId?: string;
      note?: string;
    }
  ) =>
    request<Transaction>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
  deleteTransaction: (id: string) =>
    request<{ ok: boolean }>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Settings
  updateSettings: (partial: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(partial),
    }),

  // Admin
  adminOverview: () => request<AdminOverview>('/api/admin/overview'),
  adminUpdateUserName: (id: string, name: string) =>
    request<{ id: string; name: string }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),
  adminDeleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  adminClearUserData: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}/data`, {
      method: 'DELETE',
    }),
  adminExportUser: (id: string) =>
    request<{ email: string; data: FinanceData }>(
      `/api/admin/users/${encodeURIComponent(id)}/export`
    ),
  adminImportData: (data: FinanceData) =>
    request<FinanceData>('/api/admin/data/import', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  adminClearOwnData: () => request<FinanceData>('/api/admin/data', { method: 'DELETE' }),
};
