import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeftRight, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import {
  db,
  deleteTransactionAtomic,
  type Account,
  type Category,
  type TransactionRecord,
  type TransactionType,
} from '../db/schema';
import { formatINR } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';
import { getTransferEndpoints } from '../utils/txDisplay';
import { ConfirmDialog } from './ConfirmDialog';

interface TransactionsTabProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  onOpenAddTx: () => void;
  onEditTx: (tx: TransactionRecord) => void;
}

export function TransactionsTab({
  accounts,
  categories,
  transactions,
  onOpenAddTx,
  onEditTx,
}: TransactionsTabProps) {
  const [typeFilter, setTypeFilter] = useState<'All' | TransactionType>('All');
  const [accountFilter, setAccountFilter] = useState<number>(0);
  const [search, setSearch] = useState('');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<TransactionRecord | null>(null);
  const [detailTx, setDetailTx] = useState<TransactionRecord | null>(null);

  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const invMap = useMemo(() => new Map(investments.map((i) => [i.id, i])), [investments]);
  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        if (typeFilter !== 'All' && tx.type !== typeFilter) return false;
        if (
          accountFilter !== 0 &&
          tx.accountId !== accountFilter &&
          tx.toAccountId !== accountFilter
        ) {
          return false;
        }
        if (q) {
          const catName = tx.categoryId ? categoryMap.get(tx.categoryId)?.name.toLowerCase() ?? '' : '';
          const accName = accountMap.get(tx.accountId)?.name.toLowerCase() ?? '';
          const note = tx.note?.toLowerCase() ?? '';
          if (!catName.includes(q) && !accName.includes(q) && !note.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));
  }, [transactions, typeFilter, accountFilter, search, categoryMap, accountMap]);

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await deleteTransactionAtomic(id);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4 pb-24">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-[#1C1917]">Transactions</h1>
        <button
          type="button"
          onClick={onOpenAddTx}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
        >
          <Plus size={16} />
          Add
        </button>
      </div>

      {/* Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#78716C]" />
          <input
            type="text"
            placeholder="Search by note, category, or account..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-sm text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(['All', 'Expense', 'Income', 'Transfer'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                typeFilter === t
                  ? 'bg-[#1B4332] text-[#FAF8F5] border border-[#1B4332]'
                  : 'bg-[#FFFFFF] text-[#78716C] border border-[#E8E3DC] hover:text-[#1C1917]'
              }`}
            >
              {t}
            </button>
          ))}

          {accounts.length > 0 && (
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#FFFFFF] text-[#1C1917] border border-[#E8E3DC] focus:outline-none focus:border-[#1B4332]"
            >
              <option value={0}>All Accounts</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Transaction List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center">
          <p className="text-sm font-medium text-[#1C1917]">No transactions found</p>
          <p className="mt-1 text-xs text-[#78716C]">
            {transactions.length === 0
              ? 'Tap Add to record your first transaction.'
              : 'Try adjusting your filters or search query.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
          {filtered.map((tx) => {
            const srcAcc = accountMap.get(tx.accountId);
            const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
            const transferInfo =
              tx.type === 'Transfer'
                ? getTransferEndpoints(tx, accountMap, invMap, goalMap)
                : null;

            return (
              <div
                key={tx.id}
                onClick={() => setDetailTx(tx)}
                className="p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#FAF8F5] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0">
                    {tx.type === 'Transfer' ? (
                      <ArrowLeftRight size={18} className="text-[#1B4332]" />
                    ) : (
                      <CategoryIcon icon={cat?.icon} color={cat?.color} size={18} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1C1917] truncate">
                      {transferInfo ? transferInfo.label : cat?.name || tx.note || tx.type}
                    </p>
                    <p className="text-xs text-[#78716C] truncate">
                      {tx.date}
                      {tx.time ? ` • ${tx.time}` : ''}
                      {tx.type === 'Transfer' ? '' : ` • ${srcAcc?.name ?? 'Unknown'}`}
                      {tx.note && cat ? ` • ${tx.note}` : ''}
                    </p>
                  </div>
                </div>

                <p
                  className={`text-sm font-semibold shrink-0 tabular-nums ${
                    tx.type === 'Income'
                      ? 'text-[#15803D]'
                      : tx.type === 'Expense'
                        ? 'text-[#C2410C]'
                        : 'text-[#1C1917]'
                  }`}
                >
                  {tx.type === 'Income' ? '+' : tx.type === 'Expense' ? '-' : ''}
                  {formatINR(tx.amount)}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Transaction Details Sheet */}
      {detailTx && (() => {
        const srcAcc = accountMap.get(detailTx.accountId);
        const cat = detailTx.categoryId ? categoryMap.get(detailTx.categoryId) : undefined;
        const transferInfo =
          detailTx.type === 'Transfer'
            ? getTransferEndpoints(detailTx, accountMap, invMap, goalMap)
            : null;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/40 backdrop-blur-sm p-0 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetailTx(null);
            }}
          >
            <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] overflow-hidden animate-slide-up pb-[env(safe-area-inset-bottom)]">
              <div className="flex justify-center pt-2.5 pb-1">
                <div className="w-10 h-1 rounded-full bg-[#E8E3DC]" />
              </div>
              {/* Top bar with Edit & Delete */}
              <div className="flex items-center justify-between px-4 pb-3 pt-1 border-b border-[#E8E3DC]">
                <h2 className="text-base font-semibold text-[#1C1917]">Transaction Details</h2>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const txToEdit = detailTx;
                      setDetailTx(null);
                      onEditTx(txToEdit);
                    }}
                    aria-label="Edit transaction"
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#1B4332] hover:bg-[#F4F0EA]"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === detailTx.id}
                    onClick={() => setConfirmDeleteTx(detailTx)}
                    aria-label="Delete transaction"
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#C2410C] hover:bg-[#FFF7ED] disabled:opacity-50"
                  >
                    <Trash2 size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTx(null)}
                    aria-label="Close details"
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#78716C] hover:bg-[#F4F0EA]"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-4">
                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] p-4 text-center space-y-1">
                  <span
                    className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                      detailTx.type === 'Income'
                        ? 'bg-[#ECFDF5] text-[#15803D]'
                        : detailTx.type === 'Expense'
                          ? 'bg-[#FFF7ED] text-[#C2410C]'
                          : 'bg-[#F4F0EA] text-[#1B4332]'
                    }`}
                  >
                    {detailTx.type}
                  </span>
                  <p
                    className={`text-3xl font-bold tabular-nums ${
                      detailTx.type === 'Income'
                        ? 'text-[#15803D]'
                        : detailTx.type === 'Expense'
                          ? 'text-[#C2410C]'
                          : 'text-[#1C1917]'
                    }`}
                  >
                    {detailTx.type === 'Income' ? '+' : detailTx.type === 'Expense' ? '-' : ''}
                    {formatINR(detailTx.amount)}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] divide-y divide-[#E8E3DC] text-xs">
                  {transferInfo ? (
                    <>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[#78716C]">From</span>
                        <span className="font-semibold text-[#1C1917] text-right">{transferInfo.from}</span>
                      </div>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[#78716C]">To</span>
                        <span className="font-semibold text-[#1C1917] text-right">{transferInfo.to}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[#78716C]">Category</span>
                        <span className="font-semibold text-[#1C1917]">{cat?.name || 'Uncategorized'}</span>
                      </div>
                      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <span className="text-[#78716C]">Account</span>
                        <span className="font-semibold text-[#1C1917]">{srcAcc?.name ?? 'Unknown'}</span>
                      </div>
                    </>
                  )}
                  {detailTx.payee && (
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[#78716C]">
                        {detailTx.type === 'Income' ? 'Paid from' : 'Paid to'}
                      </span>
                      <span className="font-semibold text-[#1C1917]">{detailTx.payee}</span>
                    </div>
                  )}
                  {detailTx.fee && Number(detailTx.fee) > 0 && (
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="text-[#78716C]">Fee</span>
                      <span className="font-semibold text-[#C2410C] tabular-nums">{formatINR(detailTx.fee)}</span>
                    </div>
                  )}
                  <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-[#78716C]">Date & Time</span>
                    <span className="font-semibold text-[#1C1917] tabular-nums">
                      {detailTx.date}{detailTx.time ? ` • ${detailTx.time}` : ''}
                    </span>
                  </div>
                  {detailTx.note && (
                    <div className="px-3.5 py-2.5 space-y-0.5">
                      <span className="text-[#78716C] block">Note</span>
                      <span className="font-medium text-[#1C1917] block break-words">{detailTx.note}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteTx)}
        title="Delete Transaction?"
        message={`Are you sure you want to delete this ${confirmDeleteTx?.type.toLowerCase() ?? 'transaction'} of ${confirmDeleteTx ? formatINR(confirmDeleteTx.amount) : ''}? Account and linked investment/goal balances will be adjusted automatically.`}
        onConfirm={async () => {
          if (confirmDeleteTx?.id) {
            await handleDelete(confirmDeleteTx.id);
          }
          setConfirmDeleteTx(null);
          setDetailTx(null);
        }}
        onCancel={() => setConfirmDeleteTx(null)}
      />
    </div>
  );
}
