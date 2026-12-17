import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeftRight, BarChart3, Home, MoreHorizontal, Sparkles } from 'lucide-react';
import { db, ensureSystemCategories, processDueInvestments, processDueRecurring, requestPersistentStorage, type TransactionRecord } from './db/schema';
import { HomeTab } from './components/HomeTab';
import { TransactionsTab } from './components/TransactionsTab';
import { InsightsView } from './components/InsightsView';
import { MoreTab, type MoreSection } from './components/MoreTab';
import { NeroAiTab } from './components/NeroAiTab';
import { TransactionModal } from './components/TransactionModal';
import { AccountDetailView } from './components/AccountDetailView';
import type { AlertActionType } from './utils/alerts';

type TabId = 'home' | 'transactions' | 'nero' | 'insights' | 'more';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [moreSection, setMoreSection] = useState<MoreSection>('menu');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);

  useEffect(() => {
    void requestPersistentStorage();
    void ensureSystemCategories()
      .then(() => processDueRecurring())
      .then(() => processDueInvestments());
  }, []);

  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const budgets = useLiveQuery(() => db.budgets.toArray(), [], []);

  const openAddTx = () => {
    setEditingTx(null);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: TransactionRecord) => {
    setEditingTx(tx);
    setTxModalOpen(true);
  };

  const goToMoreSection = (section: MoreSection) => {
    setMoreSection(section);
    setActiveTab('more');
  };

  const handleAlertAction = (action: AlertActionType) => {
    if (action === 'pay_emi') goToMoreSection('loans');
    else if (action === 'update_nav') goToMoreSection('investments');
    else if (action === 'export_backup') goToMoreSection('settings');
    else if (action === 'view_budgets') goToMoreSection('budgets');
    else if (action === 'view_accounts') goToMoreSection('accounts');
  };

  return (
    <div className="min-h-dvh bg-[#FAF8F5] text-[#1C1917] overflow-x-hidden">
      <main className="mx-auto max-w-lg px-4 pt-6">
        {activeTab === 'home' && selectedAccountId !== null && accounts.find((a) => a.id === selectedAccountId) ? (
          <AccountDetailView
            account={accounts.find((a) => a.id === selectedAccountId)!}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            onBack={() => setSelectedAccountId(null)}
            onAddTransaction={openAddTx}
          />
        ) : activeTab === 'home' && (
          <HomeTab
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            onOpenAddTx={openAddTx}
            onGoToAccounts={() => goToMoreSection('accounts')}
            onGoToTransactions={() => setActiveTab('transactions')}
            onGoToBudgets={() => goToMoreSection('budgets')}
            onSelectAccount={(id) => setSelectedAccountId(id)}
            onNavigateAlertAction={handleAlertAction}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsTab
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            onOpenAddTx={openAddTx}
            onEditTx={openEditTx}
          />
        )}

        {activeTab === 'nero' && <NeroAiTab />}

        {activeTab === 'insights' && (
          <InsightsView
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            onBack={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'more' && (
          <MoreTab
            key={moreSection}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            budgets={budgets}
            initialSection={moreSection}
            onSelectAccount={(id) => {
              setSelectedAccountId(id);
              setActiveTab('home');
            }}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E8E3DC] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-lg grid grid-cols-5 h-16">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
              { id: 'nero', label: 'NERO AI', icon: Sparkles },
              { id: 'insights', label: 'Insights', icon: BarChart3 },
              { id: 'more', label: 'More', icon: MoreHorizontal },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'more') setMoreSection('menu');
                  setActiveTab(tab.id);
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition ${
                  isActive ? 'text-[#1B4332]' : 'text-[#78716C] hover:text-[#1C1917]'
                }`}
              >
                <Icon size={20} strokeWidth={isActive ? 2.4 : 2} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <TransactionModal
        isOpen={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        accounts={accounts}
        categories={categories}
        editingTx={editingTx}
        onGoToAccounts={() => goToMoreSection('accounts')}
      />
    </div>
  );
}

export default App;
