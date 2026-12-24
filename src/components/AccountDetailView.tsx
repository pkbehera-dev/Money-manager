import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Archive,
  ArrowLeft,
  ArrowLeftRight,
  CreditCard,
  Edit2,
  Landmark,
  Plus,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import {
  db,
  type Account,
  type Category,
  type TransactionRecord,
} from '../db/schema';
import { formatINR, toDecimal } from '../utils/currency';
import { getNextMonthlyDateInfo } from '../utils/cardDates';
import { CategoryIcon } from '../utils/icons';
import { getTransferEndpoints } from '../utils/txDisplay';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import { AmountInput } from './AmountInput';

interface AccountDetailViewProps {
  account: Account;
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  onBack: () => void;
  onAddTransaction: () => void;
}

export function AccountDetailView({
  account,
  accounts,
  categories,
  transactions,
  onBack,
  onAddTransaction,
}: AccountDetailViewProps) {
  const [showSetBalance, setShowSetBalance] = useState(false);
  const [newBalance, setNewBalance] = useState(account.balance);
  const [showEditName, setShowEditName] = useState(false);
  const [editName, setEditName] = useState(account.name);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const invMap = new Map(investments.map((i) => [i.id, i]));
  const goalMap = new Map(goals.map((g) => [g.id, g]));

  const relatedTx = [...transactions]
    .filter((t) => t.accountId === account.id || t.toAccountId === account.id)
    .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));

  const isCard = account.type === 'Credit Card';
  const hasLimit = isCard && account.cardLimit && toDecimal(account.cardLimit).greaterThan(0);
  const usedPct = hasLimit
    ? toDecimal(account.balance)
        .div(toDecimal(account.cardLimit!))
        .times(100)
        .toDecimalPlaces(1)
        .toNumber()
    : 0;

  return (
    <div className="space-y-4 pb-24">
      {/* Top Bar: Back, Title, Edit, Archive */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-[#1C1917] truncate">
            {account.name} {account.last4 ? `••${account.last4}` : ''}
          </h1>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditName(account.name);
              setShowEditName(true);
            }}
            className="p-2 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Edit account"
          >
            <Edit2 size={16} />
          </button>
          <button
            type="button"
            onClick={() => setConfirmArchive(true)}
            className="p-2 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
            aria-label="Archive account"
          >
            <Archive size={16} />
          </button>
        </div>
      </div>

      {/* Account / Credit Card Hero Card */}
      {isCard ? (
        <div className="rounded-2xl bg-gradient-to-br from-[#1C1917] to-[#292524] text-[#FAF8F5] p-5 space-y-4 border border-[#E8E3DC]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard size={18} className="text-[#FAF8F5]/80" />
              <span className="text-xs font-medium uppercase tracking-wider text-[#FAF8F5]/75">
                {account.name}
              </span>
            </div>
            {account.last4 && (
              <span className="text-xs font-mono text-[#FAF8F5]/80">•••• {account.last4}</span>
            )}
          </div>

          <div>
            <p className="text-[11px] text-[#FAF8F5]/70">Amount Owed Now</p>
            <p className="text-2xl font-bold tabular-nums mt-0.5">{formatINR(account.balance)}</p>
          </div>

          {hasLimit && (
            <div className="space-y-1.5">
              <div className="h-2 w-full rounded-full bg-[#FAF8F5]/15 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    usedPct >= 80 ? 'bg-[#FB923C]' : 'bg-[#34D399]'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, usedPct))}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#FAF8F5]/80 tabular-nums">
                <span>Limit: {formatINR(account.cardLimit!)}</span>
                <span className="font-semibold">{usedPct}% used</span>
              </div>
            </div>
          )}

          {(account.statementDay || account.dueDate) && (
            <div className="flex flex-wrap gap-2 pt-1 text-[11px] tabular-nums">
              {account.statementDay && (() => {
                const stmt = getNextMonthlyDateInfo(account.statementDay);
                return (
                  <span className="px-2.5 py-1 rounded-full bg-[#FAF8F5]/10 text-[#FAF8F5]/85">
                    Stmt: {stmt.label}
                  </span>
                );
              })()}
              {account.dueDate && (() => {
                const due = getNextMonthlyDateInfo(account.dueDate);
                const urgent = due.daysLeft <= 5;
                return (
                  <span
                    className={`px-2.5 py-1 rounded-full font-semibold ${
                      urgent
                        ? 'bg-[#C2410C] text-[#FAF8F5]'
                        : 'bg-[#FB923C]/20 text-[#FED7AA]'
                    }`}
                  >
                    Due: {due.label} • {due.countdown}
                  </span>
                );
              })()}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#78716C]">
            {account.type === 'Bank' ? <Landmark size={15} /> : <Wallet size={15} />}
            <span>Current Balance</span>
          </div>
          <p className="text-3xl font-bold text-[#1C1917] tabular-nums">
            {formatINR(account.balance)}
          </p>
        </div>
      )}

      {/* Two Action Buttons: Set Balance & + Transaction */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setNewBalance(account.balance);
            setShowSetBalance(true);
          }}
          className="flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold hover:bg-[#F4F0EA] transition"
        >
          <SlidersHorizontal size={15} />
          Set Balance
        </button>
        <button
          type="button"
          onClick={onAddTransaction}
          className="flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
        >
          <Plus size={15} />
          Transaction
        </button>
      </div>

      {/* Related Transactions */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4">
        <h2 className="text-sm font-semibold text-[#1C1917] mb-3">
          Account Transactions ({relatedTx.length})
        </h2>
        {relatedTx.length === 0 ? (
          <p className="text-xs text-[#78716C] text-center py-6">
            No transactions recorded for this account yet.
          </p>
        ) : (
          <div className="divide-y divide-[#E8E3DC]">
            {relatedTx.map((tx) => {
              const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
              const srcAcc = accountMap.get(tx.accountId);
              const isCardPayment = isCard && tx.type === 'Transfer' && tx.toAccountId === account.id;
              const transferInfo =
                tx.type === 'Transfer'
                  ? getTransferEndpoints(tx, accountMap, invMap, goalMap)
                  : null;
              return (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0">
                      {tx.type === 'Transfer' ? (
                        <ArrowLeftRight size={16} className="text-[#1B4332]" />
                      ) : (
                        <CategoryIcon icon={cat?.icon} color={cat?.color} size={16} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">
                        {isCardPayment
                          ? `Bill Payment ← ${srcAcc?.name ?? 'Account'}`
                          : transferInfo
                            ? transferInfo.label
                            : cat?.name || tx.note || tx.type}
                      </p>
                      <p className="text-xs text-[#78716C] truncate">
                        {tx.date}
                        {tx.note && cat ? ` • ${tx.note}` : ''}
                      </p>
                    </div>
                  </div>
                  <p
                    className={`text-sm font-semibold shrink-0 tabular-nums ${
                      tx.type === 'Income' || isCardPayment
                        ? 'text-[#15803D]'
                        : tx.type === 'Expense'
                          ? 'text-[#C2410C]'
                          : 'text-[#1C1917]'
                    }`}
                  >
                    {tx.type === 'Income' || isCardPayment ? '+' : tx.type === 'Expense' ? '-' : ''}
                    {formatINR(tx.amount)}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Set Balance Sheet */}
      <FormSheet
        isOpen={showSetBalance}
        title={`Set Balance — ${account.name}`}
        submitLabel="Update Balance"
        onClose={() => setShowSetBalance(false)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (account.id) {
            await db.accounts.update(account.id, {
              balance: toDecimal(newBalance || '0').toFixed(2),
            });
          }
          setShowSetBalance(false);
        }}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            {isCard ? 'Amount Owed Now (₹)' : 'Current Balance (₹)'}
          </label>
          <AmountInput
            value={newBalance}
            onChange={setNewBalance}
            placeholder="0.00"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
          />
        </div>
      </FormSheet>

      {/* Edit Name Sheet */}
      <FormSheet
        isOpen={showEditName}
        title="Edit Account Name"
        submitLabel="Save"
        onClose={() => setShowEditName(false)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (account.id && editName.trim()) {
            await db.accounts.update(account.id, { name: editName.trim() });
          }
          setShowEditName(false);
        }}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Account Name</label>
          <input
            type="text"
            value={editName}
            onChange={(e) => setEditName(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>
      </FormSheet>

      <ConfirmDialog
        isOpen={confirmArchive}
        title="Archive Account?"
        message={`"${account.name}" will be hidden from active accounts. You can unarchive it anytime from Accounts & Cards.`}
        confirmLabel="Archive"
        onConfirm={async () => {
          if (account.id) {
            await db.accounts.update(account.id, { archived: true });
          }
          setConfirmArchive(false);
          onBack();
        }}
        onCancel={() => setConfirmArchive(false)}
      />
    </div>
  );
}
