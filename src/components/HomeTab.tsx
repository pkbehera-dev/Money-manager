import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, Plus, Wallet, X } from 'lucide-react';
import Decimal from 'decimal.js';
import { db, type Account, type Category, type TransactionRecord } from '../db/schema';
import { formatINR, toDecimal } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';

interface HomeTabProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  onOpenAddTx: () => void;
  onGoToAccounts: () => void;
  onGoToTransactions: () => void;
}

export function HomeTab({
  accounts,
  categories,
  transactions,
  onOpenAddTx,
  onGoToAccounts,
  onGoToTransactions,
}: HomeTabProps) {
  const netBalance = accounts.reduce(
    (sum, acc) => sum.plus(toDecimal(acc.balance)),
    new Decimal(0)
  );

  const currentMonth = new Date().toISOString().slice(0, 7); // YYYY-MM
  const monthlyIncome = transactions
    .filter((t) => t.type === 'Income' && t.date.startsWith(currentMonth))
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const monthlyExpense = transactions
    .filter((t) => t.type === 'Expense' && t.date.startsWith(currentMonth))
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const recentTransactions = [...transactions]
    .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt))
    .slice(0, 5);

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const now = new Date();
  const formattedDate = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const hour = now.getHours();
  const greeting =
    hour < 12
      ? 'Good Morning'
      : hour < 17
        ? 'Good Afternoon'
        : hour < 21
          ? 'Good Evening'
          : 'Good Night';

  const [showAlerts, setShowAlerts] = useState(false);
  const recurringItems = useLiveQuery(() => db.recurring.toArray(), [], []);

  const alerts: { id: string; title: string; detail: string; urgent: boolean }[] = [];
  const todayMs = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00').getTime();
  for (const r of recurringItems) {
    if (r.autoExecute) continue;
    const dueMs = new Date(r.nextDate + 'T00:00:00').getTime();
    const diffDays = Math.round((dueMs - todayMs) / (1000 * 60 * 60 * 24));
    if (diffDays <= 7) {
      alerts.push({
        id: `rec-${r.id}`,
        title: `${r.name} (${r.type})`,
        detail:
          diffDays < 0
            ? `${formatINR(r.amount)} • Overdue (${r.nextDate})`
            : diffDays === 0
              ? `${formatINR(r.amount)} • Due today`
              : `${formatINR(r.amount)} • Due in ${diffDays} day${diffDays === 1 ? '' : 's'} (${r.nextDate})`,
        urgent: diffDays <= 1,
      });
    }
  }
  for (const acc of accounts) {
    if (acc.type !== 'Credit Card') continue;
    const owed = toDecimal(acc.balance);
    if (acc.dueDate && owed.greaterThan(0)) {
      alerts.push({
        id: `due-${acc.id}`,
        title: `${acc.name} Bill Due`,
        detail: `${formatINR(owed)} owed • Due on ${acc.dueDate}${
          acc.dueDate === 1 ? 'st' : acc.dueDate === 2 ? 'nd' : acc.dueDate === 3 ? 'rd' : 'th'
        } of month`,
        urgent: true,
      });
    }
    if (acc.cardLimit && toDecimal(acc.cardLimit).greaterThan(0)) {
      const pct = owed.div(toDecimal(acc.cardLimit)).times(100).toDecimalPlaces(1).toNumber();
      if (pct >= 70) {
        alerts.push({
          id: `util-${acc.id}`,
          title: `High Credit Utilization (${pct}%)`,
          detail: `${acc.name} is using ${formatINR(owed)} of ${formatINR(acc.cardLimit)} limit`,
          urgent: pct >= 85,
        });
      }
    }
  }

  return (
    <div className="space-y-5 pb-24">
      {/* Date & Greeting Header + Notification Bell */}
      <div className="px-0.5 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#78716C]">{formattedDate}</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917] mt-0.5">{greeting}</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowAlerts(true)}
          aria-label="Notifications"
          className="relative p-2.5 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-[#1C1917] hover:bg-[#F4F0EA] transition"
        >
          <Bell size={20} />
          {alerts.length > 0 && (
            <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#C2410C] ring-2 ring-[#FFFFFF]" />
          )}
        </button>
      </div>

      {/* Net Balance Card */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5">
        <p className="text-xs font-medium uppercase tracking-wider text-[#78716C]">
          Total Net Balance
        </p>
        <p className="mt-1.5 text-3xl font-bold tracking-tight text-[#1C1917] tabular-nums">
          {formatINR(netBalance)}
        </p>
        <p className="mt-1 text-xs text-[#78716C]">
          Across {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
        </p>
      </div>

      {/* Monthly Income vs Expense Summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] text-xs font-medium">
            <ArrowDownLeft size={14} />
            <span>Income</span>
          </div>
          <p className="mt-2.5 text-lg font-bold text-[#15803D] tabular-nums">
            {formatINR(monthlyIncome)}
          </p>
          <p className="text-[11px] text-[#78716C] mt-0.5">This month</p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#C2410C] text-xs font-medium">
            <ArrowUpRight size={14} />
            <span>Expense</span>
          </div>
          <p className="mt-2.5 text-lg font-bold text-[#C2410C] tabular-nums">
            {formatINR(monthlyExpense)}
          </p>
          <p className="text-[11px] text-[#78716C] mt-0.5">This month</p>
        </div>
      </div>

      {/* Recent Transactions or Empty State */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#1C1917]">Recent Transactions</h2>
          {transactions.length > 0 && (
            <button
              type="button"
              onClick={onGoToTransactions}
              className="text-xs font-medium text-[#1B4332] hover:opacity-80"
            >
              View all
            </button>
          )}
        </div>

        {accounts.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332]">
              <Wallet size={24} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#1C1917]">No accounts yet</p>
              <p className="text-xs text-[#78716C] max-w-xs mx-auto">
                Start by creating your first Bank, Cash, Credit Card, or Loan account.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToAccounts}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
            >
              <Plus size={16} />
              Create First Account
            </button>
          </div>
        ) : recentTransactions.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#1C1917]">No transactions recorded</p>
            <p className="text-xs text-[#78716C]">
              Tap the + button below to log your first income, expense, or transfer.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E8E3DC]">
            {recentTransactions.map((tx) => {
              const srcAcc = accountMap.get(tx.accountId);
              const destAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : undefined;
              const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;

              return (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0">
                      {tx.type === 'Transfer' ? (
                        <ArrowLeftRight size={17} className="text-[#1B4332]" />
                      ) : (
                        <CategoryIcon icon={cat?.icon} color={cat?.color} size={17} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">
                        {tx.type === 'Transfer'
                          ? `${srcAcc?.name ?? 'Account'} → ${destAcc?.name ?? 'Account'}`
                          : cat?.name || tx.note || tx.type}
                      </p>
                      <p className="text-xs text-[#78716C] truncate">
                        {tx.date} • {srcAcc?.name ?? 'Unknown'}
                        {tx.note && cat ? ` • ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <p
                    className={`text-sm font-semibold shrink-0 tabular-nums ${
                      tx.type === 'Income'
                        ? 'text-[#15803D]'
                        : tx.type === 'Expense'
                          ? 'text-[#C2410C]'
                          : 'text-[#1C1917]'
                    }`}
                  >
                    {tx.type === 'Income' ? '+' : tx.type === 'Expense' ? '-' : ''}
                    {formatINR(tx.amount)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Action Button (+) */}
      <button
        type="button"
        onClick={onOpenAddTx}
        aria-label="Add transaction"
        className="fixed bottom-20 right-5 z-30 w-14 h-14 rounded-full bg-[#1B4332] hover:bg-[#1B4332]/90 active:scale-95 text-[#FAF8F5] border border-[#1B4332] flex items-center justify-center transition"
      >
        <Plus size={26} strokeWidth={2.5} />
      </button>

      {/* Notifications Modal */}
      {showAlerts && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/40 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E8E3DC]">
              <h2 className="text-base font-semibold text-[#1C1917]">Notifications</h2>
              <button
                type="button"
                onClick={() => setShowAlerts(false)}
                className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                aria-label="Close notifications"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4 space-y-2.5">
              {alerts.length === 0 ? (
                <p className="text-xs text-[#78716C] text-center py-6">
                  No bill dues or high credit utilization alerts right now.
                </p>
              ) : (
                alerts.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-xl p-3.5 border ${
                      a.urgent
                        ? 'bg-[#FFF7ED] border-[#C2410C]/20'
                        : 'bg-[#FAF8F5] border-[#E8E3DC]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#1C1917]">{a.title}</p>
                    <p className="text-xs text-[#78716C] mt-0.5 tabular-nums">{a.detail}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
