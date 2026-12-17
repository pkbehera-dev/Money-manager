import { useState } from 'react';
import Decimal from 'decimal.js';
import { Check, Edit2, PieChart, Trash2 } from 'lucide-react';
import { db, type Budget, type Category, type TransactionRecord } from '../db/schema';
import { formatINR, isValidPositiveAmount, toDecimal } from '../utils/currency';
import { CategoryIcon } from '../utils/icons';

interface BudgetTabProps {
  categories: Category[];
  transactions: TransactionRecord[];
  budgets: Budget[];
  onGoToCategories: () => void;
}

export function BudgetTab({
  categories,
  transactions,
  budgets,
  onGoToCategories,
}: BudgetTabProps) {
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [limitInput, setLimitInput] = useState('');
  const [newCatId, setNewCatId] = useState<number>(0);
  const [newLimit, setNewLimit] = useState('');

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

  const handleSaveLimit = async (categoryId: number) => {
    if (!isValidPositiveAmount(limitInput)) return;
    const existing = budgetMap.get(categoryId);
    const normalized = toDecimal(limitInput).toFixed(2);
    if (existing?.id) {
      await db.budgets.update(existing.id, { limit: normalized, updatedAt: Date.now() });
    } else {
      await db.budgets.add({ categoryId, limit: normalized, updatedAt: Date.now() });
    }
    setEditingCatId(null);
    setLimitInput('');
  };

  const handleRemoveLimit = async (budgetId?: number) => {
    if (!budgetId) return;
    await db.budgets.delete(budgetId);
  };

  const handleAddBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCatId = newCatId || expenseCategories[0]?.id;
    if (!targetCatId || !isValidPositiveAmount(newLimit)) return;
    const existing = budgetMap.get(targetCatId);
    const normalized = toDecimal(newLimit).toFixed(2);
    if (existing?.id) {
      await db.budgets.update(existing.id, { limit: normalized, updatedAt: Date.now() });
    } else {
      await db.budgets.add({ categoryId: targetCatId, limit: normalized, updatedAt: Date.now() });
    }
    setNewLimit('');
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-[#1C1917]">Monthly Budgets</h1>
          <p className="text-xs text-[#78716C]">
            Tracking expenses for {new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' })}
          </p>
        </div>
      </div>

      {expenseCategories.length === 0 ? (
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
        <div className="space-y-4">
          {/* Add Budget Form: For (choose from category) + Monthly limit amount */}
          <form
            onSubmit={handleAddBudget}
            className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3"
          >
            <p className="text-sm font-semibold text-[#1C1917]">Set Monthly Budget</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#78716C] mb-1">
                  For (Category)
                </label>
                <select
                  value={newCatId || expenseCategories[0]?.id || 0}
                  onChange={(e) => setNewCatId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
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
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={newLimit}
                  onChange={(e) => setNewLimit(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
            >
              Save Budget Limit
            </button>
          </form>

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
            const isEditing = editingCatId === catId;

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
                    {!isEditing && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(catId);
                            setLimitInput(budget?.limit ?? '');
                          }}
                          className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                          aria-label="Set budget limit"
                        >
                          <Edit2 size={15} />
                        </button>
                        {budget?.id && (
                          <button
                            type="button"
                            onClick={() => handleRemoveLimit(budget.id)}
                            className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
                            aria-label="Remove budget limit"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {isEditing && (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      inputMode="decimal"
                      placeholder="Monthly limit (₹)"
                      value={limitInput}
                      onChange={(e) => setLimitInput(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveLimit(catId)}
                      className="p-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5]"
                      aria-label="Save limit"
                    >
                      <Check size={18} />
                    </button>
                  </div>
                )}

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
        </div>
      )}
    </div>
  );
}
