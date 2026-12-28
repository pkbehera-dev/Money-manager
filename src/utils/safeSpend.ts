import Decimal from 'decimal.js';
import type {
  Account,
  Category,
  GoalRecord,
  InvestmentRecord,
  RecurringFrequency,
  RecurringRecord,
  TransactionRecord,
} from '../db/schema';
import { formatINR, toDecimal } from './currency';
import { getCreditCardBillSplit } from './cardDates';

export const SALARY_DAY_STORAGE_KEY = 'mm_salary_day';

export function getSavedSalaryDay(): number | null {
  try {
    const raw = Number(localStorage.getItem(SALARY_DAY_STORAGE_KEY) || 0);
    if (Number.isInteger(raw) && raw >= 1 && raw <= 31) return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveSalaryDay(day: number | null): void {
  try {
    if (day && day >= 1 && day <= 31) {
      localStorage.setItem(SALARY_DAY_STORAGE_KEY, String(Math.floor(day)));
    } else {
      localStorage.removeItem(SALARY_DAY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export type ObligationKind = 'emi' | 'card' | 'bill' | 'sip' | 'goal';

export interface UpcomingObligation {
  label: string;
  amount: Decimal;
  date: string; // YYYY-MM-DD
  daysLeft: number;
  kind: ObligationKind;
  meta?: string;
}

export interface SafeSpendInsight {
  tone: 'good' | 'warn' | 'info' | 'muted';
  text: string;
}

export type HorizonSource = 'manual' | 'recurring_income' | 'detected_salary' | 'month_end';

export interface SafeSpendSummary {
  safeToday: Decimal;
  freeCash: Decimal;
  liquidBalance: Decimal;
  upcomingDuesTotal: Decimal;
  upcomingDuesCount: number;
  obligations: UpcomingObligation[];
  totalsByKind: Record<ObligationKind, Decimal>;
  nextDue: UpcomingObligation | null;
  shortfall: Decimal;
  horizonDate: string; // YYYY-MM-DD
  horizonLabel: string; // e.g. "Salary (1 Jan)"
  horizonSource: HorizonSource;
  horizonSourceNote: string;
  daysLeft: number;
  dailyPace: Decimal;
  projectedBalance: Decimal;
  runwayDays: number | null;
  insights: SafeSpendInsight[];
}

function toLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseLocalDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function advanceDate(d: Date, freq: RecurringFrequency): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (freq === 'Daily') next.setDate(next.getDate() + 1);
  else if (freq === 'Weekly') next.setDate(next.getDate() + 7);
  else if (freq === 'Monthly') next.setMonth(next.getMonth() + 1);
  else if (freq === 'Quarterly') next.setMonth(next.getMonth() + 3);
  else if (freq === 'Yearly') next.setFullYear(next.getFullYear() + 1);
  return next;
}

function nextClampedDayOfMonth(dayOfMonth: number, today: Date, strictlyAfter = false): Date {
  const clamped = Math.max(1, Math.min(31, Math.floor(dayOfMonth)));
  const make = (y: number, m: number) => {
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(clamped, last));
  };
  let target = make(today.getFullYear(), today.getMonth());
  if (strictlyAfter ? target <= today : target < today) {
    target = make(today.getFullYear(), today.getMonth() + 1);
  }
  return target;
}

function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

function shortDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function countdownText(daysLeft: number): string {
  if (daysLeft <= 0) return 'today';
  if (daysLeft === 1) return 'tomorrow';
  return `in ${daysLeft}d`;
}

function detectSalaryDayFromTransactions(
  transactions: TransactionRecord[],
  categories: Category[],
  today: Date
): { day: number; label: string } | null {
  const catMap = new Map(categories.map((c) => [c.id, c.name.toLowerCase()]));
  const cutoff = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 120);
  const cutoffIso = toLocalIso(cutoff);
  const salaryRegex = /\b(salary|paycheck|payroll|stipend|wage|wages)\b/i;

  const incomes = transactions
    .filter((t) => t.type === 'Income' && t.date >= cutoffIso && toDecimal(t.amount).greaterThan(0))
    .sort((a, b) => b.date.localeCompare(a.date));

  if (incomes.length === 0) return null;

  // Prefer explicit salary-like entries
  const salaryTxs = incomes.filter((t) => {
    const catName = t.categoryId ? catMap.get(t.categoryId) ?? '' : '';
    const text = `${t.note ?? ''} ${t.payee ?? ''} ${catName}`;
    return salaryRegex.test(text);
  });

  if (salaryTxs.length > 0) {
    const latest = parseLocalDate(salaryTxs[0].date);
    if (latest) {
      return { day: latest.getDate(), label: 'Salary' };
    }
  }

  // Fallback: largest income transaction in the window (if at least ₹5,000 or >= 2 incomes)
  const largest = [...incomes].sort((a, b) => toDecimal(b.amount).comparedTo(toDecimal(a.amount)))[0];
  if (largest && (toDecimal(largest.amount).greaterThanOrEqualTo(5000) || incomes.length >= 2)) {
    const d = parseLocalDate(largest.date);
    if (d) {
      return { day: d.getDate(), label: 'Income' };
    }
  }

  return null;
}

export function calculateSafeToday(params: {
  accounts: Account[];
  recurring: RecurringRecord[];
  investments: InvestmentRecord[];
  goals?: GoalRecord[];
  categories?: Category[];
  transactions: TransactionRecord[];
  salaryDayOverride?: number | null;
  privacyMasked?: boolean;
  now?: Date;
}): SafeSpendSummary {
  const {
    accounts,
    recurring,
    investments,
    goals = [],
    categories = [],
    transactions,
    salaryDayOverride = null,
    privacyMasked = false,
  } = params;
  const rawNow = params.now ?? new Date();
  const today = new Date(rawNow.getFullYear(), rawNow.getMonth(), rawNow.getDate());
  const todayIso = toLocalIso(today);
  const currentMonth = todayIso.slice(0, 7);

  const fmt = (v: Decimal) => (privacyMasked ? '₹••••' : formatINR(v));

  // 1. Liquid balance (active Bank / Cash / Others)
  const liquidBalance = accounts
    .filter((a) => !a.archived && a.type !== 'Loan' && a.type !== 'Credit Card')
    .reduce((sum, a) => sum.plus(toDecimal(a.balance)), new Decimal(0));

  // 2. Determine next salary / income date (4-tier smart detection)
  let horizonDateObj: Date | null = null;
  let horizonName = '';
  let horizonSource: HorizonSource = 'month_end';
  let horizonSourceNote = 'Fallback to month end';

  if (salaryDayOverride && salaryDayOverride >= 1 && salaryDayOverride <= 31) {
    horizonDateObj = nextClampedDayOfMonth(salaryDayOverride, today, true);
    horizonName = 'Salary';
    horizonSource = 'manual';
    horizonSourceNote = `Custom salary day (${ordinalDay(salaryDayOverride)})`;
  } else {
    // Tier 2: Explicit recurring Income rule
    for (const r of recurring) {
      if (r.type !== 'Income') continue;
      const amt = toDecimal(r.amount);
      if (amt.lessThanOrEqualTo(0)) continue;
      let d = parseLocalDate(r.nextDate);
      if (!d) continue;
      let guard = 0;
      while (d <= today && guard < 366) {
        d = advanceDate(d, r.frequency);
        guard++;
      }
      if (d > today && (!horizonDateObj || d < horizonDateObj)) {
        horizonDateObj = d;
        horizonName = r.name || 'Salary';
      }
    }
    if (horizonDateObj) {
      horizonSource = 'recurring_income';
      horizonSourceNote = `From recurring rule: ${horizonName}`;
    } else {
      // Tier 3: Auto-detect from past salary/income transactions
      const detected = detectSalaryDayFromTransactions(transactions, categories, today);
      if (detected) {
        horizonDateObj = nextClampedDayOfMonth(detected.day, today, true);
        horizonName = detected.label;
        horizonSource = 'detected_salary';
        horizonSourceNote = `Detected from past ${detected.label.toLowerCase()} (~${ordinalDay(detected.day)})`;
      } else {
        // Tier 4: Month end fallback
        horizonDateObj = new Date(today.getFullYear(), today.getMonth() + 1, 0);
        horizonName = 'month end';
        horizonSource = 'month_end';
        horizonSourceNote = 'No salary date set yet (using month end)';
      }
    }
  }

  const horizonIso = toLocalIso(horizonDateObj);
  const daysLeft = Math.max(1, diffDays(today, horizonDateObj));
  const horizonLabel =
    horizonSource === 'month_end'
      ? `month end (${shortDate(horizonDateObj)})`
      : `${horizonName} (${shortDate(horizonDateObj)})`;

  // 3. Collect all upcoming obligations due between today and horizonDate (inclusive)
  const obligations: UpcomingObligation[] = [];

  // 3a. Loan EMIs & Credit Card bills
  for (const acc of accounts) {
    if (acc.archived) continue;
    const bal = toDecimal(acc.balance);
    if (bal.lessThanOrEqualTo(0)) continue;

    if (acc.type === 'Loan') {
      const emi = toDecimal(acc.monthlyEmi ?? '0');
      if (emi.lessThanOrEqualTo(0)) continue;
      let day = acc.dueDate;
      if (!day && acc.firstEmiDate) {
        const first = parseLocalDate(acc.firstEmiDate);
        if (first) day = first.getDate();
      }
      if (!day) continue;
      const due = nextClampedDayOfMonth(day, today);
      if (due <= horizonDateObj) {
        obligations.push({
          label: `${acc.name} EMI`,
          amount: Decimal.min(emi, bal),
          date: toLocalIso(due),
          daysLeft: Math.max(0, diffDays(today, due)),
          kind: 'emi',
          meta: 'Loan EMI',
        });
      }
    } else if (acc.type === 'Credit Card') {
      if (!acc.dueDate) continue;
      const split = getCreditCardBillSplit(acc, transactions, today);
      if (split.currentBillDue.lessThanOrEqualTo(0)) continue;
      const due = nextClampedDayOfMonth(acc.dueDate, today);
      if (due <= horizonDateObj) {
        obligations.push({
          label: `${acc.name} bill`,
          amount: split.currentBillDue,
          date: toLocalIso(due),
          daysLeft: Math.max(0, diffDays(today, due)),
          kind: 'card',
          meta: split.unbilledAmount.greaterThan(0)
            ? `Unbilled ${fmt(split.unbilledAmount)} next stmt`
            : 'Credit Card',
        });
      }
    }
  }

  // 3b. Recurring bills & expenses
  for (const r of recurring) {
    if (r.type === 'Income') continue;
    // Skip internal transfers and Credit Card / Loan transfers already accounted for above
    if (r.type === 'Transfer' && r.toAccountId) {
      const target = accounts.find((a) => a.id === r.toAccountId);
      if (target) continue;
    }
    const amt = toDecimal(r.amount);
    if (amt.lessThanOrEqualTo(0)) continue;
    let d = parseLocalDate(r.nextDate);
    if (!d) continue;
    let guard = 0;
    while (d < today && guard < 366) {
      d = advanceDate(d, r.frequency);
      guard++;
    }
    while (d <= horizonDateObj && guard < 400) {
      obligations.push({
        label: r.name,
        amount: amt,
        date: toLocalIso(d),
        daysLeft: Math.max(0, diffDays(today, d)),
        kind: 'bill',
        meta: r.frequency,
      });
      d = advanceDate(d, r.frequency);
      guard++;
    }
  }

  // 3c. Active Mutual Fund SIPs
  for (const inv of investments) {
    if (inv.status === 'closed' || inv.type !== 'Mutual Fund' || inv.mfMode !== 'SIP') continue;
    const sipAmt = toDecimal(inv.monthlySipAmount ?? '0');
    if (sipAmt.lessThanOrEqualTo(0) || !inv.sipDay) continue;
    const due = nextClampedDayOfMonth(inv.sipDay, today);
    const dueMonth = toLocalIso(due).slice(0, 7);
    if (inv.lastAutoSipDate && inv.lastAutoSipDate.startsWith(dueMonth)) {
      continue;
    }
    if (due <= horizonDateObj) {
      obligations.push({
        label: `${inv.name} SIP`,
        amount: sipAmt,
        date: toLocalIso(due),
        daysLeft: Math.max(0, diffDays(today, due)),
        kind: 'sip',
        meta: 'Monthly SIP',
      });
    }
  }

  // 3d. Active Goals with target dates (reserve monthly share if not contributed this month)
  const goalPaidThisMonth = new Set<number>();
  for (const t of transactions) {
    if (t.type === 'Transfer' && t.goalId && t.externalDir !== 'out' && t.date.startsWith(currentMonth)) {
      goalPaidThisMonth.add(t.goalId);
    }
  }

  for (const g of goals) {
    if (g.status === 'completed' || !g.targetDate) continue;
    if (g.id !== undefined && goalPaidThisMonth.has(g.id)) continue;
    const remaining = toDecimal(g.targetAmount).minus(toDecimal(g.savedAmount));
    if (remaining.lessThanOrEqualTo(0)) continue;
    const targetDt = parseLocalDate(g.targetDate);
    if (!targetDt || targetDt <= today) continue;
    const daysToGoal = Math.max(1, diffDays(today, targetDt));
    const monthsToGoal = Math.max(1, Math.ceil(daysToGoal / 30));
    const monthlySlice = Decimal.min(remaining, remaining.div(monthsToGoal).toDecimalPlaces(0));
    if (monthlySlice.greaterThan(0)) {
      obligations.push({
        label: g.name,
        amount: monthlySlice,
        date: horizonIso,
        daysLeft: daysLeft,
        kind: 'goal',
        meta: `Goal slice • target ${shortDate(targetDt)}`,
      });
    }
  }

  obligations.sort((a, b) => a.daysLeft - b.daysLeft || b.amount.comparedTo(a.amount));

  const totalsByKind: Record<ObligationKind, Decimal> = {
    emi: new Decimal(0),
    card: new Decimal(0),
    bill: new Decimal(0),
    sip: new Decimal(0),
    goal: new Decimal(0),
  };
  for (const o of obligations) {
    totalsByKind[o.kind] = totalsByKind[o.kind].plus(o.amount);
  }

  const upcomingDuesTotal = obligations.reduce((s, o) => s.plus(o.amount), new Decimal(0));
  const freeCash = liquidBalance.minus(upcomingDuesTotal);
  const shortfall = freeCash.isNegative() ? freeCash.abs() : new Decimal(0);
  const safeToday = freeCash.greaterThan(0) ? freeCash.div(daysLeft) : new Decimal(0);

  // 4. Spending pace over trailing 14 days (capped to actual days since oldest recent expense)
  const start14 = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 13);
  const start14Iso = toLocalIso(start14);

  let recentExpenseSum = new Decimal(0);
  let earliestExpenseDate: Date | null = null;
  for (const t of transactions) {
    if (t.type !== 'Expense') continue;
    if (t.date < start14Iso || t.date > todayIso) continue;
    recentExpenseSum = recentExpenseSum.plus(toDecimal(t.amount));
    const td = parseLocalDate(t.date);
    if (td && (!earliestExpenseDate || td < earliestExpenseDate)) {
      earliestExpenseDate = td;
    }
  }

  const paceDays = earliestExpenseDate
    ? Math.max(1, Math.min(14, diffDays(earliestExpenseDate, today) + 1))
    : 14;
  const dailyPace = recentExpenseSum.greaterThan(0) ? recentExpenseSum.div(paceDays) : new Decimal(0);

  const projectedBalance = freeCash.minus(dailyPace.times(daysLeft));
  const runwayDays =
    dailyPace.greaterThan(0) && freeCash.greaterThan(0)
      ? Math.floor(freeCash.div(dailyPace).toNumber())
      : null;

  // 5. Build 1–3 concise, realistic insights
  const insights: SafeSpendInsight[] = [];
  const nextDue = obligations.find((o) => o.kind !== 'goal') ?? obligations[0] ?? null;

  if (shortfall.greaterThan(0)) {
    insights.push({
      tone: 'warn',
      text: `Short by ${fmt(shortfall)} before ${horizonLabel} after reserving dues & goals.`,
    });
  } else if (nextDue) {
    const parts: string[] = [];
    if (totalsByKind.bill.greaterThan(0)) parts.push('bills');
    if (totalsByKind.emi.greaterThan(0)) parts.push('EMIs');
    if (totalsByKind.card.greaterThan(0)) parts.push('cards');
    if (totalsByKind.sip.greaterThan(0)) parts.push('SIPs');
    if (totalsByKind.goal.greaterThan(0)) parts.push('goals');
    const summaryCats = parts.length > 0 ? parts.join(', ') : `${obligations.length} dues`;
    insights.push({
      tone: nextDue.kind !== 'goal' && nextDue.daysLeft <= 5 ? 'warn' : 'info',
      text: `${fmt(upcomingDuesTotal)} reserved (${summaryCats}) — next: ${nextDue.label} (${fmt(nextDue.amount)}) ${countdownText(nextDue.daysLeft)}.`,
    });
  } else {
    insights.push({
      tone: 'good',
      text: `No upcoming dues before ${horizonLabel} — full liquid balance is available.`,
    });
  }

  if (dailyPace.greaterThan(0) && freeCash.greaterThan(0)) {
    if (runwayDays !== null && runwayDays < daysLeft) {
      insights.push({
        tone: 'warn',
        text: `At your ${fmt(dailyPace)}/day pace, free cash runs out in ~${runwayDays}d (${daysLeft - runwayDays}d early).`,
      });
    } else {
      insights.push({
        tone: 'good',
        text: `At your ${fmt(dailyPace)}/day pace, ~${fmt(Decimal.max(0, projectedBalance))} stays spare before ${horizonLabel}.`,
      });
    }
  }

  if (horizonSource === 'month_end') {
    insights.push({
      tone: 'muted',
      text: 'Tap card to set your Salary Day for paycheck-to-paycheck accuracy.',
    });
  }

  return {
    safeToday,
    freeCash,
    liquidBalance,
    upcomingDuesTotal,
    upcomingDuesCount: obligations.length,
    obligations,
    totalsByKind,
    nextDue,
    shortfall,
    horizonDate: horizonIso,
    horizonLabel,
    horizonSource,
    horizonSourceNote,
    daysLeft,
    dailyPace,
    projectedBalance,
    runwayDays,
    insights: insights.slice(0, 3),
  };
}
