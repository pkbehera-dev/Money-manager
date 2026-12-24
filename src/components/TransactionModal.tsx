import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CreditCard, Landmark, Target, TrendingUp, Wallet, X } from 'lucide-react';
import {
  addOrWithdrawGoalMoneyAtomic,
  addTransactionAtomic,
  applyAccountDelta,
  db,
  isLiabilityAccount,
  updateTransactionAtomic,
  withdrawMutualFundAtomic,
  type Account,
  type Category,
  type TransactionRecord,
  type TransactionType,
} from '../db/schema';
import { addAmount, formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';
import { AmountInput } from './AmountInput';
import { SelectSheet, type SelectOption } from './SelectSheet';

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
  const [fromKey, setFromKey] = useState<string>('');
  const [toKey, setToKey] = useState<string>('');
  const [categoryId, setCategoryId] = useState<number | undefined>(undefined);
  const [payee, setPayee] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [duplicateWarning, setDuplicateWarning] = useState('');
  const [payeeFocused, setPayeeFocused] = useState(false);
  const [saving, setSaving] = useState(false);

  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);
  const allTransactions = useLiveQuery(() => db.transactions.toArray(), [], []);
  const activeInvestments = investments.filter((inv) => inv.status !== 'closed');
  const activeGoals = goals.filter((g) => g.status !== 'completed');

  const payeeSuggestions = useMemo(() => {
    if (type === 'Transfer') return [];
    const stats = new Map<
      string,
      { label: string; count: number; lastUsed: number; catCounts: Map<number, number> }
    >();
    for (const tx of allTransactions) {
      if (tx.type !== type || !tx.payee) continue;
      const clean = tx.payee.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      let entry = stats.get(key);
      if (!entry) {
        entry = { label: clean, count: 0, lastUsed: 0, catCounts: new Map() };
        stats.set(key, entry);
      }
      entry.count += 1;
      if (tx.createdAt > entry.lastUsed) entry.lastUsed = tx.createdAt;
      if (tx.categoryId !== undefined) {
        entry.catCounts.set(tx.categoryId, (entry.catCounts.get(tx.categoryId) ?? 0) + 1);
      }
    }

    const q = payee.trim().toLowerCase();
    const ranked: Array<{ label: string; score: number; count: number; lastUsed: number; topCatId?: number }> = [];
    for (const [key, entry] of stats.entries()) {
      if (q && key === q) continue; // already exact match
      let score = 0;
      if (!q) {
        score = 1;
      } else if (key.startsWith(q)) {
        score = 3;
      } else if (key.includes(q)) {
        score = 2;
      } else {
        continue;
      }
      let topCatId: number | undefined;
      let topCatCount = 0;
      for (const [cid, cnt] of entry.catCounts.entries()) {
        if (cnt > topCatCount) {
          topCatCount = cnt;
          topCatId = cid;
        }
      }
      ranked.push({ label: entry.label, score, count: entry.count, lastUsed: entry.lastUsed, topCatId });
    }

    return ranked
      .sort((a, b) => b.score - a.score || b.count - a.count || b.lastUsed - a.lastUsed)
      .slice(0, 3);
  }, [allTransactions, type, payee]);

  useEffect(() => {
    setDuplicateWarning('');
  }, [type, amount, accountId, toAccountId, categoryId, fromKey, toKey]);

  useEffect(() => {
    if (!isOpen) return;
    setDuplicateWarning('');
    setError('');
    if (editingTx) {
      setType(editingTx.type);
      setAmount(editingTx.amount);
      setFee(editingTx.fee ?? '');
      setAccountId(editingTx.accountId);
      setToAccountId(editingTx.toAccountId ?? 0);
      if (editingTx.type === 'Transfer' && !editingTx.toAccountId) {
        if (editingTx.investmentId) {
          if (editingTx.externalDir === 'out') {
            setFromKey(`inv:${editingTx.investmentId}`);
            setToKey(editingTx.accountId ? `acc:${editingTx.accountId}` : '');
          } else {
            setFromKey(editingTx.accountId ? `acc:${editingTx.accountId}` : '');
            setToKey(`inv:${editingTx.investmentId}`);
          }
        } else if (editingTx.goalId) {
          if (editingTx.externalDir === 'out') {
            setFromKey(`goal:${editingTx.goalId}`);
            setToKey(editingTx.accountId ? `acc:${editingTx.accountId}` : '');
          } else {
            setFromKey(editingTx.accountId ? `acc:${editingTx.accountId}` : '');
            setToKey(`goal:${editingTx.goalId}`);
          }
        } else {
          setFromKey(editingTx.accountId ? `acc:${editingTx.accountId}` : '');
          setToKey('');
        }
      } else {
        setFromKey(editingTx.accountId ? `acc:${editingTx.accountId}` : '');
        setToKey(editingTx.toAccountId ? `acc:${editingTx.toAccountId}` : '');
      }
      setCategoryId(editingTx.categoryId);
      setPayee(editingTx.payee ?? '');
      setDate(editingTx.date);
      setTime(editingTx.time ?? new Date().toTimeString().slice(0, 5));
      setNote(editingTx.note ?? '');
    } else {
      const firstId = accounts[0]?.id ?? 0;
      const secondId = accounts[1]?.id ?? accounts[0]?.id ?? 0;
      setType('Expense');
      setAmount('');
      setFee('');
      setAccountId(firstId);
      setToAccountId(secondId);
      setFromKey(firstId ? `acc:${firstId}` : '');
      setToKey(secondId ? `acc:${secondId}` : '');
      setCategoryId(undefined);
      setPayee('');
      setDate(new Date().toISOString().slice(0, 10));
      setTime(new Date().toTimeString().slice(0, 5));
      setNote('');
    }
  }, [isOpen, editingTx]);

  if (!isOpen) return null;

  const filteredCategories = categories.filter((c) => {
    if (c.type !== type) return false;
    const lower = c.name.trim().toLowerCase();
    return lower !== 'goals' && lower !== 'investments';
  });

  const categoryOptions: SelectOption[] = [
    { value: '', label: 'Uncategorized' },
    ...filteredCategories.map((cat) => ({
      value: String(cat.id ?? ''),
      label: cat.name,
      icon: <CategoryIcon icon={cat.icon} color={cat.color} size={16} />,
    })),
  ];

  const accountIcon = (acc: Account) =>
    acc.type === 'Credit Card' ? (
      <CreditCard size={16} className="text-[#C2410C]" />
    ) : acc.type === 'Bank' ? (
      <Landmark size={16} className="text-[#1B4332]" />
    ) : (
      <Wallet size={16} className="text-[#78716C]" />
    );

  const accountOptions: SelectOption[] = accounts
    .filter((a) => !a.archived)
    .map((acc) => ({
      value: String(acc.id ?? ''),
      label: `${acc.name}${acc.last4 ? ` ••${acc.last4}` : ''}`,
      subtitle: acc.type,
      rightText: formatINR(acc.balance),
      icon: accountIcon(acc),
    }));

  const transferOptions: SelectOption[] = [
    ...accounts
      .filter((a) => !a.archived)
      .map((acc) => ({
        value: `acc:${acc.id}`,
        label: `${acc.name}${acc.last4 ? ` ••${acc.last4}` : ''}`,
        subtitle: acc.type,
        rightText: formatINR(acc.balance),
        group: 'Accounts',
        icon: accountIcon(acc),
      })),
    ...activeInvestments.map((inv) => ({
      value: `inv:${inv.id}`,
      label: inv.name,
      subtitle: inv.type,
      rightText: formatINR(inv.currentValue),
      group: 'Investments',
      icon: <TrendingUp size={16} className="text-[#15803D]" />,
    })),
    ...activeGoals.map((g) => ({
      value: `goal:${g.id}`,
      label: `${g.icon ? `${g.icon} ` : ''}${g.name}`,
      subtitle: 'Goal',
      rightText: formatINR(g.savedAmount),
      group: 'Goals',
      icon: <Target size={16} className="text-[#1B4332]" />,
    })),
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isValidPositiveAmount(amount)) {
      setError('Please enter a valid positive amount.');
      return;
    }

    if (type === 'Transfer') {
      if (editingTx && editingTx.type === 'Transfer' && !editingTx.toAccountId) {
        // Editing a single-account external transfer (Investment / Goal / FD)
        const [fk, fid] = fromKey.split(':');
        const [tk, tid] = toKey.split(':');
        const accSide = fk === 'acc' ? Number(fid) : tk === 'acc' ? Number(tid) : editingTx.accountId;
        const extDir: 'in' | 'out' | undefined =
          tk === 'inv' || tk === 'goal'
            ? 'in'
            : fk === 'inv' || fk === 'goal'
              ? 'out'
              : editingTx.externalDir;
        const invId =
          tk === 'inv' ? Number(tid) : fk === 'inv' ? Number(fid) : editingTx.investmentId;
        const gId =
          tk === 'goal' ? Number(tid) : fk === 'goal' ? Number(fid) : editingTx.goalId;

        setSaving(true);
        try {
          await updateTransactionAtomic(editingTx.id!, {
            type: 'Transfer',
            amount: amount.trim(),
            fee: fee.trim() ? fee.trim() : undefined,
            accountId: accSide,
            toAccountId: undefined,
            categoryId: undefined,
            payee: undefined,
            date,
            time: time || undefined,
            note: note.trim() || editingTx.note,
            investmentId: invId,
            goalId: gId,
            externalDir: extDir,
          });
          onClose();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to update transaction.');
        } finally {
          setSaving(false);
        }
        return;
      }

      if (!fromKey || !toKey) {
        setError('Please select both source and destination.');
        return;
      }
      if (fromKey === toKey) {
        setError('Source and destination must be different.');
        return;
      }
      if (fee.trim() && toDecimal(fee).isNegative()) {
        setError('Fee cannot be negative.');
        return;
      }

      const [fromKind, fromIdStr] = fromKey.split(':');
      const [toKind, toIdStr] = toKey.split(':');
      const fId = Number(fromIdStr);
      const tId = Number(toIdStr);

      setSaving(true);
      try {
        if (!editingTx && fromKind === 'acc' && toKind === 'goal') {
          await addOrWithdrawGoalMoneyAtomic({
            goalId: tId,
            mode: 'add',
            amount: amount.trim(),
            accountId: fId,
            syncBank: true,
            date,
            note: note.trim() || undefined,
          });
          onClose();
          return;
        }
        if (!editingTx && fromKind === 'goal' && toKind === 'acc') {
          await addOrWithdrawGoalMoneyAtomic({
            goalId: fId,
            mode: 'withdraw',
            amount: amount.trim(),
            accountId: tId,
            syncBank: true,
            date,
            note: note.trim() || undefined,
          });
          onClose();
          return;
        }
        if (!editingTx && fromKind === 'acc' && toKind === 'inv') {
          const amtStr = toDecimal(amount).toFixed(2);
          await db.transaction('rw', [db.accounts, db.investments, db.transactions], async () => {
            const srcAcc = await db.accounts.get(fId);
            const inv = await db.investments.get(tId);
            if (!srcAcc || !inv) throw new Error('Account or investment not found.');
            await db.accounts.update(srcAcc.id!, {
              balance: applyAccountDelta(srcAcc, toDecimal(amtStr).negated().toFixed(2)),
            });
            await db.investments.update(inv.id!, {
              investedAmount: addAmount(inv.investedAmount, amtStr),
              currentValue: addAmount(inv.currentValue, amtStr),
              updatedAt: Date.now(),
            });
            await db.transactions.add({
              type: 'Transfer',
              amount: amtStr,
              accountId: srcAcc.id!,
              date,
              time: time || undefined,
              note: note.trim() || `Investment: ${inv.name}`,
              investmentId: inv.id,
              externalDir: 'in',
              createdAt: Date.now(),
            });
          });
          onClose();
          return;
        }
        if (!editingTx && fromKind === 'inv' && toKind === 'acc') {
          await withdrawMutualFundAtomic({
            investmentId: fId,
            amount: amount.trim(),
            toAccountId: tId,
            date,
            note: note.trim() || undefined,
          });
          onClose();
          return;
        }
        if (fromKind !== 'acc' || toKind !== 'acc') {
          setError('Transfers involving Investments or Goals must go to/from an Account.');
          return;
        }

        const payload = {
          type,
          amount: amount.trim(),
          fee: fee.trim() ? fee.trim() : undefined,
          accountId: fId,
          toAccountId: tId,
          categoryId: undefined,
          payee: undefined,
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
      return;
    }

    if (!accountId) {
      setError('Please select an account.');
      return;
    }

    // Duplicate Transaction Guard (same amount, category, account within 5 minutes)
    if (!editingTx && !duplicateWarning) {
      const fiveMinAgo = Date.now() - 5 * 60 * 1000;
      const amtDec = toDecimal(amount);
      const dup = await db.transactions
        .filter(
          (t) =>
            t.createdAt >= fiveMinAgo &&
            t.type === type &&
            t.accountId === accountId &&
            t.categoryId === categoryId &&
            toDecimal(t.amount).equals(amtDec)
        )
        .first();
      if (dup) {
        const minsAgo = Math.max(1, Math.round((Date.now() - dup.createdAt) / 60000));
        setDuplicateWarning(
          `Possible duplicate — a matching ${type.toLowerCase()} of ${formatINR(amount)} was saved ~${minsAgo} min ago. Tap "Save Anyway" to record it again.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        type,
        amount: amount.trim(),
        fee: undefined,
        accountId,
        toAccountId: undefined,
        categoryId,
        payee: payee.trim() ? payee.trim() : undefined,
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
          <form noValidate onSubmit={handleSubmit} className="space-y-4">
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
                    <SelectSheet
                      title="Select Category"
                      value={categoryId !== undefined ? String(categoryId) : ''}
                      options={categoryOptions}
                      placeholder="Uncategorized"
                      onChange={(val) => setCategoryId(val ? Number(val) : undefined)}
                    />
                  </div>

                  {/* Account */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      Account
                    </label>
                    <SelectSheet
                      title="Select Account"
                      value={accountId ? String(accountId) : ''}
                      options={accountOptions}
                      placeholder="Select account"
                      onChange={(val) => setAccountId(Number(val))}
                    />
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
                      onFocus={(e) => {
                        setPayeeFocused(true);
                        const el = e.currentTarget;
                        window.setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 180);
                      }}
                      onBlur={() => window.setTimeout(() => setPayeeFocused(false), 150)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm focus:outline-none focus:border-[#1B4332]"
                    />
                    {payeeFocused && payeeSuggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {payeeSuggestions.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setPayee(s.label);
                              if (categoryId === undefined && s.topCatId !== undefined) {
                                setCategoryId(s.topCatId);
                              }
                              setPayeeFocused(false);
                            }}
                            className="px-2.5 py-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] text-[11px] font-medium text-[#1C1917] hover:border-[#1B4332] active:scale-[0.98] transition"
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {/* From Account / Investment / Goal */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      From
                    </label>
                    <SelectSheet
                      title="Transfer From"
                      value={fromKey}
                      options={transferOptions}
                      placeholder="Select source"
                      onChange={(val) => {
                        setFromKey(val);
                        if (val.startsWith('acc:')) setAccountId(Number(val.slice(4)));
                      }}
                    />
                  </div>

                  {/* To Account / Investment / Goal */}
                  <div>
                    <label className="block text-xs font-medium text-[#78716C] mb-1.5">
                      To
                    </label>
                    <SelectSheet
                      title="Transfer To"
                      value={toKey}
                      options={transferOptions}
                      placeholder="Select destination"
                      onChange={(val) => {
                        setToKey(val);
                        if (val.startsWith('acc:')) setToAccountId(Number(val.slice(4)));
                      }}
                    />
                    {(() => {
                      if (!fromKey.startsWith('acc:') || !toKey.startsWith('acc:')) return null;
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

            {duplicateWarning && (
              <p className="text-xs text-[#B45309] bg-[#FFFBEB] border border-[#B45309]/25 rounded-lg px-3 py-2">
                {duplicateWarning}
              </p>
            )}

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
              {saving
                ? 'Saving...'
                : editingTx
                  ? 'Update Transaction'
                  : duplicateWarning
                    ? 'Save Anyway'
                    : 'Save Transaction'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
