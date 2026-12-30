import { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  calculateSafeToday,
  getSavedSalaryDay,
  saveSalaryDay,
  type ObligationKind,
} from '../utils/safeSpend';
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
  const prevMonthDate = new Date(nowLocal.getFullYear(), nowLocal.getMonth() - 1, 1);
  const lastMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const monthlyIncome = transactions
    .filter((t) => t.type === 'Income' && t.date.startsWith(currentMonth))
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const monthlyExpense = transactions
    .filter((t) => t.type === 'Expense' && t.date.startsWith(currentMonth))
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const lastMonthIncome = transactions
    .filter((t) => t.type === 'Income' && t.date.startsWith(lastMonth))
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const lastMonthExpense = transactions
    .filter((t) => t.type === 'Expense' && t.date.startsWith(lastMonth))
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const calcDeltaPct = (cur: Decimal, prev: Decimal): number | null => {
    if (prev.lessThanOrEqualTo(0)) return null;
    return cur.minus(prev).div(prev).times(100).toDecimalPlaces(0).toNumber();
  };
  const incomeDeltaPct = calcDeltaPct(monthlyIncome, lastMonthIncome);
  const expenseDeltaPct = calcDeltaPct(monthlyExpense, lastMonthExpense);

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
  const [showSafeBreakdown, setShowSafeBreakdown] = useState(false);
  const [salaryDayOverride, setSalaryDayOverride] = useState<number | null>(() =>
    getSavedSalaryDay()
  );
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
  const [quickFocused, setQuickFocused] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [quickFeedback, setQuickFeedback] = useState<{ text: string; ok: boolean } | null>(null);
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const budgets = useLiveQuery(() => db.budgets.toArray(), [], []);

  useEffect(() => {
    const onKb = (e: Event) => {
      setKeyboardOpen(Boolean((e as CustomEvent<boolean>).detail));
    };
    window.addEventListener('mm-keyboard-open', onKb);
    return () => window.removeEventListener('mm-keyboard-open', onKb);
  }, []);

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
  const recurring = useLiveQuery(() => db.recurring.toArray(), [], []);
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
  const budgetBarWidth = Math.min(100, Math.max(0, rawBudgetUsedPct));

  const safeSpend = calculateSafeToday({
    accounts,
    recurring,
    investments,
    goals,
    categories,
    transactions,
    salaryDayOverride,
    privacyMasked,
    now,
  });

  // Last 7 days daily spending (local dates, decimal.js exact)
  const last7Days = (() => {
    const totals = new Map<string, Decimal>();
    for (const t of transactions) {
      if (t.type !== 'Expense') continue;
      totals.set(t.date, (totals.get(t.date) ?? new Decimal(0)).plus(toDecimal(t.amount)));
    }
    const days: { iso: string; label: string; amount: Decimal; isToday: boolean }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2);
      days.push({
        iso,
        label,
        amount: totals.get(iso) ?? new Decimal(0),
        isToday: i === 0,
      });
    }
    const total = days.reduce((s, d) => s.plus(d.amount), new Decimal(0));
    const max = days.reduce((m, d) => (d.amount.greaterThan(m) ? d.amount : m), new Decimal(0));
    const avg = total.div(7);
    return { days, total, max, avg };
  })();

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
                    date: parsed.date ?? todayStr,
                    time: new Date().toTimeString().slice(0, 5),
                    note: parsed.note || undefined,
                  });
                  setQuickInput('');
                  setQuickFocused(false);
                  quickInputRef.current?.blur();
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
                ref={quickInputRef}
                type="text"
                placeholder='Quick add: "180 lunch upi" or "500 hdfc to axis"'
                value={quickInput}
                onFocus={() => setQuickFocused(true)}
                onBlur={() => setQuickFocused(false)}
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

      {/* Monthly Income vs Expense Summary (Compact + % vs Last Month) */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3">
          <div className="flex items-center justify-between gap-1">
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] text-[11px] font-medium">
              <ArrowDownLeft size={13} />
              <span>Income</span>
            </div>
            {incomeDeltaPct !== null && (
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  incomeDeltaPct >= 0 ? 'text-[#15803D]' : 'text-[#C2410C]'
                }`}
              >
                {incomeDeltaPct >= 0 ? `+${incomeDeltaPct}%` : `${incomeDeltaPct}%`}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-base font-bold text-[#15803D] tabular-nums">
            {maskINR(monthlyIncome)}
          </p>
          <p className="text-[10px] text-[#78716C]">
            {incomeDeltaPct !== null ? 'vs last month' : 'This month'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3">
          <div className="flex items-center justify-between gap-1">
            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#C2410C] text-[11px] font-medium">
              <ArrowUpRight size={13} />
              <span>Expense</span>
            </div>
            {expenseDeltaPct !== null && (
              <span
                className={`text-[10px] font-semibold tabular-nums ${
                  expenseDeltaPct <= 0 ? 'text-[#15803D]' : 'text-[#C2410C]'
                }`}
              >
                {expenseDeltaPct >= 0 ? `+${expenseDeltaPct}%` : `${expenseDeltaPct}%`}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-base font-bold text-[#C2410C] tabular-nums">
            {maskINR(monthlyExpense)}
          </p>
          <p className="text-[10px] text-[#78716C]">
            {expenseDeltaPct !== null ? 'vs last month' : 'This month'}
          </p>
        </div>
      </div>

      {/* Safe Today & Monthly Budget Bar */}
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setShowSafeBreakdown(true)}
          className="w-full rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3 space-y-2 text-left active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#78716C]">
                Safe Today
              </p>
              <p
                className={`text-lg font-bold tabular-nums leading-tight mt-0.5 ${
                  safeSpend.shortfall.greaterThan(0) ? 'text-[#C2410C]' : 'text-[#1B4332]'
                }`}
              >
                {maskINR(safeSpend.safeToday)}
              </p>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <p className="text-xs font-semibold text-[#1C1917]">
                {safeSpend.daysLeft} day{safeSpend.daysLeft === 1 ? '' : 's'} left
              </p>
              <p className="text-[11px] text-[#78716C]">
                {safeSpend.horizonSource === 'month_end'
                  ? 'to month end'
                  : `to ${safeSpend.horizonLabel}`}
              </p>
            </div>
          </div>

          {safeSpend.insights.length > 0 && (
            <div className="border-t border-[#E8E3DC] pt-2.5 space-y-1">
              {safeSpend.insights.map((ins, idx) => (
                <p
                  key={idx}
                  className={`text-[11px] leading-snug flex items-start gap-1.5 ${
                    ins.tone === 'warn'
                      ? 'text-[#C2410C]'
                      : ins.tone === 'good'
                        ? 'text-[#15803D]'
                        : 'text-[#78716C]'
                  }`}
                >
                  <span
                    className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${
                      ins.tone === 'warn'
                        ? 'bg-[#C2410C]'
                        : ins.tone === 'good'
                          ? 'bg-[#15803D]'
                          : ins.tone === 'info'
                            ? 'bg-[#1B4332]'
                            : 'bg-[#A8A29E]'
                    }`}
                  />
                  <span>{ins.text}</span>
                </p>
              ))}
            </div>
          )}
        </button>

        {/* Last 7 Days Spending */}
        <div className="w-full rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
                Last 7 Days
              </p>
              <p className="text-lg font-bold text-[#1C1917] tabular-nums mt-0.5">
                {maskINR(last7Days.total)}
              </p>
            </div>
            <div className="text-right tabular-nums">
              <p className="text-xs font-semibold text-[#78716C]">
                {maskINR(last7Days.avg)}/day
              </p>
              <p className="text-[10px] text-[#A8A29E]">7-day avg</p>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 items-end h-20 pt-2">
            {last7Days.days.map((d) => {
              const pct = last7Days.max.greaterThan(0)
                ? Math.max(d.amount.greaterThan(0) ? 10 : 4, d.amount.div(last7Days.max).times(100).toNumber())
                : 4;
              const isPeak = last7Days.max.greaterThan(0) && d.amount.equals(last7Days.max);
              return (
                <div key={d.iso} className="flex flex-col items-center gap-1 h-full justify-end">
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      title={`${d.iso}: ${maskINR(d.amount)}`}
                      className={`w-full max-w-[26px] rounded-t-md transition-all ${
                        d.amount.isZero()
                          ? 'bg-[#F4F0EA]'
                          : d.isToday
                            ? 'bg-[#1B4332]'
                            : isPeak
                              ? 'bg-[#C2410C]'
                              : 'bg-[#1B4332]/35'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span
                    className={`text-[10px] tabular-nums leading-none ${
                      d.isToday ? 'font-bold text-[#1B4332]' : 'text-[#78716C]'
                    }`}
                  >
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {totalBudgetLimit.greaterThan(0) && (
          <button
            type="button"
            onClick={onGoToBudgets}
            className="w-full rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-2 text-left active:scale-[0.98] transition-transform"
          >
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-[#1C1917]">Monthly Budget</span>
              <span
                className={`font-bold ${
                  rawBudgetUsedPct >= 100
                    ? 'text-[#C2410C]'
                    : rawBudgetUsedPct >= 80
                      ? 'text-[#B45309]'
                      : 'text-[#1B4332]'
                }`}
              >
                {rawBudgetUsedPct.toFixed(0)}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  rawBudgetUsedPct >= 100
                    ? 'bg-[#C2410C]'
                    : rawBudgetUsedPct >= 80
                      ? 'bg-[#B45309]'
                      : 'bg-[#1B4332]'
                }`}
                style={{ width: `${budgetBarWidth}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#78716C] tabular-nums">
              <span>Spent: {maskINR(budgetedMonthlyExpense)}</span>
              <span>Limit: {maskINR(totalBudgetLimit)}</span>
            </div>
          </button>
        )}
      </div>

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

      {/* Floating Action Button (+) — hides when Quick Add or soft keyboard is active */}
      {!quickFocused && !keyboardOpen && !quickInput.trim() && (
        <button
          type="button"
          onClick={onOpenAddTx}
          aria-label="Add transaction"
          className="fixed bottom-[calc(80px+env(safe-area-inset-bottom))] right-4 z-30 w-14 h-14 rounded-full bg-[#1B4332] hover:bg-[#1B4332]/90 active:scale-95 text-[#FAF8F5] border border-[#1B4332] flex items-center justify-center transition"
        >
          <Plus size={26} strokeWidth={2.5} />
        </button>
      )}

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

      <FormSheet
        isOpen={showSafeBreakdown}
        title="Safe Today Breakdown"
        submitLabel="Done"
        onClose={() => setShowSafeBreakdown(false)}
        onSubmit={(e) => {
          e.preventDefault();
          setShowSafeBreakdown(false);
        }}
      >
        <div className="space-y-3">
          {/* Salary Day Selector */}
          <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1C1917]">Salary / Income Day</p>
                <p className="text-[11px] text-[#78716C] truncate">{safeSpend.horizonSourceNote}</p>
              </div>
              <select
                value={salaryDayOverride ?? ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null;
                  setSalaryDayOverride(val);
                  saveSalaryDay(val);
                }}
                className="min-h-[38px] px-2.5 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-xs font-medium text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value="">Auto-detect</option>
                {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
                  <option key={day} value={day}>
                    Day {day}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Exact Calculation Box */}
          <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] divide-y divide-[#E8E3DC] px-3.5 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#78716C]">Liquid Balance</span>
              <span className="font-semibold text-[#1C1917] tabular-nums">
                {maskINR(safeSpend.liquidBalance)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#78716C]">
                Reserved Dues &amp; Goals ({safeSpend.upcomingDuesCount})
              </span>
              <span className="font-semibold text-[#C2410C] tabular-nums">
                −{maskINR(safeSpend.upcomingDuesTotal)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#78716C]">Free Cash</span>
              <span
                className={`font-semibold tabular-nums ${
                  safeSpend.freeCash.isNegative() ? 'text-[#C2410C]' : 'text-[#1C1917]'
                }`}
              >
                {safeSpend.freeCash.isNegative()
                  ? `−${maskINR(safeSpend.freeCash.abs())}`
                  : maskINR(safeSpend.freeCash)}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[#78716C]">Days to {safeSpend.horizonLabel}</span>
              <span className="font-semibold text-[#1C1917] tabular-nums">
                {safeSpend.daysLeft} day{safeSpend.daysLeft === 1 ? '' : 's'}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="font-semibold text-[#1C1917]">Safe Today</span>
              <span
                className={`text-sm font-bold tabular-nums ${
                  safeSpend.shortfall.greaterThan(0) ? 'text-[#C2410C]' : 'text-[#1B4332]'
                }`}
              >
                {maskINR(safeSpend.safeToday)}/day
              </span>
            </div>
          </div>

          {/* Pace Forecast */}
          {safeSpend.dailyPace.greaterThan(0) && (
            <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] p-3.5 space-y-1 text-xs">
              <p className="font-semibold text-[#1C1917]">14-Day Pace Forecast</p>
              <p className="text-[#78716C] tabular-nums">
                Avg spend: <span className="font-semibold text-[#1C1917]">{maskINR(safeSpend.dailyPace)}/day</span>
                {safeSpend.runwayDays !== null ? (
                  <> • Runway: <span className={`font-semibold ${safeSpend.runwayDays < safeSpend.daysLeft ? 'text-[#C2410C]' : 'text-[#15803D]'}`}>{safeSpend.runwayDays}d</span></>
                ) : null}
              </p>
            </div>
          )}

          {/* Upcoming Obligations List */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#1C1917]">
              Reserved Before {safeSpend.horizonLabel}
            </p>
            {safeSpend.obligations.length === 0 ? (
              <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] p-3.5 text-xs text-[#78716C]">
                No upcoming bills, EMIs, credit cards, SIPs, or goal slices before {safeSpend.horizonLabel}.
              </div>
            ) : (
              <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] divide-y divide-[#E8E3DC] px-3.5">
                {safeSpend.obligations.map((o, idx) => {
                  const kindLabels: Record<ObligationKind, string> = {
                    emi: 'Loan EMI',
                    card: 'Credit Card',
                    bill: 'Bill',
                    sip: 'SIP',
                    goal: 'Goal',
                  };
                  return (
                    <div key={`${o.kind}-${o.label}-${idx}`} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-[#1C1917] truncate">{o.label}</p>
                        <p className="text-[11px] text-[#78716C]">
                          {kindLabels[o.kind]}
                          {o.kind !== 'goal' ? ` • ${o.daysLeft === 0 ? 'Today' : o.daysLeft === 1 ? 'Tomorrow' : `in ${o.daysLeft}d`} (${o.date})` : o.meta ? ` • ${o.meta}` : ''}
                        </p>
                      </div>
                      <span className="font-semibold text-[#C2410C] tabular-nums shrink-0">
                        {maskINR(o.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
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
