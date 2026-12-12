import { FinanceData } from '../types';

const STORAGE_KEY = 'ledger_minimal_finance_v1';

export const EMPTY_FINANCE_DATA: FinanceData = {
  version: 1,
  accounts: [],
  categories: [],
  transactions: [],
  settings: {
    currencySymbol: '$',
    theme: 'dark',
  },
};

export function loadFinanceData(): FinanceData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...EMPTY_FINANCE_DATA,
        settings: { ...EMPTY_FINANCE_DATA.settings },
      };
    }
    const parsed = JSON.parse(raw) as Partial<FinanceData>;
    return {
      version: 1,
      accounts: Array.isArray(parsed.accounts) ? parsed.accounts : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      settings: {
        currencySymbol:
          typeof parsed.settings?.currencySymbol === 'string' && parsed.settings.currencySymbol.length > 0
            ? parsed.settings.currencySymbol
            : '$',
        theme: parsed.settings?.theme === 'light' ? 'light' : 'dark',
      },
    };
  } catch {
    return {
      ...EMPTY_FINANCE_DATA,
      settings: { ...EMPTY_FINANCE_DATA.settings },
    };
  }
}

export function saveFinanceData(data: FinanceData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Failed to persist finance data to localStorage:', err);
  }
}
