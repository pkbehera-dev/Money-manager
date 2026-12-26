import Decimal from 'decimal.js';
import type {
  Account,
  Budget,
  Category,
  GoalRecord,
  InvestmentRecord,
  RecurringRecord,
  TransactionRecord,
} from '../db/schema';
import { formatINR, toDecimal } from './currency';
import { calculateSafeToday, getSavedSalaryDay } from './safeSpend';

export type TimeframeKey = '1M' | 'LM' | '3M' | '6M' | 'ALL';

export interface HealthPillar {
  id: string;
  label: string;
  score: number;
  max: number;
  detail: string;
}

export interface SmartInsightCard {
  id: string;
  tier: 'critical' | 'amber' | 'sage';
  title: string;
  detail: string;
}

export interface CategorySpendItem {
  name: string;
  color: string;
  amount: Decimal;
  pct: number;
  changePct: number | null;
}

export interface InsightsReport {
  healthScore: number;
  healthBand: 'Strong' | 'Steady' | 'Needs Attention';
  pillars: HealthPillar[];
  projection: {
    dailyBurn: Decimal;
    projectedExpense: Decimal;
    projectedNet: Decimal;
    safeDailySpend: Decimal | null;
    vsLastMonthPct: number | null;
  };
  smartInsights: SmartInsightCard[];
  trendMonths: { key: string; label: string; inc: Decimal; exp: Decimal }[];
  categoryBreakdown: CategorySpendItem[];
  totalPeriodExpense: Decimal;
  totalPeriodIncome: Decimal;
  savingsRatePct: number;
  netCashflow: Decimal;
  netCashflowDeltaPct: number | null;
  mix: {
    liquid: Decimal;
    investments: Decimal;
    debt: Decimal;
  };
  topExpenses: { id?: number; title: string; date: string; amount: Decimal }[];
}

function toLocalMonthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function computeInsightsReport(params: {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  budgets: Budget[];
  investments: InvestmentRecord[];
  recurring?: RecurringRecord[];
  goals?: GoalRecord[];
  salaryDayOverride?: number | null;
  timeframe: TimeframeKey;
}): InsightsReport {
  const {
    accounts,
    categories,
    transactions,
    budgets,
    investments,
    recurring = [],
    goals = [],
    salaryDayOverride = getSavedSalaryDay(),
    timeframe,
  } = params;
  const now = new Date();
  const currentMonthKey = toLocalMonthKey(now);
  const daysElapsed = Math.max(1, now.getDate());
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysInLastMonth = new Date(now.getFullYear(), now.getMonth(), 0).getDate();

  const periodMonthKeys: string[] = [];
  const priorMonthKeys: string[] = [];
  if (timeframe === 'LM') {
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const pm = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    periodMonthKeys.push(toLocalMonthKey(lm));
    priorMonthKeys.push(toLocalMonthKey(pm));
  } else if (timeframe === 'ALL') {
    const monthsSet = new Set(transactions.map((t) => t.date.slice(0, 7)));
    if (monthsSet.size === 0) monthsSet.add(currentMonthKey);
    periodMonthKeys.push(...Array.from(monthsSet).sort());
  } else {
    const monthsCount = timeframe === '1M' ? 1 : timeframe === '3M' ? 3 : 6;
    for (let i = monthsCount - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      periodMonthKeys.push(toLocalMonthKey(d));
      const pd = new Date(now.getFullYear(), now.getMonth() - i - monthsCount, 1);
      priorMonthKeys.push(toLocalMonthKey(pd));
    }
  }

  const periodSet = new Set(periodMonthKeys);
  const priorSet = new Set(priorMonthKeys);

  const periodTx = transactions.filter((t) => periodSet.has(t.date.slice(0, 7)));
  const priorTx = transactions.filter((t) => priorSet.has(t.date.slice(0, 7)));

  const totalPeriodIncome = periodTx
    .filter((t) => t.type === 'Income')
    .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));

  const totalPeriodExpense = periodTx
    .filter((t) => t.type === 'Expense')
    .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));

  // Current month totals for projection & health
  const curMonthTx = transactions.filter((t) => t.date.startsWith(currentMonthKey));
  const curMonthIncome = curMonthTx
    .filter((t) => t.type === 'Income')
    .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
  const curMonthExpense = curMonthTx
    .filter((t) => t.type === 'Expense')
    .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));

  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthKey = toLocalMonthKey(lastMonthDate);
  const lastMonthExpense = transactions
    .filter((t) => t.type === 'Expense' && t.date.startsWith(lastMonthKey))
    .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));

  // 1. Health Score (4 pillars)
  // Pillar 1: Savings Rate (30 pts, target >= 20%)
  const periodSavingsRatePct = totalPeriodIncome.greaterThan(0)
    ? totalPeriodIncome.minus(totalPeriodExpense).div(totalPeriodIncome).times(100).toNumber()
    : 0;
  const savingsRatePct =
    totalPeriodIncome.greaterThan(0)
      ? periodSavingsRatePct
      : timeframe === '1M' && curMonthIncome.greaterThan(0)
        ? curMonthIncome.minus(curMonthExpense).div(curMonthIncome).times(100).toNumber()
        : 0;
  const savingsPts =
    totalPeriodIncome.isZero() && curMonthIncome.isZero()
      ? 15
      : Math.max(0, Math.min(30, Math.round((Math.max(0, savingsRatePct) / 20) * 30)));

  // Pillar 2: Budget Adherence (25 pts)
  const spentByCatCur = new Map<number, Decimal>();
  for (const tx of curMonthTx) {
    if (tx.type === 'Expense' && tx.categoryId) {
      spentByCatCur.set(
        tx.categoryId,
        (spentByCatCur.get(tx.categoryId) ?? new Decimal(0)).plus(toDecimal(tx.amount))
      );
    }
  }
  let overBudgetCount = 0;
  for (const b of budgets) {
    const lim = toDecimal(b.limit);
    const sp = spentByCatCur.get(b.categoryId) ?? new Decimal(0);
    if (lim.greaterThan(0) && sp.greaterThan(lim)) {
      overBudgetCount++;
    }
  }
  const budgetPts =
    budgets.length === 0
      ? 20
      : Math.max(0, Math.round(25 - overBudgetCount * (25 / Math.max(1, budgets.length))));

  // Pillar 3: Credit Utilization (20 pts, target <= 30%)
  const cards = accounts.filter((a) => a.type === 'Credit Card' && !a.archived);
  const totalCardOwed = cards.reduce((s, c) => s.plus(toDecimal(c.balance)), new Decimal(0));
  const totalCardLimit = cards.reduce((s, c) => s.plus(toDecimal(c.cardLimit ?? '0')), new Decimal(0));
  const utilPct = totalCardLimit.greaterThan(0)
    ? totalCardOwed.div(totalCardLimit).times(100).toNumber()
    : 0;
  const creditPts =
    totalCardLimit.isZero()
      ? 20
      : utilPct <= 30
        ? 20
        : Math.max(0, Math.round(20 - ((utilPct - 30) / 70) * 20));

  // Pillar 4: Emergency Runway / Debt Load (25 pts)
  const liquid = accounts
    .filter((a) => (a.type === 'Bank' || a.type === 'Cash' || a.type === 'Others') && !a.archived)
    .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
  const periodCount = Math.max(1, periodMonthKeys.length);
  const avgMonthlyExp =
    totalPeriodExpense.greaterThan(0)
      ? totalPeriodExpense.div(periodCount)
      : curMonthExpense;
  const runwayMonths = avgMonthlyExp.greaterThan(0)
    ? liquid.div(avgMonthlyExp).toNumber()
    : liquid.greaterThan(0)
      ? 6
      : 0;
  const runwayPts = Math.max(0, Math.min(25, Math.round((runwayMonths / 6) * 25)));

  const healthScore = Math.max(0, Math.min(100, savingsPts + budgetPts + creditPts + runwayPts));
  const healthBand: InsightsReport['healthBand'] =
    healthScore >= 80 ? 'Strong' : healthScore >= 60 ? 'Steady' : 'Needs Attention';

  const pillars: HealthPillar[] = [
    {
      id: 'savings',
      label: 'Savings Rate',
      score: savingsPts,
      max: 30,
      detail: `${savingsRatePct.toFixed(1)}% saved (target ≥ 20%)`,
    },
    {
      id: 'budget',
      label: 'Budget Adherence',
      score: budgetPts,
      max: 25,
      detail:
        budgets.length === 0
          ? 'No budgets set yet'
          : `${overBudgetCount} of ${budgets.length} categories over limit`,
    },
    {
      id: 'credit',
      label: 'Credit Utilization',
      score: creditPts,
      max: 20,
      detail:
        totalCardLimit.isZero()
          ? 'No active credit card limits'
          : `${utilPct.toFixed(1)}% used (target ≤ 30%)`,
    },
    {
      id: 'runway',
      label: 'Emergency Runway',
      score: runwayPts,
      max: 25,
      detail: `${runwayMonths.toFixed(1)} months of expenses covered`,
    },
  ];

  // 2. End-of-Month Projection (Safe Today synced with Home & NERO AI)
  const dailyBurn = curMonthExpense.div(daysElapsed);
  const projectedExpense = dailyBurn.times(daysInMonth);
  const projectedNet = curMonthIncome.minus(projectedExpense);
  const safeSpendSummary = calculateSafeToday({
    accounts,
    recurring,
    investments,
    goals,
    categories,
    transactions,
    salaryDayOverride,
    now,
  });
  const safeDailySpend = safeSpendSummary.safeToday;

  const lastMonthDailyBurn = lastMonthExpense.greaterThan(0)
    ? lastMonthExpense.div(daysInLastMonth)
    : new Decimal(0);
  const vsLastMonthPct = lastMonthDailyBurn.greaterThan(0)
    ? dailyBurn.minus(lastMonthDailyBurn).div(lastMonthDailyBurn).times(100).toDecimalPlaces(0).toNumber()
    : null;

  // 3. Rule-Based Smart Insights Feed
  const smartInsights: SmartInsightCard[] = [];

  for (const c of cards) {
    const lim = toDecimal(c.cardLimit ?? '0');
    const owed = toDecimal(c.balance);
    if (lim.greaterThan(0) && owed.div(lim).times(100).greaterThan(30)) {
      const target30 = lim.times(0.3);
      const payTo30 = owed.minus(target30);
      smartInsights.push({
        id: `cc-nudge-${c.id}`,
        tier: 'critical',
        title: `Lower ${c.name} Utilization`,
        detail: `Paying ${formatINR(payTo30)} brings utilization under 30% for a healthier credit score.`,
      });
    }
  }

  if (avgMonthlyExp.greaterThan(0) && liquid.greaterThan(avgMonthlyExp.times(6))) {
    const excess = liquid.minus(avgMonthlyExp.times(6));
    smartInsights.push({
      id: 'idle-cash',
      tier: 'sage',
      title: 'Idle Cash Opportunity',
      detail: `You hold ${formatINR(excess)} above your 6-month emergency buffer—consider an FD or Mutual Fund.`,
    });
  }

  const loans = accounts.filter((a) => a.type === 'Loan' && !a.archived && toDecimal(a.balance).greaterThan(0));
  for (const l of loans) {
    const emi = toDecimal(l.monthlyEmi ?? '0');
    if (emi.greaterThan(0)) {
      const estMonths = Math.ceil(toDecimal(l.balance).div(emi).toNumber());
      smartInsights.push({
        id: `loan-milestone-${l.id}`,
        tier: 'amber',
        title: `Debt Payoff: ${l.name}`,
        detail: `At ${formatINR(emi)}/mo, you're ~${estMonths} months away from clearing ${formatINR(l.balance)}.`,
      });
    }
  }

  // Weekend vs Weekday skew
  let weekendExp = new Decimal(0);
  let weekdayExp = new Decimal(0);
  for (const tx of periodTx) {
    if (tx.type !== 'Expense') continue;
    const day = new Date(tx.date + 'T00:00:00').getDay();
    if (day === 0 || day === 6) weekendExp = weekendExp.plus(toDecimal(tx.amount));
    else weekdayExp = weekdayExp.plus(toDecimal(tx.amount));
  }
  if (totalPeriodExpense.greaterThan(0)) {
    const weekendPct = weekendExp.div(totalPeriodExpense).times(100).toNumber();
    if (weekendPct >= 40) {
      smartInsights.push({
        id: 'weekend-skew',
        tier: 'amber',
        title: 'Weekend Spending Skew',
        detail: `${weekendPct.toFixed(0)}% of your spending happens on Saturdays & Sundays.`,
      });
    }
  }

  if (smartInsights.length === 0 && transactions.length > 0) {
    smartInsights.push({
      id: 'steady-pace',
      tier: 'sage',
      title: 'Steady Financial Pace',
      detail: `Your cashflow and credit utilization look balanced for this period.`,
    });
  }

  // 4. Cashflow Trend
  const trendMonths = periodMonthKeys.map((key) => {
    const d = new Date(key + '-01T00:00:00');
    const label = d.toLocaleDateString('en-IN', { month: 'short' });
    const inc = transactions
      .filter((t) => t.type === 'Income' && t.date.startsWith(key))
      .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    const exp = transactions
      .filter((t) => t.type === 'Expense' && t.date.startsWith(key))
      .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    return { key, label, inc, exp };
  });

  // 5. Spending by Category + prior period comparison
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const curCatTotals = new Map<string, { name: string; color: string; amount: Decimal }>();
  for (const tx of periodTx) {
    if (tx.type !== 'Expense') continue;
    const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
    const key = cat?.id ? String(cat.id) : 'uncategorized';
    const existing = curCatTotals.get(key);
    const amt = toDecimal(tx.amount);
    if (existing) existing.amount = existing.amount.plus(amt);
    else {
      curCatTotals.set(key, {
        name: cat?.name ?? 'Uncategorized',
        color: cat?.color ?? '#78716C',
        amount: amt,
      });
    }
  }

  const priorCatTotals = new Map<string, Decimal>();
  for (const tx of priorTx) {
    if (tx.type !== 'Expense') continue;
    const key = tx.categoryId ? String(tx.categoryId) : 'uncategorized';
    priorCatTotals.set(key, (priorCatTotals.get(key) ?? new Decimal(0)).plus(toDecimal(tx.amount)));
  }

  const categoryBreakdown: CategorySpendItem[] = [...curCatTotals.entries()]
    .map(([key, item]) => {
      const pct = totalPeriodExpense.greaterThan(0)
        ? item.amount.div(totalPeriodExpense).times(100).toDecimalPlaces(1).toNumber()
        : 0;
      const prev = priorCatTotals.get(key);
      const changePct =
        prev && prev.greaterThan(0)
          ? item.amount.minus(prev).div(prev).times(100).toDecimalPlaces(0).toNumber()
          : null;
      return { ...item, pct, changePct };
    })
    .sort((a, b) => b.amount.minus(a.amount).toNumber());

  // 6. Asset vs Debt Mix (exclude closed investments to match Home Net Worth)
  const invTotal = investments
    .filter((i) => i.status !== 'closed')
    .reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
  const debtTotal = accounts
    .filter((a) => (a.type === 'Credit Card' || a.type === 'Loan') && !a.archived)
    .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));

  // 7. Top 5 Largest Expenses
  const topExpenses = [...periodTx]
    .filter((t) => t.type === 'Expense')
    .sort((a, b) => toDecimal(b.amount).minus(toDecimal(a.amount)).toNumber())
    .slice(0, 5)
    .map((t) => ({
      id: t.id,
      title: (t.categoryId && catMap.get(t.categoryId)?.name) || t.payee || t.note || 'Expense',
      date: t.date,
      amount: toDecimal(t.amount),
    }));

  return {
    healthScore,
    healthBand,
    pillars,
    projection: {
      dailyBurn,
      projectedExpense,
      projectedNet,
      safeDailySpend,
      vsLastMonthPct,
    },
    smartInsights: smartInsights.slice(0, 5),
    trendMonths,
    categoryBreakdown,
    totalPeriodExpense,
    totalPeriodIncome,
    savingsRatePct: periodSavingsRatePct,
    netCashflow: totalPeriodIncome.minus(totalPeriodExpense),
    netCashflowDeltaPct: (() => {
      if (timeframe === 'ALL') return null;
      const priorInc = priorTx
        .filter((t) => t.type === 'Income')
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      const priorExp = priorTx
        .filter((t) => t.type === 'Expense')
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      const priorNet = priorInc.minus(priorExp);
      const curNet = totalPeriodIncome.minus(totalPeriodExpense);
      if (priorNet.isZero()) return null;
      return curNet.minus(priorNet).div(priorNet.abs()).times(100).toNumber();
    })(),
    mix: {
      liquid,
      investments: invTotal,
      debt: debtTotal,
    },
    topExpenses,
  };
}
