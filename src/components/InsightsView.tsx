import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Decimal from 'decimal.js';
import { Info, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { db, type Account, type Category, type TransactionRecord } from '../db/schema';
import { formatINR } from '../utils/currency';
import { computeInsightsReport, type TimeframeKey } from '../utils/insightsEngine';
import { getSavedSalaryDay } from '../utils/safeSpend';
import { FormSheet } from './FormSheet';

interface InsightsViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  onBack?: () => void;
}

export function InsightsView({ accounts, categories, transactions }: InsightsViewProps) {
  const [timeframe, setTimeframe] = useState<TimeframeKey>('1M');
  const [showScoreInfo, setShowScoreInfo] = useState(false);

  const budgets = useLiveQuery(() => db.budgets.toArray(), [], []);
  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const recurring = useLiveQuery(() => db.recurring.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);

  const report = useMemo(
    () =>
      computeInsightsReport({
        accounts,
        categories,
        transactions,
        budgets,
        investments,
        recurring,
        goals,
        salaryDayOverride: getSavedSalaryDay(),
        timeframe,
      }),
    [accounts, categories, transactions, budgets, investments, recurring, goals, timeframe]
  );

  const scoreColor =
    report.healthScore >= 80 ? '#1B4332' : report.healthScore >= 60 ? '#B45309' : '#C2410C';

  // Semicircle SVG gauge math
  const radius = 56;
  const circumference = Math.PI * radius;
  const dashOffset = circumference - (report.healthScore / 100) * circumference;

  // Trend max
  const maxTrend = useMemo(() => {
    let m = new Decimal(1);
    for (const row of report.trendMonths) {
      if (row.inc.greaterThan(m)) m = row.inc;
      if (row.exp.greaterThan(m)) m = row.exp;
    }
    return m;
  }, [report.trendMonths]);

  // Asset vs Debt Mix
  const mixTotal = report.mix.liquid.plus(report.mix.investments).plus(report.mix.debt);
  const liquidPct = mixTotal.greaterThan(0) ? report.mix.liquid.div(mixTotal).times(100).toNumber() : 0;
  const invPct = mixTotal.greaterThan(0) ? report.mix.investments.div(mixTotal).times(100).toNumber() : 0;
  const debtPct = mixTotal.greaterThan(0) ? report.mix.debt.div(mixTotal).times(100).toNumber() : 0;

  // Donut chart segments
  const donutRadius = 42;
  const donutCirc = 2 * Math.PI * donutRadius;
  let cumulativePct = 0;

  return (
    <div className="space-y-4 pb-28">
      {/* Header & Timeframe Switcher */}
      <div className="space-y-3">
        <h1 className="text-xl font-bold text-[#1C1917]">Insights</h1>
        <div className="flex items-center gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] overflow-x-auto no-scrollbar">
          {(
            [
              { id: '1M', label: 'This Month' },
              { id: 'LM', label: 'Last Month' },
              { id: '3M', label: '3M' },
              { id: '6M', label: '6M' },
              { id: 'ALL', label: 'All Time' },
            ] as const
          ).map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => setTimeframe(tf.id)}
              className={`shrink-0 flex-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap transition active:scale-[0.98] ${
                timeframe === tf.id
                  ? 'bg-[#FFFFFF] text-[#1C1917] border border-[#E8E3DC]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      {/* Hero Metric Card: Savings Rate & Net Cash Flow */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
              Net Cash Flow
            </p>
            <p
              className={`mt-0.5 text-2xl font-bold tabular-nums ${
                report.netCashflow.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
              }`}
            >
              {report.netCashflow.isNegative() ? '-' : '+'}
              {formatINR(report.netCashflow.abs())}
            </p>
            {report.netCashflowDeltaPct !== null && (
              <p
                className={`text-[11px] font-medium mt-0.5 tabular-nums ${
                  report.netCashflowDeltaPct >= 0 ? 'text-[#15803D]' : 'text-[#C2410C]'
                }`}
              >
                {report.netCashflowDeltaPct >= 0 ? '↑' : '↓'}{' '}
                {Math.abs(report.netCashflowDeltaPct).toFixed(0)}% vs. last period
              </p>
            )}
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[#78716C]">
              Savings Rate
            </p>
            <p
              className={`mt-0.5 text-2xl font-bold tabular-nums ${
                report.savingsRatePct >= 20
                  ? 'text-[#1B4332]'
                  : report.savingsRatePct >= 0
                    ? 'text-[#B45309]'
                    : 'text-[#C2410C]'
              }`}
            >
              {report.savingsRatePct.toFixed(0)}%
            </p>
            <p className="text-[10px] text-[#78716C]">Target ≥ 20%</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-[#E8E3DC] text-xs tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#78716C]">Income</span>
            <span className="font-semibold text-[#15803D]">{formatINR(report.totalPeriodIncome)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#78716C]">Expense</span>
            <span className="font-semibold text-[#C2410C]">{formatINR(report.totalPeriodExpense)}</span>
          </div>
        </div>
      </div>

      {/* 1. Financial Health Score Hero Card */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-[#78716C]">
              Financial Health Score
            </p>
            <p className="text-xs text-[#78716C] mt-0.5">4-pillar local score</p>
          </div>
          <button
            type="button"
            onClick={() => setShowScoreInfo(true)}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-[#78716C] hover:text-[#1C1917] active:scale-[0.98]"
            aria-label="Explain health score"
          >
            <Info size={18} />
          </button>
        </div>

        {/* Semicircular SVG Gauge */}
        <div className="flex flex-col items-center">
          <svg width="150" height="86" viewBox="0 0 150 86" className="overflow-visible">
            <path
              d="M 19 75 A 56 56 0 0 1 131 75"
              fill="none"
              stroke="#F4F0EA"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 19 75 A 56 56 0 0 1 131 75"
              fill="none"
              stroke={scoreColor}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="-mt-11 text-center">
            <p className="text-3xl font-bold text-[#1C1917] tabular-nums">{report.healthScore}</p>
            <p className="text-xs font-semibold" style={{ color: scoreColor }}>
              {report.healthBand}
            </p>
          </div>
        </div>

        {/* 4-Pillar Mini Breakdown */}
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          {report.pillars.map((p) => {
            const ratio = p.max > 0 ? (p.score / p.max) * 100 : 0;
            const barColor =
              ratio >= 80 ? 'bg-[#1B4332]' : ratio >= 50 ? 'bg-[#B45309]' : 'bg-[#C2410C]';
            const textColor =
              ratio >= 80 ? 'text-[#1B4332]' : ratio >= 50 ? 'text-[#B45309]' : 'text-[#C2410C]';
            return (
              <div key={p.id} className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] gap-1">
                  <span className="font-medium text-[#1C1917] truncate">{p.label}</span>
                  <span className={`font-bold tabular-nums shrink-0 ${textColor}`}>
                    {p.score}/{p.max}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E8E3DC] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${ratio}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. End-of-Month Projection Card */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-[#1C1917]">End-of-Month Projection</p>
          {report.projection.vsLastMonthPct !== null && (
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                report.projection.vsLastMonthPct > 0
                  ? 'bg-[#FFF7ED] text-[#C2410C]'
                  : 'bg-[#ECFDF5] text-[#15803D]'
              }`}
            >
              {report.projection.vsLastMonthPct > 0 ? (
                <TrendingUp size={12} />
              ) : (
                <TrendingDown size={12} />
              )}
              {Math.abs(report.projection.vsLastMonthPct)}%{' '}
              {report.projection.vsLastMonthPct > 0 ? 'faster' : 'slower'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3">
            <p className="text-[#78716C]">Daily Burn Rate</p>
            <p className="text-sm font-bold text-[#1C1917] tabular-nums mt-0.5">
              {formatINR(report.projection.dailyBurn)}/day
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3">
            <p className="text-[#78716C]">Projected Expense</p>
            <p className="text-sm font-bold text-[#C2410C] tabular-nums mt-0.5">
              {formatINR(report.projection.projectedExpense)}
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3">
            <p className="text-[#78716C]">Projected Net</p>
            <p
              className={`text-sm font-bold tabular-nums mt-0.5 ${
                report.projection.projectedNet.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
              }`}
            >
              {report.projection.projectedNet.isNegative() ? '-' : '+'}
              {formatINR(report.projection.projectedNet.abs())}
            </p>
          </div>
          <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3">
            <p className="text-[#78716C]">Safe Daily Spend</p>
            <p className="text-sm font-bold text-[#1B4332] tabular-nums mt-0.5">
              {report.projection.safeDailySpend !== null
                ? `${formatINR(report.projection.safeDailySpend)}/day`
                : 'Set budgets'}
            </p>
          </div>
        </div>
      </div>

      {/* 3. Rule-Based Smart Insights Feed */}
      {report.smartInsights.length > 0 && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-2.5">
          <div className="flex items-center gap-1.5">
            <Sparkles size={15} className="text-[#1B4332]" />
            <p className="text-sm font-semibold text-[#1C1917]">Smart Observations</p>
          </div>
          <div className="space-y-2">
            {report.smartInsights.map((ins) => (
              <div
                key={ins.id}
                className={`rounded-xl p-3 border ${
                  ins.tier === 'critical'
                    ? 'bg-[#FFF7ED] border-[#C2410C]/20'
                    : ins.tier === 'amber'
                      ? 'bg-[#FFFBEB] border-[#B45309]/20'
                      : 'bg-[#ECFDF5] border-[#15803D]/20'
                }`}
              >
                <p
                  className={`text-xs font-semibold ${
                    ins.tier === 'critical'
                      ? 'text-[#C2410C]'
                      : ins.tier === 'amber'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {ins.title}
                </p>
                <p className="text-xs text-[#1C1917] mt-0.5">{ins.detail}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Cashflow Trend Bar Chart */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#1C1917]">Cashflow Trend</p>
            <p className="text-[11px] text-[#78716C]">Taller green bars mean stronger monthly savings.</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#78716C]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#15803D]" /> Income
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#C2410C]" /> Expense
            </span>
          </div>
        </div>
        <div className="flex items-end gap-3 pt-2 h-44 overflow-x-auto no-scrollbar">
          {report.trendMonths.map((m) => {
            const incH = m.inc.div(maxTrend).times(100).toNumber();
            const expH = m.exp.div(maxTrend).times(100).toNumber();
            const fmtShort = (val: Decimal) => {
              const n = val.toNumber();
              if (n <= 0) return '';
              if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
              if (n >= 1000) return `₹${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
              return `₹${n.toFixed(0)}`;
            };
            return (
              <div
                key={m.key}
                className="flex-1 min-w-[56px] flex flex-col items-center gap-1.5 h-full justify-end"
              >
                <div className="w-full flex items-end justify-center gap-1.5 flex-1 border-b border-[#E8E3DC]">
                  <div className="flex flex-col items-center justify-end h-full">
                    {m.inc.greaterThan(0) && (
                      <span className="text-[9px] font-semibold text-[#15803D] tabular-nums mb-0.5">
                        {fmtShort(m.inc)}
                      </span>
                    )}
                    <div
                      className="w-5 sm:w-6 rounded-t-md bg-[#15803D]/85 transition-all"
                      style={{ height: m.inc.greaterThan(0) ? `${Math.max(4, Math.min(84, incH * 0.84))}%` : '0%' }}
                    />
                  </div>
                  <div className="flex flex-col items-center justify-end h-full">
                    {m.exp.greaterThan(0) && (
                      <span className="text-[9px] font-semibold text-[#C2410C] tabular-nums mb-0.5">
                        {fmtShort(m.exp)}
                      </span>
                    )}
                    <div
                      className="w-5 sm:w-6 rounded-t-md bg-[#C2410C]/85 transition-all"
                      style={{ height: m.exp.greaterThan(0) ? `${Math.max(4, Math.min(84, expH * 0.84))}%` : '0%' }}
                    />
                  </div>
                </div>
                <span className="text-[11px] font-medium text-[#78716C]">{m.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Spending by Category Donut + Ranked List */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-4">
        <p className="text-sm font-semibold text-[#1C1917]">Spending by Category</p>
        {report.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-[#78716C] py-4 text-center">
            No expenses recorded in this period.
          </p>
        ) : (
          <>
            <div className="relative flex items-center justify-center py-1">
              <svg width="136" height="136" viewBox="0 0 120 120" className="-rotate-90">
                <circle
                  cx="60"
                  cy="60"
                  r={donutRadius}
                  fill="none"
                  stroke="#F4F0EA"
                  strokeWidth="16"
                />
                {report.categoryBreakdown.map((item) => {
                  const strokeLen = (item.pct / 100) * donutCirc;
                  const offset = -((cumulativePct / 100) * donutCirc);
                  cumulativePct += item.pct;
                  return (
                    <circle
                      key={item.name}
                      cx="60"
                      cy="60"
                      r={donutRadius}
                      fill="none"
                      stroke={item.color}
                      strokeWidth="16"
                      strokeDasharray={`${strokeLen} ${donutCirc}`}
                      strokeDashoffset={offset}
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                <span className="text-[10px] text-[#78716C]">Total</span>
                <span className="text-xs font-bold text-[#1C1917] tabular-nums">
                  {formatINR(report.totalPeriodExpense)}
                </span>
              </div>
            </div>
            <div className="divide-y divide-[#E8E3DC]">
              {report.categoryBreakdown.map((item) => (
                <div key={item.name} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="font-medium text-[#1C1917] truncate">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {item.changePct !== null && (
                      <span
                        className={`text-[10px] font-semibold ${
                          item.changePct > 0 ? 'text-[#C2410C]' : 'text-[#15803D]'
                        }`}
                      >
                        {item.changePct > 0 ? '↑' : '↓'}
                        {Math.abs(item.changePct)}%
                      </span>
                    )}
                    <span className="font-semibold text-[#1C1917]">{formatINR(item.amount)}</span>
                    <span className="text-[#78716C] w-10 text-right">{item.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 6. Asset vs Debt Mix */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div>
          <p className="text-sm font-semibold text-[#1C1917]">Asset vs. Debt Mix</p>
          <p className="text-[11px] text-[#78716C]">Aim to keep loans & cards under 30% of total assets.</p>
        </div>
        <div className="h-3 w-full rounded-full bg-[#F4F0EA] overflow-hidden flex">
          <div className="h-full bg-[#1B4332]" style={{ width: `${liquidPct}%` }} />
          <div className="h-full bg-[#15803D]" style={{ width: `${invPct}%` }} />
          <div className="h-full bg-[#C2410C]" style={{ width: `${debtPct}%` }} />
        </div>
        <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
          <div>
            <p className="text-[#78716C]">Liquid</p>
            <p className="font-semibold text-[#1C1917]">{formatINR(report.mix.liquid)}</p>
          </div>
          <div>
            <p className="text-[#78716C]">Investments</p>
            <p className="font-semibold text-[#15803D]">{formatINR(report.mix.investments)}</p>
          </div>
          <div>
            <p className="text-[#78716C]">Loans & Cards</p>
            <p className="font-semibold text-[#C2410C]">{formatINR(report.mix.debt)}</p>
          </div>
        </div>
      </div>

      {/* 7. Top 5 Largest Expenses */}
      {report.topExpenses.length > 0 && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-2.5">
          <p className="text-sm font-semibold text-[#1C1917]">Top 5 Largest Expenses</p>
          <div className="divide-y divide-[#E8E3DC]">
            {report.topExpenses.map((tx, idx) => (
              <div key={tx.id ?? idx} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-[#1C1917] truncate">{tx.title}</p>
                  <p className="text-[11px] text-[#78716C]">{tx.date}</p>
                </div>
                <span className="font-semibold text-[#C2410C] tabular-nums shrink-0">
                  {formatINR(tx.amount)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Health Score Explanation FormSheet */}
      <FormSheet
        isOpen={showScoreInfo}
        title="How Health Score is Calculated"
        submitLabel="Got it"
        onClose={() => setShowScoreInfo(false)}
        onSubmit={(e) => {
          e.preventDefault();
          setShowScoreInfo(false);
        }}
      >
        <div className="space-y-3">
          {report.pillars.map((p) => (
            <div key={p.id} className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3">
              <div className="flex items-center justify-between text-xs font-semibold text-[#1C1917]">
                <span>{p.label}</span>
                <span className="text-[#1B4332] tabular-nums">
                  {p.score} / {p.max} pts
                </span>
              </div>
              <p className="text-xs text-[#78716C] mt-1">{p.detail}</p>
            </div>
          ))}
        </div>
      </FormSheet>
    </div>
  );
}
