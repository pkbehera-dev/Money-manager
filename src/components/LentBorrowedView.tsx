import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { db, type LentBorrowedRecord } from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';

interface LentBorrowedViewProps {
  onBack: () => void;
}

export function LentBorrowedView({ onBack }: LentBorrowedViewProps) {
  const [tab, setTab] = useState<'Lent' | 'Borrowed'>('Lent');
  const [showForm, setShowForm] = useState(false);
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');

  const records = useLiveQuery(() => db.lentBorrowed.toArray(), [], []);
  const filtered = records
    .filter((r) => r.type === tab)
    .sort((a, b) => b.date.localeCompare(a.date));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!person.trim() || !isValidPositiveAmount(amount)) return;
    await db.lentBorrowed.add({
      type: tab,
      person: person.trim(),
      amount: toDecimal(amount).toFixed(2),
      date,
      note: note.trim() || undefined,
      settled: false,
      createdAt: Date.now(),
    });
    setPerson('');
    setAmount('');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setShowForm(false);
  };

  const toggleSettled = async (rec: LentBorrowedRecord) => {
    if (!rec.id) return;
    await db.lentBorrowed.update(rec.id, { settled: !rec.settled });
  };

  const deleteRecord = async (id?: number) => {
    if (!id) return;
    await db.lentBorrowed.delete(id);
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
          aria-label="Back"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-lg font-bold text-[#1C1917]">Lent & Borrowed</h1>
      </div>

      {/* 2 Tabs: I Lent / I Borrowed */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC]">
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
            className={`py-2 rounded-lg text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-[#FFFFFF] text-[#1B4332] border border-[#E8E3DC]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showForm && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3"
        >
          <p className="text-sm font-semibold text-[#1C1917]">
            {tab === 'Lent' ? 'Add Money Lent' : 'Add Money Borrowed'}
          </p>
          <input
            type="text"
            placeholder="Person name"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            required
            className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              step="0.01"
              min="0.01"
              inputMode="decimal"
              placeholder="Amount (₹)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              className="px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
            />
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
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
              className="flex-1 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center text-xs text-[#78716C]">
          No {tab === 'Lent' ? 'lent' : 'borrowed'} records yet. Tap + to add one.
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
          {filtered.map((rec) => (
            <div key={rec.id} className="p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p
                  className={`text-sm font-medium truncate ${
                    rec.settled ? 'line-through text-[#78716C]' : 'text-[#1C1917]'
                  }`}
                >
                  {rec.person}
                </p>
                <p className="text-xs text-[#78716C] truncate">
                  {rec.date}
                  {rec.note ? ` • ${rec.note}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`text-sm font-semibold tabular-nums ${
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
                  className={`p-1.5 rounded-lg ${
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
                  onClick={() => deleteRecord(rec.id)}
                  className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
                  aria-label="Delete record"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Floating + Add button in bottom-right corner */}
      <button
        type="button"
        onClick={() => setShowForm(true)}
        aria-label="Add lent or borrowed record"
        className="fixed bottom-20 right-5 z-30 w-14 h-14 rounded-full bg-[#1B4332] hover:bg-[#1B4332]/90 active:scale-95 text-[#FAF8F5] flex items-center justify-center transition"
      >
        <Plus size={26} strokeWidth={2.5} />
      </button>
    </div>
  );
}
