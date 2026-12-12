export function formatAmount(
  amount: number,
  currencySymbol: string,
  options?: { showSign?: boolean; forcePositive?: boolean }
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const isNegative = !options?.forcePositive && safeAmount < 0;
  const absValue = Math.abs(safeAmount);

  const formattedNumber = absValue.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (isNegative) {
    return `-${currencySymbol}${formattedNumber}`;
  }
  if (options?.showSign && safeAmount > 0) {
    return `+${currencySymbol}${formattedNumber}`;
  }
  return `${currencySymbol}${formattedNumber}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatDisplayDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[month - 1]} ${String(day).padStart(2, '0')}, ${year}`;
}

export function formatMonthLabel(isoMonth: string): string {
  const [year, month] = isoMonth.split('-').map(Number);
  if (!year || !month) return isoMonth;
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${months[month - 1]} ${year}`;
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  cash: 'Cash',
  bank: 'Bank',
  ewallet: 'E-Wallet',
  savings: 'Savings',
  credit: 'Credit',
  other: 'Other',
};

export const CURRENCY_PRESETS = [
  { symbol: '$', label: 'USD / Dollar' },
  { symbol: '₱', label: 'PHP / Peso' },
  { symbol: '€', label: 'EUR / Euro' },
  { symbol: '¥', label: 'JPY / CNY / Yen' },
  { symbol: '£', label: 'GBP / Pound' },
  { symbol: '₩', label: 'KRW / Won' },
  { symbol: '₹', label: 'INR / Rupee' },
  { symbol: 'CHF ', label: 'CHF / Franc' },
];
