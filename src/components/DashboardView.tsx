import { useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Plus, Wallet } from 'lucide-react';
import { Account, Category, Transaction } from '../types';
import { CategoryBreakdownItem } from '../hooks/useFinanceStore';
import {
  ACCOUNT_TYPE_LABELS,
  formatAmount,
  formatDisplayDate,
  formatMonthLabel,
} from '../utils/format';

interface DashboardViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  accountBalances: Record<string, number>;
  totalNetBalance: number;
  currentMonthStats: {
    month: string;
    income: number;
    expenses: number;
    net: number;
  };
  getCategoryExpenseBreakdown: (scope: 'month' | 'all') => CategoryBreakdownItem[];
  currencySymbol: string;
  onAddAccount: () => void;
  onAddTransaction: () => void;
  onNavigate: (tab: 'accounts' | 'transactions') => void;
}

export function DashboardView({
  accounts,
  categories,
  transactions,
  accountBalances,
  totalNetBalance,
  currentMonthStats,
  getCategoryExpenseBreakdown,
  currencySymbol,
  onAddAccount,
  onAddTransaction,
  onNavigate,
}: DashboardViewProps) {
  const [breakdownScope, setBreakdownScope] = useState<'month' | 'all'>('month');

  const categoryBreakdown = getCategoryExpenseBreakdown(breakdownScope);
  const totalCategorySpending = categoryBreakdown.reduce((sum, item) => sum + item.total, 0);

  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const recentTransactions = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const monthRatioTotal = currentMonthStats.income + currentMonthStats.expenses;
  const incomeWidth =
    monthRatioTotal > 0 ? (currentMonthStats.income / monthRatioTotal) * 100 : 0;
  const expenseWidth =
    monthRatioTotal > 0 ? (currentMonthStats.expenses / monthRatioTotal) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Top KPI Grid */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Total Net Balance */}
        <div className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113] md:col-span-1">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Total Net Balance
            </span>
            <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
              {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
            {formatAmount(totalNetBalance, currencySymbol)}
          </p>
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={onAddTransaction}
              className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              Transaction
            </button>
            <button
              type="button"
              onClick={onAddAccount}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              Account
            </button>
          </div>
        </div>

        {/* Current Month Income vs Expenses */}
        <div className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113] md:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              {formatMonthLabel(currentMonthStats.month)} Cash Flow
            </span>
            <span
              className={`text-xs font-medium tabular-nums ${
                currentMonthStats.net > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : currentMonthStats.net < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Net {formatAmount(currentMonthStats.net, currencySymbol, { showSign: true })}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div className="rounded-md border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Income
              </div>
              <p className="mt-1.5 text-xl font-semibold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatAmount(currentMonthStats.income, currencySymbol)}
              </p>
            </div>

            <div className="rounded-md border border-zinc-200/80 p-3.5 dark:border-zinc-800/80">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <ArrowUpRight className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                Expenses
              </div>
              <p className="mt-1.5 text-xl font-semibold tracking-tight text-rose-600 dark:text-rose-400 tabular-nums">
                {formatAmount(currentMonthStats.expenses, currencySymbol)}
              </p>
            </div>
          </div>

          {/* Minimalist ratio bar */}
          <div className="mt-4">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800/80">
              {monthRatioTotal > 0 && (
                <>
                  <div
                    className="h-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-500"
                    style={{ width: `${incomeWidth}%` }}
                  />
                  <div
                    className="h-full bg-rose-600 transition-all duration-300 dark:bg-rose-500"
                    style={{ width: `${expenseWidth}%` }}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Middle Section: Category Spending Breakdown & Accounts Snapshot */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        {/* Spending Breakdown */}
        <div className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113] lg:col-span-3">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5 dark:border-zinc-800/80">
            <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Spending Breakdown
            </h2>
            <div className="inline-flex rounded-md border border-zinc-200 p-0.5 text-[11px] dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setBreakdownScope('month')}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  breakdownScope === 'month'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => setBreakdownScope('all')}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  breakdownScope === 'all'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                All Time
              </button>
            </div>
          </div>

          {categoryBreakdown.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No expenses recorded{breakdownScope === 'month' ? ' this month' : ''}
              </p>
              <button
                type="button"
                onClick={onAddTransaction}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Record Expense
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {categoryBreakdown.map((item) => (
                <div key={item.id} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-zinc-800 dark:text-zinc-200">
                        {item.name}
                      </span>
                      <span className="text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                        {item.count} {item.count === 1 ? 'entry' : 'entries'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {item.percentage.toFixed(1)}%
                      </span>
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">
                        {formatAmount(item.total, currencySymbol)}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800/80">
                    <div
                      className="h-full rounded-full bg-rose-600/80 transition-all duration-300 dark:bg-rose-500/80"
                      style={{ width: `${Math.max(item.percentage, 1)}%` }}
                    />
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800/80">
                <span className="text-zinc-500 dark:text-zinc-400">Total Expenses</span>
                <span className="font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatAmount(totalCategorySpending, currencySymbol)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Accounts Overview */}
        <div className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113] lg:col-span-2">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5 dark:border-zinc-800/80">
            <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Accounts</h2>
            {accounts.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                Manage
              </button>
            )}
          </div>

          {accounts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Wallet className="h-5 w-5 text-zinc-400 dark:text-zinc-600" strokeWidth={1.5} />
              <p className="mt-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-300">
                No accounts added yet
              </p>
              <button
                type="button"
                onClick={onAddAccount}
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Account
              </button>
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {accounts.map((acc) => {
                const balance = accountBalances[acc.id] ?? acc.startingBalance;
                return (
                  <li key={acc.id} className="flex items-center justify-between py-3">
                    <div className="min-w-0 pr-3">
                      <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {acc.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {ACCOUNT_TYPE_LABELS[acc.type] ?? 'Other'}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-medium tabular-nums ${
                        balance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-zinc-900 dark:text-zinc-100'
                      }`}
                    >
                      {formatAmount(balance, currencySymbol)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3.5 dark:border-zinc-800/80">
          <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            Recent Transactions
          </h2>
          {transactions.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              View all ({transactions.length})
            </button>
          )}
        </div>

        {recentTransactions.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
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
        ) : (
          <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {recentTransactions.map((tx) => {
              const fromName = accountMap.get(tx.accountId) ?? 'Unknown';
              const toName = tx.toAccountId ? accountMap.get(tx.toAccountId) ?? 'Unknown' : '';
              const catName = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;

              return (
                <li
                  key={tx.id}
                  className="flex items-center justify-between gap-4 py-3 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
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
                      <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                        {tx.type === 'transfer'
                          ? `${fromName} → ${toName}`
                          : catName || (tx.note ? tx.note : 'Uncategorized')}
                      </p>
                      <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                        {formatDisplayDate(tx.date)}
                        {tx.type !== 'transfer' && ` · ${fromName}`}
                        {tx.note && (tx.type === 'transfer' || catName) ? ` · ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 font-medium tabular-nums ${
                      tx.type === 'income'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : tx.type === 'expense'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : tx.type === 'expense' ? '-' : ''}
                    {formatAmount(tx.amount, currencySymbol, { forcePositive: true })}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
