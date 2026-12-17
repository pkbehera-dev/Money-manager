import { useState } from 'react';
import { ArchiveRestore, ArrowLeft, CreditCard, Landmark, Plus, Trash2, Wallet } from 'lucide-react';
import {
  createLoanAccountAtomic,
  db,
  deleteAccountAtomic,
  payLoanEmiAtomic,
  type Account,
  type AccountType,
} from '../db/schema';
import { formatINR, toDecimal } from '../utils/currency';
import { compressIconFromUrl } from '../utils/iconCompress';
import { calculateLoanSummary } from '../utils/loan';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';

interface AccountsCardsViewProps {
  accounts: Account[];
  onBack: () => void;
  onSelectAccount?: (accountId: number) => void;
}

function formatOrdinalDay(day: number): string {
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

export function AccountsCardsView({ accounts, onBack, onSelectAccount }: AccountsCardsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('Bank');
  const [last4, setLast4] = useState('');
  const [iconUrl, setIconUrl] = useState('');
  const [iconInput, setIconInput] = useState('');
  const [compressingIcon, setCompressingIcon] = useState(false);
  const [showIconInput, setShowIconInput] = useState(false);
  const [balance, setBalance] = useState('');
  const [confirmDeleteAcc, setConfirmDeleteAcc] = useState<Account | null>(null);
  const [cardLimit, setCardLimit] = useState('');
  const [statementDay, setStatementDay] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [principal, setPrincipal] = useState('');
  const [processingFee, setProcessingFee] = useState('');
  const [feeMode, setFeeMode] = useState<'deducted' | 'separate'>('deducted');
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

  const resetForm = () => {
    setEditingAcc(null);
    setName('');
    setType('Bank');
    setLast4('');
    setIconUrl('');
    setIconInput('');
    setCompressingIcon(false);
    setShowIconInput(false);
    setBalance('');
    setCardLimit('');
    setStatementDay('');
    setDueDate('');
    setPrincipal('');
    setProcessingFee('');
    setFeeMode('deducted');
    setDisbursementAccountId(0);
    setInterestRate('');
    setTenureValue('');
    setTenureUnit('months');
    setFirstEmiDate(new Date().toISOString().slice(0, 10));
    setShowForm(false);
  };

  const tenureMonths =
    tenureUnit === 'years'
      ? Math.max(1, Math.round(Number(tenureValue || 0) * 12))
      : Math.max(1, Math.round(Number(tenureValue || 0)));

  const loanPreview = calculateLoanSummary({
    principal,
    fee: processingFee,
    feeMode,
    annualRate: interestRate,
    tenureMonths,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (type === 'Loan') {
      const loanPayload: Omit<Account, 'id' | 'createdAt'> = {
        name: name.trim(),
        type: 'Loan',
        iconUrl: iconUrl || undefined,
        balance: editingAcc ? toDecimal(balance || principal || '0').toFixed(2) : toDecimal(principal || '0').toFixed(2),
        principal: toDecimal(principal || '0').toFixed(2),
        processingFee: processingFee ? toDecimal(processingFee).toFixed(2) : undefined,
        feeMode,
        disbursementAccountId: disbursementAccountId || undefined,
        interestRate: interestRate ? toDecimal(interestRate).toFixed(2) : '0.00',
        tenureMonths,
        firstEmiDate,
        monthlyEmi: loanPreview.monthlyEmi.toFixed(2),
      };

      if (editingAcc?.id) {
        await db.accounts.update(editingAcc.id, loanPayload);
      } else {
        await createLoanAccountAtomic(loanPayload, loanPreview.netReceived.toFixed(2));
      }
      resetForm();
      return;
    }

    const payload: Omit<Account, 'id' | 'createdAt'> = {
      name: name.trim(),
      type,
      last4: type === 'Bank' || type === 'Credit Card' ? last4.trim().slice(0, 4) || undefined : undefined,
      iconUrl: iconUrl || undefined,
      balance: toDecimal(balance || '0').toFixed(2),
      cardLimit: type === 'Credit Card' && cardLimit ? toDecimal(cardLimit).toFixed(2) : undefined,
      statementDay: type === 'Credit Card' && statementDay ? Number(statementDay) : undefined,
      dueDate: type === 'Credit Card' && dueDate ? Number(dueDate) : undefined,
    };

    if (editingAcc?.id) {
      await db.accounts.update(editingAcc.id, payload);
    } else {
      await db.accounts.add({ ...payload, createdAt: Date.now() });
    }
    resetForm();
  };

  const _startEdit = (acc: Account) => { void _startEdit;
    setEditingAcc(acc);
    setName(acc.name);
    setType(acc.type);
    setLast4(acc.last4 ?? '');
    setIconUrl(acc.iconUrl ?? '');
    setIconInput(acc.iconUrl?.startsWith('data:') ? '(Saved compressed icon)' : acc.iconUrl ?? '');
    setBalance(acc.balance);
    setCardLimit(acc.cardLimit ?? '');
    setStatementDay(acc.statementDay ? String(acc.statementDay) : '');
    setDueDate(acc.dueDate ? String(acc.dueDate) : '');
    setPrincipal(acc.principal ?? acc.balance);
    setProcessingFee(acc.processingFee ?? '');
    setFeeMode(acc.feeMode ?? 'deducted');
    setDisbursementAccountId(acc.disbursementAccountId ?? 0);
    setInterestRate(acc.interestRate ?? '');
    setTenureValue(acc.tenureMonths ? String(acc.tenureMonths) : '');
    setTenureUnit('months');
    setFirstEmiDate(acc.firstEmiDate ?? new Date().toISOString().slice(0, 10));
    setShowForm(true);
  };

  const handleIconLinkChange = async (val: string) => {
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
  };

  const activeAccounts = accounts.filter((a) => !a.archived);
  const archivedAccounts = accounts.filter((a) => Boolean(a.archived));
  const bankAccounts = activeAccounts.filter((a) => a.type === 'Bank');
  const otherAccounts = activeAccounts.filter((a) => a.type === 'Others' || a.type === 'Cash');
  const cardAccounts = activeAccounts.filter((a) => a.type === 'Credit Card');

  const renderAccountRow = (acc: Account) => {
    const hasLimit =
      acc.type === 'Credit Card' &&
      acc.cardLimit &&
      toDecimal(acc.cardLimit).greaterThan(0);
    const usedPct = hasLimit
      ? toDecimal(acc.balance)
          .div(toDecimal(acc.cardLimit!))
          .times(100)
          .toDecimalPlaces(1)
          .toNumber()
      : 0;
    const barWidth = Math.min(100, Math.max(0, usedPct));

    return (
      <div
        key={acc.id}
        onClick={() => acc.id && onSelectAccount && onSelectAccount(acc.id)}
        className={`p-3.5 space-y-2.5 ${onSelectAccount ? 'cursor-pointer hover:bg-[#FAF8F5] transition' : ''}`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332] shrink-0 overflow-hidden">
              {acc.iconUrl ? (
                <img
                  src={acc.iconUrl}
                  alt={acc.name}
                  className="w-full h-full object-cover"
                />
              ) : acc.type === 'Credit Card' ? (
                <CreditCard size={18} />
              ) : acc.type === 'Bank' ? (
                <Landmark size={18} />
              ) : (
                <Wallet size={18} />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#1C1917] break-words">
                {acc.name} {acc.last4 ? `••${acc.last4}` : ''}
              </p>
              {acc.type === 'Credit Card' ? (
                <div className="space-y-1 mt-0.5">
                  <p className="text-[11px] text-[#78716C] tabular-nums">
                    Limit: {acc.cardLimit ? formatINR(acc.cardLimit) : '—'}
                  </p>
                  {(acc.statementDay || acc.dueDate) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {acc.statementDay && (
                        <span className="px-2 py-0.5 rounded-md bg-[#F4F0EA] border border-[#E8E3DC] text-[10px] font-medium text-[#1C1917] tabular-nums">
                          Statement: {formatOrdinalDay(acc.statementDay)}
                        </span>
                      )}
                      {acc.dueDate && (
                        <span className="px-2 py-0.5 rounded-md bg-[#FFF7ED] border border-[#C2410C]/20 text-[10px] font-medium text-[#C2410C] tabular-nums">
                          Due: {formatOrdinalDay(acc.dueDate)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#78716C]">{acc.type}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <p className="text-sm font-semibold text-[#1C1917] tabular-nums">
                {formatINR(acc.balance)}
              </p>
              {acc.type === 'Credit Card' && (
                <p className="text-[10px] text-[#C2410C]">Owed now</p>
              )}
              {acc.type === 'Loan' && (
                <p className="text-[10px] text-[#C2410C]">Remaining</p>
              )}
            </div>
            {acc.type === 'Loan' && (
              <button
                type="button"
                onClick={() => {
                  setPayEmiLoan(acc);
                  setEmiFromAccountId(bankAccounts[0]?.id ?? otherAccounts[0]?.id ?? 0);
                  setEmiAmount(acc.monthlyEmi ?? '');
                  setEmiDate(new Date().toISOString().slice(0, 10));
                  setEmiNote('');
                }}
                className="px-2.5 py-1 rounded-lg bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-[11px] font-semibold transition"
              >
                Pay EMI
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDeleteAcc(acc);
              }}
              className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
              aria-label="Delete account"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {hasLimit && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  usedPct >= 80 ? 'bg-[#C2410C]' : usedPct >= 50 ? 'bg-amber-600' : 'bg-[#1B4332]'
                }`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#78716C] tabular-nums">
              <span>Credit utilization</span>
              <span className={`font-semibold ${usedPct >= 80 ? 'text-[#C2410C]' : 'text-[#1C1917]'}`}>
                {usedPct}% used
              </span>
            </div>
          </div>
        )}
      </div>
    );
  };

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
          <h1 className="text-lg font-bold text-[#1C1917]">Accounts & Cards</h1>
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

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3"
        >
          <p className="text-sm font-semibold text-[#1C1917]">
            {editingAcc ? 'Edit Account' : 'New Account'}
          </p>

          {/* 4 Tabs: Bank, Others, Cards, Loan */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
            {(
              [
                { id: 'Bank', label: 'Bank' },
                { id: 'Others', label: 'Others' },
                { id: 'Credit Card', label: 'Cards' },
                { id: 'Loan', label: 'Loan' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setType(t.id)}
                className={`py-2 rounded-lg text-xs font-semibold transition ${
                  type === t.id
                    ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                    : 'text-[#78716C] hover:text-[#1C1917]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <input
            type="text"
            placeholder="Name (e.g., HDFC Savings, Axis Ace)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />

          {(type === 'Bank' || type === 'Credit Card') && (
            <input
              type="text"
              maxLength={4}
              inputMode="numeric"
              placeholder="Last 4 digits"
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          )}

          {/* Icon Link (All Accounts) */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0 overflow-hidden">
              {iconUrl ? (
                <img src={iconUrl} alt="Icon preview" className="w-full h-full object-cover" />
              ) : (
                <Landmark size={16} className="text-[#78716C]" />
              )}
            </div>
            <input
              type="url"
              placeholder={compressingIcon ? 'Compressing icon...' : 'Paste icon link (optional)'}
              value={iconInput}
              onChange={(e) => void handleIconLinkChange(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text');
                if (pasted) {
                  e.preventDefault();
                  void handleIconLinkChange(pasted);
                }
              }}
              className="flex-1 px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
          {type !== 'Loan' ? (
            <input
              type="number"
              step="0.01"
              inputMode="decimal"
              placeholder={type === 'Credit Card' ? 'Amount you owe now (₹)' : 'Current Balance (₹)'}
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              required
              className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
            />
          ) : (
            <div className="space-y-3 pt-1">
              {/* 1. Sanctioned Principal */}
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  Sanctioned Principal Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  inputMode="decimal"
                  placeholder="e.g., 500000"
                  value={principal}
                  onChange={(e) => setPrincipal(e.target.value)}
                  required
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>

              {/* 2. Processing Fee + Mode Toggle */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-[#78716C]">
                  Processing Fee Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={processingFee}
                  onChange={(e) => setProcessingFee(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFeeMode('deducted')}
                    className={`px-3 py-2 rounded-xl text-left text-[11px] font-medium border transition ${
                      feeMode === 'deducted'
                        ? 'bg-[#ECFDF5] text-[#15803D] border-[#15803D]/30'
                        : 'bg-[#FAF8F5] text-[#78716C] border-[#E8E3DC]'
                    }`}
                  >
                    Deducted from Disbursed Amount (Net = Principal - Fee)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeeMode('separate')}
                    className={`px-3 py-2 rounded-xl text-left text-[11px] font-medium border transition ${
                      feeMode === 'separate'
                        ? 'bg-[#ECFDF5] text-[#15803D] border-[#15803D]/30'
                        : 'bg-[#FAF8F5] text-[#78716C] border-[#E8E3DC]'
                    }`}
                  >
                    Paid Separately from Bank
                  </button>
                </div>
              </div>

              {/* 3. Destination Bank Account */}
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

              {/* 4. Annual Interest Rate & 5. Tenure */}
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
                  <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                    Tenure
                  </label>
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

              {/* 6. First EMI Date */}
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
            </div>
          )}

          {type === 'Credit Card' && (
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                placeholder="Card Limit (₹)"
                value={cardLimit}
                onChange={(e) => setCardLimit(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
              <input
                type="number"
                min="1"
                max="31"
                placeholder="Stmt Day"
                value={statementDay}
                onChange={(e) => setStatementDay(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              />
              <input
                type="number"
                min="1"
                max="31"
                placeholder="Due Day"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold"
            >
              {editingAcc ? 'Update' : 'Create'}
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {[
          { title: 'Bank Accounts', list: bankAccounts },
          { title: 'Others', list: otherAccounts },
          { title: 'Cards', list: cardAccounts },
        ].map((group) =>
          group.list.length > 0 ? (
            <div key={group.title} className="space-y-1.5">
              <p className="text-xs font-semibold text-[#78716C] px-1">{group.title}</p>
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
                {group.list.map(renderAccountRow)}
              </div>
            </div>
          ) : null
        )}
        {activeAccounts.length === 0 && (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-6 text-center text-xs text-[#78716C]">
            No active accounts.
          </div>
        )}

        {archivedAccounts.length > 0 && (
          <div className="pt-2 space-y-2">
            <button
              type="button"
              onClick={() => setShowArchived((s) => !s)}
              className="text-xs font-semibold text-[#1B4332] hover:opacity-80 px-1"
            >
              {showArchived
                ? `Hide Archived (${archivedAccounts.length})`
                : `Show Archived (${archivedAccounts.length})`}
            </button>

            {showArchived && (
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
                {archivedAccounts.map((acc) => (
                  <div key={acc.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#78716C] break-words">
                        {acc.name} {acc.last4 ? `••${acc.last4}` : ''}
                      </p>
                      <p className="text-xs text-[#78716C] tabular-nums">
                        {acc.type} • {formatINR(acc.balance)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => acc.id && db.accounts.update(acc.id, { archived: false })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-xs font-semibold text-[#1B4332] hover:bg-[#E8E3DC]/60 shrink-0"
                    >
                      <ArchiveRestore size={14} />
                      Unarchive
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <FormSheet
        isOpen={showForm}
        title={editingAcc ? 'Edit Account' : 'New Account'}
        submitLabel={editingAcc ? 'Update' : 'Create'}
        onClose={resetForm}
        onSubmit={handleSave}
      >
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
          {(
            [
              { id: 'Bank', label: 'Bank' },
              { id: 'Others', label: 'Others' },
              { id: 'Credit Card', label: 'Cards' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setType(t.id)}
              className={`py-2 rounded-lg text-xs font-semibold transition ${
                type === t.id
                  ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                  : 'text-[#78716C] hover:text-[#1C1917]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Account Name</label>
          <input
            type="text"
            placeholder="e.g., HDFC Savings, Axis Ace"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        {(type === 'Bank' || type === 'Credit Card') && (
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Last 4 Digits (Optional)
            </label>
            <input
              type="text"
              maxLength={4}
              inputMode="numeric"
              placeholder="e.g., 4821"
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            {type === 'Credit Card' ? 'Amount You Owe Now (₹)' : 'Current Balance (₹)'}
          </label>
          <input
            type="number"
            step="0.01"
            inputMode="decimal"
            placeholder="0.00"
            value={balance}
            onChange={(e) => setBalance(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        {type === 'Credit Card' && (
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">Limit (₹)</label>
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                placeholder="100000"
                value={cardLimit}
                onChange={(e) => setCardLimit(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">Stmt Day</label>
              <input
                type="number"
                min="1"
                max="31"
                placeholder="15"
                value={statementDay}
                onChange={(e) => setStatementDay(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">Due Day</label>
              <input
                type="number"
                min="1"
                max="31"
                placeholder="5"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>
        )}

        {!showIconInput && !iconUrl ? (
          <button
            type="button"
            onClick={() => setShowIconInput(true)}
            className="text-xs font-medium text-[#1B4332] hover:opacity-80"
          >
            + Add optional icon link
          </button>
        ) : (
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Icon Link (Optional)
            </label>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0 overflow-hidden">
                {iconUrl ? (
                  <img src={iconUrl} alt="Icon preview" className="w-full h-full object-cover" />
                ) : (
                  <Landmark size={16} className="text-[#78716C]" />
                )}
              </div>
              <input
                type="url"
                placeholder={compressingIcon ? 'Compressing icon...' : 'Paste icon link'}
                value={iconInput}
                onChange={(e) => void handleIconLinkChange(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (pasted) {
                    e.preventDefault();
                    void handleIconLinkChange(pasted);
                  }
                }}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>
        )}
      </FormSheet>

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteAcc)}
        title="Delete Account?"
        message={`Are you sure you want to delete "${confirmDeleteAcc?.name ?? ''}"? All transactions linked to this account will also be removed.`}
        onConfirm={async () => {
          if (confirmDeleteAcc?.id) {
            await deleteAccountAtomic(confirmDeleteAcc.id);
          }
          setConfirmDeleteAcc(null);
        }}
        onCancel={() => setConfirmDeleteAcc(null)}
      />

      {/* Pay EMI Modal */}
      {payEmiLoan && (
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
              setPayEmiLoan(null);
            }}
            className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-[#1C1917]">
              Pay EMI — {payEmiLoan.name}
            </h3>
            <div>
              <label className="block text-xs font-medium text-[#78716C] mb-1">
                Pay From Account
              </label>
              <select
                value={emiFromAccountId}
                onChange={(e) => setEmiFromAccountId(Number(e.target.value))}
                required
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>Select account</option>
                {[...bankAccounts, ...otherAccounts].map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({formatINR(acc.balance)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#78716C] mb-1">
                  EMI Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  inputMode="decimal"
                  value={emiAmount}
                  onChange={(e) => setEmiAmount(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#78716C] mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={emiDate}
                  onChange={(e) => setEmiDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                />
              </div>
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
                Confirm Pay EMI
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
      )}
    </div>
  );
}
