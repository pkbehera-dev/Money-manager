import { useMemo, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
} from 'lucide-react';
import type { Account, Category, TransactionRecord } from '../db/schema';
import { formatINR, toDecimal } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';

interface InsightsViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  onBack: () => void;
}

export function InsightsView({
  accounts,
  categories,
  transactions,
  onBack,
}: InsightsViewProps) {
  const [monthOffset, setMonthOffset] = useState(0);

  const selectedDate = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return d;
  }, [monthOffset]);

  const selectedMonthKey = selectedDate.toISOString().slice(0, 7); // YYYY-MM
  const selectedMonthLabel = selectedDate.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const monthTx = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedMonthKey)),
    [transactions, selectedMonthKey]
  );

  const income = useMemo(
    () =>
      monthTx
        .filter((t) => t.type === 'Income')
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0)),
    [monthTx]
  );

  const expense = useMemo(
    () =>
      monthTx
        .filter((t) => t.type === 'Expense')
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0)),
    [monthTx]
  );

  const net = income.minus(expense);
  const savingsRate = income.greaterThan(0)
    ? net.div(income).times(100).toDecimalPlaces(1).toNumber()
    : 0;

  const totalFlow = income.plus(expense);
  const incomePct = totalFlow.greaterThan(0)
    ? income.div(totalFlow).times(100).toNumber()
    : 50;

  // Category breakdown for expenses
  const expenseBreakdown = useMemo(() => {
    const map = new Map<number | string, { name: string; color: string; icon?: string; amount: Decimal }>();
    for (const tx of monthTx) {
      if (tx.type !== 'Expense') continue;
      const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
      const key = cat?.id ?? 'uncategorized';
      const existing = map.get(key);
      const amt = toDecimal(tx.amount);
      if (existing) {
        existing.amount = existing.amount.plus(amt);
      } else {
        map.set(key, {
          name: cat?.name ?? 'Uncategorized',
          color: cat?.color ?? '#78716C',
          icon: cat?.icon,
          amount: amt,
        });
      }
    }
    return [...map.values()].sort((a, b) => b.amount.minus(a.amount).toNumber());
  }, [monthTx, catMap]);

  // 6-month trend
  const sixMonthTrend = useMemo(() => {
    const months: { key: string; label: string; inc: Decimal; exp: Decimal }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(selectedDate);
      d.setMonth(d.getMonth() - i);
      const key = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      const inc = transactions
        .filter((t) => t.type === 'Income' && t.date.startsWith(key))
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      const exp = transactions
        .filter((t) => t.type === 'Expense' && t.date.startsWith(key))
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      months.push({ key, label, inc, exp });
    }
    return months;
  }, [transactions, selectedDate]);

  const maxTrendVal = useMemo(() => {
    let max = new Decimal(1);
    for (const m of sixMonthTrend) {
      if (m.inc.greaterThan(max)) max = m.inc;
      if (m.exp.greaterThan(max)) max = m.exp;
    }
    return max;
  }, [sixMonthTrend]);

  // Assets vs Liabilities
  const assets = useMemo(
    () =>
      accounts
        .filter((a) => a.type !== 'Credit Card' && a.type !== 'Loan')
        .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0)),
    [accounts]
  );

  const liabilities = useMemo(
    () =>
      accounts
        .filter((a) => a.type === 'Credit Card' || a.type === 'Loan')
        .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0)),
    [accounts]
  );

  return (
    <div className="space-y-4 pb-24">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-[#1C1917]">Insights</h1>
        </div>

        {/* Month Switcher */}
        <div className="flex items-center gap-1 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] px-2 py-1">
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o - 1)}
            className="p-1 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Previous month"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-xs font-semibold text-[#1C1917] px-1.5 min-w-[100px] text-center">
            {selectedMonthLabel}
          </span>
          <button
            type="button"
            onClick={() => setMonthOffset((o) => o + 1)}
            className="p-1 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Next month"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Cashflow & Savings Rate Card */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#78716C]">Net Cashflow</p>
            <p
              className={`text-2xl font-bold tabular-nums mt-0.5 ${
                net.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
              }`}
            >
              {net.isNegative() ? '-' : '+'}
              {formatINR(net.abs())}
            </p>
          </div>
          <div className="text-right">
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums ${
                savingsRate >= 0
                  ? 'bg-[#ECFDF5] text-[#15803D]'
                  : 'bg-[#FFF7ED] text-[#C2410C]'
              }`}
            >
              <TrendingUp size={13} />
              {savingsRate}% saved
            </span>
          </div>
        </div>

        {/* Income vs Expense Ratio Bar */}
        <div className="space-y-2">
          <div className="h-2.5 w-full rounded-full bg-[#FFF7ED] overflow-hidden flex">
            <div
              className="h-full bg-[#15803D] transition-all"
              style={{ width: `${incomePct}%` }}
            />
            <div
              className="h-full bg-[#C2410C] transition-all"
              style={{ width: `${100 - incomePct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1 text-[#15803D] font-medium tabular-nums">
              <ArrowDownLeft size={14} />
              Income: {formatINR(income)}
            </span>
            <span className="inline-flex items-center gap-1 text-[#C2410C] font-medium tabular-nums">
              <ArrowUpRight size={14} />
              Expense: {formatINR(expense)}
            </span>
          </div>
        </div>
      </div>

      {/* 6-Month Cashflow Trend */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-[#1C1917]">6-Month Trend</p>
          <div className="flex items-center gap-3 text-[11px] text-[#78716C]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#15803D]" /> Income
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#C2410C]" /> Expense
            </span>
          </div>
        </div>

        <div className="grid grid-cols-6 gap-2 pt-2 h-28 items-end">
          {sixMonthTrend.map((m) => {
            const incH = m.inc.div(maxTrendVal).times(100).toNumber();
            const expH = m.exp.div(maxTrendVal).times(100).toNumber();
            return (
              <div key={m.key} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <div className="w-full flex items-end justify-center gap-1 flex-1">
                  <div
                    className="w-2.5 rounded-t bg-[#15803D]/85 transition-all"
                    style={{ height: `${Math.max(4, incH)}%` }}
                    title={`Income: ${formatINR(m.inc)}`}
                  />
                  <div
                    className="w-2.5 rounded-t bg-[#C2410C]/85 transition-all"
                    style={{ height: `${Math.max(4, expH)}%` }}
                    title={`Expense: ${formatINR(m.exp)}`}
                  />
                </div>
                <span className="text-[10px] font-medium text-[#78716C]">{m.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Expense Breakdown by Category */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <p className="text-sm font-semibold text-[#1C1917]">Spending by Category</p>
        {expenseBreakdown.length === 0 ? (
          <p className="text-xs text-[#78716C] py-3 text-center">
            No expenses recorded for {selectedMonthLabel}.
          </p>
        ) : (
          <div className="space-y-3">
            {expenseBreakdown.map((item) => {
              const pct = expense.greaterThan(0)
                ? item.amount.div(expense).times(100).toDecimalPlaces(1).toNumber()
                : 0;
              return (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-lg bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0">
                        <CategoryIcon icon={item.icon} color={item.color} size={13} />
                      </div>
                      <span className="font-medium text-[#1C1917] truncate">{item.name}</span>
                    </div>
                    <span className="font-semibold text-[#1C1917] tabular-nums shrink-0">
                      {formatINR(item.amount)}{' '}
                      <span className="text-[#78716C] font-normal">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Assets vs Liabilities */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
          <p className="text-xs text-[#78716C]">Total Assets</p>
          <p className="mt-1 text-base font-bold text-[#15803D] tabular-nums">
            {formatINR(assets)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
          <p className="text-xs text-[#78716C]">Cards & Loans</p>
          <p className="mt-1 text-base font-bold text-[#C2410C] tabular-nums">
            {formatINR(liabilities)}
          </p>
        </div>
      </div>
    </div>
  );
}
