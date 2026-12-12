import { useState } from 'react';
import { Pencil, Plus, Trash2, Wallet } from 'lucide-react';
import { Account, Transaction } from '../types';
import { ACCOUNT_TYPE_LABELS, formatAmount } from '../utils/format';

interface AccountsViewProps {
  accounts: Account[];
  transactions: Transaction[];
  accountBalances: Record<string, number>;
  totalNetBalance: number;
  currencySymbol: string;
  onAddAccount: () => void;
  onEditAccount: (account: Account) => void;
  onDeleteAccount: (id: string) => void;
}

export function AccountsView({
  accounts,
  transactions,
  accountBalances,
  totalNetBalance,
  currencySymbol,
  onAddAccount,
  onEditAccount,
  onDeleteAccount,
}: AccountsViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const countAccountTransactions = (accountId: string) =>
    transactions.filter((tx) => tx.accountId === accountId || tx.toAccountId === accountId).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Accounts
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Net Balance:{' '}
            <span className="font-medium text-zinc-900 dark:text-zinc-100 tabular-nums">
              {formatAmount(totalNetBalance, currencySymbol)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={onAddAccount}
          className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          Add Account
        </button>
      </div>

      {accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-zinc-200 bg-white px-6 py-16 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <Wallet className="h-6 w-6 text-zinc-400 dark:text-zinc-600" strokeWidth={1.5} />
          <p className="mt-3 text-sm font-medium text-zinc-700 dark:text-zinc-300">
            No accounts added yet
          </p>
          <button
            type="button"
            onClick={onAddAccount}
            className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add First Account
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => {
            const currentBalance = accountBalances[acc.id] ?? acc.startingBalance;
            const txCount = countAccountTransactions(acc.id);
            const isConfirming = confirmDeleteId === acc.id;

            return (
              <div
                key={acc.id}
                className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111113]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                        {ACCOUNT_TYPE_LABELS[acc.type] ?? 'Other'}
                      </span>
                      <h3 className="mt-2 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {acc.name}
                      </h3>
                    </div>

                    {!isConfirming && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditAccount(acc)}
                          aria-label={`Edit ${acc.name}`}
                          className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(acc.id)}
                          aria-label={`Delete ${acc.name}`}
                          className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <p
                    className={`mt-4 text-2xl font-semibold tracking-tight tabular-nums ${
                      currentBalance < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-zinc-900 dark:text-zinc-50'
                    }`}
                  >
                    {formatAmount(currentBalance, currencySymbol)}
                  </p>
                </div>

                {isConfirming ? (
                  <div className="mt-4 rounded-md border border-rose-500/30 bg-rose-500/5 p-3">
                    <p className="text-xs text-rose-700 dark:text-rose-300">
                      Delete this account
                      {txCount > 0 ? ` and its ${txCount} linked transaction${txCount === 1 ? '' : 's'}` : ''}?
                    </p>
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteAccount(acc.id);
                          setConfirmDeleteId(null);
                        }}
                        className="rounded bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3 text-[11px] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400 tabular-nums">
                    <span>Starting: {formatAmount(acc.startingBalance, currencySymbol)}</span>
                    <span>
                      {txCount} {txCount === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
