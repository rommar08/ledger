import { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Account, Category, Transaction, TransactionType } from '../types';
import {
  formatAmount,
  formatDisplayDate,
  formatMonthLabel,
  getCurrentMonthISO,
} from '../utils/format';

interface TransactionsViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currencySymbol: string;
  onAddTransaction: () => void;
  onUpdateTransaction: (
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
  ) => void;
  onDeleteTransaction: (id: string) => void;
}

interface InlineEditDraft {
  type: TransactionType;
  amount: string;
  date: string;
  accountId: string;
  toAccountId: string;
  categoryId: string;
  note: string;
}

export function TransactionsView({
  accounts,
  categories,
  transactions,
  currencySymbol,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
}: TransactionsViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<InlineEditDraft | null>(null);
  const [editError, setEditError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.name])),
    [accounts]
  );
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  const availableMonths = useMemo(() => {
    const months = new Set<string>([getCurrentMonthISO()]);
    for (const tx of transactions) {
      if (tx.date.length >= 7) {
        months.add(tx.date.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (
          accountFilter !== 'all' &&
          tx.accountId !== accountFilter &&
          tx.toAccountId !== accountFilter
        ) {
          return false;
        }
        if (categoryFilter !== 'all') {
          if (categoryFilter === '__uncategorized__') {
            if (tx.categoryId || tx.type === 'transfer') return false;
          } else if (tx.categoryId !== categoryFilter) {
            return false;
          }
        }
        if (monthFilter !== 'all' && !tx.date.startsWith(monthFilter)) return false;

        if (q) {
          const accName = (accountMap.get(tx.accountId) ?? '').toLowerCase();
          const toAccName = tx.toAccountId
            ? (accountMap.get(tx.toAccountId) ?? '').toLowerCase()
            : '';
          const catName = tx.categoryId
            ? (categoryMap.get(tx.categoryId) ?? '').toLowerCase()
            : '';
          const note = (tx.note ?? '').toLowerCase();
          const amt = tx.amount.toFixed(2);
          if (
            !accName.includes(q) &&
            !toAccName.includes(q) &&
            !catName.includes(q) &&
            !note.includes(q) &&
            !amt.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [
    transactions,
    typeFilter,
    accountFilter,
    categoryFilter,
    monthFilter,
    search,
    accountMap,
    categoryMap,
  ]);

  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') expense += tx.amount;
    }
    return { income, expense };
  }, [filteredTransactions]);

  const hasActiveFilters =
    search.trim() !== '' ||
    typeFilter !== 'all' ||
    accountFilter !== 'all' ||
    categoryFilter !== 'all' ||
    monthFilter !== 'all';

  const startInlineEdit = (tx: Transaction) => {
    setDeletingId(null);
    setEditingId(tx.id);
    setEditError('');
    setDraft({
      type: tx.type,
      amount: tx.amount.toFixed(2),
      date: tx.date,
      accountId: tx.accountId,
      toAccountId: tx.toAccountId ?? '',
      categoryId: tx.categoryId ?? '',
      note: tx.note ?? '',
    });
  };

  const cancelInlineEdit = () => {
    setEditingId(null);
    setDraft(null);
    setEditError('');
  };

  const saveInlineEdit = (id: string) => {
    if (!draft) return;
    const parsed = parseFloat(draft.amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setEditError('Amount must be greater than 0.');
      return;
    }
    if (!draft.date) {
      setEditError('Date is required.');
      return;
    }
    if (draft.type === 'transfer') {
      if (!draft.toAccountId || draft.toAccountId === draft.accountId) {
        setEditError('Choose two different accounts for a transfer.');
        return;
      }
    }

    onUpdateTransaction(id, {
      type: draft.type,
      amount: parsed,
      date: draft.date,
      accountId: draft.accountId,
      toAccountId: draft.type === 'transfer' ? draft.toAccountId : undefined,
      categoryId: draft.type === 'transfer' ? undefined : draft.categoryId || undefined,
      note: draft.note.trim() || undefined,
    });
    cancelInlineEdit();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Transactions
        </h1>
        <button
          type="button"
          onClick={onAddTransaction}
          className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          Record Transaction
        </button>
      </div>

      {/* Filters Bar */}
      <div className="rounded-lg border border-zinc-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-[#111113]">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {/* Search */}
          <div className="relative lg:col-span-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search note, account..."
              className="w-full rounded-md border border-zinc-200 bg-transparent py-1.5 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-600"
            />
          </div>

          {/* Type */}
          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | TransactionType)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-200"
          >
            <option value="all">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
            <option value="transfer">Transfer</option>
          </select>

          {/* Account */}
          <select
            aria-label="Filter by account"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-200"
          >
            <option value="all">All accounts</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>

          {/* Category */}
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-200"
          >
            <option value="all">All categories</option>
            <option value="__uncategorized__">Uncategorized</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name} ({cat.type})
              </option>
            ))}
          </select>

          {/* Month */}
          <select
            aria-label="Filter by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-200"
          >
            <option value="all">All months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
        </div>

        {/* Filter status & totals */}
        {transactions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-[11px] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400">
            <div className="flex items-center gap-3 tabular-nums">
              <span>
                Showing {filteredTransactions.length} of {transactions.length}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setTypeFilter('all');
                    setAccountFilter('all');
                    setCategoryFilter('all');
                    setMonthFilter('all');
                  }}
                  className="font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  Clear filters
                </button>
              )}
            </div>
            <div className="flex items-center gap-4 tabular-nums">
              <span>
                In:{' '}
                <strong className="font-medium text-emerald-600 dark:text-emerald-400">
                  {formatAmount(filteredSummary.income, currencySymbol)}
                </strong>
              </span>
              <span>
                Out:{' '}
                <strong className="font-medium text-rose-600 dark:text-rose-400">
                  {formatAmount(filteredSummary.expense, currencySymbol)}
                </strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Transaction List */}
      <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#111113]">
        {transactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              No transactions recorded
            </p>
            <button
              type="button"
              onClick={onAddTransaction}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Transaction
            </button>
          </div>
        ) : filteredTransactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              No matching transactions
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Try adjusting your search query or active filters.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {filteredTransactions.map((tx) => {
              const isEditing = editingId === tx.id && draft !== null;
              const isDeleting = deletingId === tx.id;
              const fromName = accountMap.get(tx.accountId) ?? 'Unknown';
              const toName = tx.toAccountId
                ? accountMap.get(tx.toAccountId) ?? 'Unknown'
                : '';
              const catName = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;

              if (isEditing && draft) {
                const eligibleCategories = categories.filter((c) => c.type === draft.type);
                return (
                  <li key={tx.id} className="bg-zinc-50/70 p-4 dark:bg-zinc-900/40">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
                      <select
                        value={draft.type}
                        onChange={(e) => {
                          const nextType = e.target.value as TransactionType;
                          setDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  type: nextType,
                                  categoryId: '',
                                  toAccountId:
                                    nextType === 'transfer'
                                      ? accounts.find((a) => a.id !== prev.accountId)?.id ?? ''
                                      : '',
                                }
                              : null
                          );
                          setEditError('');
                        }}
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                      >
                        <option value="expense">Expense</option>
                        <option value="income">Income</option>
                        <option value="transfer" disabled={accounts.length < 2}>
                          Transfer
                        </option>
                      </select>

                      <input
                        type="date"
                        value={draft.date}
                        onChange={(e) =>
                          setDraft((prev) => (prev ? { ...prev, date: e.target.value } : null))
                        }
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 tabular-nums focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                      />

                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={draft.amount}
                        onChange={(e) => {
                          setDraft((prev) => (prev ? { ...prev, amount: e.target.value } : null));
                          setEditError('');
                        }}
                        placeholder="0.00"
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 tabular-nums focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                      />

                      <select
                        value={draft.accountId}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev ? { ...prev, accountId: e.target.value } : null
                          )
                        }
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                      >
                        {accounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name}
                          </option>
                        ))}
                      </select>

                      {draft.type === 'transfer' ? (
                        <select
                          value={draft.toAccountId}
                          onChange={(e) =>
                            setDraft((prev) =>
                              prev ? { ...prev, toAccountId: e.target.value } : null
                            )
                          }
                          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                        >
                          <option value="">Destination</option>
                          {accounts
                            .filter((acc) => acc.id !== draft.accountId)
                            .map((acc) => (
                              <option key={acc.id} value={acc.id}>
                                {acc.name}
                              </option>
                            ))}
                        </select>
                      ) : (
                        <select
                          value={draft.categoryId}
                          onChange={(e) =>
                            setDraft((prev) =>
                              prev ? { ...prev, categoryId: e.target.value } : null
                            )
                          }
                          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                        >
                          <option value="">Uncategorized</option>
                          {eligibleCategories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      )}

                      <input
                        type="text"
                        value={draft.note}
                        onChange={(e) =>
                          setDraft((prev) => (prev ? { ...prev, note: e.target.value } : null))
                        }
                        placeholder="Note (optional)"
                        className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100"
                      />
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-xs text-rose-600 dark:text-rose-400">
                        {editError}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={cancelInlineEdit}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          <X className="h-3 w-3" />
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => saveInlineEdit(tx.id)}
                          className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                        >
                          <Check className="h-3 w-3" />
                          Save
                        </button>
                      </div>
                    </div>
                  </li>
                );
              }

              return (
                <li
                  key={tx.id}
                  className="group flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-900/30"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                        tx.type === 'income'
                          ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          : tx.type === 'expense'
                            ? 'border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400'
                      }`}
                    >
                      {tx.type === 'income' ? (
                        <ArrowDownLeft className="h-3.5 w-3.5" />
                      ) : tx.type === 'expense' ? (
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {tx.type === 'transfer'
                            ? `${fromName} → ${toName}`
                            : catName || 'Uncategorized'}
                        </span>
                        <span className="rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                          {tx.type === 'transfer' ? 'Transfer' : fromName}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="tabular-nums">{formatDisplayDate(tx.date)}</span>
                        {tx.note ? ` · ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`text-sm font-medium tabular-nums ${
                        tx.type === 'income'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : tx.type === 'expense'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                      {formatAmount(tx.amount, currencySymbol, { forcePositive: true })}
                    </span>

                    {isDeleting ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTransaction(tx.id);
                            setDeletingId(null);
                          }}
                          className="rounded border border-rose-500/30 bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingId(null)}
                          className="rounded border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => startInlineEdit(tx)}
                          aria-label="Edit transaction"
                          className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            cancelInlineEdit();
                            setDeletingId(tx.id);
                          }}
                          aria-label="Delete transaction"
                          className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
