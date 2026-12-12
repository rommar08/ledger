import React, { useEffect, useState } from 'react';
import { Account, AccountType } from '../types';
import { ACCOUNT_TYPE_LABELS } from '../utils/format';
import { Modal } from './Modal';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  editingAccount?: Account | null;
  currencySymbol: string;
  onSave: (input: { name: string; type: AccountType; startingBalance: number }) => void;
}

const ACCOUNT_TYPES: AccountType[] = ['cash', 'bank', 'ewallet', 'savings', 'credit', 'other'];

export function AccountModal({
  open,
  onClose,
  editingAccount,
  currencySymbol,
  onSave,
}: AccountModalProps) {
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [startingBalance, setStartingBalance] = useState('0.00');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      if (editingAccount) {
        setName(editingAccount.name);
        setType(editingAccount.type);
        setStartingBalance(editingAccount.startingBalance.toFixed(2));
      } else {
        setName('');
        setType('bank');
        setStartingBalance('0.00');
      }
      setError('');
    }
  }, [open, editingAccount]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Account name is required.');
      return;
    }
    const parsedBalance = parseFloat(startingBalance);
    if (!Number.isFinite(parsedBalance)) {
      setError('Enter a valid starting balance.');
      return;
    }
    onSave({
      name: trimmed,
      type,
      startingBalance: parsedBalance,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingAccount ? 'Edit Account' : 'Add Account'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="account-name"
            className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Account Name
          </label>
          <input
            id="account-name"
            type="text"
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder="e.g., Main Checking, Cash Wallet"
            className="w-full rounded-md border border-zinc-200 bg-transparent px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-500"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Account Type
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {ACCOUNT_TYPES.map((item) => {
              const active = type === item;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => setType(item)}
                  className={`rounded-md border px-2.5 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                      : 'border-zinc-200 bg-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-200'
                  }`}
                >
                  {ACCOUNT_TYPE_LABELS[item]}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="account-balance"
            className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Starting Balance
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400 tabular-nums">
              {currencySymbol}
            </span>
            <input
              id="account-balance"
              type="number"
              step="0.01"
              value={startingBalance}
              onChange={(e) => {
                setStartingBalance(e.target.value);
                setError('');
              }}
              className="w-full rounded-md border border-zinc-200 bg-transparent py-2 pl-9 pr-3 text-sm text-zinc-900 tabular-nums focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:focus:border-zinc-500"
            />
          </div>
        </div>

        {error && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {editingAccount ? 'Save Changes' : 'Add Account'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
