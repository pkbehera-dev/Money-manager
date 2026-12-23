import { useEffect, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import {
  addTransactionAtomic,
  applyAccountDelta,
  isLiabilityAccount,
  updateTransactionAtomic,
  type Account,
  type Category,
  type TransactionRecord,
  type TransactionType,
} from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { AmountInput } from './AmountInput';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  accounts: Account[];
  categories: Category[];
  editingTx?: TransactionRecord | null;
  onGoToAccounts?: () => void;
}

export function TransactionModal({
  isOpen,
  onClose,
  accounts,
  categories,
  editingTx,
  onGoToAccounts,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>('Expense');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('');
  const [accountId, setAccountId] = useState<number>(0);
  const [toAccountId, setToAccountId] = useState<number>(0);
  const [categoryId, setCategoryId] = useState<number | undefined>(undefined);
  const [payee, setPayee] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingTx) {
      setType(editingTx.type);
      setAmount(editingTx.amount);
      setFee(editingTx.fee ?? '');
      setAccountId(editingTx.accountId);
      setToAccountId(editingTx.toAccountId ?? 0);
      setCategoryId(editingTx.categoryId);
      setPayee(editingTx.payee ?? '');
      setDate(editingTx.date);
      setTime(editingTx.time ?? new Date().toTimeString().slice(0, 5));
      setNote(editingTx.note ?? '');
    } else {
      setType('Expense');
      setAmount('');
      setFee('');
      setAccountId(accounts[0]?.id ?? 0);
      setToAccountId(accounts[1]?.id ?? accounts[0]?.id ?? 0);
      setCategoryId(undefined);
      setPayee('');
      setDate(new Date().toISOString().slice(0, 10));
      setTime(new Date().toTimeString().slice(0, 5));
      setNote('');
    }
  }, [isOpen, editingTx, accounts]);

  if (!isOpen) return null;

  const filteredCategories = categories.filter((c) => c.type === type);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isValidPositiveAmount(amount)) {
      setError('Please enter a valid positive amount.');
      return;
    }
    if (!accountId) {
      setError('Please select an account.');
      return;
    }
    if (type === 'Transfer') {
      if (!toAccountId) {
        setError('Please select a destination account.');
        return;
      }
      if (toAccountId === accountId) {
        setError('Source and destination accounts must be different.');
        return;
      }
      if (fee.trim() && toDecimal(fee).isNegative()) {
        setError('Fee cannot be negative.');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        type,
        amount: amount.trim(),
        fee: type === 'Transfer' && fee.trim() ? fee.trim() : undefined,
        accountId,
        toAccountId: type === 'Transfer' ? toAccountId : undefined,
        categoryId: type === 'Transfer' ? undefined : categoryId,
        payee: type !== 'Transfer' && payee.trim() ? payee.trim() : undefined,
        date,
        time: time || undefined,
        note: note.trim() || undefined,
      };

      if (editingTx?.id) {
        await updateTransactionAtomic(editingTx.id, payload);
      } else {
        await addTransactionAtomic(payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#FAF8F5] flex flex-col overflow-y-auto">
      {/* Top Bar */}
      <div className="sticky top-0 z-10 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E8E3DC] px-4 py-3.5">
        <div className="mx-auto max-w-lg flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <h2 className="text-base font-semibold text-[#1C1917]">
            {editingTx ? 'Edit Transaction' : 'New Transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 -mr-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-lg flex-1 p-4">
        {accounts.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-6 text-center space-y-4 mt-4">
            <p className="text-sm text-[#78716C]">
              You need at least one account before recording a transaction.
            </p>
            {onGoToAccounts && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToAccounts();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] font-semibold text-sm transition"
              >
                Create First Account
              </button>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* 3 Tabs: Expenses, Income, Transfer */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
              {(
                [
                  { id: 'Expense', label: 'Expenses' },
                  { id: 'Income', label: 'Income' },
                  { id: 'Transfer', label: 'Transfer' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setType(tab.id);
                    setCategoryId(undefined);
                  }}
                  className={`py-2.5 rounded-lg text-xs font-semibold transition ${
                    type === tab.id
                      ? tab.id === 'Expense'
                        ? 'bg-[#FFF7ED] text-[#C2410C] border border-[#C2410C]/30'
                        : tab.id === 'Income'
                          ? 'bg-[#ECFDF5] text-[#15803D] border border-[#15803D]/30'
                          : 'bg-[#FFFFFF] text-[#1B4332] border border-[#1B4332]/30'
                      : 'text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-4">
              {/* Amount */}
              <div>
                <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                  Amount (₹)
                </label>
                <AmountInput
                  value={amount}
                  onChange={setAmount}
                  placeholder="0.00"
                  required
                  className="w-full px-3.5 py-4 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-center text-3xl font-bold focus:outline-none"
                />
              </div>

              {type !== 'Transfer' ? (
                <>
                  {/* Category */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      Category
                    </label>
                    <select
                      value={categoryId ?? ''}
                      onChange={(e) =>
                        setCategoryId(e.target.value ? Number(e.target.value) : undefined)
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                    >
                      <option value="">Uncategorized</option>
                      {filteredCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Account */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      Account
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.type})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Paid to / Paid from (Payee/Payer) */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      {type === 'Expense' ? 'Paid to (Payee)' : 'Paid from (Payer)'}
                    </label>
                    <input
                      type="text"
                      placeholder={type === 'Expense' ? 'e.g., Swiggy, Amazon' : 'e.g., Employer, Client'}
                      value={payee}
                      onChange={(e) => setPayee(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </>
              ) : (
                <>
                  {/* From Account */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      From
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => setAccountId(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.type})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* To Account */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      To
                    </label>
                    <select
                      value={toAccountId}
                      onChange={(e) => setToAccountId(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                    >
                      <option value={0}>Select destination account</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.type})
                        </option>
                      ))}
                    </select>
                    {(() => {
                      const srcAcc = accounts.find((a) => a.id === accountId);
                      const destAcc = accounts.find((a) => a.id === toAccountId);
                      if (!srcAcc || !destAcc || srcAcc.id === destAcc.id) return null;
                      if (!isLiabilityAccount(srcAcc.type) && !isLiabilityAccount(destAcc.type)) return null;
                      const amtOk = isValidPositiveAmount(amount);
                      const amtVal = amtOk ? toDecimal(amount).toFixed(2) : '0.00';
                      const destIsLiab = isLiabilityAccount(destAcc.type);
                      const targetAcc = destIsLiab ? destAcc : srcAcc;
                      const projected = amtOk
                        ? applyAccountDelta(
                            targetAcc,
                            destIsLiab ? amtVal : toDecimal(amtVal).negated().toFixed(2)
                          )
                        : null;
                      return (
                        <p
                          className={`mt-1.5 text-[11px] font-medium px-2.5 py-1.5 rounded-lg border tabular-nums ${
                            destIsLiab
                              ? 'bg-[#ECFDF5] border-[#15803D]/20 text-[#15803D]'
                              : 'bg-[#FFF7ED] border-[#C2410C]/20 text-[#C2410C]'
                          }`}
                        >
                          {destIsLiab
                            ? `Repayment: reduces ${targetAcc.name} owed`
                            : `Transfer out: increases ${targetAcc.name} owed`}
                          {projected !== null && !editingTx
                            ? ` (${formatINR(targetAcc.balance)} → ${formatINR(projected)})`
                            : ''}
                        </p>
                      );
                    })()}
                  </div>

                  {/* Optional Fees */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      Fees (Optional, ₹)
                    </label>
                    <AmountInput
                      value={fee}
                      onChange={setFee}
                      placeholder="0.00"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none"
                    />
                  </div>
                </>
              )}

              {/* Separate Date & Time Inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                    Date
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    required
                    className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                    Time
                  </label>
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
              </div>

              {/* Optional Note */}
              <div>
                <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Add a note..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs text-[#C2410C] bg-[#FFF7ED] border border-[#C2410C]/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 disabled:opacity-50 text-[#FAF8F5] font-semibold text-sm transition"
            >
              {saving ? 'Saving...' : editingTx ? 'Update Transaction' : 'Save Transaction'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
