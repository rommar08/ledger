import React, { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { Account, Category, Transaction, TransactionType } from '../types';
import { getTodayISO } from '../utils/format';
import { Modal } from './Modal';

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  categories: Category[];
  currencySymbol: string;
  editingTransaction?: Transaction | null;
  onAddCategory: (input: { name: string; type: 'income' | 'expense' }) => Promise<Category>;
  onSave: (input: {
    type: TransactionType;
    amount: number;
    date: string;
    accountId: string;
    toAccountId?: string;
    categoryId?: string;
    note?: string;
  }) => Promise<unknown> | void;
  onOpenAddAccount?: () => void;
}

export function TransactionModal({
  open,
  onClose,
  accounts,
  categories,
  currencySymbol,
  editingTransaction,
  onAddCategory,
  onSave,
  onOpenAddAccount,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTransaction) {
      setType(editingTransaction.type);
      setAmount(editingTransaction.amount.toFixed(2));
      setDate(editingTransaction.date);
      setAccountId(editingTransaction.accountId);
      setToAccountId(editingTransaction.toAccountId ?? '');
      setCategoryId(editingTransaction.categoryId ?? '');
      setNote(editingTransaction.note ?? '');
    } else {
      setType('expense');
      setAmount('');
      setDate(getTodayISO());
      setAccountId(accounts[0]?.id ?? '');
      setToAccountId(accounts[1]?.id ?? '');
      setCategoryId('');
      setNote('');
    }
    setCreatingCategory(false);
    setNewCategoryName('');
    setError('');
  }, [open, editingTransaction, accounts]);

  const filteredCategories = useMemo(() => {
    if (type === 'transfer') return [];
    return categories.filter((c) => c.type === type);
  }, [categories, type]);

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    setCategoryId('');
    setCreatingCategory(false);
    setNewCategoryName('');
    setError('');
    if (nextType === 'transfer' && accounts.length >= 2) {
      if (!toAccountId || toAccountId === accountId) {
        const other = accounts.find((a) => a.id !== accountId);
        if (other) setToAccountId(other.id);
      }
    }
  };

  const handleCreateCategoryInline = async () => {
    const clean = newCategoryName.trim();
    if (!clean || type === 'transfer') return;
    const existing = categories.find(
      (c) => c.type === type && c.name.toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      setCategoryId(existing.id);
    } else {
      const created = await onAddCategory({ name: clean, type });
      setCategoryId(created.id);
    }
    setNewCategoryName('');
    setCreatingCategory(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (!date) {
      setError('Select a date.');
      return;
    }
    if (!accountId) {
      setError('Select an account.');
      return;
    }
    if (type === 'transfer') {
      if (!toAccountId) {
        setError('Select a destination account.');
        return;
      }
      if (toAccountId === accountId) {
        setError('Source and destination accounts must be different.');
        return;
      }
    }

    onSave({
      type,
      amount: parsedAmount,
      date,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      categoryId: type === 'transfer' ? undefined : categoryId || undefined,
      note: note.trim() || undefined,
    });
    onClose();
  };

  if (accounts.length === 0) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="No Accounts Available"
        description="You need at least one account before recording a transaction."
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Add a cash wallet, bank account, or e-wallet first so transactions can automatically update your balances.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Close
            </button>
            {onOpenAddAccount && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAddAccount();
                }}
                className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                Add Account
              </button>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingTransaction ? 'Edit Transaction' : 'Record Transaction'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Type Segmented Control */}
        <div className="grid grid-cols-3 gap-1 rounded-md border border-zinc-200 p-1 dark:border-zinc-800">
          {(['expense', 'income', 'transfer'] as TransactionType[]).map((t) => {
            const active = type === t;
            let activeStyle =
              'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900';
            if (active && t === 'income') {
              activeStyle = 'bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-400 dark:border dark:border-emerald-500/30';
            } else if (active && t === 'expense') {
              activeStyle = 'bg-rose-600 text-white dark:bg-rose-500/20 dark:text-rose-400 dark:border dark:border-rose-500/30';
            }
            return (
              <button
                key={t}
                type="button"
                onClick={() => handleTypeChange(t)}
                className={`rounded py-1.5 text-xs font-medium capitalize transition-colors ${
                  active
                    ? activeStyle
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="tx-amount"
              className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Amount
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-zinc-400 tabular-nums">
                {currencySymbol}
              </span>
              <input
                id="tx-amount"
                type="number"
                step="0.01"
                min="0.01"
                autoFocus
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setError('');
                }}
                className="w-full rounded-md border border-zinc-200 bg-transparent py-2 pl-9 pr-3 text-sm text-zinc-900 tabular-nums placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="tx-date"
              className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Date
            </label>
            <input
              id="tx-date"
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError('');
              }}
              className="w-full rounded-md border border-zinc-200 bg-transparent px-3 py-2 text-sm text-zinc-900 tabular-nums focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:focus:border-zinc-500"
            />
          </div>
        </div>

        {/* Account Selection */}
        <div className={type === 'transfer' ? 'grid grid-cols-2 gap-3' : ''}>
          <div>
            <label
              htmlFor="tx-account"
              className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              {type === 'transfer' ? 'From Account' : 'Account'}
            </label>
            <select
              id="tx-account"
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setError('');
              }}
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-500"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          {type === 'transfer' && (
            <div>
              <label
                htmlFor="tx-to-account"
                className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                To Account
              </label>
              {accounts.length < 2 ? (
                <p className="rounded-md border border-zinc-200 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
                  Add a second account to transfer.
                </p>
              ) : (
                <select
                  id="tx-to-account"
                  value={toAccountId}
                  onChange={(e) => {
                    setToAccountId(e.target.value);
                    setError('');
                  }}
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-500"
                >
                  <option value="">Select destination</option>
                  {accounts
                    .filter((acc) => acc.id !== accountId)
                    .map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}
        </div>

        {/* Category (Income / Expense only) */}
        {type !== 'transfer' && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="tx-category"
                className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Category
              </label>
              <button
                type="button"
                onClick={() => setCreatingCategory((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                <Plus className="h-3 w-3" />
                {creatingCategory ? 'Cancel new' : 'New category'}
              </button>
            </div>

            {creatingCategory ? (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleCreateCategoryInline();
                    }
                  }}
                  placeholder={`New ${type} category name`}
                  className="flex-1 rounded-md border border-zinc-200 bg-transparent px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                />
                <button
                  type="button"
                  onClick={handleCreateCategoryInline}
                  className="rounded-md border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Add
                </button>
              </div>
            ) : (
              <select
                id="tx-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-500"
              >
                <option value="">
                  {filteredCategories.length === 0
                    ? 'No categories yet (optional)'
                    : 'Uncategorized'}
                </option>
                {filteredCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Note */}
        <div>
          <label
            htmlFor="tx-note"
            className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
          >
            Note <span className="font-normal text-zinc-400">(optional)</span>
          </label>
          <input
            id="tx-note"
            type="text"
            maxLength={120}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Short description"
            className="w-full rounded-md border border-zinc-200 bg-transparent px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-600 dark:focus:border-zinc-500"
          />
        </div>

        {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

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
            disabled={type === 'transfer' && accounts.length < 2}
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {editingTransaction ? 'Save Changes' : 'Record Transaction'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
