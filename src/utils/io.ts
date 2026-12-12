import { Account, Category, FinanceData, Transaction, TransactionType } from '../types';
import { generateId, getTodayISO } from './format';

function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJSON(data: FinanceData): void {
  const payload = {
    ...data,
    exportedAt: new Date().toISOString(),
  };
  const dateStamp = getTodayISO();
  downloadFile(
    JSON.stringify(payload, null, 2),
    `ledger-backup-${dateStamp}.json`,
    'application/json'
  );
}

function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportCSV(data: FinanceData): void {
  const accountMap = new Map(data.accounts.map((a) => [a.id, a.name]));
  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));

  const headers = ['Date', 'Type', 'Amount', 'Account', 'ToAccount', 'Category', 'Note'];
  const rows = [...data.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((tx) => [
      tx.date,
      tx.type,
      tx.amount.toFixed(2),
      accountMap.get(tx.accountId) ?? '',
      tx.toAccountId ? accountMap.get(tx.toAccountId) ?? '' : '',
      tx.categoryId ? categoryMap.get(tx.categoryId) ?? '' : '',
      tx.note ?? '',
    ]);

  const csvContent = [
    headers.join(','),
    ...rows.map((row) => row.map((cell) => escapeCSV(String(cell))).join(',')),
  ].join('\n');

  const dateStamp = getTodayISO();
  downloadFile(csvContent, `ledger-transactions-${dateStamp}.csv`, 'text/csv;charset=utf-8;');
}

export function parseJSONImport(rawText: string): { ok: true; data: FinanceData } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<FinanceData>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Invalid JSON structure.' };
    }
    if (!Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
      return { ok: false, error: 'Backup file is missing accounts or transactions arrays.' };
    }

    const accounts: Account[] = parsed.accounts
      .filter((a) => a && typeof a.id === 'string' && typeof a.name === 'string')
      .map((a) => ({
        id: a.id,
        name: a.name.trim(),
        type: a.type ?? 'other',
        startingBalance: Number.isFinite(Number(a.startingBalance)) ? Number(a.startingBalance) : 0,
        createdAt: typeof a.createdAt === 'string' ? a.createdAt : new Date().toISOString(),
      }));

    const categories: Category[] = Array.isArray(parsed.categories)
      ? parsed.categories
          .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string')
          .map((c) => ({
            id: c.id,
            name: c.name.trim(),
            type: c.type === 'income' ? 'income' : 'expense',
          }))
      : [];

    const transactions: Transaction[] = parsed.transactions
      .filter(
        (t) =>
          t &&
          typeof t.id === 'string' &&
          typeof t.accountId === 'string' &&
          typeof t.date === 'string' &&
          (t.type === 'income' || t.type === 'expense' || t.type === 'transfer')
      )
      .map((t) => ({
        id: t.id,
        type: t.type,
        amount: Math.abs(Number(t.amount) || 0),
        date: t.date,
        accountId: t.accountId,
        toAccountId: typeof t.toAccountId === 'string' ? t.toAccountId : undefined,
        categoryId: typeof t.categoryId === 'string' ? t.categoryId : undefined,
        note: typeof t.note === 'string' ? t.note : undefined,
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
      }));

    return {
      ok: true,
      data: {
        version: 1,
        accounts,
        categories,
        transactions,
        settings: {
          currencySymbol:
            typeof parsed.settings?.currencySymbol === 'string' && parsed.settings.currencySymbol.length > 0
              ? parsed.settings.currencySymbol
              : '$',
          theme: parsed.settings?.theme === 'light' ? 'light' : 'dark',
        },
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON file.' };
  }
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCSVImport(
  rawText: string,
  existingData: FinanceData
): { ok: true; data: FinanceData; importedCount: number } | { ok: false; error: string } {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return { ok: false, error: 'CSV file must include a header row and at least one transaction.' };
  }

  const header = parseCSVLine(lines[0]).map((h) => h.toLowerCase());
  const dateIdx = header.indexOf('date');
  const typeIdx = header.indexOf('type');
  const amountIdx = header.indexOf('amount');
  const accountIdx = header.indexOf('account');
  const toAccountIdx = header.indexOf('toaccount');
  const categoryIdx = header.indexOf('category');
  const noteIdx = header.indexOf('note');

  if (dateIdx === -1 || typeIdx === -1 || amountIdx === -1 || accountIdx === -1) {
    return {
      ok: false,
      error: 'CSV header must include Date, Type, Amount, and Account columns.',
    };
  }

  const accounts = [...existingData.accounts];
  const categories = [...existingData.categories];
  const transactions = [...existingData.transactions];

  const findOrCreateAccount = (name: string): string => {
    const clean = name.trim();
    const found = accounts.find((a) => a.name.toLowerCase() === clean.toLowerCase());
    if (found) return found.id;
    const created: Account = {
      id: generateId('acc'),
      name: clean,
      type: 'other',
      startingBalance: 0,
      createdAt: new Date().toISOString(),
    };
    accounts.push(created);
    return created.id;
  };

  const findOrCreateCategory = (name: string, type: 'income' | 'expense'): string => {
    const clean = name.trim();
    const found = categories.find(
      (c) => c.name.toLowerCase() === clean.toLowerCase() && c.type === type
    );
    if (found) return found.id;
    const created: Category = {
      id: generateId('cat'),
      name: clean,
      type,
    };
    categories.push(created);
    return created.id;
  };

  let importedCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCSVLine(lines[i]);
    const dateVal = cols[dateIdx] ?? '';
    const rawType = (cols[typeIdx] ?? '').toLowerCase() as TransactionType;
    const amountVal = Math.abs(parseFloat(cols[amountIdx] ?? ''));
    const accountName = cols[accountIdx] ?? '';
    const toAccountName = toAccountIdx !== -1 ? cols[toAccountIdx] ?? '' : '';
    const categoryName = categoryIdx !== -1 ? cols[categoryIdx] ?? '' : '';
    const note = noteIdx !== -1 ? cols[noteIdx] ?? '' : '';

    if (
      !dateVal ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dateVal) ||
      !['income', 'expense', 'transfer'].includes(rawType) ||
      !Number.isFinite(amountVal) ||
      amountVal <= 0 ||
      !accountName
    ) {
      continue;
    }

    const accountId = findOrCreateAccount(accountName);
    let toAccountId: string | undefined;
    let categoryId: string | undefined;

    if (rawType === 'transfer') {
      if (!toAccountName) continue;
      toAccountId = findOrCreateAccount(toAccountName);
      if (toAccountId === accountId) continue;
    } else if (categoryName) {
      categoryId = findOrCreateCategory(categoryName, rawType);
    }

    transactions.push({
      id: generateId('tx'),
      type: rawType,
      amount: amountVal,
      date: dateVal,
      accountId,
      toAccountId,
      categoryId,
      note: note || undefined,
      createdAt: new Date().toISOString(),
    });
    importedCount++;
  }

  if (importedCount === 0) {
    return { ok: false, error: 'No valid transactions were found in the CSV file.' };
  }

  return {
    ok: true,
    importedCount,
    data: {
      ...existingData,
      accounts,
      categories,
      transactions,
    },
  };
}
