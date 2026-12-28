import Decimal from 'decimal.js';
import type { Account, TransactionRecord } from '../db/schema';
import { toDecimal } from './currency';

export function toLocalIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatOrdinalDay(day: number): string {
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

function makeClampedLocalDate(year: number, month: number, day: number): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(Math.max(1, day), lastDay));
}

export function getNextMonthlyDateInfo(dayOfMonth: number): {
  label: string;
  daysLeft: number;
  countdown: string;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let target = makeClampedLocalDate(today.getFullYear(), today.getMonth(), dayOfMonth);
  if (target < today) {
    target = makeClampedLocalDate(today.getFullYear(), today.getMonth() + 1, dayOfMonth);
  }

  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
  const label = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const countdown =
    daysLeft === 0 ? 'TODAY' : daysLeft === 1 ? 'Tomorrow' : `in ${daysLeft}d`;

  return { label, daysLeft, countdown };
}

export function getIsoDateInfo(isoDate: string): {
  label: string;
  daysLeft: number;
  countdown: string;
} {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  const target = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    : new Date(isoDate + 'T00:00:00');
  if (Number.isNaN(target.getTime())) {
    return { label: isoDate, daysLeft: 999, countdown: '' };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
  const label = target.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const countdown =
    daysLeft < 0
      ? `${Math.abs(daysLeft)}d overdue`
      : daysLeft === 0
        ? 'TODAY'
        : daysLeft === 1
          ? 'Tomorrow'
          : `in ${daysLeft}d`;

  return { label, daysLeft, countdown };
}

/**
 * Splits a Credit Card's total owed balance into:
 * - currentBillDue: amount from the last statement (due on `dueDate`)
 * - unbilledAmount: purchases made AFTER `lastStatementDate` (billed on `nextStatementDate`)
 */
export function getCreditCardBillSplit(
  card: Account,
  transactions: TransactionRecord[],
  now: Date = new Date()
): {
  totalOwed: Decimal;
  currentBillDue: Decimal;
  unbilledAmount: Decimal;
  lastStatementDate: string | null;
  nextStatementDate: string | null;
} {
  const totalOwed = Decimal.max(0, toDecimal(card.balance));
  if (card.type !== 'Credit Card' || !card.statementDay || card.id === undefined) {
    return {
      totalOwed,
      currentBillDue: totalOwed,
      unbilledAmount: new Decimal(0),
      lastStatementDate: null,
      nextStatementDate: null,
    };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let lastStmt = makeClampedLocalDate(today.getFullYear(), today.getMonth(), card.statementDay);
  let nextStmt: Date;

  if (lastStmt <= today) {
    nextStmt = makeClampedLocalDate(today.getFullYear(), today.getMonth() + 1, card.statementDay);
  } else {
    nextStmt = lastStmt;
    lastStmt = makeClampedLocalDate(today.getFullYear(), today.getMonth() - 1, card.statementDay);
  }

  const lastStmtIso = toLocalIsoDate(lastStmt);
  const nextStmtIso = toLocalIsoDate(nextStmt);

  // Expenses charged strictly after the last statement cut are unbilled until next statement date
  const unbilledRaw = transactions
    .filter(
      (t) =>
        t.type === 'Expense' &&
        t.accountId === card.id &&
        t.date > lastStmtIso
    )
    .reduce((sum, t) => sum.plus(toDecimal(t.amount)), new Decimal(0));

  const unbilledAmount = Decimal.min(totalOwed, unbilledRaw);
  const currentBillDue = Decimal.max(0, totalOwed.minus(unbilledAmount));

  return {
    totalOwed,
    currentBillDue,
    unbilledAmount,
    lastStatementDate: lastStmtIso,
    nextStatementDate: nextStmtIso,
  };
}
