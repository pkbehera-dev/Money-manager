import { useMemo, useState } from 'react';
import { ArrowLeftRight, Edit2, Plus, Search, Trash2 } from 'lucide-react';
import {
  deleteTransactionAtomic,
  type Account,
  type Category,
  type TransactionRecord,
  type TransactionType,
} from '../db/schema';
import { formatINR } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';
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

  const accountMap = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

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
            const destAcc = tx.toAccountId ? accountMap.get(tx.toAccountId) : undefined;
            const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;

            return (
              <div key={tx.id} className="p-3.5 flex items-center justify-between gap-3">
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
                      {tx.type === 'Transfer'
                        ? `${srcAcc?.name ?? 'Account'} → ${destAcc?.name ?? 'Account'}`
                        : cat?.name || tx.note || tx.type}
                    </p>
                    <p className="text-xs text-[#78716C] truncate">
                      {tx.date} • {srcAcc?.name ?? 'Unknown'}
                      {tx.note && (cat || tx.type === 'Transfer') ? ` • ${tx.note}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <p
                    className={`text-sm font-semibold tabular-nums ${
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
                  <button
                    type="button"
                    onClick={() => onEditTx(tx)}
                    aria-label="Edit transaction"
                    className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === tx.id}
                    onClick={() => setConfirmDeleteTx(tx)}
                    aria-label="Delete transaction"
                    className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED] disabled:opacity-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteTx)}
        title="Delete Transaction?"
        message={`Are you sure you want to delete this ${confirmDeleteTx?.type.toLowerCase() ?? 'transaction'} of ${confirmDeleteTx ? formatINR(confirmDeleteTx.amount) : ''}? Account balances will be adjusted automatically.`}
        onConfirm={async () => {
          if (confirmDeleteTx?.id) {
            await handleDelete(confirmDeleteTx.id);
          }
          setConfirmDeleteTx(null);
        }}
        onCancel={() => setConfirmDeleteTx(null)}
      />
    </div>
  );
}
