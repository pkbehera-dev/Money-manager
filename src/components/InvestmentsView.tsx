import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Decimal from 'decimal.js';
import { ArrowLeft, Edit2, Plus, Trash2, TrendingUp } from 'lucide-react';
import {
  addInvestmentAtomic,
  closeFdAtomic,
  db,
  withdrawMutualFundAtomic,
  type Account,
  type CompoundingFrequency,
  type EpfHistoryEntry,
  type InvestmentRecord,
  type InvestmentType,
} from '../db/schema';
import { formatINR, toDecimal } from '../utils/currency';
import { getIsoDateInfo, getNextMonthlyDateInfo } from '../utils/cardDates';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import { AmountInput } from './AmountInput';

interface InvestmentsViewProps {
  accounts: Account[];
  onBack: () => void;
}

function addMonths(dateStr: string, months: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function calculateFdMaturity(
  principalStr: string,
  rateStr: string,
  tenureMonths: number,
  compounding: CompoundingFrequency
): Decimal {
  const P = toDecimal(principalStr);
  const r = toDecimal(rateStr).div(100);
  if (P.lessThanOrEqualTo(0)) return new Decimal(0);
  if (r.isZero() || tenureMonths <= 0) return P;

  const n =
    compounding === 'Monthly'
      ? 12
      : compounding === 'Quarterly'
        ? 4
        : compounding === 'Half-Yearly'
          ? 2
          : 1;
  const t = new Decimal(tenureMonths).div(12);
  const base = new Decimal(1).plus(r.div(n));
  return P.times(base.pow(t.times(n)));
}

export function InvestmentsView({ accounts, onBack }: InvestmentsViewProps) {
  const [activeTab, setActiveTab] = useState<InvestmentType>('Mutual Fund');
  const [showForm, setShowForm] = useState(false);
  const [editingInv, setEditingInv] = useState<InvestmentRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<InvestmentRecord | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [previewInvId, setPreviewInvId] = useState<number | null>(null);

  // Withdraw MF / Close FD sheets
  const [withdrawMf, setWithdrawMf] = useState<InvestmentRecord | null>(null);
  const [closeFd, setCloseFd] = useState<InvestmentRecord | null>(null);
  const [actionAmount, setActionAmount] = useState('');
  const [actionAccountId, setActionAccountId] = useState<number>(0);
  const [actionDate, setActionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [actionNote, setActionNote] = useState('');

  // Shared fields
  const [name, setName] = useState('');
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [balanceAsOf, setBalanceAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [sourceAccountId, setSourceAccountId] = useState<number>(0);
  const [deductFromBank, setDeductFromBank] = useState(false);

  // Mutual Fund / SIP fields
  const [categoryTag, setCategoryTag] = useState('');
  const [mfMode, setMfMode] = useState<'SIP' | 'Lumpsum'>('SIP');
  const [monthlySipAmount, setMonthlySipAmount] = useState('');
  const [sipDay, setSipDay] = useState('5');
  const [units, setUnits] = useState('');
  const [nav, setNav] = useState('');
  const [showMfExtra, setShowMfExtra] = useState(false);

  // FD fields
  const [interestRate, setInterestRate] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maturityDateInput, setMaturityDateInput] = useState('');
  const [tenureValue, setTenureValue] = useState('');
  const [tenureUnit, setTenureUnit] = useState<'months' | 'years'>('months');
  const [compounding, setCompounding] = useState<CompoundingFrequency>('Quarterly');

  // EPF fields
  const [monthlyEmployee, setMonthlyEmployee] = useState('');
  const [monthlyEmployer, setMonthlyEmployer] = useState('');

  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const bankAccounts = accounts.filter((a) => a.type === 'Bank' || a.type === 'Others' || a.type === 'Cash');
  const previewInv = previewInvId !== null ? investments.find((i) => i.id === previewInvId) ?? null : null;

  const activeInvestments = investments.filter((i) => i.status !== 'closed');

  const mfTotal = activeInvestments
    .filter((i) => i.type === 'Mutual Fund')
    .reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
  const fdTotal = activeInvestments
    .filter((i) => i.type === 'FD')
    .reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
  const epfTotal = activeInvestments
    .filter((i) => i.type === 'EPF')
    .reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));

  // Use currentValue as cost basis for EPF so passbook balance never counts as fake profit.
  const totalInvested = activeInvestments.reduce((s, i) => {
    const basis =
      i.type === 'EPF' ? toDecimal(i.currentValue) : toDecimal(i.investedAmount);
    return s.plus(basis);
  }, new Decimal(0));
  const totalCurrent = activeInvestments.reduce(
    (s, i) => s.plus(toDecimal(i.currentValue)),
    new Decimal(0)
  );
  const overallGain = totalCurrent.minus(totalInvested);
  const overallGainPct = totalInvested.greaterThan(0)
    ? overallGain.div(totalInvested).times(100).toDecimalPlaces(2).toNumber()
    : 0;

  const tenureMonths =
    tenureUnit === 'years'
      ? Math.max(1, Math.round(Number(tenureValue || 0) * 12))
      : Math.max(1, Math.round(Number(tenureValue || 0)));

  const fdMaturityValue =
    activeTab === 'FD'
      ? calculateFdMaturity(investedAmount, interestRate, tenureMonths, compounding)
      : new Decimal(0);
  const fdMaturityDate =
    activeTab === 'FD' && startDate ? addMonths(startDate, tenureMonths) : '';

  const resetForm = () => {
    setEditingInv(null);
    setName('');
    setInvestedAmount('');
    setCurrentValue('');
    setBalanceAsOf(new Date().toISOString().slice(0, 10));
    setSourceAccountId(bankAccounts[0]?.id ?? 0);
    setDeductFromBank(false);
    setCategoryTag('');
    setMfMode('SIP');
    setMonthlySipAmount('');
    setSipDay('5');
    setUnits('');
    setNav('');
    setShowMfExtra(false);
    setInterestRate('');
    setStartDate(new Date().toISOString().slice(0, 10));
    setMaturityDateInput('');
    setTenureValue('');
    setTenureUnit('months');
    setCompounding('Quarterly');
    setMonthlyEmployee('');
    setMonthlyEmployer('');
    setShowForm(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const invName = activeTab === 'EPF' ? name.trim() || 'EPF Account' : name.trim();
    if (!invName) return;

    const curVal =
      activeTab === 'EPF'
        ? toDecimal(currentValue || investedAmount || '0').toFixed(2)
        : toDecimal(currentValue || investedAmount || '0').toFixed(2);
    // EPF stores passbook balance; keep investedAmount equal to balance so it never shows fake gain.
    const invAmt =
      activeTab === 'EPF'
        ? curVal
        : toDecimal(investedAmount || '0').toFixed(2);

    const payload: Omit<InvestmentRecord, 'id' | 'createdAt' | 'updatedAt'> = {
      type: activeTab,
      name: invName,
      investedAmount: invAmt,
      currentValue: curVal,
      balanceAsOf: balanceAsOf || undefined,
      sourceAccountId: sourceAccountId || undefined,
      ...(activeTab === 'Mutual Fund'
        ? {
            categoryTag: categoryTag.trim() || undefined,
            mfMode,
            monthlySipAmount: monthlySipAmount ? toDecimal(monthlySipAmount).toFixed(2) : undefined,
            sipDay: sipDay ? Math.min(31, Math.max(1, Number(sipDay))) : undefined,
            units: units.trim() || undefined,
            nav: nav.trim() || undefined,
          }
        : activeTab === 'FD'
          ? {
              interestRate: interestRate ? toDecimal(interestRate).toFixed(2) : '0.00',
              startDate,
              tenureMonths,
              compounding,
              maturityDate: maturityDateInput || fdMaturityDate,
              maturityValue: fdMaturityValue.toFixed(2),
            }
          : {
              interestRate: interestRate ? toDecimal(interestRate).toFixed(2) : '8.25',
              monthlyEmployee: monthlyEmployee ? toDecimal(monthlyEmployee).toFixed(2) : '0.00',
              monthlyEmployer: monthlyEmployer ? toDecimal(monthlyEmployer).toFixed(2) : '0.00',
            }),
    };

    if (activeTab === 'EPF') {
      const nextTotal = toDecimal(curVal);
      const nextEmp = toDecimal(monthlyEmployee || '0');
      const nextEr = toDecimal(monthlyEmployer || '0');
      const entryDate = balanceAsOf || new Date().toISOString().slice(0, 10);

      if (editingInv?.id) {
        const prevHistory = editingInv.epfHistory ?? [];
        const prevTotal = toDecimal(editingInv.currentValue || '0');
        const prevEmp = toDecimal(editingInv.monthlyEmployee || '0');
        const prevEr = toDecimal(editingInv.monthlyEmployer || '0');
        const totalChanged = !nextTotal.equals(prevTotal);
        const sharesChanged = !nextEmp.equals(prevEmp) || !nextEr.equals(prevEr);

        if (totalChanged || sharesChanged) {
          const entry: EpfHistoryEntry = {
            date: entryDate,
            total: nextTotal.toFixed(2),
            employee: nextEmp.toFixed(2),
            employer: nextEr.toFixed(2),
            totalDelta: totalChanged ? nextTotal.minus(prevTotal).toFixed(2) : '0.00',
            kind: totalChanged && sharesChanged ? 'both' : totalChanged ? 'balance' : 'shares',
            updatedAt: Date.now(),
          };
          payload.epfHistory = [entry, ...prevHistory].slice(0, 5);
        } else {
          payload.epfHistory = prevHistory;
        }
      } else {
        payload.epfHistory = [
          {
            date: entryDate,
            total: nextTotal.toFixed(2),
            employee: nextEmp.toFixed(2),
            employer: nextEr.toFixed(2),
            totalDelta: '0.00',
            kind: 'initial',
            updatedAt: Date.now(),
          },
        ];
      }
    }

    if (editingInv?.id) {
      await db.investments.update(editingInv.id, { ...payload, updatedAt: Date.now() });
    } else {
      await addInvestmentAtomic(payload, deductFromBank);
    }
    resetForm();
  };

  const startEdit = (inv: InvestmentRecord) => {
    setActiveTab(inv.type);
    setEditingInv(inv);
    setName(inv.name);
    setInvestedAmount(inv.investedAmount);
    setCurrentValue(inv.currentValue);
    setBalanceAsOf(inv.balanceAsOf ?? new Date().toISOString().slice(0, 10));
    setSourceAccountId(inv.sourceAccountId ?? 0);
    setDeductFromBank(false);
    setCategoryTag(inv.categoryTag ?? '');
    setMfMode(inv.mfMode ?? 'SIP');
    setMonthlySipAmount(inv.monthlySipAmount ?? '');
    setSipDay(inv.sipDay ? String(inv.sipDay) : '5');
    setUnits(inv.units ?? '');
    setNav(inv.nav ?? '');
    setInterestRate(inv.interestRate ?? '');
    setStartDate(inv.startDate ?? new Date().toISOString().slice(0, 10));
    setMaturityDateInput(inv.maturityDate ?? '');
    setTenureValue(inv.tenureMonths ? String(inv.tenureMonths) : '');
    setTenureUnit('months');
    setCompounding(inv.compounding ?? 'Quarterly');
    setMonthlyEmployee(inv.monthlyEmployee ?? '');
    setMonthlyEmployer(inv.monthlyEmployer ?? '');
    setShowForm(true);
  };

  const filtered = investments.filter((i) => i.type === activeTab && i.status !== 'closed');
  const closedItems = investments.filter((i) => i.type === activeTab && i.status === 'closed');

  return (
    <div className="space-y-4 pb-24">
      {previewInv ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setPreviewInvId(null)}
                className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                aria-label="Back to investments"
              >
                <ArrowLeft size={20} />
              </button>
              <h1 className="text-lg font-bold text-[#1C1917] truncate">{previewInv.name}</h1>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => startEdit(previewInv)}
                className="p-2 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                aria-label="Edit investment"
              >
                <Edit2 size={16} />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(previewInv)}
                className="p-2 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
                aria-label="Delete investment"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>

          {(() => {
            const invDec = toDecimal(previewInv.investedAmount);
            const curDec = toDecimal(previewInv.currentValue);
            const gain = curDec.minus(invDec);
            const gainPct = invDec.greaterThan(0)
              ? gain.div(invDec).times(100).toDecimalPlaces(2).toNumber()
              : 0;
            const accMap = new Map(accounts.map((a) => [a.id, a]));
            const relatedTx = [...allTransactions]
              .filter((t) => {
                if (t.investmentId && t.investmentId === previewInv.id) return true;
                if (t.note && t.note.toLowerCase().includes(previewInv.name.trim().toLowerCase())) {
                  return true;
                }
                return false;
              })
              .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));

            return (
              <>
                <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#78716C]">
                      {previewInv.type}
                      {previewInv.type === 'Mutual Fund' && previewInv.mfMode
                        ? ` • ${previewInv.mfMode}`
                        : ''}
                    </span>
                    {previewInv.status === 'closed' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#F4F0EA] text-[10px] font-semibold text-[#78716C]">
                        Closed
                      </span>
                    )}
                  </div>
                  <p className="text-3xl font-bold text-[#1C1917] tabular-nums">
                    {formatINR(curDec)}
                  </p>
                  <div className="pt-3 border-t border-[#E8E3DC] grid grid-cols-2 gap-3 text-xs tabular-nums">
                    {previewInv.type === 'EPF' ? (
                      <>
                        <div>
                          <p className="text-[#78716C]">Interest Rate</p>
                          <p className="font-semibold text-[#1C1917]">
                            {previewInv.interestRate ?? '8.25'}% p.a.
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[#78716C]">Monthly Contrib</p>
                          <p className="font-semibold text-[#1B4332]">
                            {formatINR(
                              toDecimal(previewInv.monthlyEmployee ?? '0').plus(
                                toDecimal(previewInv.monthlyEmployer ?? '0')
                              )
                            )}
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <p className="text-[#78716C]">Invested</p>
                          <p className="font-semibold text-[#1C1917]">{formatINR(invDec)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[#78716C]">
                            {previewInv.type === 'FD' ? 'Est. Maturity' : 'Gain / Loss'}
                          </p>
                          {previewInv.type === 'FD' ? (
                            <p className="font-semibold text-[#15803D]">
                              {previewInv.maturityValue ? formatINR(previewInv.maturityValue) : '—'}
                            </p>
                          ) : (
                            <p
                              className={`font-semibold ${
                                gain.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
                              }`}
                            >
                              {gain.isNegative() ? '-' : '+'}
                              {formatINR(gain.abs())} ({gainPct}%)
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                  {previewInv.type === 'FD' && (
                    <p className="text-[11px] text-[#78716C] tabular-nums">
                      {previewInv.interestRate}% p.a. • {previewInv.compounding} • Matures{' '}
                      {previewInv.maturityDate || '—'}
                    </p>
                  )}
                  {previewInv.type === 'EPF' && (
                    <p className="text-[11px] text-[#78716C] tabular-nums">
                      {previewInv.interestRate}% p.a. • Emp: {formatINR(previewInv.monthlyEmployee ?? '0')} + Er:{' '}
                      {formatINR(previewInv.monthlyEmployer ?? '0')}/mo
                    </p>
                  )}
                  {previewInv.type === 'Mutual Fund' && previewInv.monthlySipAmount && toDecimal(previewInv.monthlySipAmount).greaterThan(0) && (
                    <p className="text-[11px] text-[#78716C] tabular-nums">
                      Monthly SIP: {formatINR(previewInv.monthlySipAmount)}
                      {previewInv.sipDay ? ` on ${previewInv.sipDay}th` : ''}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => startEdit(previewInv)}
                    className="min-h-[44px] py-2.5 px-4 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
                  >
                    Edit / Update
                  </button>
                  {previewInv.type === 'Mutual Fund' && previewInv.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setWithdrawMf(previewInv);
                        setActionAmount('');
                        setActionAccountId(bankAccounts[0]?.id ?? 0);
                        setActionDate(new Date().toISOString().slice(0, 10));
                        setActionNote('');
                      }}
                      className="min-h-[44px] py-2.5 px-4 rounded-xl bg-[#1B4332] text-[#FAF8F5] text-xs font-semibold"
                    >
                      Withdraw
                    </button>
                  )}
                  {previewInv.type === 'FD' && previewInv.status !== 'closed' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCloseFd(previewInv);
                        setActionAmount(previewInv.maturityValue ?? previewInv.currentValue);
                        setActionAccountId(previewInv.sourceAccountId ?? bankAccounts[0]?.id ?? 0);
                        setActionDate(new Date().toISOString().slice(0, 10));
                        setActionNote('');
                      }}
                      className="min-h-[44px] py-2.5 px-4 rounded-xl bg-[#1B4332] text-[#FAF8F5] text-xs font-semibold"
                    >
                      Close / Mature FD
                    </button>
                  )}
                </div>

                {previewInv.type === 'EPF' ? (
                  <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
                    <h2 className="text-sm font-semibold text-[#1C1917] mb-3">
                      Balance History (Last 5)
                    </h2>
                    {(!previewInv.epfHistory || previewInv.epfHistory.length === 0) ? (
                      <p className="text-xs text-[#78716C] text-center py-6">
                        No edit history yet. Update this EPF balance to track your last 5 changes.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E8E3DC]">
                        {previewInv.epfHistory.slice(0, 5).map((h, idx) => {
                          const delta = toDecimal(h.totalDelta ?? '0');
                          const badgeLabel =
                            h.kind === 'initial'
                              ? 'Initial balance'
                              : h.kind === 'balance'
                                ? 'Balance updated'
                                : h.kind === 'shares'
                                  ? 'Shares updated'
                                  : 'Balance & shares';
                          return (
                            <div key={`${h.updatedAt}-${idx}`} className="py-3 space-y-1">
                              <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-sm font-medium text-[#1C1917]">{badgeLabel}</p>
                                  <p className="text-[11px] text-[#78716C]">{h.date}</p>
                                </div>
                                <div className="text-right shrink-0 tabular-nums">
                                  <p className="text-sm font-semibold text-[#1C1917]">
                                    {formatINR(h.total)}
                                  </p>
                                  {h.kind !== 'initial' && !delta.isZero() && (
                                    <p
                                      className={`text-[11px] font-medium ${
                                        delta.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
                                      }`}
                                    >
                                      {delta.isNegative() ? '−' : '+'}
                                      {formatINR(delta.abs())}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <p className="text-[11px] text-[#78716C] tabular-nums">
                                {h.kind === 'balance'
                                  ? 'Monthly shares unchanged'
                                  : `My share: ${formatINR(h.employee)} • Employer: ${formatINR(h.employer)}`}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
                    <h2 className="text-sm font-semibold text-[#1C1917] mb-3">
                      Related Transactions ({relatedTx.length})
                    </h2>
                    {relatedTx.length === 0 ? (
                      <p className="text-xs text-[#78716C] text-center py-6">
                        No transactions recorded for this investment yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E8E3DC]">
                        {relatedTx.map((tx) => {
                          const acc = accMap.get(tx.accountId);
                          const isOut = tx.externalDir === 'out' || /withdrawal|principal/i.test(tx.note ?? '');
                          return (
                            <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#1C1917] truncate">
                                  {tx.note || (isOut ? 'Withdrawal' : 'Contribution')}
                                </p>
                                <p className="text-xs text-[#78716C] truncate">
                                  {tx.date}
                                  {acc ? ` • ${acc.name}` : ''}
                                </p>
                              </div>
                              <p
                                className={`text-sm font-semibold shrink-0 tabular-nums ${
                                  isOut ? 'text-[#C2410C]' : 'text-[#15803D]'
                                }`}
                              >
                                {isOut ? '-' : '+'}
                                {formatINR(tx.amount)}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </>
      ) : (
        <>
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
              <h1 className="text-lg font-bold text-[#1C1917]">Investments</h1>
            </div>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
            >
              <Plus size={15} />
              Add
            </button>
          </div>

      {/* Portfolio Summary Card */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-[#78716C]">Current Portfolio Value</p>
            <p className="text-2xl font-bold text-[#1C1917] tabular-nums mt-0.5">
              {formatINR(totalCurrent)}
            </p>
          </div>
          {totalInvested.greaterThan(0) && !overallGain.isZero() && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums shrink-0 ${
                overallGain.isNegative()
                  ? 'bg-[#FFF7ED] text-[#C2410C]'
                  : 'bg-[#ECFDF5] text-[#15803D]'
              }`}
            >
              <TrendingUp size={13} />
              {overallGain.isNegative() ? '-' : '+'}
              {formatINR(overallGain.abs())} ({overallGainPct}%)
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#E8E3DC] text-[11px] tabular-nums">
          <div>
            <p className="text-[#78716C]">Mutual Funds</p>
            <p className="font-semibold text-[#1C1917]">{formatINR(mfTotal)}</p>
          </div>
          <div>
            <p className="text-[#78716C]">FDs</p>
            <p className="font-semibold text-[#1C1917]">{formatINR(fdTotal)}</p>
          </div>
          <div>
            <p className="text-[#78716C]">EPF</p>
            <p className="font-semibold text-[#1C1917]">{formatINR(epfTotal)}</p>
          </div>
        </div>
      </div>

      {/* 3 Tabs: Mutual Fund, FD, EPF */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
        {(['Mutual Fund', 'FD', 'EPF'] as InvestmentType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setActiveTab(t)}
            className={`min-h-[36px] py-1.5 rounded-full text-xs font-semibold transition active:scale-[0.98] ${
              activeTab === t
                ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            {t === 'Mutual Fund' ? 'Mutual Funds' : t === 'FD' ? 'Fixed Deposits' : 'EPF'}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center text-xs text-[#78716C]">
          No {activeTab} entries yet. Tap Add to start tracking.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
          {filtered.map((inv) => {
            const invDec = toDecimal(inv.investedAmount);
            const curDec = toDecimal(inv.currentValue);
            const gain = curDec.minus(invDec);
            const gainPct = invDec.greaterThan(0)
              ? gain.div(invDec).times(100).toDecimalPlaces(2).toNumber()
              : 0;

            return (
              <div
                key={inv.id}
                onClick={() => inv.id && setPreviewInvId(inv.id)}
                className="p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FAF8F5] transition"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#1C1917] truncate">{inv.name}</p>
                  {inv.type === 'Mutual Fund' && (
                    <div className="space-y-1">
                      <p className="text-xs text-[#78716C] tabular-nums">
                        {inv.mfMode}
                        {inv.categoryTag ? ` • ${inv.categoryTag}` : ''} • Invested:{' '}
                        {formatINR(inv.investedAmount)}
                      </p>
                      {inv.mfMode === 'SIP' && inv.sipDay && (() => {
                        const sip = getNextMonthlyDateInfo(inv.sipDay);
                        const urgent = sip.daysLeft <= 5;
                        return (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[10px] tabular-nums ${
                              urgent
                                ? 'bg-[#C2410C] border-[#C2410C] text-[#FAF8F5] font-bold'
                                : 'bg-[#ECFDF5] border-[#15803D]/25 text-[#15803D] font-semibold'
                            }`}
                          >
                            SIP: {sip.label} • {sip.countdown}
                          </span>
                        );
                      })()}
                    </div>
                  )}
                  {inv.type === 'FD' && (
                    <div className="space-y-1">
                      <p className="text-xs text-[#78716C] tabular-nums">
                        {inv.interestRate}% • Est. {inv.maturityValue ? formatINR(inv.maturityValue) : '—'}
                      </p>
                      {inv.maturityDate && (() => {
                        const mat = getIsoDateInfo(inv.maturityDate);
                        const soon = mat.daysLeft <= 15;
                        return (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border text-[10px] tabular-nums ${
                              soon
                                ? 'bg-[#C2410C] border-[#C2410C] text-[#FAF8F5] font-bold'
                                : 'bg-[#F4F0EA] border-[#E8E3DC] text-[#1C1917] font-medium'
                            }`}
                          >
                            Matures: {mat.label} • {mat.countdown}
                          </span>
                        );
                      })()}
                    </div>
                  )}
                  {inv.type === 'EPF' && (
                    <p className="text-xs text-[#78716C] tabular-nums">
                      {inv.interestRate}% p.a. • Emp: {formatINR(inv.monthlyEmployee ?? '0')} + Er:{' '}
                      {formatINR(inv.monthlyEmployer ?? '0')}/mo
                    </p>
                  )}
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <p className="text-sm font-bold text-[#1C1917]">{formatINR(curDec)}</p>
                  {inv.type === 'Mutual Fund' && (
                    <p
                      className={`text-[11px] font-semibold ${
                        gain.isNegative() ? 'text-[#C2410C]' : 'text-[#15803D]'
                      }`}
                    >
                      {gain.isNegative() ? '-' : '+'}
                      {formatINR(gain.abs())} ({gainPct}%)
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      <FormSheet
        isOpen={showForm}
        title={editingInv ? `Edit ${activeTab}` : `New ${activeTab}`}
        submitLabel={editingInv ? 'Update' : 'Save'}
        onClose={resetForm}
        onSubmit={handleSave}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            {activeTab === 'Mutual Fund'
              ? 'Fund Name'
              : activeTab === 'FD'
                ? 'Bank / Issuer Name'
                : 'EPF Account Name'}
          </label>
          <input
            type="text"
            placeholder={
              activeTab === 'Mutual Fund'
                ? 'e.g., Nifty 50 Index'
                : activeTab === 'FD'
                  ? 'e.g., SBI FD'
                  : 'e.g., My EPF'
            }
            value={name}
            onChange={(e) => setName(e.target.value)}
            required={activeTab !== 'EPF'}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        {activeTab === 'Mutual Fund' && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Category / Tag (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., Large Cap"
                  value={categoryTag}
                  onChange={(e) => setCategoryTag(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">Mode</label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
                  {(['SIP', 'Lumpsum'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMfMode(m)}
                      className={`py-1.5 rounded-lg text-xs font-semibold ${
                        mfMode === m ? 'bg-[#FFFFFF] text-[#1B4332]' : 'text-[#78716C]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Total Invested (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={investedAmount}
                  onChange={(e) => setInvestedAmount(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Current Value (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={currentValue}
                  onChange={(e) => setCurrentValue(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Balance as of (Date)
                </label>
                <input
                  type="date"
                  value={balanceAsOf}
                  onChange={(e) => setBalanceAsOf(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Monthly SIP (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={monthlySipAmount}
                  onChange={(e) => setMonthlySipAmount(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  SIP Date (Day 1–31)
                </label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  inputMode="numeric"
                  placeholder="5"
                  value={sipDay}
                  onChange={(e) => setSipDay(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Debit Account (Auto-SIP)
                </label>
                <select
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                >
                  <option value={0}>None</option>
                  {bankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!showMfExtra ? (
              <button
                type="button"
                onClick={() => setShowMfExtra(true)}
                className="text-xs font-medium text-[#1B4332] hover:opacity-80"
              >
                + Add optional Units & NAV
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#78716C] mb-1">Units</label>
                  <input
                    type="number"
                    step="0.0001"
                    inputMode="decimal"
                    placeholder="0.0000"
                    value={units}
                    onChange={(e) => setUnits(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#78716C] mb-1">NAV</label>
                  <input
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={nav}
                    onChange={(e) => setNav(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === 'FD' && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Principal (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={investedAmount}
                  onChange={(e) => setInvestedAmount(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Rate (% p.a.)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="e.g., 7.1"
                  value={interestRate}
                  onChange={(e) => setInterestRate(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">Tenure</label>
                <div className="flex gap-1">
                  <input
                    type="number"
                    min="1"
                    inputMode="numeric"
                    placeholder="12"
                    value={tenureValue}
                    onChange={(e) => setTenureValue(e.target.value)}
                    required
                    className="w-full px-2.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                  />
                  <button
                    type="button"
                    onClick={() => setTenureUnit((u) => (u === 'months' ? 'years' : 'months'))}
                    className="px-2.5 py-2.5 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[11px] font-semibold text-[#1B4332]"
                  >
                    {tenureUnit === 'months' ? 'Mo' : 'Yr'}
                  </button>
                </div>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                Compounding Frequency
              </label>
              <select
                value={compounding}
                onChange={(e) => setCompounding(e.target.value as CompoundingFrequency)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value="Quarterly">Quarterly</option>
                <option value="Monthly">Monthly</option>
                <option value="Half-Yearly">Half-Yearly</option>
                <option value="Yearly">Yearly</option>
              </select>
            </div>
            <div className="rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#78716C]">Maturity Date</span>
                <span className="font-semibold text-[#1C1917] tabular-nums">{fdMaturityDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#78716C]">Estimated Maturity Value</span>
                <span className="font-bold text-[#15803D] tabular-nums">
                  {formatINR(fdMaturityValue)}
                </span>
              </div>
            </div>
          </>
        )}

        {activeTab === 'EPF' && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Balance (EPF Passbook ₹)
                </label>
                <AmountInput
                  value={currentValue}
                  onChange={(val) => {
                    setCurrentValue(val);
                    setInvestedAmount(val);
                  }}
                  placeholder="0.00"
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Balance as of (Date)
                </label>
                <input
                  type="date"
                  value={balanceAsOf}
                  onChange={(e) => setBalanceAsOf(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                Interest Rate (% p.a.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                placeholder="8.25"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Your Monthly Contrib (₹)
                </label>
                <AmountInput
                  value={monthlyEmployee}
                  onChange={setMonthlyEmployee}
                  placeholder="0.00 (0 for LOP)"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Employer Monthly (₹)
                </label>
                <AmountInput
                  value={monthlyEmployer}
                  onChange={setMonthlyEmployer}
                  placeholder="0.00 (0 for LOP)"
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none"
                />
              </div>
            </div>
          </>
        )}

        {activeTab !== 'EPF' && !editingInv && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">Deduct from Bank Account</p>
                <p className="text-[11px] text-[#78716C]">
                  Records as Transfer so budgets are not distorted
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeductFromBank((v) => !v)}
                className={`w-11 h-6 rounded-full transition p-0.5 ${
                  deductFromBank ? 'bg-[#1B4332]' : 'bg-[#E8E3DC]'
                }`}
                aria-label="Toggle deduct from bank"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-[#FFFFFF] transition-transform ${
                    deductFromBank ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {deductFromBank && (
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Source Bank Account
                </label>
                <select
                  value={sourceAccountId}
                  onChange={(e) => setSourceAccountId(Number(e.target.value))}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                >
                  <option value={0}>Select bank account</option>
                  {bankAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatINR(acc.balance)})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </FormSheet>

      {closedItems.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowClosed((s) => !s)}
            className="text-xs font-semibold text-[#78716C] hover:text-[#1C1917] px-1"
          >
            {showClosed
              ? `Hide Completed / Closed (${closedItems.length})`
              : `Show Completed / Closed (${closedItems.length})`}
          </button>
          {showClosed && (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC] opacity-75">
              {closedItems.map((inv) => (
                <div key={inv.id} className="p-3.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-semibold text-[#1C1917]">{inv.name}</p>
                    <p className="text-[#78716C]">Closed • Principal {formatINR(inv.investedAmount)}</p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-[#F4F0EA] text-[#78716C] font-medium">
                    Closed
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Withdraw Mutual Fund Sheet */}
      <FormSheet
        isOpen={Boolean(withdrawMf)}
        title={`Withdraw — ${withdrawMf?.name ?? ''}`}
        submitLabel="Confirm Withdraw"
        onClose={() => setWithdrawMf(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!withdrawMf?.id) return;
          await withdrawMutualFundAtomic({
            investmentId: withdrawMf.id,
            amount: actionAmount,
            toAccountId: actionAccountId || undefined,
            date: actionDate,
            note: actionNote,
          });
          setWithdrawMf(null);
        }}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Withdraw Amount (₹)
          </label>
          <AmountInput
            value={actionAmount}
            onChange={setActionAmount}
            placeholder="0.00"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Credit to Bank Account (Optional)
          </label>
          <select
            value={actionAccountId}
            onChange={(e) => setActionAccountId(Number(e.target.value))}
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          >
            <option value={0}>None (Adjust value only)</option>
            {bankAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({formatINR(acc.balance)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Date</label>
          <input
            type="date"
            value={actionDate}
            onChange={(e) => setActionDate(e.target.value)}
            required
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Note (Optional)
          </label>
          <input
            type="text"
            placeholder="Optional note"
            value={actionNote}
            onChange={(e) => setActionNote(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>
      </FormSheet>

      {/* Close / Mature FD Sheet */}
      <FormSheet
        isOpen={Boolean(closeFd)}
        title={`Close / Mature FD — ${closeFd?.name ?? ''}`}
        submitLabel="Close FD & Credit Bank"
        onClose={() => setCloseFd(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!closeFd?.id || !actionAccountId) return;
          await closeFdAtomic({
            investmentId: closeFd.id,
            payoutAmount: actionAmount,
            toAccountId: actionAccountId,
            date: actionDate,
            note: actionNote,
          });
          setCloseFd(null);
        }}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Actual Payout Amount (₹)
          </label>
          <AmountInput
            value={actionAmount}
            onChange={setActionAmount}
            placeholder="0.00"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Destination Bank Account
          </label>
          <select
            value={actionAccountId}
            onChange={(e) => setActionAccountId(Number(e.target.value))}
            required
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          >
            <option value={0}>Select bank account</option>
            {bankAccounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({formatINR(acc.balance)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Date</label>
          <input
            type="date"
            value={actionDate}
            onChange={(e) => setActionDate(e.target.value)}
            required
            className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>
      </FormSheet>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Investment?"
        message={`Are you sure you want to delete "${confirmDelete?.name ?? ''}"?`}
        onConfirm={async () => {
          if (confirmDelete?.id) {
            await db.investments.delete(confirmDelete.id);
          }
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
