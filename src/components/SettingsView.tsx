import React, { useEffect, useState } from 'react';
import { Check, LogOut, Pencil, Plus, Trash2, X } from 'lucide-react';
import { AppSettings, AuthUser, Category, CategoryType, FinanceData } from '../types';
import { CURRENCY_PRESETS } from '../utils/format';

interface SettingsViewProps {
  user: AuthUser;
  data: FinanceData;
  onLogout: () => Promise<void>;
  onUpdateProfileName: (name: string) => Promise<void>;
  onUpdateSettings: (partial: Partial<AppSettings>) => Promise<void> | void;
  onAddCategory: (input: { name: string; type: CategoryType }) => Promise<Category>;
  onUpdateCategory: (id: string, name: string) => Promise<void> | void;
  onDeleteCategory: (id: string) => Promise<void> | void;
}

export function SettingsView({
  user,
  data,
  onLogout,
  onUpdateProfileName,
  onUpdateSettings,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(user.name);
  const [savingName, setSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);

  useEffect(() => {
    setDisplayName(user.name);
  }, [user.name]);
  const [customCurrency, setCustomCurrency] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryType, setNewCategoryType] = useState<CategoryType>('expense');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setNameSaved(false);
    try {
      await onUpdateProfileName(displayName.trim());
      setNameSaved(true);
    } finally {
      setSavingName(false);
    }
  };

  const handleCustomCurrencyApply = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customCurrency.trim();
    if (!trimmed) return;
    void onUpdateSettings({ currencySymbol: trimmed.slice(0, 4) });
    setCustomCurrency('');
  };

  const handleAddCategorySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    void onAddCategory({ name: clean, type: newCategoryType });
    setNewCategoryName('');
  };

  const expenseCategories = data.categories.filter((c) => c.type === 'expense');
  const incomeCategories = data.categories.filter((c) => c.type === 'income');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Settings</h1>
          <p className="text-xs text-zinc-400">
            Signed in as <span className="font-medium text-zinc-200">{user.email}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>

      {/* Account Profile Name */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-100">Account</h2>
          {nameSaved && <span className="text-xs text-emerald-400">Saved</span>}
        </div>
        <form onSubmit={handleProfileSave} className="mt-4 flex flex-wrap items-end gap-2.5">
          <div className="min-w-[220px] flex-1">
            <label
              htmlFor="profile-name"
              className="mb-1.5 block text-xs font-medium text-zinc-400"
            >
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={80}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setNameSaved(false);
              }}
              placeholder="Enter your name"
              className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={savingName}
            className="rounded-md bg-zinc-100 px-3.5 py-1.5 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50"
          >
            {savingName ? 'Saving...' : 'Save Name'}
          </button>
        </form>
      </section>

      {/* Currency */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-zinc-100">Currency</h2>
          <span className="text-xs text-zinc-400">
            Active:{' '}
            <span className="font-semibold text-zinc-100">{data.settings.currencySymbol}</span>
          </span>
        </div>

        <div className="mt-4 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
          {CURRENCY_PRESETS.map((preset) => {
            const active = data.settings.currencySymbol === preset.symbol;
            return (
              <button
                key={preset.symbol}
                type="button"
                title={preset.label}
                onClick={() => void onUpdateSettings({ currencySymbol: preset.symbol })}
                className={`rounded-md border px-2 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'border-zinc-100 bg-zinc-100 text-zinc-900'
                    : 'border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {preset.symbol.trim()}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleCustomCurrencyApply} className="mt-3 flex max-w-xs gap-2">
          <input
            type="text"
            maxLength={4}
            value={customCurrency}
            onChange={(e) => setCustomCurrency(e.target.value)}
            placeholder="Custom symbol"
            className="flex-1 rounded-md border border-zinc-800 bg-transparent px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            className="rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
          >
            Apply
          </button>
        </form>
      </section>

      {/* Categories Management */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5">
        <div className="border-b border-zinc-800/80 pb-3.5">
          <h2 className="text-sm font-medium text-zinc-100">Categories</h2>
        </div>

        <form onSubmit={handleAddCategorySubmit} className="mt-4 flex flex-wrap gap-2">
          <select
            value={newCategoryType}
            onChange={(e) => setNewCategoryType(e.target.value as CategoryType)}
            className="rounded-md border border-zinc-800 bg-[#111113] px-3 py-1.5 text-xs text-zinc-200 focus:border-zinc-500 focus:outline-none"
          >
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Category name"
            className="min-w-[200px] flex-1 rounded-md border border-zinc-800 bg-transparent px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Category
          </button>
        </form>

        {data.categories.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400">No categories created yet.</p>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            {[
              { title: 'Expense Categories', list: expenseCategories, accent: 'text-rose-400' },
              { title: 'Income Categories', list: incomeCategories, accent: 'text-emerald-400' },
            ].map((group) => (
              <div key={group.title}>
                <h3 className={`text-[11px] font-medium uppercase tracking-wider ${group.accent}`}>
                  {group.title} ({group.list.length})
                </h3>
                {group.list.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-500">None yet</p>
                ) : (
                  <ul className="mt-2 divide-y divide-zinc-800/80 rounded-md border border-zinc-800">
                    {group.list.map((cat) => (
                      <li
                        key={cat.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        {editingCatId === cat.id ? (
                          <div className="flex flex-1 items-center gap-1.5">
                            <input
                              type="text"
                              value={editingCatName}
                              onChange={(e) => setEditingCatName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  void onUpdateCategory(cat.id, editingCatName);
                                  setEditingCatId(null);
                                } else if (e.key === 'Escape') {
                                  setEditingCatId(null);
                                }
                              }}
                              className="flex-1 rounded border border-zinc-700 bg-transparent px-2 py-1 text-xs text-zinc-100 focus:border-zinc-500 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                void onUpdateCategory(cat.id, editingCatName);
                                setEditingCatId(null);
                              }}
                              aria-label="Save category"
                              className="p-1 text-emerald-400 hover:text-emerald-300"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCatId(null)}
                              aria-label="Cancel rename"
                              className="p-1 text-zinc-400 hover:text-zinc-200"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="truncate text-zinc-200">{cat.name}</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCatId(cat.id);
                                  setEditingCatName(cat.name);
                                }}
                                aria-label={`Rename ${cat.name}`}
                                className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onDeleteCategory(cat.id)}
                                aria-label={`Delete ${cat.name}`}
                                className="rounded p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
