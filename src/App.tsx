import { useCallback, useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { ArrowLeftRight, BarChart3, ChevronLeft, Home, MoreHorizontal, Sparkles } from 'lucide-react';
import { db, ensureSystemCategories, requestPersistentStorage, type TransactionRecord } from './db/schema';
import { HomeTab } from './components/HomeTab';
import { TransactionsTab } from './components/TransactionsTab';
import { InsightsView } from './components/InsightsView';
import { MoreTab, type MoreSection } from './components/MoreTab';
import { NeroAiTab } from './components/NeroAiTab';
import { TransactionModal } from './components/TransactionModal';
import { AccountDetailView } from './components/AccountDetailView';
import { UndoToastHost } from './components/UndoToast';
import { MigrationNotice } from './components/MigrationNotice';
import { AppLockGate, hasPinLock } from './components/AppLockGate';
import { scanAllAlerts, getAlertPreferences } from './utils/alerts';
import { syncNativeReminderNotification } from './utils/nativeNotifications';
import { hapticTap } from './utils/haptics';
import { runTopBackHandler } from './utils/backStack';
import type { AlertActionType } from './utils/alerts';

type TabId = 'home' | 'transactions' | 'nero' | 'insights' | 'more';

interface NavSnapshot {
  tab: TabId;
  moreSection: MoreSection;
  selectedAccountId: number | null;
  txModalOpen: boolean;
}

const ROOT_NAV: NavSnapshot = {
  tab: 'home',
  moreSection: 'menu',
  selectedAccountId: null,
  txModalOpen: false,
};

function isSameNav(a: NavSnapshot, b: NavSnapshot): boolean {
  return (
    a.tab === b.tab &&
    a.moreSection === b.moreSection &&
    a.selectedAccountId === b.selectedAccountId &&
    a.txModalOpen === b.txModalOpen
  );
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [moreSection, setMoreSection] = useState<MoreSection>('menu');
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRecord | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [edgeSwipePx, setEdgeSwipePx] = useState(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [isLocked, setIsLocked] = useState<boolean>(() => hasPinLock());
  const hiddenAtRef = useRef<number | null>(null);
  const splashHiddenRef = useRef(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];
    const onShow = () => {
      if (cancelled) return;
      setKeyboardOpen(true);
      window.dispatchEvent(new CustomEvent('mm-keyboard-open', { detail: true }));
    };
    const onHide = () => {
      if (cancelled) return;
      setKeyboardOpen(false);
      window.dispatchEvent(new CustomEvent('mm-keyboard-open', { detail: false }));
    };
    void Promise.all([
      Keyboard.addListener('keyboardWillShow', onShow),
      Keyboard.addListener('keyboardDidShow', onShow),
      Keyboard.addListener('keyboardWillHide', onHide),
      Keyboard.addListener('keyboardDidHide', onHide),
    ]).then((list) => {
      if (cancelled) {
        for (const h of list) void h.remove().catch(() => {});
      } else {
        handles.push(...list);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
      for (const h of handles) void h.remove().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        if (hasPinLock() && hiddenAtRef.current && Date.now() - hiddenAtRef.current > 30000) {
          setIsLocked(true);
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const prefs = getAlertPreferences();
    if (!prefs.browserAlertsEnabled) return;
    scanAllAlerts()
      .then((alerts) =>
        syncNativeReminderNotification(alerts, true, prefs.reminderTime || '09:00')
      )
      .catch(() => {});
  }, []);

  const navRef = useRef<NavSnapshot>(ROOT_NAV);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  navRef.current = { tab: activeTab, moreSection, selectedAccountId, txModalOpen };

  const applyNav = useCallback((next: NavSnapshot) => {
    setActiveTab(next.tab);
    setMoreSection(next.moreSection);
    setSelectedAccountId(next.selectedAccountId);
    setTxModalOpen(next.txModalOpen);
    if (!next.txModalOpen) setEditingTx(null);
  }, []);

  const pushNav = useCallback(
    (patch: Partial<NavSnapshot>) => {
      const prev = navRef.current;
      const next: NavSnapshot = { ...prev, ...patch };
      if (isSameNav(prev, next)) return;
      applyNav(next);
      window.history.pushState({ mmNav: next }, '');
    },
    [applyNav]
  );

  const canGoBack =
    txModalOpen ||
    selectedAccountId !== null ||
    (activeTab === 'more' && moreSection !== 'menu') ||
    activeTab !== 'home';

  const handleBack = useCallback(() => {
    if (runTopBackHandler()) return;
    const cur = navRef.current;
    if (cur.txModalOpen) {
      if (window.history.state?.mmNav) {
        window.history.back();
      } else {
        applyNav({ ...cur, txModalOpen: false });
      }
      return;
    }
    if (cur.selectedAccountId !== null) {
      if (window.history.state?.mmNav) {
        window.history.back();
      } else {
        applyNav({ ...cur, selectedAccountId: null });
      }
      return;
    }
    if (cur.tab === 'more' && cur.moreSection !== 'menu') {
      if (window.history.state?.mmNav) {
        window.history.back();
      } else {
        applyNav({ ...cur, moreSection: 'menu' });
      }
      return;
    }
    if (cur.tab !== 'home') {
      if (window.history.state?.mmNav) {
        window.history.back();
      } else {
        applyNav(ROOT_NAV);
      }
    }
  }, [applyNav]);

  useEffect(() => {
    // Strip ?v=... cache-bust param left by manual Force Reload and seed root history state.
    if (window.location.search.includes('v=')) {
      window.history.replaceState({ mmNav: ROOT_NAV }, '', window.location.pathname);
    } else if (!window.history.state?.mmNav) {
      window.history.replaceState({ mmNav: ROOT_NAV }, '');
    }

    const onPopState = (event: PopStateEvent) => {
      const state = event.state?.mmNav as NavSnapshot | undefined;
      applyNav(state ?? ROOT_NAV);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [applyNav]);

  useEffect(() => {
    void requestPersistentStorage();
    void ensureSystemCategories();
  }, []);

  const accounts = useLiveQuery(() => db.accounts.toArray(), [], undefined);
  const categories = useLiveQuery(() => db.categories.toArray(), [], undefined);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], undefined);
  const budgets = useLiveQuery(() => db.budgets.toArray(), [], undefined);
  const dbReady =
    accounts !== undefined &&
    categories !== undefined &&
    transactions !== undefined &&
    budgets !== undefined;

  useEffect(() => {
    if (dbReady && !splashHiddenRef.current) {
      splashHiddenRef.current = true;
      if (Capacitor.isNativePlatform()) {
        void SplashScreen.hide({ fadeOutDuration: 180 }).catch(() => {});
      }
    }
  }, [dbReady]);

  const safeAccounts = accounts ?? [];
  const safeCategories = categories ?? [];
  const safeTransactions = transactions ?? [];
  const safeBudgets = budgets ?? [];

  const openAddTx = () => {
    setEditingTx(null);
    pushNav({ txModalOpen: true });
  };

  const openEditTx = (tx: TransactionRecord) => {
    setEditingTx(tx);
    pushNav({ txModalOpen: true });
  };

  const goToMoreSection = (section: MoreSection) => {
    pushNav({ tab: 'more', moreSection: section, selectedAccountId: null });
  };

  const handleAlertAction = (action: AlertActionType) => {
    if (action === 'pay_emi') goToMoreSection('loans');
    else if (action === 'update_nav') goToMoreSection('investments');
    else if (action === 'export_backup') goToMoreSection('settings');
    else if (action === 'view_budgets') goToMoreSection('budgets');
    else if (action === 'view_accounts') goToMoreSection('accounts');
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!canGoBack || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 28) {
      touchStartRef.current = { x: t.clientX, y: t.clientY };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = Math.abs(t.clientY - start.y);
    if (dy > 55 || dx < -10) {
      touchStartRef.current = null;
      setEdgeSwipePx(0);
      return;
    }
    if (dx > 8) {
      setEdgeSwipePx(Math.min(96, dx));
    }
  };

  const handleTouchEnd = () => {
    const triggered = edgeSwipePx >= 72;
    touchStartRef.current = null;
    setEdgeSwipePx(0);
    if (triggered) {
      handleBack();
    }
  };

  return (
    <div
      className="min-h-dvh bg-[#FAF8F5] text-[#1C1917] overflow-x-hidden"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => {
        touchStartRef.current = null;
        setEdgeSwipePx(0);
      }}
    >
      {/* Left-edge swipe-back tactile indicator */}
      {edgeSwipePx > 12 && (
        <div
          className="fixed left-0 top-1/2 -translate-y-1/2 z-[60] pointer-events-none flex items-center justify-center w-9 h-12 rounded-r-full bg-[#1B4332] text-[#FAF8F5] transition-transform"
          style={{
            transform: `translate(${Math.min(28, edgeSwipePx * 0.35 - 12)}px, -50%)`,
            opacity: Math.min(1, edgeSwipePx / 72),
          }}
        >
          <ChevronLeft size={20} strokeWidth={2.5} />
        </div>
      )}

      <main className="mx-auto max-w-lg px-2.5 sm:px-4 pt-5">
        {activeTab === 'home' && selectedAccountId !== null && safeAccounts.find((a) => a.id === selectedAccountId) ? (
          <AccountDetailView
            account={safeAccounts.find((a) => a.id === selectedAccountId)!}
            accounts={safeAccounts}
            categories={safeCategories}
            transactions={safeTransactions}
            onBack={handleBack}
            onAddTransaction={openAddTx}
          />
        ) : activeTab === 'home' && (
          <div key="tab-home" className="animate-tab-in">
            <HomeTab
              accounts={safeAccounts}
              categories={safeCategories}
              transactions={safeTransactions}
              onOpenAddTx={openAddTx}
              onGoToAccounts={() => goToMoreSection('accounts')}
              onGoToTransactions={() => pushNav({ tab: 'transactions', selectedAccountId: null })}
              onGoToBudgets={() => goToMoreSection('budgets')}
              onSelectAccount={(id) => pushNav({ tab: 'home', selectedAccountId: id })}
              onNavigateAlertAction={handleAlertAction}
            />
          </div>
        )}

        {activeTab === 'transactions' && (
          <div key="tab-transactions" className="animate-tab-in">
            <TransactionsTab
              accounts={safeAccounts}
              categories={safeCategories}
              transactions={safeTransactions}
              onOpenAddTx={openAddTx}
              onEditTx={openEditTx}
            />
          </div>
        )}

        {activeTab === 'nero' && (
          <div key="tab-nero" className="animate-fade-in">
            <NeroAiTab />
          </div>
        )}

        {activeTab === 'insights' && (
          <div key="tab-insights" className="animate-tab-in">
            <InsightsView
              accounts={safeAccounts}
              categories={safeCategories}
              transactions={safeTransactions}
              onBack={handleBack}
            />
          </div>
        )}

        {activeTab === 'more' && (
          <div
            key={`tab-more-${moreSection}`}
            className={moreSection === 'menu' ? 'animate-tab-in' : 'animate-view-push'}
          >
            <MoreTab
              accounts={safeAccounts}
              categories={safeCategories}
              transactions={safeTransactions}
              budgets={safeBudgets}
              initialSection={moreSection}
              onSectionChange={(next) => {
                if (next === 'menu') {
                  handleBack();
                } else {
                  pushNav({ tab: 'more', moreSection: next, selectedAccountId: null });
                }
              }}
              onSelectAccount={(id) => {
                pushNav({ tab: 'home', selectedAccountId: id });
              }}
            />
          </div>
        )}
      </main>

      {/* Fixed Bottom Navigation Bar (Material 3 Pill Style — hides when soft keyboard opens) */}
      {!keyboardOpen && (
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E8E3DC] pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-lg grid grid-cols-5 h-[68px]">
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
                  if (activeTab !== tab.id || (tab.id === 'more' && moreSection !== 'menu')) {
                    hapticTap();
                  }
                  if (tab.id === 'more') {
                    pushNav({ tab: 'more', moreSection: 'menu', selectedAccountId: null });
                  } else {
                    pushNav({ tab: tab.id, selectedAccountId: null });
                  }
                }}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium active:scale-[0.92] transition-transform ${
                  isActive ? 'text-[#1B4332]' : 'text-[#78716C] hover:text-[#1C1917]'
                }`}
              >
                <span
                  className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                    isActive ? 'bg-[#ECFDF5] animate-pill-pop' : 'bg-transparent'
                  }`}
                >
                  <Icon size={19} strokeWidth={isActive ? 2.4 : 2} />
                </span>
                <span className={isActive ? 'font-semibold' : ''}>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}

      <UndoToastHost />
      {!isLocked && (
        <MigrationNotice onGoToSettings={() => goToMoreSection('settings')} />
      )}
      {isLocked && <AppLockGate onUnlock={() => setIsLocked(false)} />}

      <TransactionModal
        isOpen={txModalOpen}
        onClose={handleBack}
        accounts={safeAccounts}
        categories={safeCategories}
        editingTx={editingTx}
        onGoToAccounts={() => {
          applyNav({ tab: 'more', moreSection: 'accounts', selectedAccountId: null, txModalOpen: false });
          window.history.pushState(
            { mmNav: { tab: 'more', moreSection: 'accounts', selectedAccountId: null, txModalOpen: false } },
            ''
          );
        }}
      />
    </div>
  );
}

export default App;
