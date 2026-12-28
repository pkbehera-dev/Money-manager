import { useState } from 'react';
import Decimal from 'decimal.js';
import { ArrowLeft, Calendar, Edit2, Percent, Plus, Trash2 } from 'lucide-react';
import {
  createLoanAccountAtomic,
  db,
  deleteAccountAtomic,
  payLoanEmiAtomic,
  type Account,
} from '../db/schema';
import { formatINR, toDecimal } from '../utils/currency';
import { calculateLoanSummary } from '../utils/loan';
import { getIsoDateInfo, toLocalIsoDate } from '../utils/cardDates';
import { compressIconFromUrl } from '../utils/iconCompress';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import { AmountInput } from './AmountInput';

interface LoansEmiViewProps {
  accounts: Account[];
  onBack: () => void;
}

function addMonthsToDate(dateStr: string, monthsToAdd: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return dateStr;
  const origYear = Number(m[1]);
  const origMonth = Number(m[2]) - 1;
  const origDay = Number(m[3]);
  const totalMonths = origMonth + monthsToAdd;
  const targetYear = origYear + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(origDay, lastDay);
  return toLocalIsoDate(new Date(targetYear, targetMonth, clampedDay));
}

function getLoanStats(loan: Account) {
  const principal = toDecimal(loan.principal ?? loan.balance);
  const owed = toDecimal(loan.balance);
  const emi = toDecimal(loan.monthlyEmi ?? '0');
  const totalEmis = Math.max(1, loan.tenureMonths ?? 1);
  const paidAmount = Decimal.max(0, principal.minus(owed));
  const balancePaidEmis = owed.lessThanOrEqualTo(0)
    ? totalEmis
    : emi.greaterThan(0)
      ? Math.min(totalEmis, paidAmount.div(emi).plus(0.01).floor().toNumber())
      : 0;

  // Count back EMIs whose due date is more than 1 month ago as already paid
  // (e.g., on 28 Dec: 15 Nov -> 1 paid, 4 May -> 7 paid, 3 Jan next year -> 0 paid)
  const now = new Date();
  const oneMonthAgoIso = toLocalIsoDate(
    new Date(now.getFullYear(), now.getMonth() - 1, now.getDate())
  );
  let backPaidEmis = 0;
  if (loan.firstEmiDate) {
    for (let i = 0; i < totalEmis; i++) {
      if (addMonthsToDate(loan.firstEmiDate, i) <= oneMonthAgoIso) {
        backPaidEmis += 1;
      } else {
        break;
      }
    }
  }

  const paidEmis = Math.min(totalEmis, Math.max(balancePaidEmis, backPaidEmis));
  const progressPct = totalEmis > 0 ? Math.min(100, Math.round((paidEmis / totalEmis) * 100)) : 0;
  const nextEmiDate =
    paidEmis >= totalEmis
      ? 'Paid off'
      : loan.firstEmiDate
        ? addMonthsToDate(loan.firstEmiDate, paidEmis)
        : '—';
  const endDate = loan.firstEmiDate
    ? addMonthsToDate(loan.firstEmiDate, Math.max(0, totalEmis - 1))
    : '—';

  const summary = calculateLoanSummary({
    principal: principal.toFixed(2),
    annualRate: loan.interestRate ?? '0',
    tenureMonths: totalEmis,
  });

  return { principal, owed, emi, totalEmis, paidEmis, progressPct, nextEmiDate, endDate, summary };
}

