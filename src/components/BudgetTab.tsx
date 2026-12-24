import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import Decimal from 'decimal.js';
import { ArrowLeft, Edit2, PieChart, Plus, Target, Trash2 } from 'lucide-react';
import {
  addOrWithdrawGoalMoneyAtomic,
  db,
  type Budget,
  type Category,
  type GoalRecord,
  type TransactionRecord,
} from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';
import { compressIconFromUrl } from '../utils/iconCompress';
import { ConfirmDialog } from './ConfirmDialog';
import { FormSheet } from './FormSheet';
import { AmountInput } from './AmountInput';
import { showUndoToast } from './UndoToast';

interface BudgetTabProps {
  categories: Category[];
  transactions: TransactionRecord[];
  budgets: Budget[];
  onGoToCategories: () => void;
  onBack?: () => void;
}

export function BudgetTab({
  categories,
  transactions,
  budgets,
  onGoToCategories,
  onBack,
}: BudgetTabProps) {
  const [subTab, setSubTab] = useState<'budgets' | 'goals'>('budgets');
  const [showSheet, setShowSheet] = useState(false);
  const [sheetCatId, setSheetCatId] = useState<number>(0);
  const [sheetLimit, setSheetLimit] = useState('');
  const [confirmDeleteBudget, setConfirmDeleteBudget] = useState<Budget | null>(null);

  // Goals state
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);
  const accounts = useLiveQuery(() => db.accounts.toArray(), [], []);
  const bankAccounts = accounts.filter((a) => (a.type === 'Bank' || a.type === 'Others' || a.type === 'Cash') && !a.archived);

  const [showGoalSheet, setShowGoalSheet] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalRecord | null>(null);
  const [goalName, setGoalName] = useState('');
  const [goalIcon, setGoalIcon] = useState('🎯');
  const [goalIconUrl, setGoalIconUrl] = useState('');
  const [goalIconInput, setGoalIconInput] = useState('');
  const [compressingGoalIcon, setCompressingGoalIcon] = useState(false);
  const [goalTarget, setGoalTarget] = useState('');
  const [goalSaved, setGoalSaved] = useState('');
  const [goalDate, setGoalDate] = useState('');
  const [confirmDeleteGoal, setConfirmDeleteGoal] = useState<GoalRecord | null>(null);

  const [moneyGoal, setMoneyGoal] = useState<GoalRecord | null>(null);
  const [moneyMode, setMoneyMode] = useState<'add' | 'withdraw'>('add');
  const [moneyAmount, setMoneyAmount] = useState('');
  const [moneySyncBank, setMoneySyncBank] = useState(false);
  const [moneyAccountId, setMoneyAccountId] = useState<number>(0);

  const expenseCategories = categories.filter((c) => c.type === 'Expense');
  const currentMonth = new Date().toISOString().slice(0, 7);

  const budgetMap = new Map(budgets.map((b) => [b.categoryId, b]));

  const spentByCategory = new Map<number, Decimal>();
  for (const tx of transactions) {
    if (tx.type === 'Expense' && tx.categoryId && tx.date.startsWith(currentMonth)) {
      const prev = spentByCategory.get(tx.categoryId) ?? new Decimal(0);
      spentByCategory.set(tx.categoryId, prev.plus(toDecimal(tx.amount)));
    }
  }

  const handleSaveSheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCatId = sheetCatId || expenseCategories[0]?.id;
    if (!targetCatId || !isValidPositiveAmount(sheetLimit)) return;
    const existing = budgetMap.get(targetCatId);
    const normalized = toDecimal(sheetLimit).toFixed(2);
    if (existing?.id) {
      await db.budgets.update(existing.id, { limit: normalized, updatedAt: Date.now() });
    } else {
      await db.budgets.add({ categoryId: targetCatId, limit: normalized, updatedAt: Date.now() });
    }
    setShowSheet(false);
    setSheetLimit('');
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
              aria-label="Back"
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-[#1C1917]">Budgets & Goals</h1>
            <p className="text-xs text-[#78716C]">
              {subTab === 'budgets'
                ? `Tracking expenses for ${new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' })}`
                : 'Track savings targets & milestones'}
            </p>
          </div>
        </div>
        {(subTab === 'goals' || expenseCategories.length > 0) && (
          <button
            type="button"
            onClick={() => {
              if (subTab === 'goals') {
                setEditingGoal(null);
                setGoalName('');
                setGoalIcon('🎯');
                setGoalTarget('');
                setGoalSaved('');
                setGoalDate('');
                setShowGoalSheet(true);
              } else {
                setSheetCatId(expenseCategories[0]?.id ?? 0);
                setSheetLimit('');
                setShowSheet(true);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition shrink-0"
          >
            <Plus size={15} />
            Add
          </button>
        )}
      </div>

      {/* Segmented Pill Toggle: Budgets | Goals */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
        {(
          [
            { id: 'budgets', label: 'Budgets' },
            { id: 'goals', label: 'Goals' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`py-1.5 rounded-full text-xs font-semibold transition active:scale-[0.98] ${
              subTab === t.id
                ? 'bg-[#FFFFFF] text-[#1C1917] border border-[#E8E3DC]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <p className="px-2 text-[11px] text-[#78716C]">
        Tip: Transfers to Goals and Investments never distort your monthly budgets.
      </p>

      {subTab === 'goals' ? (
        <div className="space-y-3">
          {/* Goals Summary Card */}
          {(() => {
            const totalSaved = goals.reduce((s, g) => s.plus(toDecimal(g.savedAmount)), new Decimal(0));
            const totalTarget = goals.reduce((s, g) => s.plus(toDecimal(g.targetAmount)), new Decimal(0));
            return (
              <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#78716C]">Total Saved</p>
                  <p className="text-xl font-bold text-[#15803D] tabular-nums mt-0.5">
                    {formatINR(totalSaved)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#78716C]">Total Target</p>
                  <p className="text-sm font-semibold text-[#1C1917] tabular-nums mt-0.5">
                    {formatINR(totalTarget)}
                  </p>
                </div>
              </div>
            );
          })()}

          {goals.length === 0 ? (
            <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center space-y-2">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332]">
                <Target size={22} />
              </div>
              <p className="text-sm font-medium text-[#1C1917]">No savings goals yet</p>
              <p className="text-xs text-[#78716C]">Tap + Add to create your first goal.</p>
            </div>
          ) : (
            goals.map((g) => {
              const saved = toDecimal(g.savedAmount);
              const target = toDecimal(g.targetAmount);
              const remaining = Decimal.max(0, target.minus(saved));
              const pct = target.greaterThan(0)
                ? Math.min(100, saved.div(target).times(100).toNumber())
                : 0;
              const isDone = pct >= 100;

              let monthlyPace: Decimal | null = null;
              if (g.targetDate && remaining.greaterThan(0)) {
                const now = new Date();
                const td = new Date(g.targetDate + 'T00:00:00');
                const monthsLeft = Math.max(
                  1,
                  (td.getFullYear() - now.getFullYear()) * 12 + (td.getMonth() - now.getMonth())
                );
                monthlyPace = remaining.div(monthsLeft);
              }

              return (
                <div
                  key={g.id}
                  className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0 overflow-hidden">
                        {g.iconUrl ? (
                          <img src={g.iconUrl} alt={g.name} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-lg">{g.icon || '🎯'}</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1C1917] break-words">{g.name}</p>
                        <p className="text-xs text-[#78716C] tabular-nums">
                          {formatINR(saved)} / {formatINR(target)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setMoneyGoal(g);
                          setMoneyMode('add');
                          setMoneyAmount('');
                          setMoneySyncBank(false);
                          setMoneyAccountId(bankAccounts[0]?.id ?? 0);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#1B4332] text-[#FAF8F5] text-[11px] font-semibold active:scale-[0.98]"
                      >
                        + Add Money
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoal(g);
                          setGoalName(g.name);
                          setGoalIcon(g.icon || '🎯');
                          setGoalIconUrl(g.iconUrl ?? '');
                          setGoalIconInput(g.iconUrl?.startsWith('data:') ? '(Saved compressed icon)' : g.iconUrl ?? '');
                          setGoalTarget(g.targetAmount);
                          setGoalSaved(g.savedAmount);
                          setGoalDate(g.targetDate ?? '');
                          setShowGoalSheet(true);
                        }}
                        className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917]"
                        aria-label="Edit goal"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteGoal(g)}
                        className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C]"
                        aria-label="Delete goal"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isDone ? 'bg-[#15803D]' : 'bg-[#1B4332]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#78716C] tabular-nums">
                      <span>
                        {isDone ? 'Goal reached!' : `${formatINR(remaining)} remaining`}
                      </span>
                      {monthlyPace && (
                        <span className="font-medium text-[#1B4332]">
                          Save {formatINR(monthlyPace)}/mo to hit target
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : expenseCategories.length === 0 ? (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-8 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332]">
            <PieChart size={24} />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-[#1C1917]">No expense categories yet</p>
            <p className="text-xs text-[#78716C] max-w-xs mx-auto">
              Create expense categories in the More tab to set monthly spending limits.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToCategories}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
          >
            Manage Categories
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {expenseCategories.map((cat) => {
            const catId = cat.id!;
            const budget = budgetMap.get(catId);
            const spent = spentByCategory.get(catId) ?? new Decimal(0);
            const limitDec = budget ? toDecimal(budget.limit) : null;
            const pct =
              limitDec && limitDec.greaterThan(0)
                ? Math.min(100, spent.div(limitDec).times(100).toNumber())
                : 0;
            const isOver = limitDec ? spent.greaterThan(limitDec) : false;

            return (
              <div
                key={catId}
                className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0">
                      <CategoryIcon icon={cat.icon} color={cat.color} size={18} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1C1917] truncate">{cat.name}</p>
                      <p className="text-xs text-[#78716C] tabular-nums">
                        Spent: <span className="text-[#1C1917] font-medium">{formatINR(spent)}</span>
                        {limitDec ? ` / ${formatINR(limitDec)}` : ' • No limit set'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSheetCatId(catId);
                        setSheetLimit(budget?.limit ?? '');
                        setShowSheet(true);
                      }}
                      className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                      aria-label="Set budget limit"
                    >
                      <Edit2 size={15} />
                    </button>
                    {budget?.id && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteBudget(budget)}
                        className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
                        aria-label="Remove budget limit"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {limitDec && (
                  <div className="space-y-1">
                    <div className="h-2 w-full rounded-full bg-[#F4F0EA] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOver ? 'bg-[#C2410C]' : pct > 80 ? 'bg-amber-600' : 'bg-[#1B4332]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {isOver && (
                      <p className="text-[11px] font-medium text-[#C2410C] bg-[#FFF7ED] inline-block px-2 py-0.5 rounded-md tabular-nums">
                        Over budget by {formatINR(spent.minus(limitDec))}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <FormSheet
        isOpen={showSheet}
        title="Set Monthly Budget"
        submitLabel="Save Limit"
        onClose={() => setShowSheet(false)}
        onSubmit={handleSaveSheet}
      >
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            For (Category)
          </label>
          <select
            value={sheetCatId || expenseCategories[0]?.id || 0}
            onChange={(e) => setSheetCatId(Number(e.target.value))}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          >
            {expenseCategories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Monthly Limit Amount (₹)
          </label>
          <AmountInput
            value={sheetLimit}
            onChange={setSheetLimit}
            placeholder="0.00"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
          />
        </div>
      </FormSheet>

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteBudget)}
        title="Remove Budget Limit?"
        message="Are you sure you want to remove this monthly budget limit?"
        confirmLabel="Remove"
        onConfirm={async () => {
          if (confirmDeleteBudget?.id) {
            const { id, ...restoreData } = confirmDeleteBudget;
            await db.budgets.delete(id);
            showUndoToast('Budget removed', () =>
              db.budgets.add(restoreData).then(() => undefined)
            );
          }
          setConfirmDeleteBudget(null);
        }}
        onCancel={() => setConfirmDeleteBudget(null)}
      />

      {/* Create / Edit Goal Sheet */}
      <FormSheet
        isOpen={showGoalSheet}
        title={editingGoal ? 'Edit Goal' : 'New Goal'}
        submitLabel={editingGoal ? 'Update Goal' : 'Create Goal'}
        onClose={() => setShowGoalSheet(false)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!goalName.trim() || !isValidPositiveAmount(goalTarget)) return;
          const payload = {
            name: goalName.trim(),
            icon: goalIcon.trim() || '🎯',
            iconUrl: goalIconUrl || undefined,
            targetAmount: toDecimal(goalTarget).toFixed(2),
            savedAmount: toDecimal(goalSaved || '0').toFixed(2),
            targetDate: goalDate || undefined,
            updatedAt: Date.now(),
          };
          if (editingGoal?.id) {
            await db.goals.update(editingGoal.id, payload);
          } else {
            await db.goals.add({ ...payload, status: 'active', createdAt: Date.now() });
          }
          setShowGoalSheet(false);
        }}
      >
        <div className="grid grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">Icon</label>
            <input
              type="text"
              maxLength={4}
              value={goalIcon}
              onChange={(e) => setGoalIcon(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-center text-base focus:outline-none focus:border-[#1B4332]"
            />
          </div>
          <div className="col-span-3">
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">Goal Name</label>
            <input
              type="text"
              placeholder="e.g., Emergency Fund"
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Target Amount (₹)
            </label>
            <AmountInput
              value={goalTarget}
              onChange={setGoalTarget}
              placeholder="0.00"
              required
              className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Already Saved (₹)
            </label>
            <AmountInput
              value={goalSaved}
              onChange={setGoalSaved}
              placeholder="0.00"
              className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Icon Link (Optional)
          </label>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0 overflow-hidden">
              {goalIconUrl ? (
                <img src={goalIconUrl} alt="Goal icon" className="w-full h-full object-cover" />
              ) : (
                <span className="text-base">{goalIcon || '🎯'}</span>
              )}
            </div>
            <input
              type="url"
              placeholder={compressingGoalIcon ? 'Compressing icon...' : 'Paste icon link (optional)'}
              value={goalIconInput}
              onChange={async (e) => {
                const val = e.target.value;
                setGoalIconInput(val);
                const trimmed = val.trim();
                if (!trimmed) {
                  setGoalIconUrl('');
                  return;
                }
                if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:image/')) {
                  setCompressingGoalIcon(true);
                  const compressed = await compressIconFromUrl(trimmed, 64);
                  setGoalIconUrl(compressed);
                  setCompressingGoalIcon(false);
                }
              }}
              className="flex-1 px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">
            Target Date (Optional)
          </label>
          <input
            type="date"
            value={goalDate}
            onChange={(e) => setGoalDate(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
          />
        </div>
      </FormSheet>

      {/* Add / Withdraw Goal Money Sheet */}
      <FormSheet
        isOpen={Boolean(moneyGoal)}
        title={`${moneyMode === 'add' ? 'Add Money' : 'Withdraw'} — ${moneyGoal?.name ?? ''}`}
        submitLabel={moneyMode === 'add' ? 'Add to Goal' : 'Withdraw'}
        onClose={() => setMoneyGoal(null)}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!moneyGoal?.id || !isValidPositiveAmount(moneyAmount)) return;
          await addOrWithdrawGoalMoneyAtomic({
            goalId: moneyGoal.id,
            mode: moneyMode,
            amount: moneyAmount,
            accountId: moneyAccountId || undefined,
            syncBank: moneySyncBank,
            date: new Date().toISOString().slice(0, 10),
          });
          setMoneyGoal(null);
        }}
      >
        <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
          {(['add', 'withdraw'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMoneyMode(m)}
              className={`py-1.5 rounded-full text-xs font-semibold ${
                moneyMode === m ? 'bg-[#FFFFFF] text-[#1C1917]' : 'text-[#78716C]'
              }`}
            >
              {m === 'add' ? 'Add Money' : 'Withdraw'}
            </button>
          ))}
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#78716C] mb-1">Amount (₹)</label>
          <AmountInput
            value={moneyAmount}
            onChange={setMoneyAmount}
            placeholder="0.00"
            required
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none"
          />
        </div>
        <div className="flex items-center justify-between rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] px-3.5 py-2.5">
          <div>
            <p className="text-xs font-semibold text-[#1C1917]">
              {moneyMode === 'add' ? 'Deduct from Bank Account' : 'Credit to Bank Account'}
            </p>
            <p className="text-[11px] text-[#78716C]">Logs as Transfer (budgets unaffected)</p>
          </div>
          <button
            type="button"
            onClick={() => setMoneySyncBank((v) => !v)}
            className={`w-11 h-6 rounded-full transition p-0.5 ${
              moneySyncBank ? 'bg-[#1B4332]' : 'bg-[#E8E3DC]'
            }`}
            aria-label="Toggle bank sync"
          >
            <div
              className={`w-5 h-5 rounded-full bg-[#FFFFFF] transition-transform ${
                moneySyncBank ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
        {moneySyncBank && (
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Bank Account
            </label>
            <select
              value={moneyAccountId}
              onChange={(e) => setMoneyAccountId(Number(e.target.value))}
              required
              className="w-full px-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            >
              <option value={0}>Select account</option>
              {bankAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({formatINR(acc.balance)})
                </option>
              ))}
            </select>
          </div>
        )}
      </FormSheet>

      <ConfirmDialog
        isOpen={Boolean(confirmDeleteGoal)}
        title="Delete Goal?"
        message={`Are you sure you want to delete "${confirmDeleteGoal?.name ?? ''}"?`}
        onConfirm={async () => {
          if (confirmDeleteGoal?.id) {
            const { id, ...restoreData } = confirmDeleteGoal;
            await db.goals.delete(id);
            showUndoToast(`Deleted goal "${confirmDeleteGoal.name}"`, () =>
              db.goals.add(restoreData).then(() => undefined)
            );
          }
          setConfirmDeleteGoal(null);
        }}
        onCancel={() => setConfirmDeleteGoal(null)}
      />
    </div>
  );
}
