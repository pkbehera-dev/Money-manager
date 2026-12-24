import Decimal from 'decimal.js';
import type {
  Account,
  InvestmentRecord,
  RecurringFrequency,
  RecurringRecord,
  TransactionRecord,
} from '../db/schema';
import { formatINR, toDecimal } from './currency';

export interface UpcomingObligation {
  label: string;
  amount: Decimal;
  date: string; // YYYY-MM-DD
  daysLeft: number;
  kind: 'emi' | 'card' | 'bill' | 'sip';
}

export interface SafeSpendInsight {
  tone: 'good' | 'warn' | 'info' | 'muted';
  text: string;
}

export interface SafeSpendSummary {
  safeToday: Decimal;
  freeCash: Decimal;
  liquidBalance: Decimal;
  upcomingDuesTotal: Decimal;
  upcomingDuesCount: number;
  nextDue: UpcomingObligation | null;
  shortfall: Decimal;
  horizonDate: string; // YYYY-MM-DD
  horizonLabel: string; // e.g. "Salary (1 Jan)" or "Month end"
  horizonSource: 'income' | 'month_end';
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

function nextClampedDayOfMonth(dayOfMonth: number, today: Date): Date {
  const clamped = Math.max(1, Math.min(31, Math.floor(dayOfMonth)));
  const make = (y: number, m: number) => {
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(clamped, last));
  };
  let target = make(today.getFullYear(), today.getMonth());
  if (target < today) {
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

function countdownText(daysLeft: number): string {
  if (daysLeft <= 0) return 'today';
  if (daysLeft === 1) return 'tomorrow';
  return `in ${daysLeft}d`;
}

export function calculateSafeToday(params: {
  accounts: Account[];
  recurring: RecurringRecord[];
  investments: InvestmentRecord[];
  transactions: TransactionRecord[];
  privacyMasked?: boolean;
  now?: Date;
}): SafeSpendSummary {
  const { accounts, recurring, investments, transactions, privacyMasked = false } = params;
  const rawNow = params.now ?? new Date();
  const today = new Date(rawNow.getFullYear(), rawNow.getMonth(), rawNow.getDate());
  const todayIso = toLocalIso(today);

  const fmt = (v: Decimal) => (privacyMasked ? '₹••••' : formatINR(v));

  // 1. Liquid balance (active Bank / Cash / Others)
  const liquidBalance = accounts
    .filter((a) => !a.archived && a.type !== 'Loan' && a.type !== 'Credit Card')
    .reduce((sum, a) => sum.plus(toDecimal(a.balance)), new Decimal(0));

  // 2. Determine planning horizon from earliest upcoming recurring Income rule, else month end
  let horizonDateObj: Date | null = null;
  let horizonName = '';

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
      horizonName = r.name || 'Income';
    }
  }

  const horizonSource: 'income' | 'month_end' = horizonDateObj ? 'income' : 'month_end';
  if (!horizonDateObj) {
    horizonDateObj = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  }

  const horizonIso = toLocalIso(horizonDateObj);
  const daysLeft = Math.max(1, diffDays(today, horizonDateObj));
  const horizonLabel =
    horizonSource === 'income'
      ? `${horizonName} (${shortDate(horizonDateObj)})`
      : `month end (${shortDate(horizonDateObj)})`;

  // 3. Collect all upcoming obligations due between today and horizonDate (inclusive)
  const obligations: UpcomingObligation[] = [];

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
        });
      }
    } else if (acc.type === 'Credit Card') {
      if (!acc.dueDate) continue;
      const due = nextClampedDayOfMonth(acc.dueDate, today);
      if (due <= horizonDateObj) {
        obligations.push({
          label: `${acc.name} bill`,
          amount: bal,
          date: toLocalIso(due),
          daysLeft: Math.max(0, diffDays(today, due)),
          kind: 'card',
        });
      }
    }
  }

  for (const r of recurring) {
    if (r.type === 'Income') continue;
    // Skip recurring transfers between own non-liability accounts (money stays liquid)
    if (r.type === 'Transfer' && r.toAccountId) {
      const target = accounts.find((a) => a.id === r.toAccountId);
      if (target && target.type !== 'Loan' && target.type !== 'Credit Card') {
        continue;
      }
      // Also avoid double-counting Credit Card / Loan payments already reserved above
      if (target && (target.type === 'Loan' || target.type === 'Credit Card')) {
        continue;
      }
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
      });
      d = advanceDate(d, r.frequency);
      guard++;
    }
  }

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
      });
    }
  }

  obligations.sort((a, b) => a.daysLeft - b.daysLeft || b.amount.comparedTo(a.amount));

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
  const nextDue = obligations[0] ?? null;

  if (shortfall.greaterThan(0)) {
    insights.push({
      tone: 'warn',
      text: `Short by ${fmt(shortfall)} for upcoming dues before ${horizonLabel}. Hold non-essential spends.`,
    });
  } else if (nextDue) {
    const plural = obligations.length > 1 ? `${obligations.length} dues` : '1 due';
    insights.push({
      tone: nextDue.daysLeft <= 5 ? 'warn' : 'info',
      text: `${fmt(upcomingDuesTotal)} reserved for ${plural} — next: ${nextDue.label} (${fmt(nextDue.amount)}) ${countdownText(nextDue.daysLeft)}.`,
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
      text: 'Add a recurring Income rule to track paycheck-to-paycheck accurately.',
    });
  }

  return {
    safeToday,
    freeCash,
    liquidBalance,
    upcomingDuesTotal,
    upcomingDuesCount: obligations.length,
    nextDue,
    shortfall,
    horizonDate: horizonIso,
    horizonLabel,
    horizonSource,
    daysLeft,
    dailyPace,
    projectedBalance,
    runwayDays,
    insights: insights.slice(0, 3),
  };
}
