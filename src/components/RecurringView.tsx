import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CalendarClock, Edit2, Plus, Trash2 } from 'lucide-react';
import {
  db,
  type Account,
  type Category,
  type RecurringFrequency,
  type RecurringRecord,
  type TransactionType,
} from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { getIsoDateInfo } from '../utils/cardDates';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import { AmountInput } from './AmountInput';
import { showUndoToast } from './UndoToast';

interface RecurringViewProps {
  accounts: Account[];
  categories: Category[];
  onBack: () => void;
}

const FREQUENCIES: RecurringFrequency[] = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Yearly'];

export function RecurringView({ accounts, categories, onBack }: RecurringViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [editingItem, setEditingItem] = useState<RecurringRecord | null>(null);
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
  const [showNote, setShowNote] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<RecurringRecord | null>(null);

  const items = useLiveQuery(() => db.recurring.toArray(), [], []);
  const filteredCategories = categories.filter((c) => c.type === type);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  const resetForm = () => {
    setEditingItem(null);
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
    setShowNote(false);
    setShowForm(false);
  };

  const startEdit = (item: RecurringRecord) => {
    setEditingItem(item);
    setType(item.type);
    setName(item.name);
    setAmount(item.amount);
    setCategoryId(item.categoryId);
    setAccountId(item.accountId);
    setToAccountId(item.toAccountId ?? accounts.find((a) => a.id !== item.accountId)?.id ?? 0);
    setFrequency(item.frequency);
    setNextDate(item.nextDate);
    setAutoExecute(item.autoExecute);
    setNote(item.note ?? '');
    setShowNote(Boolean(item.note));
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !isValidPositiveAmount(amount) || !accountId) return;
    if (type === 'Transfer' && (!toAccountId || toAccountId === accountId)) return;

    const payload = {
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
    };

    if (editingItem?.id) {
      await db.recurring.update(editingItem.id, payload);
    } else {
      await db.recurring.add({ ...payload, createdAt: Date.now() });
    }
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
                    {item.frequency} • {accountMap.get(item.accountId)?.name ?? 'Account'}
                  </p>
                  {(() => {
                    const due = getIsoDateInfo(item.nextDate);
                    const urgent = due.daysLeft <= 5;
                    return (
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-md border text-[10px] tabular-nums ${
                          urgent
                            ? 'bg-[#C2410C] border-[#C2410C] text-[#FAF8F5] font-bold'
                            : 'bg-[#FFF7ED] border-[#C2410C]/25 text-[#C2410C] font-semibold'
                        }`}
                      >
                        Due: {due.label} • {due.countdown}
                      </span>
                    );
                  })()}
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
                  onClick={() => startEdit(item)}
                  className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                  aria-label="Edit recurring"
                >
                  <Edit2 size={15} />
                </button>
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

      <FormSheet
        isOpen={showForm}
        title={editingItem ? 'Edit Recurring Payment' : 'New Recurring Payment'}
        submitLabel={editingItem ? 'Update Recurring' : 'Save Recurring'}
        onClose={resetForm}
        onSubmit={handleSave}
      >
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

        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Name</label>
          <input
            type="text"
            placeholder="e.g., Netflix, Rent, SIP"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Amount (₹)</label>
          <AmountInput
            value={amount}
            onChange={setAmount}
            placeholder="0.00"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        {type !== 'Transfer' ? (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">Category</label>
              <select
                value={categoryId ?? ''}
                onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : undefined)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value="">Uncategorized</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">Account</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                required
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>Select account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                From Account
              </label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(Number(e.target.value))}
                required
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>From account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                To Account
              </label>
              <select
                value={toAccountId}
                onChange={(e) => setToAccountId(Number(e.target.value))}
                required
                className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
              >
                <option value={0}>To account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">Repeats</label>
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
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
              className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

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

        {!showNote ? (
          <button
            type="button"
            onClick={() => setShowNote(true)}
            className="text-xs font-medium text-[#1B4332] hover:opacity-80"
          >
            + Add optional note
          </button>
        ) : (
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">Note</label>
            <input
              type="text"
              placeholder="Optional note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        )}
      </FormSheet>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Recurring?"
        message={`Are you sure you want to delete "${confirmDelete?.name ?? ''}"?`}
        onConfirm={async () => {
          if (confirmDelete?.id) {
            const { id, ...restoreData } = confirmDelete;
            await db.recurring.delete(id);
            showUndoToast(`Deleted "${confirmDelete.name}"`, () =>
              db.recurring.add(restoreData).then(() => undefined)
            );
          }
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
