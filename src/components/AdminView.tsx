import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Pencil,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  UserX,
  X,
} from 'lucide-react';
import { AdminOverview, FinanceData } from '../types';
import { api } from '../utils/api';
import { formatDisplayDate } from '../utils/format';
import { exportCSV, exportJSON, parseCSVImport, parseJSONImport } from '../utils/io';

interface AdminViewProps {
  currentUserId: string;
  data: FinanceData;
  onReplaceAllData: (nextData: FinanceData) => Promise<void>;
  onClearOwnData: () => Promise<void>;
  onRefreshOwnData: () => Promise<void>;
}

export function AdminView({
  currentUserId,
  data,
  onReplaceAllData,
  onClearOwnData,
  onRefreshOwnData,
}: AdminViewProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUserName, setEditingUserName] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    userId: string;
    action: 'delete' | 'clear';
  } | null>(null);
  const [confirmOwnReset, setConfirmOwnReset] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminOverview();
      setOverview(res);
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to load admin overview.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    if (!q) return overview.users;
    return overview.users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
    );
  }, [overview, search]);

  const handleSaveUserName = async (userId: string) => {
    try {
      await api.adminUpdateUserName(userId, editingUserName.trim());
      setEditingUserId(null);
      setStatusMessage({ kind: 'success', text: 'Updated user name.' });
      if (userId === currentUserId) {
        await onRefreshOwnData();
      }
      await loadOverview();
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to update name.',
      });
    }
  };

  const handleDeleteUser = async (userId: string, email: string) => {
    try {
      await api.adminDeleteUser(userId);
      setConfirmAction(null);
      setStatusMessage({ kind: 'success', text: `Removed user ${email}.` });
      await loadOverview();
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove user.',
      });
    }
  };

  const handleClearUserData = async (userId: string, email: string) => {
    try {
      await api.adminClearUserData(userId);
      setConfirmAction(null);
      setStatusMessage({ kind: 'success', text: `Cleared all ledger data for ${email}.` });
      if (userId === currentUserId) {
        await onRefreshOwnData();
      }
      await loadOverview();
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear user data.',
      });
    }
  };

  const handleExportUser = async (userId: string) => {
    try {
      const res = await api.adminExportUser(userId);
      exportJSON(res.data);
      setStatusMessage({ kind: 'success', text: `Exported JSON backup for ${res.email}.` });
    } catch (err) {
      setStatusMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Export failed.',
      });
    }
  };

  const handleJSONImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const result = parseJSONImport(text);
    if (!result.ok) {
      setStatusMessage({ kind: 'error', text: result.error });
      return;
    }
    await onReplaceAllData(result.data);
    await loadOverview();
    setStatusMessage({
      kind: 'success',
      text: `Restored ${result.data.accounts.length} accounts and ${result.data.transactions.length} transactions.`,
    });
  };

  const handleCSVImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const result = parseCSVImport(text, data);
    if (!result.ok) {
      setStatusMessage({ kind: 'error', text: result.error });
      return;
    }
    await onReplaceAllData(result.data);
    await loadOverview();
    setStatusMessage({
      kind: 'success',
      text: `Imported ${result.importedCount} transaction${result.importedCount === 1 ? '' : 's'} from CSV.`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-zinc-300" strokeWidth={1.75} />
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">Admin</h1>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {statusMessage && (
        <div
          className={`rounded-md border px-3.5 py-2.5 text-xs ${
            statusMessage.kind === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* System Stats */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Users', value: overview?.stats.totalUsers ?? 0 },
          { label: 'Accounts', value: overview?.stats.totalAccounts ?? 0 },
          { label: 'Transactions', value: overview?.stats.totalTransactions ?? 0 },
          { label: 'Active Sessions', value: overview?.stats.activeSessions ?? 0 },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-lg border border-zinc-800 bg-[#111113] p-4"
          >
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              {stat.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-100 tabular-nums">
              {stat.value}
            </p>
          </div>
        ))}
      </section>

      {/* Users Management */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-medium text-zinc-100">Users</h2>
            <span className="rounded border border-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
              {overview?.users.length ?? 0}
            </span>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search users..."
              className="w-full rounded-md border border-zinc-800 bg-transparent py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>
        </div>

        {loading && !overview ? (
          <p className="py-10 text-center text-xs text-zinc-500">Loading users...</p>
        ) : filteredUsers.length === 0 ? (
          <p className="py-10 text-center text-xs text-zinc-500">No users found.</p>
        ) : (
          <ul className="mt-1 divide-y divide-zinc-800/80">
            {filteredUsers.map((u) => {
              const isSelf = u.id === currentUserId;
              const isAdmin = u.role === 'admin';
              const isConfirmingThis = confirmAction?.userId === u.id;
              const isEditingThis = editingUserId === u.id;

              return (
                <li
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    {isEditingThis ? (
                      <div className="flex max-w-sm items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={80}
                          autoFocus
                          value={editingUserName}
                          onChange={(e) => setEditingUserName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveUserName(u.id);
                            else if (e.key === 'Escape') setEditingUserId(null);
                          }}
                          placeholder="Display name"
                          className="flex-1 rounded border border-zinc-700 bg-transparent px-2.5 py-1 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveUserName(u.id)}
                          aria-label="Save user name"
                          className="rounded border border-zinc-700 p-1 text-emerald-400 hover:bg-zinc-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingUserId(null)}
                          aria-label="Cancel rename"
                          className="rounded border border-zinc-700 p-1 text-zinc-400 hover:bg-zinc-800"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        {u.name && (
                          <span className="truncate font-semibold text-zinc-100">{u.name}</span>
                        )}
                        <span
                          className={`truncate ${
                            u.name ? 'text-zinc-400' : 'font-medium text-zinc-100'
                          }`}
                        >
                          {u.email}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                            isAdmin
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              : 'border-zinc-800 text-zinc-400'
                          }`}
                        >
                          {u.role}
                        </span>
                      </div>
                    )}
                    <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                      Joined {formatDisplayDate(u.createdAt.slice(0, 10))} · {u.accountCount}{' '}
                      {u.accountCount === 1 ? 'account' : 'accounts'} · {u.transactionCount}{' '}
                      {u.transactionCount === 1 ? 'transaction' : 'transactions'}
                    </p>
                  </div>

                  {isConfirmingThis ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          confirmAction.action === 'delete'
                            ? void handleDeleteUser(u.id, u.email)
                            : void handleClearUserData(u.id, u.email)
                        }
                        className="rounded bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700"
                      >
                        {confirmAction.action === 'delete' ? 'Confirm Remove' : 'Confirm Clear'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction(null)}
                        className="rounded border border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmAction(null);
                          setEditingUserId(u.id);
                          setEditingUserName(u.name || '');
                        }}
                        title="Edit user name"
                        className="inline-flex items-center gap-1 rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:bg-zinc-800"
                      >
                        <Pencil className="h-3 w-3" />
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportUser(u.id)}
                        title="Export user JSON"
                        className="inline-flex items-center gap-1 rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:bg-zinc-800"
                      >
                        <Download className="h-3 w-3" />
                        Export
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction({ userId: u.id, action: 'clear' })}
                        title="Clear user ledger data"
                        className="inline-flex items-center gap-1 rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 transition-colors hover:bg-zinc-800"
                      >
                        <Trash2 className="h-3 w-3" />
                        Clear Data
                      </button>
                      {!isSelf && !isAdmin && (
                        <button
                          type="button"
                          onClick={() => setConfirmAction({ userId: u.id, action: 'delete' })}
                          title="Remove user"
                          className="inline-flex items-center gap-1 rounded border border-rose-500/30 px-2 py-1 text-[11px] text-rose-400 transition-colors hover:bg-rose-500/10"
                        >
                          <UserX className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Backup & Export (Admin Only) */}
      <section className="rounded-lg border border-zinc-800 bg-[#111113] p-5">
        <div className="border-b border-zinc-800/80 pb-3.5">
          <h2 className="text-sm font-medium text-zinc-100">Backup & Export</h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-md border border-zinc-800 p-4">
            <h3 className="text-xs font-semibold text-zinc-100">JSON Backup</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  exportJSON(data);
                  setStatusMessage({ kind: 'success', text: 'Exported JSON backup.' });
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Import JSON
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleJSONImport}
                className="hidden"
              />
            </div>
          </div>

          <div className="rounded-md border border-zinc-800 p-4">
            <h3 className="text-xs font-semibold text-zinc-100">CSV Transactions</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  exportCSV(data);
                  setStatusMessage({ kind: 'success', text: 'Exported CSV transactions.' });
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Import CSV
              </button>
              <input
                ref={csvInputRef}
                type="file"
                accept="text/csv,.csv"
                onChange={handleCSVImport}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* Reset Admin Ledger Data */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800/80 pt-4">
          <p className="text-xs font-medium text-zinc-200">Reset Admin Ledger Data</p>

          {confirmOwnReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onClearOwnData();
                  await loadOverview();
                  setConfirmOwnReset(false);
                  setStatusMessage({ kind: 'success', text: 'Admin ledger data cleared.' });
                }}
                className="rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmOwnReset(false)}
                className="rounded-md border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmOwnReset(true)}
              className="rounded-md border border-rose-500/30 px-3 py-1.5 text-xs font-medium text-rose-400 transition-colors hover:bg-rose-500/10"
            >
              Reset All Data
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