export function LoansEmiView({ accounts, onBack }: LoansEmiViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [iconInput, setIconInput] = useState('');
  const [compressingIcon, setCompressingIcon] = useState(false);
  const [principal, setPrincipal] = useState('');
  const [disbursementAccountId, setDisbursementAccountId] = useState<number>(0);
  const [interestRate, setInterestRate] = useState('');
  const [tenureValue, setTenureValue] = useState('');
  const [tenureUnit, setTenureUnit] = useState<'months' | 'years'>('months');
  const [firstEmiDate, setFirstEmiDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [payEmiLoan, setPayEmiLoan] = useState<Account | null>(null);
  const [emiFromAccountId, setEmiFromAccountId] = useState<number>(0);
  const [emiAmount, setEmiAmount] = useState('');
  const [emiDate, setEmiDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [emiNote, setEmiNote] = useState('');
  const [isPrepay, setIsPrepay] = useState(false);
  const [prepayMode, setPrepayMode] = useState<'fewer_emis' | 'lower_emi'>('fewer_emis');
  const [editingLoan, setEditingLoan] = useState<Account | null>(null);
  const [selectedLoanId, setSelectedLoanId] = useState<number | null>(null);
  const [confirmDeleteLoan, setConfirmDeleteLoan] = useState<Account | null>(null);

  const bankAccounts = accounts.filter((a) => a.type === 'Bank');
  const otherAccounts = accounts.filter((a) => a.type === 'Others' || a.type === 'Cash');
  const loanAccounts = accounts.filter((a) => a.type === 'Loan');

  const tenureMonths =
    tenureUnit === 'years'
      ? Math.max(1, Math.round(Number(tenureValue || 0) * 12))
      : Math.max(1, Math.round(Number(tenureValue || 0)));

  const loanPreview = calculateLoanSummary({
    principal,
    annualRate: interestRate,
    tenureMonths,
  });

  const resetForm = () => {
    setEditingLoan(null);
    setName('');
    setIconUrl('');
    setIconInput('');
    setCompressingIcon(false);
    setPrincipal('');
    setDisbursementAccountId(0);
    setInterestRate('');
    setTenureValue('');
    setTenureUnit('months');
    setFirstEmiDate(new Date().toISOString().slice(0, 10));
    setShowForm(false);
  };

  const handleCreateLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const loanPayload = {
      name: name.trim(),
      type: 'Loan' as const,
      iconUrl: iconUrl || undefined,
      balance: editingLoan ? editingLoan.balance : toDecimal(principal || '0').toFixed(2),
      principal: toDecimal(principal || '0').toFixed(2),
      disbursementAccountId: disbursementAccountId || undefined,
      interestRate: interestRate ? toDecimal(interestRate).toFixed(2) : '0.00',
      tenureMonths,
      firstEmiDate,
      monthlyEmi: loanPreview.monthlyEmi.toFixed(2),
    };

    if (editingLoan?.id) {
      await db.accounts.update(editingLoan.id, loanPayload);
    } else {
      await createLoanAccountAtomic(loanPayload, loanPreview.netReceived.toFixed(2));
    }
    resetForm();
  };

  // Prepayment impact calculation
  const prepayStats = (() => {
    if (!isPrepay || !payEmiLoan) return null;
    const currentOwed = toDecimal(payEmiLoan.balance);
    const prepayAmt = toDecimal(emiAmount || '0');
    const newOwed = Decimal.max(0, currentOwed.minus(prepayAmt));
    const currentStats = getLoanStats(payEmiLoan);
    const remainingEmis = Math.max(1, currentStats.totalEmis - currentStats.paidEmis);
    const r = toDecimal(payEmiLoan.interestRate ?? '0').div(12).div(100);
    const currentEmi = currentStats.emi;

    // Lower EMI mode: keep remainingEmis same, recalculate EMI
    const lowerEmiSummary = calculateLoanSummary({
      principal: newOwed.toFixed(2),
      annualRate: payEmiLoan.interestRate ?? '0',
      tenureMonths: remainingEmis,
    });
    const oldRemainingPayable = currentEmi.times(remainingEmis);
    const oldRemainingInterest = Decimal.max(0, oldRemainingPayable.minus(currentOwed));
    const interestSavedLower = Decimal.max(0, oldRemainingInterest.minus(lowerEmiSummary.totalInterest));

    // Fewer EMIs mode: keep currentEmi same, calculate new remaining months
    let newRemainingEmis = 0;
    if (newOwed.greaterThan(0) && currentEmi.greaterThan(0)) {
      if (r.isZero()) {
        newRemainingEmis = Math.ceil(newOwed.div(currentEmi).toNumber());
      } else {
        const ratio = currentEmi.div(currentEmi.minus(newOwed.times(r)));
        if (ratio.greaterThan(1)) {
          newRemainingEmis = Math.ceil(
            Math.log(ratio.toNumber()) / Math.log(1 + r.toNumber())
          );
        } else {
          newRemainingEmis = remainingEmis;
        }
      }
    }
    const emisSaved = Math.max(0, remainingEmis - newRemainingEmis);
    const newTotalEmis = currentStats.paidEmis + newRemainingEmis;
    const newEndDate = payEmiLoan.firstEmiDate
      ? addMonthsToDate(payEmiLoan.firstEmiDate, Math.max(0, newTotalEmis - 1))
      : '—';
    const newRemainingPayableFewer = currentEmi.times(newRemainingEmis);
    const newRemainingInterestFewer = Decimal.max(0, newRemainingPayableFewer.minus(newOwed));
    const interestSavedFewer = Decimal.max(0, oldRemainingInterest.minus(newRemainingInterestFewer));

    return {
      emisSaved,
      newEndDate,
      newTotalEmis,
      interestSavedFewer,
      newEmi: lowerEmiSummary.monthlyEmi,
      interestSavedLower,
    };
  })();

  const payEmiModal = payEmiLoan ? (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/40 backdrop-blur-sm p-0 sm:p-4">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!payEmiLoan.id || !emiFromAccountId) return;
          await payLoanEmiAtomic({
            loanAccountId: payEmiLoan.id,
            fromAccountId: emiFromAccountId,
            amount: emiAmount,
            date: emiDate,
            note: emiNote,
          });
          if (isPrepay && prepayStats) {
            if (prepayMode === 'lower_emi') {
              await db.accounts.update(payEmiLoan.id, {
                monthlyEmi: prepayStats.newEmi.toFixed(2),
              });
            } else {
              await db.accounts.update(payEmiLoan.id, {
                tenureMonths: prepayStats.newTotalEmis,
              });
            }
          }
          setPayEmiLoan(null);
        }}
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <h3 className="text-base font-semibold text-[#1C1917]">
          {isPrepay ? 'Prepay Loan' : 'Pay EMI'} — {payEmiLoan.name}
        </h3>

        {isPrepay && (
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
            <button
              type="button"
              onClick={() => setPrepayMode('fewer_emis')}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                prepayMode === 'fewer_emis'
                  ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              Fewer EMIs
            </button>
            <button
              type="button"
              onClick={() => setPrepayMode('lower_emi')}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                prepayMode === 'lower_emi'
                  ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              Lower EMI
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-xs font-medium text-[#78716C] mb-1">
              {isPrepay ? 'Prepay Amount (₹)' : 'EMI Amount (₹)'}
            </label>
            <AmountInput
              value={emiAmount}
              onChange={setEmiAmount}
              required
              className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#78716C] mb-1">Date</label>
            <input
              type="date"
              value={emiDate}
              onChange={(e) => setEmiDate(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

        {isPrepay && prepayStats && (
          <div className="rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] p-3 space-y-1.5 text-xs">
            {prepayMode === 'fewer_emis' ? (
              <>
                <div className="flex justify-between">
                  <span className="text-[#78716C]">Interest Saved</span>
                  <span className="font-semibold text-[#15803D] tabular-nums">
                    {formatINR(prepayStats.interestSavedFewer)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#78716C]">EMIs Saved</span>
                  <span className="font-semibold text-[#1C1917] tabular-nums">
                    {prepayStats.emisSaved} EMIs
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#78716C]">Loan Ends</span>
                  <span className="font-semibold text-[#1C1917] tabular-nums">
                    {prepayStats.newEndDate}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-[#78716C]">Interest Saved</span>
                  <span className="font-semibold text-[#15803D] tabular-nums">
                    {formatINR(prepayStats.interestSavedLower)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#78716C]">EMI After</span>
                  <span className="font-semibold text-[#1C1917] tabular-nums">
                    {formatINR(prepayStats.newEmi)}
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[#78716C] mb-1">
            {isPrepay ? 'I made this prepayment with' : 'Pay From Account'}
          </label>
          <select
            value={emiFromAccountId}
            onChange={(e) => setEmiFromAccountId(Number(e.target.value))}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          >
            <option value={0}>Select bank / account</option>
            {[...bankAccounts, ...otherAccounts].map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name} ({formatINR(acc.balance)})
              </option>
            ))}
          </select>
        </div>

        <input
          type="text"
          placeholder="Optional note"
          value={emiNote}
          onChange={(e) => setEmiNote(e.target.value)}
          className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
        />
        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold"
          >
            {isPrepay ? 'Confirm Prepay' : 'Confirm Pay EMI'}
          </button>
          <button
            type="button"
            onClick={() => setPayEmiLoan(null)}
            className="px-4 py-2.5 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  ) : null;

  const selectedLoan = selectedLoanId
    ? loanAccounts.find((l) => l.id === selectedLoanId) ?? null
    : null;

  if (selectedLoan) {
    const stats = getLoanStats(selectedLoan);
    const r = toDecimal(selectedLoan.interestRate ?? '0').div(12).div(100);
    const scheduleRows: {
      idx: number;
      date: string;
      emi: Decimal;
      principalPart: Decimal;
      interestPart: Decimal;
      remaining: Decimal;
    }[] = [];
    let rem = stats.principal;
    for (let i = 1; i <= stats.totalEmis; i++) {
      const interestPart = rem.times(r);
      const principalPart =
        i === stats.totalEmis
          ? rem
          : Decimal.min(rem, Decimal.max(0, stats.emi.minus(interestPart)));
      const rowEmi = i === stats.totalEmis ? principalPart.plus(interestPart) : stats.emi;
      rem = Decimal.max(0, rem.minus(principalPart));
      scheduleRows.push({
        idx: i,
        date: selectedLoan.firstEmiDate
          ? addMonthsToDate(selectedLoan.firstEmiDate, i - 1)
          : `Month ${i}`,
        emi: rowEmi,
        principalPart,
        interestPart,
        remaining: rem,
      });
    }

    return (
      <div className="space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedLoanId(null)}
              className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
              aria-label="Back to loans"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="text-lg font-bold text-[#1C1917] truncate">{selectedLoan.name}</h1>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditingLoan(selectedLoan);
                setName(selectedLoan.name);
                setPrincipal(selectedLoan.principal ?? selectedLoan.balance);
                setDisbursementAccountId(selectedLoan.disbursementAccountId ?? 0);
                setInterestRate(selectedLoan.interestRate ?? '');
                setTenureValue(selectedLoan.tenureMonths ? String(selectedLoan.tenureMonths) : '');
                setTenureUnit('months');
                setFirstEmiDate(selectedLoan.firstEmiDate ?? new Date().toISOString().slice(0, 10));
                setSelectedLoanId(null);
                setShowForm(true);
              }}
              className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
              aria-label="Edit loan"
            >
              <Edit2 size={16} />
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteLoan(selectedLoan)}
              className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
              aria-label="Delete loan"
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>

        {/* Summary Card */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs text-[#78716C]">Still Owed Amount</p>
              <p className="text-2xl font-bold text-[#C2410C] tabular-nums mt-0.5">
                {formatINR(stats.owed)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#78716C]">Monthly EMI</p>
              <p className="text-lg font-bold text-[#1C1917] tabular-nums mt-0.5">
                {formatINR(stats.emi)}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[#78716C] tabular-nums">
              <span>{stats.paidEmis} / {stats.totalEmis} EMIs paid</span>
              <span className="font-semibold text-[#1B4332]">{stats.progressPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  stats.progressPct >= 100 ? 'bg-[#15803D]' : 'bg-[#1B4332]'
                }`}
                style={{ width: `${stats.progressPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E8E3DC] text-xs">
            <div>
              <p className="text-[#78716C]">Borrowed Amount</p>
              <p className="font-semibold text-[#1C1917] tabular-nums mt-0.5">
                {formatINR(stats.principal)}
              </p>
            </div>
            <div>
              <p className="text-[#78716C]">Interest Over Loan</p>
              <p className="font-semibold text-[#C2410C] tabular-nums mt-0.5">
                {formatINR(stats.summary.totalInterest)}
              </p>
            </div>
            <div>
              <p className="text-[#78716C]">Next EMI</p>
              <p className="font-semibold text-[#1B4332] tabular-nums mt-0.5">
                {stats.nextEmiDate}
              </p>
            </div>
            <div>
              <p className="text-[#78716C]">Last EMI</p>
              <p className="font-semibold text-[#1C1917] tabular-nums mt-0.5">
                {stats.endDate}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setIsPrepay(false);
                setPayEmiLoan(selectedLoan);
                setEmiFromAccountId(bankAccounts[0]?.id ?? otherAccounts[0]?.id ?? 0);
                setEmiAmount(selectedLoan.monthlyEmi ?? '');
                setEmiDate(new Date().toISOString().slice(0, 10));
                setEmiNote('');
              }}
              className="py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
            >
              Pay EMI
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPrepay(true);
                setPayEmiLoan(selectedLoan);
                setEmiFromAccountId(bankAccounts[0]?.id ?? otherAccounts[0]?.id ?? 0);
                setEmiAmount('');
                setEmiDate(new Date().toISOString().slice(0, 10));
                setEmiNote(`Prepayment for ${selectedLoan.name}`);
              }}
              className="py-2.5 rounded-xl bg-[#F4F0EA] hover:bg-[#E8E3DC]/60 border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold transition"
            >
              Prepay
            </button>
          </div>
        </div>

        {/* Schedule */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Calendar size={16} className="text-[#1B4332]" />
            <h2 className="text-sm font-semibold text-[#1C1917]">EMI Schedule</h2>
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-[#E8E3DC]">
            {scheduleRows.map((row) => {
              const isPaid = row.idx <= stats.paidEmis;
              const isNext = row.idx === stats.paidEmis + 1;
              return (
                <div
                  key={row.idx}
                  className={`py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between text-xs ${
                    isPaid ? 'opacity-60' : isNext ? 'bg-[#ECFDF5]/60' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium text-[#1C1917]">
                        #{row.idx} • {row.date}
                      </p>
                      {isPaid && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] text-[10px] font-semibold">
                          Paid
                        </span>
                      )}
                      {isNext && (
                        <span className="px-1.5 py-0.5 rounded-full bg-[#1B4332] text-[#FAF8F5] text-[10px] font-semibold">
                          Next
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#78716C] tabular-nums">
                      Prin: {formatINR(row.principalPart)} • Int: {formatINR(row.interestPart)}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold text-[#1C1917]">{formatINR(row.emi)}</p>
                    <p className="text-[10px] text-[#78716C]">Bal: {formatINR(row.remaining)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {payEmiModal}

        <ConfirmDialog
          isOpen={Boolean(confirmDeleteLoan)}
          title="Delete Loan?"
          message={`Are you sure you want to delete "${confirmDeleteLoan?.name ?? ''}"?`}
          onConfirm={async () => {
            if (confirmDeleteLoan?.id) {
              await deleteAccountAtomic(confirmDeleteLoan.id);
            }
            setConfirmDeleteLoan(null);
            setSelectedLoanId(null);
          }}
          onCancel={() => setConfirmDeleteLoan(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24">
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
          <h1 className="text-lg font-bold text-[#1C1917]">Loans & EMI</h1>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="inline-flex items-center gap-1 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold active:scale-[0.98] transition"
        >
          <Plus size={15} />
          Add Loan
        </button>
      </div>

      <FormSheet
        isOpen={showForm}
        title={editingLoan ? 'Edit Loan' : 'New Loan'}
        submitLabel={editingLoan ? 'Update Loan' : 'Save Loan'}
        onClose={resetForm}
        onSubmit={handleCreateLoan}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Loan Name
          </label>
          <input
            type="text"
            placeholder="e.g., Home Loan, Car Loan"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>

          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0 overflow-hidden">
              {iconUrl ? (
                <img src={iconUrl} alt="Loan icon" className="w-full h-full object-cover" />
              ) : (
                <Percent size={16} className="text-[#78716C]" />
              )}
            </div>
            <input
              type="url"
              placeholder={compressingIcon ? 'Compressing icon...' : 'Paste icon link (optional)'}
              value={iconInput}
              onChange={async (e) => {
                const val = e.target.value;
                setIconInput(val);
                const trimmed = val.trim();
                if (!trimmed) {
                  setIconUrl('');
                  return;
                }
                if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image/')) {
                  setCompressingIcon(true);
                  const compressed = await compressIconFromUrl(trimmed, 64);
                  setIconUrl(compressed);
                  setCompressingIcon(false);
                }
              }}
              className="flex-1 px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Sanctioned Principal Amount (₹)
            </label>
            <AmountInput
              value={principal}
              onChange={setPrincipal}
              placeholder="e.g., 500000"
              required
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Destination Bank Account
            </label>
            <select
              value={disbursementAccountId}
              onChange={(e) => setDisbursementAccountId(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            >
              <option value={0}>None (Track loan only)</option>
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} {acc.last4 ? `••${acc.last4}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                Interest Rate (% p.a.)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                placeholder="e.g., 10.5"
                value={interestRate}
                onChange={(e) => setInterestRate(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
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
                  className="w-full px-2.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
                <button
                  type="button"
                  onClick={() => setTenureUnit((u) => (u === 'months' ? 'years' : 'months'))}
                  className="px-2.5 py-2 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[11px] font-semibold text-[#1B4332] shrink-0"
                >
                  {tenureUnit === 'months' ? 'Mo' : 'Yr'}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              First EMI Date
            </label>
            <input
              type="date"
              value={firstEmiDate}
              onChange={(e) => setFirstEmiDate(e.target.value)}
              required
              className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>

          {/* Live Preview Card */}
          <div className="rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] p-3 space-y-1.5 text-xs">
            <p className="font-semibold text-[#1C1917]">Loan Preview</p>
            <div className="flex justify-between">
              <span className="text-[#78716C]">Net Cash Received</span>
              <span className="font-semibold text-[#15803D] tabular-nums">
                {formatINR(loanPreview.netReceived)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#78716C]">Monthly EMI</span>
              <span className="font-semibold text-[#1C1917] tabular-nums">
                {formatINR(loanPreview.monthlyEmi)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#78716C]">Total Interest Payable</span>
              <span className="font-semibold text-[#C2410C] tabular-nums">
                {formatINR(loanPreview.totalInterest)}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#E8E3DC] pt-1.5">
              <span className="font-medium text-[#1C1917]">Total Payable</span>
              <span className="font-bold text-[#1C1917] tabular-nums">
                {formatINR(loanPreview.totalPayable)}
              </span>
            </div>
          </div>
      </FormSheet>

      {loanAccounts.length > 0 && (() => {
        const totalOwed = loanAccounts.reduce((s, l) => s.plus(toDecimal(l.balance)), new Decimal(0));
        const totalMonthlyEmi = loanAccounts.reduce(
          (s, l) => s.plus(toDecimal(l.monthlyEmi ?? '0')),
          new Decimal(0)
        );
        return (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 grid grid-cols-2 gap-3 tabular-nums">
            <div>
              <p className="text-[11px] font-medium text-[#78716C]">Total Still Owed</p>
              <p className="text-xl font-bold text-[#C2410C] mt-0.5">{formatINR(totalOwed)}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium text-[#78716C]">Monthly EMI</p>
              <p className="text-xl font-bold text-[#1C1917] mt-0.5">{formatINR(totalMonthlyEmi)}</p>
            </div>
          </div>
        );
      })()}

      {loanAccounts.length > 0 && (
        <p className="px-2 text-[11px] text-[#78716C]">
          Tip: Tap any loan to see its EMI schedule — even small prepayments cut total interest.
        </p>
      )}

      {loanAccounts.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center text-xs text-[#78716C]">
          No loans added yet. Tap Add Loan to track principal, EMI, and repayments.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
          {loanAccounts.map((loan) => {
            const stats = getLoanStats(loan);
            return (
              <div
                key={loan.id}
                onClick={() => loan.id && setSelectedLoanId(loan.id)}
                className="p-4 space-y-2.5 cursor-pointer hover:bg-[#FAF8F5] transition first:rounded-t-2xl last:rounded-b-2xl"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332] shrink-0 overflow-hidden">
                      {loan.iconUrl ? (
                        <img src={loan.iconUrl} alt={loan.name} className="w-full h-full object-cover" />
                      ) : (
                        <Percent size={17} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1C1917] truncate">{loan.name}</p>
                      <p className="text-xs text-[#78716C] tabular-nums">
                        {loan.interestRate ? `${loan.interestRate}% p.a.` : '0% p.a.'} •{' '}
                        {stats.paidEmis}/{stats.totalEmis} EMIs paid
                      </p>
                      {stats.nextEmiDate === 'Paid off' ? (
                        <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-[#ECFDF5] border border-[#15803D]/20 text-[10px] font-semibold text-[#15803D]">
                          Paid off
                        </span>
                      ) : stats.nextEmiDate !== '—' ? (() => {
                        const due = getIsoDateInfo(stats.nextEmiDate);
                        const urgent = due.daysLeft <= 5;
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] tabular-nums ${
                                urgent
                                  ? 'bg-[#C2410C] border-[#C2410C] text-[#FAF8F5] font-bold'
                                  : 'bg-[#FFF7ED] border-[#C2410C]/25 text-[#C2410C] font-semibold'
                              }`}
                            >
                              EMI: {due.label} • {due.countdown}
                            </span>
                            {stats.endDate !== '—' && (
                              <span className="px-2 py-0.5 rounded-md bg-[#F4F0EA] border border-[#E8E3DC] text-[10px] font-medium text-[#78716C] tabular-nums">
                                Ends: {getIsoDateInfo(stats.endDate).label}
                              </span>
                            )}
                          </div>
                        );
                      })() : null}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-[#C2410C] tabular-nums">
                      {formatINR(loan.balance)}
                    </p>
                    <p className="text-[10px] text-[#78716C]">Still owed</p>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      stats.progressPct >= 100 ? 'bg-[#15803D]' : 'bg-[#1B4332]'
                    }`}
                    style={{ width: `${stats.progressPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {payEmiModal}

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteLoan)}
        title="Delete Loan?"
        message={`Are you sure you want to delete "${confirmDeleteLoan?.name ?? ''}"?`}
        onConfirm={async () => {
          if (confirmDeleteLoan?.id) {
            await deleteAccountAtomic(confirmDeleteLoan.id);
          }
          setConfirmDeleteLoan(null);
        }}
        onCancel={() => setConfirmDeleteLoan(null)}
      />
    </div>
  );
}
