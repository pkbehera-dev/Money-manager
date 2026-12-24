import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Decimal from 'decimal.js';
import { ArrowLeft, CheckCircle2, Edit2, Plus, Trash2 } from 'lucide-react';
import { db, type LentBorrowedRecord } from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import { AmountInput } from './AmountInput';
import { showUndoToast } from './UndoToast';

interface LentBorrowedViewProps {
  onBack: () => void;
}

export function LentBorrowedView({ onBack }: LentBorrowedViewProps) {
  const [tab, setTab] = useState<'Lent' | 'Borrowed'>('Lent');
  const [showForm, setShowForm] = useState(false);
  const [editingRec, setEditingRec] = useState<LentBorrowedRecord | null>(null);
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<LentBorrowedRecord | null>(null);

  const records = useLiveQuery(() => db.lentBorrowed.toArray(), [], []);
  const filtered = records
    .filter((r) => r.type === tab)
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalLentPending = records
    .filter((r) => r.type === 'Lent' && !r.settled)
    .reduce((s, r) => s.plus(toDecimal(r.amount)), new Decimal(0));
  const totalBorrowedPending = records
    .filter((r) => r.type === 'Borrowed' && !r.settled)
    .reduce((s, r) => s.plus(toDecimal(r.amount)), new Decimal(0));

  const resetForm = () => {
    setEditingRec(null);
    setPerson('');
    setAmount('');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setShowNote(false);
    setShowForm(false);
  };

  const startEdit = (rec: LentBorrowedRecord) => {
    setEditingRec(rec);
    setTab(rec.type);
    setPerson(rec.person);
    setAmount(rec.amount);
    setDate(rec.date);
    setNote(rec.note ?? '');
    setShowNote(Boolean(rec.note));
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!person.trim() || !isValidPositiveAmount(amount)) return;
    const payload = {
      type: tab,
      person: person.trim(),
      amount: toDecimal(amount).toFixed(2),
      date,
      note: note.trim() || undefined,
    };
    if (editingRec?.id) {
      await db.lentBorrowed.update(editingRec.id, payload);
    } else {
      await db.lentBorrowed.add({
        ...payload,
        settled: false,
        createdAt: Date.now(),
      });
    }
    resetForm();
  };

  const toggleSettled = async (rec: LentBorrowedRecord) => {
    if (!rec.id) return;
    await db.lentBorrowed.update(rec.id, { settled: !rec.settled });
  };

  const deleteRecord = async (rec?: LentBorrowedRecord | null) => {
    if (!rec?.id) return;
    const { id, ...restoreData } = rec;
    await db.lentBorrowed.delete(id);
    showUndoToast(`Deleted "${rec.person}"`, () => db.lentBorrowed.add(restoreData).then(() => undefined));
  };

  return (
    <div className="space-y-4 pb-28">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-[#1C1917]">Lent & Borrowed</h1>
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
          Add
        </button>
      </div>

      {/* Summary Card */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 grid grid-cols-2 gap-3 tabular-nums">
        <div>
          <p className="text-[11px] font-medium text-[#78716C]">To Receive (Lent)</p>
          <p className="text-xl font-bold text-[#15803D] mt-0.5">{formatINR(totalLentPending)}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-medium text-[#78716C]">To Pay (Borrowed)</p>
          <p className="text-xl font-bold text-[#C2410C] mt-0.5">{formatINR(totalBorrowedPending)}</p>
        </div>
      </div>

      {/* 2 Tabs: I Lent / I Borrowed */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
        {(
          [
            { id: 'Lent', label: 'I Lent' },
            { id: 'Borrowed', label: 'I Borrowed' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[38px] py-1.5 rounded-full text-xs font-semibold transition active:scale-[0.98] ${
              tab === t.id
                ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center text-xs text-[#78716C]">
          No {tab === 'Lent' ? 'lent' : 'borrowed'} records yet. Tap Add to record one.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
          {filtered.map((rec) => (
            <div key={rec.id} className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p
                    className={`text-sm font-semibold truncate ${
                      rec.settled ? 'line-through text-[#78716C]' : 'text-[#1C1917]'
                    }`}
                  >
                    {rec.person}
                  </p>
                  {rec.settled && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] text-[10px] font-semibold shrink-0">
                      Settled
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#78716C] truncate mt-0.5">
                  {rec.date}
                  {rec.note ? ` • ${rec.note}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`text-sm font-bold tabular-nums mr-1 ${
                    rec.settled
                      ? 'text-[#78716C]'
                      : tab === 'Lent'
                        ? 'text-[#15803D]'
                        : 'text-[#C2410C]'
                  }`}
                >
                  {formatINR(rec.amount)}
                </span>
                <button
                  type="button"
                  onClick={() => toggleSettled(rec)}
                  className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg active:scale-[0.98] ${
                    rec.settled
                      ? 'text-[#15803D] bg-[#ECFDF5]'
                      : 'text-[#78716C] hover:text-[#1B4332] hover:bg-[#F4F0EA]'
                  }`}
                  aria-label="Toggle settled"
                >
                  <CheckCircle2 size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(rec)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA] active:scale-[0.98]"
                  aria-label="Edit record"
                >
                  <Edit2 size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(rec)}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED] active:scale-[0.98]"
                  aria-label="Delete record"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Floating + Add button */}
      <button
        type="button"
        onClick={() => {
          resetForm();
          setShowForm(true);
        }}
        aria-label="Add lent or borrowed record"
        className="fixed bottom-20 right-5 z-30 w-14 h-14 rounded-full bg-[#1B4332] hover:bg-[#1B4332]/90 active:scale-95 text-[#FAF8F5] flex items-center justify-center transition"
      >
        <Plus size={26} strokeWidth={2.5} />
      </button>

      <FormSheet
        isOpen={showForm}
        title={
          editingRec
            ? `Edit ${tab === 'Lent' ? 'Lent' : 'Borrowed'}`
            : tab === 'Lent'
              ? 'Add Money Lent'
              : 'Add Money Borrowed'
        }
        submitLabel={editingRec ? 'Update' : 'Save'}
        onClose={resetForm}
        onSubmit={handleSave}
      >
        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
          {(
            [
              { id: 'Lent', label: 'I Lent' },
              { id: 'Borrowed', label: 'I Borrowed' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[36px] py-1.5 rounded-full text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                  : 'text-[#78716C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Person</label>
          <input
            type="text"
            placeholder="e.g., Rahul Sharma"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            required
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">Amount (₹)</label>
            <AmountInput
              value={amount}
              onChange={setAmount}
              placeholder="0.00"
              required
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">On Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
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
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        )}
      </FormSheet>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Record?"
        message={`Are you sure you want to delete this record for "${confirmDelete?.person ?? ''}"?`}
        onConfirm={async () => {
          await deleteRecord(confirmDelete);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
