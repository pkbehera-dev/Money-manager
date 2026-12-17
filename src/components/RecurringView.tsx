import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarClock, Plus, Trash2 } from 'lucide-react';
import {
  db,
  type Account,
  type Category,
  type RecurringFrequency,
  type RecurringRecord,
  type TransactionType,
} from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { ConfirmDialog } from './ConfirmDialog';

interface RecurringViewProps {
  accounts: Account[];
  categories: Category[];
  onBack: () => void;
}

const FREQUENCIES: RecurringFrequency[] = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'];

export function RecurringView({ accounts, categories, onBack }: RecurringViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [type, setType] = useState<TransactionType>('Expense');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<number | undefined>(undefined);
  const [accountId, setAccountId] = useState<number>(accounts[0]?.id ?? 0);
  const [toAccountId, setToAccountId] = useState<number>(accounts[1]?.id ?? 0);
  const [frequency, setFrequency] = useState<RecurringFrequency>('Monthly');
  const [nextDate, setNextDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [autoExecute, setAutoExecute] = useState(true);
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<RecurringRecord | null>(null);

  const items = useLiveQuery(() => db.recurring.toArray(), [], []);
  const filteredCategories = categories.filter((c) => c.type === type);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  const resetForm = () => {
    setType('Expense');
    setName('');
    setAmount('');
    setCategoryId(undefined);
    setAccountId(accounts[0]?.id ?? 0);
    setToAccountId(accounts[1]?.id ?? 0);
    setFrequency('Monthly');
    setNextDate(new Date().toISOString().slice(0, 10));
    setAutoExecute(true);
    setNote('');
    setShowForm(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !isValidPositiveAmount(amount) || !accountId) return;
    if (type === 'Transfer' && (!toAccountId || toAccountId === accountId)) return;

    await db.recurring.add({
      type,
      name: name.trim(),
      amount: toDecimal(amount).toFixed(2),
      categoryId: type === 'Transfer' ? undefined : categoryId,
      accountId,
      toAccountId: type === 'Transfer' ? toAccountId : undefined,
      frequency,
      nextDate,
      autoExecute,
      note: note.trim() || undefined,
      createdAt: Date.now(),
    });
    resetForm();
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
          <h1 className="text-lg font-bold text-[#1C1917]">Recurring & Subscriptions</h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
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
          {/* 3 Tabs: Expenses, Income, Transfer */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
            {(
              [
                { id: 'Expense', label: 'Expenses' },
                { id: 'Income', label: 'Income' },
                { id: 'Transfer', label: 'Transfer' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setType(t.id);
                  setCategoryId(undefined);
                }}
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
            placeholder="Name (e.g., Netflix, Rent, SIP)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />

          <input
            type="number"
            step="0.01"
            min="0.01"
            inputMode="decimal"
            placeholder="Amount (₹)"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
          />

          {type !== 'Transfer' ? (
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={categoryId ?? ''}
                onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : undefined)}
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value="">Category</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>Select account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>From account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <select
                value={toAccountId}
                onChange={(e) => setToAccountId(Number(e.target.value))}
                required
                className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>To account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">Repeats</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                First Payment
              </label>
              <input
                type="date"
                value={nextDate}
                onChange={(e) => setNextDate(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              />
            </div>
          </div>

          {/* Auto-execute Toggle */}
          <div className="flex items-center justify-between rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-[#1C1917]">Auto-record on due date</p>
              <p className="text-[11px] text-[#78716C]">
                {autoExecute ? 'Automatically adds transaction' : 'Notifies 7, 3, 1 days before'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAutoExecute((v) => !v)}
              className={`w-11 h-6 rounded-full transition p-0.5 ${
                autoExecute ? 'bg-[#1B4332]' : 'bg-[#E8E3DC]'
              }`}
              aria-label="Toggle auto-record"
            >
              <div
                className={`w-5 h-5 rounded-full bg-[#FFFFFF] transition-transform ${
                  autoExecute ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <input
            type="text"
            placeholder="Optional note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold"
            >
              Save Recurring
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2.5 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center text-xs text-[#78716C]">
          No recurring payments or subscriptions yet.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
          {items.map((item) => (
            <div key={item.id} className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332] shrink-0">
                  <CalendarClock size={17} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1C1917] truncate">{item.name}</p>
                  <p className="text-xs text-[#78716C] truncate">
                    {item.frequency} • Next: {item.nextDate} •{' '}
                    {accountMap.get(item.accountId)?.name ?? 'Account'}
                    {item.autoExecute ? ' • Auto' : ' • Remind'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-sm font-semibold tabular-nums ${
                    item.type === 'Income'
                      ? 'text-[#15803D]'
                      : item.type === 'Expense'
                        ? 'text-[#C2410C]'
                        : 'text-[#1C1917]'
                  }`}
                >
                  {formatINR(item.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(item)}
                  className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
                  aria-label="Delete recurring"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Recurring?"
        message={`Are you sure you want to delete "${confirmDelete?.name ?? ''}"?`}
        onConfirm={async () => {
          if (confirmDelete?.id) {
            await db.recurring.delete(confirmDelete.id);
          }
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
