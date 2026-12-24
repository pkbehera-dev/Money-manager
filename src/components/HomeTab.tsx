import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  Clock,
  Eye,
  EyeOff,
  Plus,
  Send,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import Decimal from 'decimal.js';
import {
  addTransactionAtomic,
  applyAccountDelta,
  db,
  loadSampleData,
  type Account,
  type Category,
  type TransactionRecord,
} from '../db/schema';
import { addAmount, formatINR, toDecimal } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';
import { getTransferEndpoints } from '../utils/txDisplay';
import { parseQuickTransaction } from '../utils/neroEngine';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import {
  advanceRecurringNextDate,
  dismissAlert,
  scanAllAlerts,
  snoozeAlert1Day,
  type AlertActionType,
  type AlertTier,
  type ManualPayData,
  type SmartAlert,
} from '../utils/alerts';

interface HomeTabProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  onOpenAddTx: () => void;
  onGoToAccounts: () => void;
  onGoToTransactions: () => void;
  onGoToBudgets?: () => void;
  onSelectAccount?: (accountId: number) => void;
  onNavigateAlertAction?: (action: AlertActionType) => void;
}

export function HomeTab({
  accounts,
  categories,
  transactions,
  onOpenAddTx,
  onGoToAccounts,
  onGoToTransactions,
  onGoToBudgets,
  onSelectAccount,
  onNavigateAlertAction,
}: HomeTabProps) {
  const nowLocal = new Date();
  const currentMonth = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}`;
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
  const [confirmLoadSample, setConfirmLoadSample] = useState(false);
  const [privacyMasked, setPrivacyMasked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('mm_privacy_mask') === '1';
    } catch {
      return false;
    }
  });
  const [heroMode, setHeroMode] = useState<'available' | 'networth'>(() => {
    try {
      return localStorage.getItem('mm_hero_mode') === 'networth' ? 'networth' : 'available';
    } catch {
      return 'available';
    }
  });
  const [quickInput, setQuickInput] = useState('');
  const [quickFeedback, setQuickFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const budgets = useLiveQuery(() => db.budgets.toArray(), [], []);

  const toggleHeroMode = (mode: 'available' | 'networth') => {
    setHeroMode(mode);
    try {
      localStorage.setItem('mm_hero_mode', mode);
    } catch {
      // ignore
    }
  };

  const togglePrivacy = () => {
    setPrivacyMasked((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mm_privacy_mask', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const maskINR = (val: string | number | Decimal) =>
    privacyMasked ? '₹••••••' : formatINR(val);
  const [alertFilter, setAlertFilter] = useState<'all' | AlertTier>('all');
  const [alerts, setAlerts] = useState<SmartAlert[]>([]);
  const [payingItem, setPayingItem] = useState<ManualPayData | null>(null);
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payTime, setPayTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [payAccountId, setPayAccountId] = useState<number>(0);
  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);
  const invMap = new Map(investments.map((i) => [i.id, i]));
  const goalMap = new Map(goals.map((g) => [g.id, g]));

  const handleSkipManualPay = async (item: ManualPayData) => {
    if (item.kind === 'recurring' && item.frequency) {
      const nextDate = advanceRecurringNextDate(item.defaultDate, item.frequency);
      await db.recurring.update(item.recordId, { nextDate });
    } else if (item.kind === 'sip') {
      await db.investments.update(item.recordId, {
        lastAutoSipDate: new Date().toISOString().slice(0, 10),
        updatedAt: Date.now(),
      });
    }
    void refreshAlerts();
  };

  const handleConfirmManualPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingItem || !payAccountId) return;
    const amtStr = toDecimal(payingItem.amount).toFixed(2);
    if (payingItem.kind === 'recurring') {
      await addTransactionAtomic({
        type: payingItem.txType,
        amount: amtStr,
        categoryId: payingItem.txType === 'Transfer' ? undefined : payingItem.categoryId,
        accountId: payAccountId,
        toAccountId: payingItem.txType === 'Transfer' ? payingItem.toAccountId : undefined,
        payee: payingItem.txType === 'Transfer' ? undefined : payingItem.name,
        date: payDate,
        time: payTime || '09:00',
        note: payingItem.note || payingItem.name,
      });
      if (payingItem.frequency) {
        const nextDate = advanceRecurringNextDate(payingItem.defaultDate, payingItem.frequency);
        await db.recurring.update(payingItem.recordId, { nextDate });
      }
    } else {
      await db.transaction('rw', [db.investments, db.accounts, db.transactions], async () => {
        const bankAcc = await db.accounts.get(payAccountId);
        const inv = await db.investments.get(payingItem.recordId);
        if (!bankAcc || !inv) return;
        await db.accounts.update(bankAcc.id!, {
          balance: applyAccountDelta(bankAcc, toDecimal(amtStr).negated().toFixed(2)),
        });
        await db.transactions.add({
          type: 'Transfer',
          amount: amtStr,
          accountId: bankAcc.id!,
          date: payDate,
          time: payTime || '09:00',
          note: payingItem.note || `SIP: ${inv.name}`,
          investmentId: inv.id,
          externalDir: 'in',
          createdAt: Date.now(),
        });
        await db.investments.update(inv.id!, {
          investedAmount: addAmount(inv.investedAmount, amtStr),
          currentValue: addAmount(inv.currentValue, amtStr),
          lastAutoSipDate: payDate,
          updatedAt: Date.now(),
        });
      });
    }
    setPayingItem(null);
    void refreshAlerts();
  };

  const refreshAlerts = useCallback(async () => {
    const scanned = await scanAllAlerts();
    setAlerts(scanned);
  }, []);

  useEffect(() => {
    void refreshAlerts();
  }, [refreshAlerts, accounts.length, transactions.length, investments.length]);

  const hasCritical = alerts.some((a) => a.tier === 'critical');
  const filteredAlerts =
    alertFilter === 'all' ? alerts : alerts.filter((a) => a.tier === alertFilter);

  const liquidBalance = accounts
    .filter((a) => !a.archived && a.type !== 'Loan' && a.type !== 'Credit Card')
    .reduce((sum, acc) => sum.plus(toDecimal(acc.balance)), new Decimal(0));

  const investmentsTotal = investments
    .filter((inv) => inv.status !== 'closed')
    .reduce((sum, inv) => sum.plus(toDecimal(inv.currentValue)), new Decimal(0));

  const loansAndCardsTotal = accounts
    .filter((a) => !a.archived && (a.type === 'Loan' || a.type === 'Credit Card'))
    .reduce((sum, acc) => sum.plus(toDecimal(acc.balance)), new Decimal(0));

  const netWorth = liquidBalance.plus(investmentsTotal).minus(loansAndCardsTotal);

  const netCashflow = monthlyIncome.minus(monthlyExpense);
  const budgetedCategoryIds = new Set(budgets.map((b) => b.categoryId));
  const budgetedMonthlyExpense = transactions
    .filter(
      (t) =>
        t.type === 'Expense' &&
        t.date.startsWith(currentMonth) &&
        t.categoryId !== undefined &&
        budgetedCategoryIds.has(t.categoryId)
    )
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));
  const totalBudgetLimit = budgets.reduce((s, b) => s.plus(toDecimal(b.limit)), new Decimal(0));
  const rawBudgetUsedPct = totalBudgetLimit.greaterThan(0)
    ? budgetedMonthlyExpense.div(totalBudgetLimit).times(100).toNumber()
    : 0;
  const budgetUsedPct = Math.min(100, Math.max(0, rawBudgetUsedPct));

  // Top spending category this month & safe daily spend
  const spendByCat = new Map<number, Decimal>();
  for (const t of transactions) {
    if (t.type === 'Expense' && t.categoryId && t.date.startsWith(currentMonth)) {
      spendByCat.set(t.categoryId, (spendByCat.get(t.categoryId) ?? new Decimal(0)).plus(toDecimal(t.amount)));
    }
  }
  let topCatName = '';
  let topCatAmt = new Decimal(0);
  for (const [cid, amt] of spendByCat.entries()) {
    if (amt.greaterThan(topCatAmt)) {
      topCatAmt = amt;
      topCatName = categoryMap.get(cid)?.name ?? 'Other';
    }
  }
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - now.getDate() + 1);
  const budgetRemaining = Decimal.max(0, totalBudgetLimit.minus(budgetedMonthlyExpense));
  const safeDailySpend = totalBudgetLimit.greaterThan(0)
    ? budgetRemaining.div(remainingDays)
    : null;

  // Combined Credit Card utilization
  const activeCardsWithLimit = accounts.filter(
    (a) => !a.archived && a.type === 'Credit Card' && a.cardLimit && toDecimal(a.cardLimit).greaterThan(0)
  );
  const totalCardOwed = activeCardsWithLimit.reduce((s, c) => s.plus(toDecimal(c.balance)), new Decimal(0));
  const totalCardLimit = activeCardsWithLimit.reduce((s, c) => s.plus(toDecimal(c.cardLimit!)), new Decimal(0));
  const cardUtilPct = totalCardLimit.greaterThan(0)
    ? totalCardOwed.div(totalCardLimit).times(100).toDecimalPlaces(1).toNumber()
    : 0;

  // Active Goals summary
  const activeGoals = goals.filter((g) => g.status !== 'completed');
  const goalsSaved = activeGoals.reduce((s, g) => s.plus(toDecimal(g.savedAmount)), new Decimal(0));
  const goalsTarget = activeGoals.reduce((s, g) => s.plus(toDecimal(g.targetAmount)), new Decimal(0));
  const goalsPct = goalsTarget.greaterThan(0)
    ? Math.min(100, goalsSaved.div(goalsTarget).times(100).toNumber())
    : 0;

  const urgentAlerts = alerts
    .filter((a) => a.tier === 'critical' || a.tier === 'upcoming')
    .slice(0, 2);

  const quickAccounts = accounts.filter((a) => a.type !== 'Loan' && a.type !== 'Credit Card' && !a.archived);

  const todayStr = now.toISOString().slice(0, 10);
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayStr = yesterdayDate.toISOString().slice(0, 10);

  const formatFriendlyDate = (iso: string) => {
    if (iso === todayStr) return 'Today';
    if (iso === yesterdayStr) return 'Yesterday';
    const d = new Date(iso + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  };

  return (
    <div className="space-y-4 pb-28">
      {/* Date & Greeting Header + Notification Bell */}
      <div className="px-0.5 flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#78716C]">{formattedDate}</p>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917] mt-0.5">{greeting}</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            void refreshAlerts();
            setShowAlerts(true);
          }}
          aria-label="Notifications"
          className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-[#1C1917] active:scale-[0.98] transition-transform"
        >
          <Bell size={20} />
          {alerts.length > 0 && (
            <span
              className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-[#FAF8F5] tabular-nums ${
                hasCritical ? 'bg-[#C2410C]' : 'bg-[#1B4332]'
              }`}
            >
              {alerts.length}
            </span>
          )}
        </button>
      </div>

      {/* Hero Balance Card: Available vs Net Worth toggle */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
            <button
              type="button"
              onClick={() => toggleHeroMode('available')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                heroMode === 'available'
                  ? 'bg-[#FFFFFF] text-[#1C1917]'
                  : 'text-[#78716C]'
              }`}
            >
              Available
            </button>
            <button
              type="button"
              onClick={() => toggleHeroMode('networth')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                heroMode === 'networth'
                  ? 'bg-[#FFFFFF] text-[#1C1917]'
                  : 'text-[#78716C]'
              }`}
            >
              Net Worth
            </button>
          </div>
          <button
            type="button"
            onClick={togglePrivacy}
            aria-label={privacyMasked ? 'Show amounts' : 'Hide amounts'}
            className="min-w-[44px] min-h-[44px] -mr-2 -my-2 flex items-center justify-center rounded-lg text-[#78716C] active:scale-[0.98] transition-transform"
          >
            {privacyMasked ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <p className="mt-2 text-3xl font-bold tracking-tight text-[#1C1917] tabular-nums">
          {maskINR(heroMode === 'available' ? liquidBalance : netWorth)}
        </p>
        <p className="text-[11px] text-[#78716C] mt-0.5">
          {heroMode === 'available'
            ? 'Cash, wallets & bank accounts'
            : 'Includes investments minus loans & cards'}
        </p>
        <div className="mt-3 pt-3 border-t border-[#E8E3DC] grid grid-cols-3 gap-2 text-[11px] tabular-nums">
          <div>
            <p className="text-[#78716C]">Liquid</p>
            <p className="font-semibold text-[#1C1917]">{maskINR(liquidBalance)}</p>
          </div>
          <div>
            <p className="text-[#78716C]">Investments</p>
            <p className="font-semibold text-[#15803D]">{maskINR(investmentsTotal)}</p>
          </div>
          <div>
            <p className="text-[#78716C]">Loans & Cards</p>
            <p className="font-semibold text-[#C2410C]">{maskINR(loansAndCardsTotal)}</p>
          </div>
        </div>
      </div>

      {/* NERO AI Quick-Add Bar */}
      {(() => {
        const parsed = quickInput.trim()
          ? parseQuickTransaction(quickInput, accounts, categories, investments, goals)
          : null;
        return (
          <div className="space-y-1.5">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!parsed) {
                  setQuickFeedback({
                    text: 'Try e.g. "180 lunch hdfc", "+5000 salary sbi", or "2000 hdfc to axis"',
                    ok: false,
                  });
                  return;
                }
                try {
                  await addTransactionAtomic({
                    type: parsed.type,
                    amount: parsed.amount,
                    accountId: parsed.accountId,
                    toAccountId: parsed.toAccountId,
                    investmentId: parsed.investmentId,
                    goalId: parsed.goalId,
                    externalDir: parsed.externalDir,
                    categoryId: parsed.categoryId,
                    date: todayStr,
                    time: new Date().toTimeString().slice(0, 5),
                    note: parsed.note || undefined,
                  });
                  setQuickInput('');
                  setQuickFeedback({ text: `Logged: ${parsed.summary}`, ok: true });
                  window.setTimeout(() => setQuickFeedback(null), 3500);
                } catch (err) {
                  setQuickFeedback({
                    text: err instanceof Error ? err.message : 'Could not log transaction.',
                    ok: false,
                  });
                }
              }}
              className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] px-3 py-1.5 flex items-center gap-2 focus-within:border-[#1B4332]"
            >
              <Sparkles size={16} className="text-[#1B4332] shrink-0" />
              <input
                type="text"
                placeholder='Quick add: "180 lunch upi" or "500 hdfc to axis"'
                value={quickInput}
                onChange={(e) => {
                  setQuickInput(e.target.value);
                  if (quickFeedback) setQuickFeedback(null);
                }}
                className="flex-1 min-w-0 bg-transparent text-sm text-[#1C1917] placeholder:text-[#78716C] py-1.5 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Quick log transaction"
                className="min-w-[36px] min-h-[36px] rounded-xl bg-[#1B4332] text-[#FAF8F5] flex items-center justify-center shrink-0 active:scale-95 transition-transform"
              >
                <Send size={15} />
              </button>
            </form>
            {parsed && (
              <p className="px-2 text-[11px] font-medium text-[#1B4332] truncate tabular-nums">
                Ready: {parsed.summary}
              </p>
            )}
            {quickFeedback && (
              <p
                className={`px-3 py-1.5 rounded-lg text-[11px] font-medium border ${
                  quickFeedback.ok
                    ? 'bg-[#ECFDF5] border-[#15803D]/20 text-[#15803D]'
                    : 'bg-[#FFF7ED] border-[#C2410C]/20 text-[#C2410C]'
                }`}
              >
                {quickFeedback.text}
              </p>
            )}
          </div>
        );
      })()}

      {/* Monthly Income vs Expense Summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] text-xs font-medium">
            <ArrowDownLeft size={14} />
            <span>Income</span>
          </div>
          <p className="mt-2.5 text-lg font-bold text-[#15803D] tabular-nums">
            {maskINR(monthlyIncome)}
          </p>
          <p className="text-[11px] text-[#78716C] mt-0.5">This month</p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#C2410C] text-xs font-medium">
            <ArrowUpRight size={14} />
            <span>Expense</span>
          </div>
          <p className="mt-2.5 text-lg font-bold text-[#C2410C] tabular-nums">
            {maskINR(monthlyExpense)}
          </p>
          <p className="text-[11px] text-[#78716C] mt-0.5">This month</p>
        </div>
      </div>

      {/* Monthly Pulse Bar */}
      <div className="space-y-1.5">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#78716C]">Monthly Pulse</p>
            <p
              className={`text-sm font-bold tabular-nums ${
                netCashflow.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
              }`}
            >
              {privacyMasked
                ? '₹••••••'
                : `${netCashflow.isNegative() ? '-' : '+'}${formatINR(netCashflow.abs())}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToBudgets}
            className="flex-1 max-w-[160px] space-y-1 text-left hover:opacity-80 transition"
          >
            <div className="flex items-center justify-between text-[10px] text-[#78716C] tabular-nums">
              <span>Budget Used</span>
              <span>{totalBudgetLimit.greaterThan(0) ? `${rawBudgetUsedPct.toFixed(0)}%` : '—'}</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  rawBudgetUsedPct >= 100
                    ? 'bg-[#C2410C]'
                    : rawBudgetUsedPct >= 80
                      ? 'bg-amber-600'
                      : 'bg-[#1B4332]'
                }`}
                style={{ width: `${budgetUsedPct}%` }}
              />
            </div>
          </button>
        </div>
        {(monthlyIncome.greaterThan(0) || monthlyExpense.greaterThan(0)) && (
          <p className="px-2 text-[11px] text-[#78716C] flex items-center gap-1.5">
            <Sparkles size={12} className="text-[#1B4332] shrink-0" />
            <span>
              {netCashflow.isNegative()
                ? 'Spending is ahead of income this month — check Insights to spot top drivers.'
                : rawBudgetUsedPct >= 80
                  ? 'Approaching your monthly budget limit — pace daily spends carefully.'
                  : monthlyIncome.greaterThan(0)
                    ? `Saving ${netCashflow.div(monthlyIncome).times(100).toFixed(0)}% of your income this month.`
                    : 'Log income to track your monthly savings rate.'}
            </span>
          </p>
        )}
      </div>

      {/* Top Category & Safe Daily Spend */}
      {(topCatName || safeDailySpend !== null) && (
        <div
          className={`grid gap-3 ${
            topCatName && safeDailySpend !== null ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {topCatName && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3.5 h-full flex flex-col justify-between">
              <p className="text-[11px] font-medium text-[#78716C]">Top Spend</p>
              <p className="text-sm font-bold text-[#1C1917] truncate mt-0.5">{topCatName}</p>
              <p className="text-[11px] text-[#C2410C] font-semibold tabular-nums">
                {maskINR(topCatAmt)}
              </p>
            </div>
          )}
          {safeDailySpend !== null && (
            <button
              type="button"
              onClick={onGoToBudgets}
              className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3.5 h-full flex flex-col justify-between text-left active:scale-[0.98] transition-transform"
            >
              <p className="text-[11px] font-medium text-[#78716C]">Safe Daily Spend</p>
              <p className="text-sm font-bold text-[#1B4332] tabular-nums mt-0.5">
                {maskINR(safeDailySpend)}/d
              </p>
              <p className="text-[11px] text-[#78716C] tabular-nums">
                {remainingDays} day{remainingDays === 1 ? '' : 's'} left
              </p>
            </button>
          )}
        </div>
      )}

      {/* Credit Utilization & Goals Snapshot */}
      {(activeCardsWithLimit.length > 0 || activeGoals.length > 0) && (
        <div
          className={`grid gap-3 ${
            activeCardsWithLimit.length > 0 && activeGoals.length > 0 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {activeCardsWithLimit.length > 0 && (
            <button
              type="button"
              onClick={onGoToAccounts}
              className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3.5 h-full flex flex-col justify-between text-left space-y-1.5 active:scale-[0.98] transition-transform"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#78716C]">Credit Cards</span>
                <span
                  className={`font-bold tabular-nums ${
                    cardUtilPct >= 80
                      ? 'text-[#C2410C]'
                      : cardUtilPct >= 30
                        ? 'text-amber-600'
                        : 'text-[#15803D]'
                  }`}
                >
                  {cardUtilPct}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    cardUtilPct >= 80
                      ? 'bg-[#C2410C]'
                      : cardUtilPct >= 30
                        ? 'bg-amber-600'
                        : 'bg-[#15803D]'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, cardUtilPct))}%` }}
                />
              </div>
              <p className="text-[10px] text-[#78716C] tabular-nums truncate">
                {maskINR(totalCardOwed)} / {maskINR(totalCardLimit)}
              </p>
            </button>
          )}
          {activeGoals.length > 0 && (
            <button
              type="button"
              onClick={onGoToBudgets}
              className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3.5 h-full flex flex-col justify-between text-left space-y-1.5 active:scale-[0.98] transition-transform"
            >
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#78716C]">Goals ({activeGoals.length})</span>
                <span className="font-bold text-[#1B4332] tabular-nums">
                  {goalsPct.toFixed(0)}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#1B4332] transition-all"
                  style={{ width: `${goalsPct}%` }}
                />
              </div>
              <p className="text-[10px] text-[#78716C] tabular-nums truncate">
                {maskINR(goalsSaved)} / {maskINR(goalsTarget)}
              </p>
            </button>
          )}
        </div>
      )}

      {/* Action Needed Strip */}
      {urgentAlerts.length > 0 && (
        <div className="rounded-2xl bg-[#FFF7ED] border border-[#C2410C]/20 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C2410C]">
              <AlertCircle size={14} />
              <span>Action Needed</span>
            </div>
            <button
              type="button"
              onClick={() => {
                void refreshAlerts();
                setShowAlerts(true);
              }}
              className="text-xs font-semibold text-[#1B4332] hover:opacity-80"
            >
              View all
            </button>
          </div>
          <div className="space-y-1">
            {urgentAlerts.map((a) => (
              <p key={a.id} className="text-xs text-[#1C1917] truncate">
                • <span className="font-medium">{a.title}</span> — {a.detail}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Quick Accounts Pill Strip */}
      {quickAccounts.length > 0 && (
        <div className="flex items-center gap-2.5 overflow-x-auto snap-x snap-mandatory touch-pan-x no-scrollbar pb-1 -mx-1 px-1">
          {quickAccounts.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => (acc.id && onSelectAccount ? onSelectAccount(acc.id) : onGoToAccounts())}
              className="shrink-0 snap-start rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] px-3.5 py-2.5 text-left active:scale-[0.98] transition-transform min-w-[140px]"
            >
              <p className="text-[11px] font-medium text-[#78716C] truncate">
                {acc.name} {acc.last4 ? `••${acc.last4}` : ''}
              </p>
              <p
                className={`text-sm font-bold tabular-nums mt-0.5 ${
                  acc.type === 'Credit Card' ? 'text-[#C2410C]' : 'text-[#1C1917]'
                }`}
              >
                {maskINR(acc.balance)}
              </p>
            </button>
          ))}
        </div>
      )}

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
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onGoToAccounts}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
              >
                <Plus size={16} />
                Create First Account
              </button>
              <button
                type="button"
                onClick={() => setConfirmLoadSample(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F4F0EA] hover:bg-[#E8E3DC]/60 border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold transition"
              >
                Load Sample Data
              </button>
            </div>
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
              const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
              const transferInfo =
                tx.type === 'Transfer'
                  ? getTransferEndpoints(tx, accountMap, invMap, goalMap)
                  : null;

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
                        {transferInfo ? transferInfo.label : cat?.name || tx.note || tx.type}
                      </p>
                      <p className="text-xs text-[#78716C] truncate">
                        {formatFriendlyDate(tx.date)} •{' '}
                        {transferInfo
                          ? transferInfo.isExternal
                            ? 'Transfer'
                            : 'Account Transfer'
                          : srcAcc?.name ?? 'Unknown'}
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
                    {privacyMasked
                      ? '₹••••••'
                      : `${tx.type === 'Income' ? '+' : tx.type === 'Expense' ? '-' : ''}${formatINR(tx.amount)}`}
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

      {/* Notifications Sheet */}
      {showAlerts && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/40 backdrop-blur-sm p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAlerts(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] max-h-[85vh] flex flex-col overflow-hidden animate-slide-up">
            <div className="shrink-0 flex justify-center pt-2.5 pb-1 bg-[#FFFFFF]">
              <div className="w-10 h-1 rounded-full bg-[#E8E3DC]" />
            </div>
            <div className="shrink-0 flex items-center justify-between px-5 pb-3 pt-1 border-b border-[#E8E3DC]">
              <h2 className="text-base font-semibold text-[#1C1917]">Notifications & Reminders</h2>
              <button
                type="button"
                onClick={() => setShowAlerts(false)}
                className="p-1.5 -mr-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                aria-label="Close notifications"
              >
                <X size={18} />
              </button>
            </div>

            {/* Filter Pills */}
            <div className="shrink-0 px-4 pt-3 pb-2 flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'critical', label: 'Critical' },
                  { id: 'upcoming', label: 'Upcoming' },
                  { id: 'reminder', label: 'Reminders' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setAlertFilter(pill.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                    alertFilter === pill.id
                      ? 'bg-[#1B4332] text-[#FAF8F5]'
                      : 'bg-[#F4F0EA] text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {filteredAlerts.length === 0 ? (
                <p className="text-xs text-[#78716C] text-center py-8">
                  You&apos;re all caught up! No alerts in this category.
                </p>
              ) : (
                filteredAlerts.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-xl p-3.5 border space-y-2.5 ${
                      a.tier === 'critical'
                        ? 'bg-[#FFF7ED] border-[#C2410C]/25'
                        : a.tier === 'upcoming'
                          ? 'bg-[#FFFBEB] border-[#B45309]/25'
                          : 'bg-[#FAF8F5] border-[#E8E3DC]'
                    }`}
                  >
                    <div>
                      <p
                        className={`text-sm font-semibold ${
                          a.tier === 'critical'
                            ? 'text-[#C2410C]'
                            : a.tier === 'upcoming'
                              ? 'text-[#B45309]'
                              : 'text-[#1B4332]'
                        }`}
                      >
                        {a.title}
                      </p>
                      <p className="text-xs text-[#1C1917] mt-0.5 tabular-nums">{a.detail}</p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {a.manualPay ? (
                        <div className="flex items-center justify-end gap-2 w-full">
                          <button
                            type="button"
                            onClick={() => void handleSkipManualPay(a.manualPay!)}
                            aria-label="Skip payment"
                            className="min-w-[36px] min-h-[36px] px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#E8E3DC] text-[#C2410C] hover:bg-[#FFF7ED] flex items-center justify-center"
                          >
                            <X size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPayingItem(a.manualPay!);
                              setPayDate(a.manualPay!.defaultDate);
                              setPayTime(new Date().toTimeString().slice(0, 5));
                              setPayAccountId(a.manualPay!.defaultAccountId);
                            }}
                            className="min-h-[36px] px-4 py-1 rounded-lg bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold"
                          >
                            PAY
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                dismissAlert(a.id);
                                void refreshAlerts();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#E8E3DC] text-[11px] font-medium text-[#78716C] hover:text-[#1C1917]"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                snoozeAlert1Day(a.id);
                                void refreshAlerts();
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFFFF] border border-[#E8E3DC] text-[11px] font-medium text-[#78716C] hover:text-[#1C1917]"
                            >
                              <Clock size={11} />
                              Snooze 1d
                            </button>
                          </div>

                          {a.actionLabel && a.actionType && onNavigateAlertAction && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowAlerts(false);
                                onNavigateAlertAction(a.actionType!);
                              }}
                              className="px-3 py-1 rounded-lg bg-[#1B4332] text-[#FAF8F5] text-[11px] font-semibold"
                            >
                              {a.actionLabel}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      <FormSheet
        isOpen={Boolean(payingItem)}
        title={payingItem ? `Pay ${payingItem.name}` : 'Confirm Payment'}
        submitLabel="Confirm Pay"
        onClose={() => setPayingItem(null)}
        onSubmit={handleConfirmManualPay}
      >
        {payingItem && (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs text-[#78716C]">Amount</span>
              <span className="text-sm font-bold text-[#1C1917] tabular-nums">
                {formatINR(payingItem.amount)}
              </span>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                Bank / Account
              </label>
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(Number(e.target.value))}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                {accounts
                  .filter((a) => !a.archived)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.type})
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Time
                </label>
                <input
                  type="time"
                  value={payTime}
                  onChange={(e) => setPayTime(e.target.value)}
                  required
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>
          </div>
        )}
      </FormSheet>

      <ConfirmDialog
        isOpen={confirmLoadSample}
        title="Load Sample Data?"
        message="This will populate realistic sample accounts, transactions, budgets, loans, and investments."
        confirmLabel="Load Sample Data"
        onConfirm={async () => {
          await loadSampleData();
          setConfirmLoadSample(false);
        }}
        onCancel={() => setConfirmLoadSample(false)}
      />
    </div>
  );
}
