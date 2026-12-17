import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeftRight, Home, MoreHorizontal, PieChart } from 'lucide-react';
import { db, ensureSystemCategories, processDueRecurring, requestPersistentStorage, type TransactionRecord } from './db/schema';
import { HomeTab } from './components/HomeTab';
import { TransactionsTab } from './components/TransactionsTab';
import { BudgetTab } from './components/BudgetTab';
import { MoreTab, type MoreSection } from './components/MoreTab';
import { TransactionModal } from './components/TransactionModal';

type TabId = 'home' | 'transactions' | 'budget' | 'more';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [moreSection, setMoreSection] = useState<MoreSection>('menu');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);

  useEffect(() => {
    void requestPersistentStorage();
    void ensureSystemCategories().then(() => processDueRecurring());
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

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917]">
      <main className="mx-auto max-w-lg px-4 pt-5">
        {activeTab === 'home' && (
          <HomeTab
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            onOpenAddTx={openAddTx}
            onGoToAccounts={() => goToMoreSection('accounts')}
            onGoToTransactions={() => setActiveTab('transactions')}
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

        {activeTab === 'budget' && (
          <BudgetTab
            categories={categories}
            transactions={transactions}
            budgets={budgets}
            onGoToCategories={() => goToMoreSection('categories')}
          />
        )}

        {activeTab === 'more' && (
          <MoreTab
            key={moreSection}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            initialSection={moreSection}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E8E3DC] pb-safe">
        <div className="mx-auto max-w-lg grid grid-cols-4 h-16">
          {(
            [
              { id: 'home', label: 'Home', icon: Home },
              { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight },
              { id: 'budget', label: 'Budget', icon: PieChart },
              { id: 'more', label: 'More', icon: MoreHorizontal },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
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
