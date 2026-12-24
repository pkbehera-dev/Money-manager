import Decimal from 'decimal.js';
import { db, type RecurringFrequency } from '../db/schema';
import { formatINR, toDecimal } from './currency';

export type AlertTier = 'critical' | 'upcoming' | 'reminder';
export type AlertActionType = 'pay_emi' | 'update_nav' | 'export_backup' | 'view_budgets' | 'view_accounts';

export interface ManualPayData {
  kind: 'recurring' | 'sip';
  recordId: number;
  name: string;
  amount: string;
  defaultAccountId: number;
  defaultDate: string;
  txType: 'Income' | 'Expense' | 'Transfer';
  frequency?: RecurringFrequency;
  categoryId?: number;
  toAccountId?: number;
  note?: string;
}

export interface SmartAlert {
  id: string;
  tier: AlertTier;
  title: string;
  detail: string;
  actionLabel?: string;
  actionType?: AlertActionType;
  manualPay?: ManualPayData;
}

export function advanceRecurringNextDate(dateStr: string, freq: RecurringFrequency): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  if (freq === 'Daily') d.setDate(d.getDate() + 1);
  else if (freq === 'Weekly') d.setDate(d.getDate() + 7);
  else if (freq === 'Monthly') d.setMonth(d.getMonth() + 1);
  else if (freq === 'Quarterly') d.setMonth(d.getMonth() + 3);
  else if (freq === 'Yearly') d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export interface AlertPreferences {
  enableCritical: boolean;
  enableUpcoming: boolean;
  enableReminders: boolean;
  minBalanceThreshold: string;
  largeExpenseThreshold: string;
  browserAlertsEnabled: boolean;
}

const PREFS_KEY = 'mm_alert_prefs';
const DISMISSED_KEY = 'mm_alert_dismissed';
const LAST_BACKUP_AT_KEY = 'mm_last_backup_at';

export const DEFAULT_ALERT_PREFS: AlertPreferences = {
  enableCritical: true,
  enableUpcoming: true,
  enableReminders: true,
  minBalanceThreshold: '',
  largeExpenseThreshold: '',
  browserAlertsEnabled: false,
};

export function getAlertPreferences(): AlertPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_ALERT_PREFS;
    return { ...DEFAULT_ALERT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_ALERT_PREFS;
  }
}

export function saveAlertPreferences(prefs: AlertPreferences): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function markBackupCompleted(): void {
  localStorage.setItem(LAST_BACKUP_AT_KEY, String(Date.now()));
}

export function getLastBackupInfo(): {
  lastBackupAt: number | null;
  daysSince: number | null;
  isOverdue: boolean;
} {
  try {
    const raw = Number(localStorage.getItem(LAST_BACKUP_AT_KEY) || 0);
    if (!raw) return { lastBackupAt: null, daysSince: null, isOverdue: true };
    const daysSince = Math.max(0, Math.floor((Date.now() - raw) / 86400000));
    return { lastBackupAt: raw, daysSince, isOverdue: daysSince >= 14 };
  } catch {
    return { lastBackupAt: null, daysSince: null, isOverdue: true };
  }
}

function getDismissedMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function dismissAlert(id: string): void {
  const map = getDismissedMap();
  map[id] = Date.now() + 365 * 24 * 60 * 60 * 1000;
  localStorage.setItem(DISMISSED_KEY, JSON.stringify(map));
}

export function snoozeAlert1Day(id: string): void {
  const map = getDismissedMap();
  map[id] = Date.now() + 24 * 60 * 60 * 1000;
  localStorage.setItem(DISMISSED_KEY, JSON.stringify(map));
}

function daysUntilDayOfMonth(dayOfMonth: number, today: Date): number {
  const year = today.getFullYear();
  const month = today.getMonth();
  const todayDay = today.getDate();
  if (dayOfMonth >= todayDay) {
    return dayOfMonth - todayDay;
  }
  const nextMonthDate = new Date(year, month + 1, dayOfMonth);
  const todayZero = new Date(year, month, todayDay);
  return Math.round((nextMonthDate.getTime() - todayZero.getTime()) / 86400000);
}

export async function fireBrowserNotification(title: string, body: string): Promise<void> {
  const prefs = getAlertPreferences();
  if (!prefs.browserAlertsEnabled) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, { body, icon: '/icon.svg' });
        return;
      }
    }
    new Notification(title, { body, icon: '/icon.svg' });
  } catch {
    // Ignore notification errors in unsupported contexts
  }
}

