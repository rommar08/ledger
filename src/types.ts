export type AccountType = 'cash' | 'bank' | 'ewallet' | 'savings' | 'credit' | 'other';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  startingBalance: number;
  createdAt: string;
}

export type CategoryType = 'income' | 'expense';

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
}

export type TransactionType = 'income' | 'expense' | 'transfer';

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  date: string; // YYYY-MM-DD
  accountId: string;
  toAccountId?: string; // Only for 'transfer'
  categoryId?: string;  // Only for 'income' | 'expense'
  note?: string;
  createdAt: string;
}

export type ThemeMode = 'dark' | 'light';

export interface AppSettings {
  currencySymbol: string;
  theme: ThemeMode;
}

export interface FinanceData {
  version: number;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  settings: AppSettings;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'user';
  emailVerified: boolean;
  currencySymbol: string;
  createdAt: string;
  accountCount: number;
  transactionCount: number;
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    totalAccounts: number;
    totalTransactions: number;
    activeSessions: number;
    smtpConfigured: boolean;
  };
  users: AdminUserSummary[];
}

export type ActiveTab = 'dashboard' | 'transactions' | 'accounts' | 'settings' | 'admin';
