import { useState } from 'react';
import {
  ArrowLeftRight,
  LayoutGrid,
  LogOut,
  Plus,
  Settings,
  Shield,
  Wallet,
} from 'lucide-react';
import { Account, ActiveTab } from './types';
import { useFinanceStore } from './hooks/useFinanceStore';
import { AuthView } from './components/AuthView';
import { DashboardView } from './components/DashboardView';
import { TransactionsView } from './components/TransactionsView';
import { AccountsView } from './components/AccountsView';
import { SettingsView } from './components/SettingsView';
import { AdminView } from './components/AdminView';
import { AccountModal } from './components/AccountModal';
import { TransactionModal } from './components/TransactionModal';

const BASE_NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof LayoutGrid }> = [
  { id: 'dashboard', label: 'Overview', icon: LayoutGrid },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
  { id: 'accounts', label: 'Accounts', icon: Wallet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function App() {
  const store = useFinanceStore();
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [txModalOpen, setTxModalOpen] = useState(false);

  const openNewAccountModal = () => {
    setEditingAccount(null);
    setAccountModalOpen(true);
  };

  const openEditAccountModal = (account: Account) => {
    setEditingAccount(account);
    setAccountModalOpen(true);
  };

  if (store.authStatus === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090b] text-xs text-zinc-400">
        Loading...
      </div>
    );
  }

  if (store.authStatus === 'unauthenticated' || !store.user) {
    return (
      <AuthView
        onLogin={store.login}
        onRegisterVerify={store.registerVerify}
      />
    );
  }

  const isAdmin = store.user.role === 'admin';
  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, { id: 'admin' as ActiveTab, label: 'Admin', icon: Shield }]
    : BASE_NAV_ITEMS;

  const currentTab = !isAdmin && activeTab === 'admin' ? 'dashboard' : activeTab;

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/90 bg-[#09090b]/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-100"
            >
              <span className="h-2 w-2 rounded-full bg-zinc-100" />
              Ledger
            </button>

            {/* Desktop Nav */}
            <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Actions */}
          <div className="flex shrink-0 items-center gap-2">
            <span className="hidden max-w-[180px] truncate text-xs text-zinc-400 lg:inline">
              {store.user.name || store.user.email}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                void store.logout();
              }}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-md border border-zinc-800 p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={() => setTxModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span className="hidden sm:inline">New Entry</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <nav
          aria-label="Mobile"
          className="flex items-center justify-around border-t border-zinc-800/90 px-2 py-1.5 sm:hidden"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                  active ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
        {currentTab === 'dashboard' && (
          <DashboardView
            accounts={store.data.accounts}
            categories={store.data.categories}
            transactions={store.data.transactions}
            accountBalances={store.accountBalances}
            totalNetBalance={store.totalNetBalance}
            currentMonthStats={store.currentMonthStats}
            getCategoryExpenseBreakdown={store.getCategoryExpenseBreakdown}
            currencySymbol={store.data.settings.currencySymbol}
            onAddAccount={openNewAccountModal}
            onAddTransaction={() => setTxModalOpen(true)}
            onNavigate={(tab) => setActiveTab(tab)}
          />
        )}

        {currentTab === 'transactions' && (
          <TransactionsView
            accounts={store.data.accounts}
            categories={store.data.categories}
            transactions={store.data.transactions}
            currencySymbol={store.data.settings.currencySymbol}
            onAddTransaction={() => setTxModalOpen(true)}
            onUpdateTransaction={(id, updates) => void store.updateTransaction(id, updates)}
            onDeleteTransaction={(id) => void store.deleteTransaction(id)}
          />
        )}

        {currentTab === 'accounts' && (
          <AccountsView
            accounts={store.data.accounts}
            transactions={store.data.transactions}
            accountBalances={store.accountBalances}
            totalNetBalance={store.totalNetBalance}
            currencySymbol={store.data.settings.currencySymbol}
            onAddAccount={openNewAccountModal}
            onEditAccount={openEditAccountModal}
            onDeleteAccount={(id) => void store.deleteAccount(id)}
          />
        )}

        {currentTab === 'settings' && (
          <SettingsView
            user={store.user}
            data={store.data}
            onLogout={async () => {
              setActiveTab('dashboard');
              await store.logout();
            }}
            onUpdateProfileName={store.updateProfileName}
            onUpdateSettings={store.updateSettings}
            onAddCategory={store.addCategory}
            onUpdateCategory={store.updateCategory}
            onDeleteCategory={store.deleteCategory}
          />
        )}

        {currentTab === 'admin' && isAdmin && (
          <AdminView
            currentUserId={store.user.id}
            data={store.data}
            onReplaceAllData={store.adminReplaceAllData}
            onClearOwnData={store.adminClearOwnData}
            onRefreshOwnData={store.refreshData}
          />
        )}
      </main>

      {/* Modals */}
      <AccountModal
        open={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          setEditingAccount(null);
        }}
        editingAccount={editingAccount}
        currencySymbol={store.data.settings.currencySymbol}
        onSave={(input) => {
          if (editingAccount) {
            void store.updateAccount(editingAccount.id, input);
          } else {
            void store.addAccount(input);
          }
        }}
      />

      <TransactionModal
        open={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        accounts={store.data.accounts}
        categories={store.data.categories}
        currencySymbol={store.data.settings.currencySymbol}
        onAddCategory={store.addCategory}
        onSave={store.addTransaction}
        onOpenAddAccount={openNewAccountModal}
      />
    </div>
  );
}

export default App;