export async function scanAllAlerts(): Promise<SmartAlert[]> {
  const prefs = getAlertPreferences();
  const dismissed = getDismissedMap();
  const now = new Date();
  const nowMs = now.getTime();
  const todayStr = now.toISOString().slice(0, 10);
  const currentMonth = todayStr.slice(0, 7);

  const [accounts, categories, transactions, budgets, investments, recurring] = await Promise.all([
    db.accounts.toArray(),
    db.categories.toArray(),
    db.transactions.toArray(),
    db.budgets.toArray(),
    db.investments.toArray(),
    db.recurring.toArray(),
  ]);

  const alerts: SmartAlert[] = [];
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const liquidBalance = accounts
    .filter((a) => a.type === 'Bank' || a.type === 'Cash' || a.type === 'Others')
    .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));

  // 1. Account & Credit Card & Loan checks
  for (const acc of accounts) {
    const bal = toDecimal(acc.balance);

    if ((acc.type === 'Bank' || acc.type === 'Cash' || acc.type === 'Others') && bal.isNegative()) {
      alerts.push({
        id: `neg-bal-${acc.id}`,
        tier: 'critical',
        title: `Negative Balance: ${acc.name}`,
        detail: `Current balance is ${formatINR(bal)}.`,
        actionLabel: 'View Accounts',
        actionType: 'view_accounts',
      });
    } else if (
      (acc.type === 'Bank' || acc.type === 'Cash' || acc.type === 'Others') &&
      prefs.minBalanceThreshold &&
      toDecimal(prefs.minBalanceThreshold).greaterThan(0) &&
      bal.lessThan(toDecimal(prefs.minBalanceThreshold))
    ) {
      alerts.push({
        id: `min-bal-${acc.id}`,
        tier: 'reminder',
        title: `Low Balance: ${acc.name}`,
        detail: `${formatINR(bal)} is below your ${formatINR(prefs.minBalanceThreshold)} threshold.`,
        actionLabel: 'View Accounts',
        actionType: 'view_accounts',
      });
    }

    if (acc.type === 'Credit Card') {
      if (acc.cardLimit && toDecimal(acc.cardLimit).greaterThan(0)) {
        const pct = bal.div(toDecimal(acc.cardLimit)).times(100).toDecimalPlaces(1).toNumber();
        if (pct >= 30) {
          alerts.push({
            id: `cc-util-${acc.id}-${pct >= 80 ? '80' : '30'}`,
            tier: 'critical',
            title: `High Card Utilization (${pct}%)`,
            detail: `${acc.name}: ${formatINR(bal)} of ${formatINR(acc.cardLimit)} limit used.`,
            actionLabel: 'View Accounts',
            actionType: 'view_accounts',
          });
        }
      }

      if (acc.statementDay && acc.statementDay === now.getDate()) {
        alerts.push({
          id: `cc-stmt-${acc.id}-${todayStr}`,
          tier: 'upcoming',
          title: `Statement Day: ${acc.name}`,
          detail: `Your credit card statement generates today.`,
        });
      }

      if (acc.dueDate && bal.greaterThan(0)) {
        const days = daysUntilDayOfMonth(acc.dueDate, now);
        if ([7, 3, 1, 0].includes(days)) {
          alerts.push({
            id: `cc-due-${acc.id}-${currentMonth}-${days}`,
            tier: 'upcoming',
            title: `Card Bill Due${days === 0 ? ' Today' : ` in ${days}d`}: ${acc.name}`,
            detail: `${formatINR(bal)} due on ${acc.dueDate}th.`,
            actionLabel: 'View Accounts',
            actionType: 'view_accounts',
          });
        }
        if (days <= 7 && liquidBalance.lessThan(bal)) {
          const shortfall = bal.minus(liquidBalance);
          alerts.push({
            id: `cc-shortfall-${acc.id}-${currentMonth}`,
            tier: 'critical',
            title: `Insufficient Balance for ${acc.name}`,
            detail: `Shortfall of ${formatINR(shortfall)} for upcoming ${formatINR(bal)} bill.`,
            actionLabel: 'View Accounts',
            actionType: 'view_accounts',
          });
        }
      }
    }

    if (acc.type === 'Loan' && bal.greaterThan(0)) {
      const emi = toDecimal(acc.monthlyEmi ?? '0');
      const totalEmis = acc.tenureMonths ?? 1;
      const principal = toDecimal(acc.principal ?? acc.balance);
      const paidEmis = emi.greaterThan(0)
        ? Math.floor(Decimal.max(0, principal.minus(bal)).div(emi).toNumber())
        : 0;
      const remainingEmis = Math.max(0, totalEmis - paidEmis);

      if (remainingEmis > 0 && remainingEmis <= 3) {
        alerts.push({
          id: `loan-countdown-${acc.id}`,
          tier: 'reminder',
          title: `Loan Payoff Countdown: ${acc.name}`,
          detail: `Only ${remainingEmis} EMI${remainingEmis === 1 ? '' : 's'} remaining!`,
          actionLabel: 'Pay EMI',
          actionType: 'pay_emi',
        });
      }

      if (acc.firstEmiDate && emi.greaterThan(0)) {
        const emiDay = Number(acc.firstEmiDate.slice(8, 10));
        if (emiDay >= 1 && emiDay <= 31) {
          const days = daysUntilDayOfMonth(emiDay, now);
          if ([5, 2, 0].includes(days)) {
            alerts.push({
              id: `loan-due-${acc.id}-${currentMonth}-${days}`,
              tier: 'upcoming',
              title: `Loan EMI Due${days === 0 ? ' Today' : ` in ${days}d`}: ${acc.name}`,
              detail: `EMI of ${formatINR(emi)} due.`,
              actionLabel: 'Pay EMI',
              actionType: 'pay_emi',
            });
          }
          if (days <= 7 && liquidBalance.lessThan(emi)) {
            const shortfall = emi.minus(liquidBalance);
            alerts.push({
              id: `loan-shortfall-${acc.id}-${currentMonth}`,
              tier: 'critical',
              title: `Insufficient Balance for ${acc.name} EMI`,
              detail: `Shortfall of ${formatINR(shortfall)} for ${formatINR(emi)} EMI.`,
              actionLabel: 'Pay EMI',
              actionType: 'pay_emi',
            });
          }
        }
      }
    }
  }

  // 2. Budget checks (80% warning, 100%+ critical)
  const spentByCat = new Map<number, Decimal>();
  for (const tx of transactions) {
    if (tx.type === 'Expense' && tx.categoryId && tx.date.startsWith(currentMonth)) {
      spentByCat.set(
        tx.categoryId,
        (spentByCat.get(tx.categoryId) ?? new Decimal(0)).plus(toDecimal(tx.amount))
      );
    }
  }
  for (const b of budgets) {
    const limit = toDecimal(b.limit);
    if (limit.lessThanOrEqualTo(0)) continue;
    const spent = spentByCat.get(b.categoryId) ?? new Decimal(0);
    const pct = spent.div(limit).times(100).toNumber();
    const catName = catMap.get(b.categoryId)?.name ?? 'Category';
    if (pct >= 100) {
      alerts.push({
        id: `budget-over-${b.categoryId}-${currentMonth}`,
        tier: 'critical',
        title: `Over Budget: ${catName}`,
        detail: `Spent ${formatINR(spent)} of ${formatINR(limit)} (${pct.toFixed(0)}%).`,
        actionLabel: 'View Budgets',
        actionType: 'view_budgets',
      });
    } else if (pct >= 80) {
      alerts.push({
        id: `budget-warn-${b.categoryId}-${currentMonth}`,
        tier: 'reminder',
        title: `Budget Near Limit: ${catName}`,
        detail: `Spent ${formatINR(spent)} of ${formatINR(limit)} (${pct.toFixed(0)}%).`,
        actionLabel: 'View Budgets',
        actionType: 'view_budgets',
      });
    }
  }

  // 3. Investments checks (FD maturity, Stale MF, Missing EPF after 15th)
  for (const inv of investments) {
    if (inv.type === 'FD' && inv.maturityDate) {
      const matMs = new Date(inv.maturityDate + 'T00:00:00').getTime();
      const todayZeroMs = new Date(todayStr + 'T00:00:00').getTime();
      const diffDays = Math.round((matMs - todayZeroMs) / 86400000);
      if ([30, 7, 1, 0].includes(diffDays)) {
        alerts.push({
          id: `fd-mat-${inv.id}-${diffDays}`,
          tier: 'upcoming',
          title: `FD Maturing${diffDays === 0 ? ' Today' : ` in ${diffDays}d`}: ${inv.name}`,
          detail: `Est. maturity: ${inv.maturityValue ? formatINR(inv.maturityValue) : formatINR(inv.currentValue)}.`,
          actionLabel: 'Update NAV',
          actionType: 'update_nav',
        });
      }
    }

    if (inv.type === 'Mutual Fund') {
      const refMs = inv.balanceAsOf
        ? new Date(inv.balanceAsOf + 'T00:00:00').getTime()
        : inv.updatedAt;
      const daysStale = Math.floor((nowMs - refMs) / 86400000);
      if (daysStale >= 30) {
        alerts.push({
          id: `mf-stale-${inv.id}`,
          tier: 'reminder',
          title: `Update Fund Value: ${inv.name}`,
          detail: `Value hasn't been updated in ${daysStale} days.`,
          actionLabel: 'Update NAV',
          actionType: 'update_nav',
        });
      }
    }

    if (inv.type === 'EPF' && now.getDate() > 15) {
      const refMonth = (inv.balanceAsOf ?? '').slice(0, 7);
      if (refMonth !== currentMonth) {
        alerts.push({
          id: `epf-missing-${inv.id}-${currentMonth}`,
          tier: 'reminder',
          title: `EPF Update Pending: ${inv.name}`,
          detail: `No EPF balance/contribution update logged for this month yet.`,
          actionLabel: 'Update NAV',
          actionType: 'update_nav',
        });
      }
    }
  }

  // 4. Recurring reminders (manual PAY / Skip in notifications instead of auto-debit)
  const todayZeroMs = new Date(todayStr + 'T00:00:00').getTime();
  for (const r of recurring) {
    const dueMs = new Date(r.nextDate + 'T00:00:00').getTime();
    const diffDays = Math.round((dueMs - todayZeroMs) / 86400000);
    if (diffDays <= 7) {
      const isDueNow = diffDays <= 0;
      alerts.push({
        id: `rec-${r.id}-${r.nextDate}`,
        tier: isDueNow ? 'critical' : 'upcoming',
        title: `${r.name} (${r.type})`,
        detail:
          diffDays < 0
            ? `${formatINR(r.amount)} • Overdue (${r.nextDate})`
            : diffDays === 0
              ? `${formatINR(r.amount)} • Due today`
              : `${formatINR(r.amount)} • Due in ${diffDays}d (${r.nextDate})`,
        manualPay:
          isDueNow && r.id
            ? {
                kind: 'recurring',
                recordId: r.id,
                name: r.name,
                amount: r.amount,
                defaultAccountId: r.accountId,
                defaultDate: r.nextDate,
                txType: r.type,
                frequency: r.frequency,
                categoryId: r.type === 'Transfer' ? undefined : r.categoryId,
                toAccountId: r.type === 'Transfer' ? r.toAccountId : undefined,
                note: r.note ? `${r.name} — ${r.note}` : r.name,
              }
            : undefined,
      });
    }
  }

  // 4b. Due Mutual Fund SIPs (manual PAY / Skip in notifications instead of auto-debit)
  const todayDayNum = now.getDate();
  for (const inv of investments) {
    if (inv.status === 'closed') continue;
    if (inv.type !== 'Mutual Fund' || !inv.id || !inv.sipDay || !inv.sourceAccountId) continue;
    if (!toDecimal(inv.monthlySipAmount).greaterThan(0)) continue;
    if (todayDayNum < inv.sipDay) continue;
    if (inv.lastAutoSipDate && inv.lastAutoSipDate.startsWith(currentMonth)) continue;

    const sipDueDate = `${currentMonth}-${String(inv.sipDay).padStart(2, '0')}`;
    const srcAccName = accounts.find((a) => a.id === inv.sourceAccountId)?.name ?? 'Bank';
    alerts.push({
      id: `sip-due-${inv.id}-${currentMonth}`,
      tier: 'upcoming',
      title: `SIP Due: ${inv.name}`,
      detail: `${formatINR(inv.monthlySipAmount!)} • From ${srcAccName} • Scheduled ${sipDueDate}`,
      manualPay: {
        kind: 'sip',
        recordId: inv.id,
        name: inv.name,
        amount: inv.monthlySipAmount!,
        defaultAccountId: inv.sourceAccountId,
        defaultDate: sipDueDate,
        txType: 'Transfer',
        note: `SIP: ${inv.name}`,
      },
    });
  }

  // 5. Hygiene: No transactions in 2+ days & Backup overdue
  if (transactions.length > 0) {
    const latestTx = transactions.reduce((max, t) => (t.createdAt > max ? t.createdAt : max), 0);
    const daysSinceTx = Math.floor((nowMs - latestTx) / 86400000);
    if (daysSinceTx >= 2) {
      alerts.push({
        id: `tx-inactive-${todayStr}`,
        tier: 'reminder',
        title: `No Transactions in ${daysSinceTx} Days`,
        detail: `Log recent expenses or income to keep balances accurate.`,
      });
    }
  }

  const lastBackupAt = Number(localStorage.getItem(LAST_BACKUP_AT_KEY) || 0);
  const daysSinceBackup = lastBackupAt ? Math.floor((nowMs - lastBackupAt) / 86400000) : 999;
  if (transactions.length >= 15 || (transactions.length > 0 && daysSinceBackup >= 7)) {
    alerts.push({
      id: `backup-overdue-${todayStr.slice(0, 7)}`,
      tier: 'reminder',
      title: `JSON Backup Recommended`,
      detail: lastBackupAt
        ? `Last backup was ${daysSinceBackup} days ago.`
        : `You haven't exported a JSON backup yet.`,
      actionLabel: 'Export Backup',
      actionType: 'export_backup',
    });
  }

  // Filter by user preferences and dismissed/snoozed map
  return alerts.filter((a) => {
    if (a.tier === 'critical' && !prefs.enableCritical) return false;
    if (a.tier === 'upcoming' && !prefs.enableUpcoming) return false;
    if (a.tier === 'reminder' && !prefs.enableReminders) return false;
    const until = dismissed[a.id];
    if (until && until > nowMs) return false;
    return true;
  });
}
