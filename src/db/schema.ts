import Dexie, { type Table } from 'dexie';
import Decimal from 'decimal.js';
import { addAmount, subtractAmount, toDecimal } from '../utils/currency';

export type AccountType = 'Bank' | 'Cash' | 'Credit Card' | 'Loan' | 'Others';
export type CategoryType = 'Income' | 'Expense';
export type TransactionType = 'Income' | 'Expense' | 'Transfer';

export interface Account {
  id?: number;
  name: string;
  type: AccountType;
  last4?: string;
  iconUrl?: string;
  archived?: boolean;
  balance: string;
  cardLimit?: string;
  statementDay?: number;
  dueDate?: number;
  // Loan fields
  principal?: string;
  disbursementAccountId?: number;
  interestRate?: string;
  tenureMonths?: number;
  firstEmiDate?: string;
  monthlyEmi?: string;
  createdAt: number;
}

export interface Category {
  id?: number;
  name: string;
  type: CategoryType;
  color: string;
  icon: string;
}

export interface TransactionRecord {
  id?: number;
  type: TransactionType;
  amount: string;
  fee?: string;
  categoryId?: number;
  accountId: number;
  toAccountId?: number;
  payee?: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  note?: string;
  investmentId?: number;
  goalId?: number;
  externalDir?: 'in' | 'out'; // 'in' = into investment/goal (bank outflow), 'out' = back to bank (bank inflow)
  createdAt: number;
}

export type BudgetPeriod = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';

export interface Budget {
  id?: number;
  categoryId: number;
  limit: string;
  period?: BudgetPeriod; // defaults to 'Monthly' for existing records
  updatedAt: number;
}

export interface LentBorrowedRecord {
  id?: number;
  type: 'Lent' | 'Borrowed';
  person: string;
  amount: string;
  date: string; // YYYY-MM-DD
  note?: string;
  settled?: boolean;
  createdAt: number;
}

export type RecurringFrequency = 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly' | 'Yearly';

export type InvestmentType = 'Mutual Fund' | 'FD' | 'EPF';
export type CompoundingFrequency = 'Quarterly' | 'Monthly' | 'Half-Yearly' | 'Yearly';

export interface EpfHistoryEntry {
  date: string; // YYYY-MM-DD
  total: string;
  employee: string;
  employer: string;
  totalDelta?: string;
  kind: 'initial' | 'balance' | 'shares' | 'both';
  updatedAt: number;
}

export interface InvestmentRecord {
  id?: number;
  type: InvestmentType;
  name: string;
  status?: 'active' | 'closed';
  investedAmount: string;
  currentValue: string;
  balanceAsOf?: string;
  // Mutual Fund / SIP fields
  categoryTag?: string;
  mfMode?: 'SIP' | 'Lumpsum';
  monthlySipAmount?: string;
  sipDay?: number;
  lastAutoSipDate?: string;
  units?: string;
  nav?: string;
  // FD fields
  interestRate?: string;
  startDate?: string;
  tenureMonths?: number;
  compounding?: CompoundingFrequency;
  maturityDate?: string;
  maturityValue?: string;
  // EPF fields
  monthlyEmployee?: string;
  monthlyEmployer?: string;
  epfHistory?: EpfHistoryEntry[];
  // Shared
  sourceAccountId?: number;
  createdAt: number;
  updatedAt: number;
}

export interface GoalRecord {
  id?: number;
  name: string;
  icon?: string;
  iconUrl?: string;
  targetAmount: string;
  savedAmount: string;
  targetDate?: string;
  linkedAccountId?: number;
  color?: string;
  status?: 'active' | 'completed';
  createdAt: number;
  updatedAt: number;
}

export interface RecurringRecord {
  id?: number;
  type: TransactionType;
  name: string;
  amount: string;
  categoryId?: number;
  accountId: number;
  toAccountId?: number;
  frequency: RecurringFrequency;
  nextDate: string; // YYYY-MM-DD
  autoExecute: boolean;
  note?: string;
  createdAt: number;
}

export const SCHEMA_VERSION = 5;

export class MoneyManagerDB extends Dexie {
  accounts!: Table<Account, number>;
  categories!: Table<Category, number>;
  transactions!: Table<TransactionRecord, number>;
  budgets!: Table<Budget, number>;
  lentBorrowed!: Table<LentBorrowedRecord, number>;
  recurring!: Table<RecurringRecord, number>;
  investments!: Table<InvestmentRecord, number>;
  goals!: Table<GoalRecord, number>;

  constructor() {
    super('MoneyManagerDB');
    this.version(1).stores({
      accounts: '++id, name, type, createdAt',
      categories: '++id, name, type',
      transactions: '++id, type, categoryId, accountId, toAccountId, date, createdAt',
      budgets: '++id, &categoryId',
    });
    this.version(2).stores({
      accounts: '++id, name, type, createdAt',
      categories: '++id, name, type',
      transactions: '++id, type, categoryId, accountId, toAccountId, date, createdAt',
      budgets: '++id, &categoryId',
      lentBorrowed: '++id, type, person, date, createdAt',
    });
    this.version(3).stores({
      accounts: '++id, name, type, createdAt',
      categories: '++id, name, type',
      transactions: '++id, type, categoryId, accountId, toAccountId, date, createdAt',
      budgets: '++id, &categoryId',
      lentBorrowed: '++id, type, person, date, createdAt',
      recurring: '++id, type, nextDate, autoExecute, createdAt',
    });
    this.version(SCHEMA_VERSION).stores({
      accounts: '++id, name, type, createdAt',
      categories: '++id, name, type',
      transactions: '++id, type, categoryId, accountId, toAccountId, date, createdAt',
      budgets: '++id, &categoryId',
      lentBorrowed: '++id, type, person, date, createdAt',
      recurring: '++id, type, nextDate, autoExecute, createdAt',
      investments: '++id, type, name, createdAt',
      goals: '++id, name, status, createdAt',
    });
  }
}

export const db = new MoneyManagerDB();

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
    try {
      return await navigator.storage.persist();
    } catch {
      return false;
    }
  }
  return false;
}

export const SYSTEM_CATEGORIES: Omit<Category, 'id'>[] = [
  { name: 'Loan & EMI', type: 'Expense', color: '#C2410C', icon: 'card' },
  { name: 'Fees', type: 'Expense', color: '#64748b', icon: 'wallet' },
  { name: 'Loans', type: 'Income', color: '#15803D', icon: 'trending' },
  { name: 'FD Interest', type: 'Income', color: '#15803D', icon: 'trending' },
];

export function isSystemCategory(cat: Category): boolean {
  return SYSTEM_CATEGORIES.some(
    (s) => s.type === cat.type && s.name.toLowerCase() === cat.name.trim().toLowerCase()
  );
}

let systemCatPromise: Promise<void> | null = null;

export async function ensureSystemCategories(): Promise<void> {
  if (systemCatPromise) return systemCatPromise;
  systemCatPromise = (async () => {
    const existing = await db.categories.toArray();
    const seen = new Set<string>();
    const duplicateIds: number[] = [];

    for (const c of existing) {
      const key = `${c.type}:${c.name.trim().toLowerCase()}`;
      if (seen.has(key)) {
        if (c.id !== undefined) duplicateIds.push(c.id);
      } else {
        seen.add(key);
      }
    }

    if (duplicateIds.length > 0) {
      await db.categories.bulkDelete(duplicateIds);
    }

    for (const sysCat of SYSTEM_CATEGORIES) {
      const key = `${sysCat.type}:${sysCat.name.toLowerCase()}`;
      if (!seen.has(key)) {
        await db.categories.add(sysCat);
        seen.add(key);
      }
    }
  })().finally(() => {
    systemCatPromise = null;
  });
  return systemCatPromise;
}

export function isLiabilityAccount(type: AccountType | string): boolean {
  const normalized = String(type ?? '').trim().toLowerCase();
  return normalized === 'credit card' || normalized === 'loan';
}

export function applyAccountDelta(
  account: Account,
  signedCashDelta: string,
  reverse = false
): string {
  // signedCashDelta > 0 for inflows (Income / Transfer IN), < 0 for outflows (Expense / Transfer OUT).
  // For liability accounts (Credit Card / Loan), balance stores Amount Owed, so signs invert:
  // spending increases owed, repayments/refunds decrease owed.
  const delta = toDecimal(signedCashDelta);
  const effect = isLiabilityAccount(account.type) ? delta.negated() : delta;
  const finalEffect = reverse ? effect.negated() : effect;
  return toDecimal(account.balance).plus(finalEffect).toFixed(2);
}

async function applyTransactionEffect(
  tx: Omit<TransactionRecord, 'id' | 'createdAt'>,
  reverse = false
): Promise<void> {
  const amount = toDecimal(tx.amount).toFixed(2);
  const fee = tx.fee ? toDecimal(tx.fee).toFixed(2) : '0.00';
  const srcAccount = await db.accounts.get(tx.accountId);
  if (!srcAccount) {
    throw new Error('Source account not found.');
  }

  if (tx.type === 'Income') {
    const newBal = applyAccountDelta(srcAccount, amount, reverse);
    await db.accounts.update(srcAccount.id!, { balance: newBal });
  } else if (tx.type === 'Expense') {
    const newBal = applyAccountDelta(srcAccount, toDecimal(amount).negated().toFixed(2), reverse);
    await db.accounts.update(srcAccount.id!, { balance: newBal });
  } else if (tx.type === 'Transfer') {
    if (!tx.toAccountId) {
      // Single-account external transfer (Goal / Investment / FD principal).
      // Reverse or apply both the source account side AND linked investment/goal when present.
      const totalOut = addAmount(amount, fee);
      const isBackToBank =
        tx.externalDir === 'out' ||
        (!tx.externalDir &&
          Boolean(tx.note) &&
          /withdrawal|principal|refund|return/i.test(tx.note!));
      const signedDelta = isBackToBank
        ? toDecimal(amount).toFixed(2)
        : toDecimal(totalOut).negated().toFixed(2);
      const newSrcBal = applyAccountDelta(srcAccount, signedDelta, reverse);
      await db.accounts.update(srcAccount.id!, { balance: newSrcBal });

      // Revert/apply linked Investment if available (explicit ID or legacy note match)
      let targetInvId = tx.investmentId;
      if (!targetInvId && tx.note) {
        const m = tx.note.match(/^(?:Investment|MF Withdrawal|SIP|SIP Auto-Debit|FD Principal):\s*(.+)$/i);
        if (m) {
          const matchName = m[1].trim().toLowerCase();
          const invMatch = await db.investments
            .filter((i) => i.name.trim().toLowerCase() === matchName)
            .first();
          targetInvId = invMatch?.id;
        }
      }
      if (targetInvId) {
        const inv = await db.investments.get(targetInvId);
        if (inv) {
          const invDelta = isBackToBank
            ? toDecimal(amount).negated()
            : toDecimal(amount);
          const finalInvDelta = reverse ? invDelta.negated() : invDelta;
          const nextCurrent = Decimal.max(0, toDecimal(inv.currentValue).plus(finalInvDelta)).toFixed(2);
          const updatePatch: Partial<InvestmentRecord> = {
            currentValue: nextCurrent,
            updatedAt: Date.now(),
          };
          if (!isBackToBank) {
            updatePatch.investedAmount = Decimal.max(
              0,
              toDecimal(inv.investedAmount).plus(finalInvDelta)
            ).toFixed(2);
          }
          await db.investments.update(inv.id!, updatePatch);
        }
      }

      // Revert/apply linked Goal if available
      let targetGoalId = tx.goalId;
      if (!targetGoalId && tx.note) {
        const gm = tx.note.match(/^Goal\s+(?:Contribution|Withdrawal):\s*(.+)$/i);
        if (gm) {
          const matchName = gm[1].trim().toLowerCase();
          const goalMatch = await db.goals
            .filter((g) => g.name.trim().toLowerCase() === matchName)
            .first();
          targetGoalId = goalMatch?.id;
        }
      }
      if (targetGoalId) {
        const goal = await db.goals.get(targetGoalId);
        if (goal) {
          const goalDelta = isBackToBank
            ? toDecimal(amount).negated()
            : toDecimal(amount);
          const finalGoalDelta = reverse ? goalDelta.negated() : goalDelta;
          const nextSaved = Decimal.max(0, toDecimal(goal.savedAmount).plus(finalGoalDelta)).toFixed(2);
          await db.goals.update(goal.id!, {
            savedAmount: nextSaved,
            updatedAt: Date.now(),
          });
        }
      }
      return;
    }
    if (tx.toAccountId === tx.accountId) {
      throw new Error('Source and destination accounts must be different.');
    }
    const destAccount = await db.accounts.get(tx.toAccountId);
    if (!destAccount) {
      throw new Error('Destination account not found.');
    }

    const totalOut = addAmount(amount, fee);
    const newSrcBal = applyAccountDelta(srcAccount, toDecimal(totalOut).negated().toFixed(2), reverse);
    const newDestBal = applyAccountDelta(destAccount, amount, reverse);

    await db.accounts.update(srcAccount.id!, { balance: newSrcBal });
    await db.accounts.update(destAccount.id!, { balance: newDestBal });
  }
}

export async function addTransactionAtomic(
  input: Omit<TransactionRecord, 'id' | 'createdAt'>
): Promise<number> {
  return db.transaction(
    'rw',
    [db.accounts, db.categories, db.transactions, db.investments, db.goals],
    async () => {
    const normalized: Omit<TransactionRecord, 'id' | 'createdAt'> = {
      ...input,
      amount: toDecimal(input.amount).toFixed(2),
      fee: input.fee ? toDecimal(input.fee).toFixed(2) : undefined,
    };
    await applyTransactionEffect(normalized, false);
    const txId = await db.transactions.add({
      ...normalized,
      createdAt: Date.now(),
    });

    // If Transfer has a fee > 0, log an Expense transaction under "Fees" category
    if (normalized.type === 'Transfer' && normalized.fee && toDecimal(normalized.fee).greaterThan(0)) {
      let feesCat = await db.categories
        .filter((c) => c.type === 'Expense' && c.name.toLowerCase() === 'fees')
        .first();
      let feesCatId = feesCat?.id;
      if (!feesCatId) {
        feesCatId = await db.categories.add({
          name: 'Fees',
          type: 'Expense',
          color: '#64748b',
          icon: 'wallet',
        });
      }
      await db.transactions.add({
        type: 'Expense',
        amount: normalized.fee,
        categoryId: feesCatId,
        accountId: normalized.accountId,
        date: normalized.date,
        time: normalized.time,
        note: normalized.note ? `Transfer fee (${normalized.note})` : 'Transfer fee',
        createdAt: Date.now() + 1,
      });
    }

    return txId;
  });
}

export async function updateTransactionAtomic(
  id: number,
  input: Omit<TransactionRecord, 'id' | 'createdAt'>
): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.transactions, db.investments, db.goals],
    async () => {
    const existing = await db.transactions.get(id);
    if (!existing) {
      throw new Error('Transaction not found.');
    }
    await applyTransactionEffect(existing, true);
    const normalized: Omit<TransactionRecord, 'id' | 'createdAt'> = {
      ...input,
      amount: toDecimal(input.amount).toFixed(2),
      fee: input.fee ? toDecimal(input.fee).toFixed(2) : undefined,
    };
    await applyTransactionEffect(normalized, false);
    await db.transactions.update(id, normalized);
  });
}

export async function deleteTransactionAtomic(id: number): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.transactions, db.investments, db.goals],
    async () => {
    const existing = await db.transactions.get(id);
    if (!existing) {
      throw new Error('Transaction not found.');
    }
    await applyTransactionEffect(existing, true);
    await db.transactions.delete(id);
  });
}

export async function deleteAccountAtomic(accountId: number): Promise<void> {
  await db.transaction('rw', db.accounts, db.transactions, async () => {
    await db.transactions
      .filter((t) => t.accountId === accountId || t.toAccountId === accountId)
      .delete();
    await db.accounts.delete(accountId);
  });
}

export async function deleteCategoryAtomic(categoryId: number): Promise<void> {
  await db.transaction('rw', db.categories, db.budgets, db.transactions, async () => {
    await db.budgets.where('categoryId').equals(categoryId).delete();
    await db.transactions
      .where('categoryId')
      .equals(categoryId)
      .modify({ categoryId: undefined });
    await db.categories.delete(categoryId);
  });
}

export async function createLoanAccountAtomic(
  loanInput: Omit<Account, 'id' | 'createdAt'>,
  netDisbursed: string
): Promise<number> {
  return db.transaction(
    'rw',
    [db.accounts, db.categories, db.transactions, db.investments, db.goals],
    async () => {
    const loanId = await db.accounts.add({
      ...loanInput,
      createdAt: Date.now(),
    });

    if (loanInput.disbursementAccountId) {
      const bankAcc = await db.accounts.get(loanInput.disbursementAccountId);
      if (bankAcc) {
        await db.accounts.update(bankAcc.id!, {
          balance: addAmount(bankAcc.balance, netDisbursed),
        });

        // Log Income transaction under "Loans" category
        let loansIncomeCat = await db.categories
          .filter((c) => c.type === 'Income' && c.name.toLowerCase() === 'loans')
          .first();
        let loansIncomeCatId = loansIncomeCat?.id;
        if (!loansIncomeCatId) {
          loansIncomeCatId = await db.categories.add({
            name: 'Loans',
            type: 'Income',
            color: '#15803D',
            icon: 'trending',
          });
        }
        const today = new Date().toISOString().slice(0, 10);
        const nowTime = new Date().toTimeString().slice(0, 5);
        await db.transactions.add({
          type: 'Income',
          amount: toDecimal(netDisbursed).toFixed(2),
          categoryId: loansIncomeCatId,
          accountId: bankAcc.id!,
          payee: loanInput.name,
          date: today,
          time: nowTime,
          note: `Loan disbursed: ${loanInput.name}`,
          createdAt: Date.now(),
        });
      }
    }
    return loanId;
  });
}

export async function payLoanEmiAtomic(params: {
  loanAccountId: number;
  fromAccountId: number;
  amount: string;
  date: string;
  note?: string;
}): Promise<void> {
  const { loanAccountId, fromAccountId, amount, date, note } = params;
  const emiAmt = toDecimal(amount).toFixed(2);

  await db.transaction('rw', db.accounts, db.categories, db.transactions, async () => {
    const loanAcc = await db.accounts.get(loanAccountId);
    const fromAcc = await db.accounts.get(fromAccountId);
    if (!loanAcc || !fromAcc) {
      throw new Error('Loan or source account not found.');
    }

    // Ensure "Loan & EMI" Expense category exists
    let loanCat = await db.categories
      .filter((c) => c.type === 'Expense' && c.name.toLowerCase() === 'loan & emi')
      .first();

    let loanCatId = loanCat?.id;
    if (!loanCatId) {
      loanCatId = await db.categories.add({
        name: 'Loan & EMI',
        type: 'Expense',
        color: '#C2410C',
        icon: 'card',
      });
    }

    // Deduct EMI from source account (increases owed if paid via Credit Card)
    await db.accounts.update(fromAcc.id!, {
      balance: applyAccountDelta(fromAcc, toDecimal(emiAmt).negated().toFixed(2)),
    });

    // Reduce remaining loan balance
    const newLoanBal = toDecimal(loanAcc.balance).minus(toDecimal(emiAmt));
    await db.accounts.update(loanAcc.id!, {
      balance: (newLoanBal.isNegative() ? toDecimal(0) : newLoanBal).toFixed(2),
    });

    // Record Expense transaction under "Loan & EMI"
    await db.transactions.add({
      type: 'Expense',
      amount: emiAmt,
      categoryId: loanCatId,
      accountId: fromAccountId,
      payee: loanAcc.name,
      date,
      time: new Date().toTimeString().slice(0, 5),
      note: note?.trim() || `EMI payment for ${loanAcc.name}`,
      createdAt: Date.now(),
    });
  });
}

export async function eraseAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.categories, db.transactions, db.budgets, db.lentBorrowed, db.recurring, db.investments, db.goals],
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.lentBorrowed.clear(),
        db.recurring.clear(),
        db.investments.clear(),
        db.goals.clear(),
      ]);
      for (const sysCat of SYSTEM_CATEGORIES) {
        await db.categories.add(sysCat);
      }
    }
  );
}

export async function addOrWithdrawGoalMoneyAtomic(params: {
  goalId: number;
  mode: 'add' | 'withdraw';
  amount: string;
  accountId?: number;
  syncBank: boolean;
  date: string;
  note?: string;
}): Promise<void> {
  const { goalId, mode, amount, accountId, syncBank, date, note } = params;
  const amt = toDecimal(amount);
  if (amt.lessThanOrEqualTo(0)) return;

  await db.transaction('rw', [db.goals, db.accounts, db.transactions], async () => {
    const goal = await db.goals.get(goalId);
    if (!goal) throw new Error('Goal not found.');

    const currentSaved = toDecimal(goal.savedAmount);
    const nextSaved =
      mode === 'add'
        ? currentSaved.plus(amt)
        : Decimal.max(0, currentSaved.minus(amt));

    await db.goals.update(goalId, {
      savedAmount: nextSaved.toFixed(2),
      updatedAt: Date.now(),
    });

    if (syncBank && accountId) {
      const bankAcc = await db.accounts.get(accountId);
      if (bankAcc) {
        const amtStr = amt.toFixed(2);
        await db.accounts.update(bankAcc.id!, {
          balance:
            mode === 'add'
              ? subtractAmount(bankAcc.balance, amtStr)
              : addAmount(bankAcc.balance, amtStr),
        });
        await db.transactions.add({
          type: 'Transfer',
          amount: amtStr,
          accountId: bankAcc.id!,
          date,
          time: new Date().toTimeString().slice(0, 5),
          note: note?.trim() || `Goal ${mode === 'add' ? 'Contribution' : 'Withdrawal'}: ${goal.name}`,
          goalId: goal.id,
          externalDir: mode === 'add' ? 'in' : 'out',
          createdAt: Date.now(),
        });
      }
    }
  });
}

export async function addInvestmentAtomic(
  input: Omit<InvestmentRecord, 'id' | 'createdAt' | 'updatedAt'>,
  deductFromBank: boolean
): Promise<number> {
  return db.transaction('rw', [db.investments, db.accounts, db.transactions], async () => {
    const now = Date.now();
    const id = await db.investments.add({
      ...input,
      createdAt: now,
      updatedAt: now,
    });

    if (deductFromBank && input.sourceAccountId && toDecimal(input.investedAmount).greaterThan(0)) {
      const bankAcc = await db.accounts.get(input.sourceAccountId);
      if (bankAcc) {
        const amt = toDecimal(input.investedAmount).toFixed(2);
        await db.accounts.update(bankAcc.id!, {
          balance: subtractAmount(bankAcc.balance, amt),
        });
        await db.transactions.add({
          type: 'Transfer',
          amount: amt,
          accountId: bankAcc.id!,
          date: new Date().toISOString().slice(0, 10),
          time: new Date().toTimeString().slice(0, 5),
          note: `Investment: ${input.name}`,
          investmentId: id,
          externalDir: 'in',
          createdAt: now,
        });
      }
    }
    return id;
  });
}

export async function withdrawMutualFundAtomic(params: {
  investmentId: number;
  amount: string;
  toAccountId?: number;
  date: string;
  note?: string;
}): Promise<void> {
  const { investmentId, amount, toAccountId, date, note } = params;
  const withdrawAmt = toDecimal(amount);
  if (withdrawAmt.lessThanOrEqualTo(0)) return;

  await db.transaction('rw', [db.investments, db.accounts, db.transactions], async () => {
    const inv = await db.investments.get(investmentId);
    if (!inv) throw new Error('Investment not found.');

    const current = toDecimal(inv.currentValue);
    const actualWithdraw = Decimal.min(current, withdrawAmt);
    const newCurrent = Decimal.max(0, current.minus(actualWithdraw)).toFixed(2);

    await db.investments.update(investmentId, {
      currentValue: newCurrent,
      updatedAt: Date.now(),
    });

    if (toAccountId && actualWithdraw.greaterThan(0)) {
      const bankAcc = await db.accounts.get(toAccountId);
      if (bankAcc) {
        const amtStr = actualWithdraw.toFixed(2);
        await db.accounts.update(bankAcc.id!, {
          balance: addAmount(bankAcc.balance, amtStr),
        });
        await db.transactions.add({
          type: 'Transfer',
          amount: amtStr,
          accountId: bankAcc.id!,
          date,
          time: new Date().toTimeString().slice(0, 5),
          note: note?.trim() || `MF Withdrawal: ${inv.name}`,
          investmentId: inv.id,
          externalDir: 'out',
          createdAt: Date.now(),
        });
      }
    }
  });
}

export async function closeFdAtomic(params: {
  investmentId: number;
  payoutAmount: string;
  toAccountId: number;
  date: string;
  note?: string;
}): Promise<void> {
  const { investmentId, payoutAmount, toAccountId, date, note } = params;
  const payout = toDecimal(payoutAmount);

  await db.transaction('rw', [db.investments, db.accounts, db.categories, db.transactions], async () => {
    const inv = await db.investments.get(investmentId);
    if (!inv) throw new Error('FD not found.');
    const bankAcc = await db.accounts.get(toAccountId);
    if (!bankAcc) throw new Error('Destination bank account not found.');

    const principal = toDecimal(inv.investedAmount);
    const principalReturn = Decimal.min(principal, payout);
    const interestEarned = Decimal.max(0, payout.minus(principal));

    await db.investments.update(investmentId, {
      status: 'closed',
      currentValue: '0.00',
      updatedAt: Date.now(),
    });

    await db.accounts.update(bankAcc.id!, {
      balance: addAmount(bankAcc.balance, payout.toFixed(2)),
    });

    const nowTime = new Date().toTimeString().slice(0, 5);
    if (principalReturn.greaterThan(0)) {
      await db.transactions.add({
        type: 'Transfer',
        amount: principalReturn.toFixed(2),
        accountId: bankAcc.id!,
        date,
        time: nowTime,
        note: note?.trim() || `FD Principal: ${inv.name}`,
        createdAt: Date.now(),
      });
    }

    if (interestEarned.greaterThan(0)) {
      let fdIntCat = await db.categories
        .filter((c) => c.type === 'Income' && c.name.toLowerCase() === 'fd interest')
        .first();
      let fdIntCatId = fdIntCat?.id;
      if (!fdIntCatId) {
        fdIntCatId = await db.categories.add({
          name: 'FD Interest',
          type: 'Income',
          color: '#15803D',
          icon: 'trending',
        });
      }
      await db.transactions.add({
        type: 'Income',
        amount: interestEarned.toFixed(2),
        categoryId: fdIntCatId,
        accountId: bankAcc.id!,
        payee: inv.name,
        date,
        time: nowTime,
        note: `FD Interest: ${inv.name}`,
        createdAt: Date.now() + 1,
      });
    }
  });
}

let sipPromise: Promise<void> | null = null;

export async function processDueInvestments(): Promise<void> {
  if (sipPromise) return sipPromise;
  sipPromise = (async () => {
    const now = new Date();
    const currentMonth = now.toISOString().slice(0, 7); // YYYY-MM
    const todayDay = now.getDate();
    const todayStr = now.toISOString().slice(0, 10);

    const mfs = await db.investments
      .filter(
        (inv) =>
          inv.type === 'Mutual Fund' &&
          Boolean(inv.sourceAccountId) &&
          Boolean(inv.sipDay) &&
          toDecimal(inv.monthlySipAmount).greaterThan(0)
      )
      .toArray();

    for (const mf of mfs) {
      if (!mf.id || !mf.sourceAccountId || !mf.sipDay) continue;
      if (todayDay < mf.sipDay) continue;
      if (mf.lastAutoSipDate && mf.lastAutoSipDate.startsWith(currentMonth)) continue;

      const sipAmt = toDecimal(mf.monthlySipAmount).toFixed(2);
      await db.transaction('rw', [db.investments, db.accounts, db.transactions], async () => {
        const bankAcc = await db.accounts.get(mf.sourceAccountId!);
        if (!bankAcc) return;

        await db.accounts.update(bankAcc.id!, {
          balance: subtractAmount(bankAcc.balance, sipAmt),
        });

        await db.transactions.add({
          type: 'Transfer',
          amount: sipAmt,
          accountId: bankAcc.id!,
          date: todayStr,
          time: '09:00',
          note: `SIP Auto-Debit: ${mf.name}`,
          createdAt: Date.now(),
        });

        await db.investments.update(mf.id!, {
          investedAmount: addAmount(mf.investedAmount, sipAmt),
          currentValue: addAmount(mf.currentValue, sipAmt),
          lastAutoSipDate: todayStr,
          updatedAt: Date.now(),
        });
      });
    }
  })().finally(() => {
    sipPromise = null;
  });
  return sipPromise;
}

function advanceRecurringDate(dateStr: string, freq: RecurringFrequency): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  if (freq === 'Daily') d.setDate(d.getDate() + 1);
  else if (freq === 'Weekly') d.setDate(d.getDate() + 7);
  else if (freq === 'Monthly') d.setMonth(d.getMonth() + 1);
  else if (freq === 'Quarterly') d.setMonth(d.getMonth() + 3);
  else if (freq === 'Yearly') d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

let recurringPromise: Promise<void> | null = null;

export async function processDueRecurring(): Promise<void> {
  if (recurringPromise) return recurringPromise;
  recurringPromise = (async () => {
    const today = new Date().toISOString().slice(0, 10);
    const items = await db.recurring.filter((r) => r.autoExecute && r.nextDate <= today).toArray();
    for (const item of items) {
      let current = item.nextDate;
      while (current <= today) {
        try {
          await addTransactionAtomic({
            type: item.type,
            amount: item.amount,
            categoryId: item.type === 'Transfer' ? undefined : item.categoryId,
            accountId: item.accountId,
            toAccountId: item.type === 'Transfer' ? item.toAccountId : undefined,
            payee: item.type === 'Transfer' ? undefined : item.name,
            date: current,
            time: '09:00',
            note: item.note ? `${item.name} — ${item.note}` : item.name,
          });
        } catch {
          break;
        }
        current = advanceRecurringDate(current, item.frequency);
      }
      if (item.id && current !== item.nextDate) {
        await db.recurring.update(item.id, { nextDate: current });
      }
    }
  })().finally(() => {
    recurringPromise = null;
  });
  return recurringPromise;
}

export async function loadSampleData(): Promise<void> {
  await eraseAllData();
  const now = new Date();
  const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
  const addDays = (base: Date, days: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d;
  };
  const ym = (monthsAgo: number, day: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - monthsAgo, day);
    return fmtDate(d);
  };

  await db.transaction(
    'rw',
    [db.accounts, db.categories, db.transactions, db.budgets, db.lentBorrowed, db.recurring, db.investments, db.goals],
    async () => {
      const salaryCat = await db.categories.add({ name: 'Salary', type: 'Income', color: '#15803D', icon: 'briefcase' });
      const freelanceCat = await db.categories.add({ name: 'Freelance', type: 'Income', color: '#06b6d4', icon: 'sparkles' });
      const groceriesCat = await db.categories.add({ name: 'Groceries', type: 'Expense', color: '#10b981', icon: 'shopping' });
      const diningCat = await db.categories.add({ name: 'Dining & Coffee', type: 'Expense', color: '#f97316', icon: 'utensils' });
      const rentCat = await db.categories.add({ name: 'Rent', type: 'Expense', color: '#8b5cf6', icon: 'home' });
      const utilCat = await db.categories.add({ name: 'Utilities', type: 'Expense', color: '#3b82f6', icon: 'utilities' });
      const fuelCat = await db.categories.add({ name: 'Fuel & Transport', type: 'Expense', color: '#f59e0b', icon: 'car' });
      const loanEmiCat = (await db.categories.filter((c) => c.name === 'Loan & EMI').first())?.id;

      const hdfcId = await db.accounts.add({
        name: 'HDFC Savings',
        type: 'Bank',
        last4: '4821',
        balance: '0.00',
        createdAt: Date.now(),
      });
      const sbiId = await db.accounts.add({
        name: 'SBI Savings',
        type: 'Bank',
        last4: '7319',
        balance: '0.00',
        createdAt: Date.now(),
      });
      const walletId = await db.accounts.add({
        name: 'Amazon Pay Wallet',
        type: 'Others',
        balance: '0.00',
        createdAt: Date.now(),
      });
      const dueDay = addDays(now, 4).getDate();
      const stmtDay = addDays(now, -10).getDate();
      const axisCardId = await db.accounts.add({
        name: 'Axis Ace Card',
        type: 'Credit Card',
        last4: '9012',
        balance: '32000.00',
        cardLimit: '100000.00',
        statementDay: stmtDay,
        dueDate: dueDay,
        createdAt: Date.now(),
      });

      const firstEmiDay = addDays(now, 2).getDate();
      const firstEmiDate = ym(2, firstEmiDay);
      await db.accounts.add({
        name: 'Home Renovation Loan',
        type: 'Loan',
        balance: '181440.00',
        principal: '200000.00',
        disbursementAccountId: hdfcId,
        interestRate: '10.50',
        tenureMonths: 24,
        firstEmiDate,
        monthlyEmi: '9280.00',
        createdAt: Date.now(),
      });

      const txs: Omit<TransactionRecord, 'id'>[] = [];
      const pushTx = (tx: Omit<TransactionRecord, 'id' | 'createdAt'>, offsetMs = 0) => {
        txs.push({ ...tx, createdAt: Date.now() - offsetMs });
      };

      for (const m of [2, 1, 0]) {
        pushTx({ type: 'Income', amount: '85000.00', categoryId: salaryCat, accountId: hdfcId, payee: 'TechCorp India', date: ym(m, 1), time: '10:00', note: 'Monthly Salary' }, m * 100000 + 100);
        pushTx({ type: 'Income', amount: '12000.00', categoryId: freelanceCat, accountId: sbiId, payee: 'Design Client', date: ym(m, 12), time: '15:30', note: 'UI Consulting' }, m * 100000 + 200);
        pushTx({ type: 'Expense', amount: '22000.00', categoryId: rentCat, accountId: hdfcId, payee: 'Landlord', date: ym(m, 3), time: '09:30', note: 'Apartment Rent' }, m * 100000 + 300);
        pushTx({ type: 'Expense', amount: '4200.00', categoryId: groceriesCat, accountId: hdfcId, payee: 'BigBasket', date: ym(m, 5), time: '18:15', note: 'Monthly groceries' }, m * 100000 + 400);
        pushTx({ type: 'Expense', amount: '2600.00', categoryId: groceriesCat, accountId: walletId, payee: 'Blinkit', date: ym(m, 14), time: '19:40', note: 'Fresh produce' }, m * 100000 + 500);
        pushTx({ type: 'Expense', amount: '1850.00', categoryId: diningCat, accountId: hdfcId, payee: 'Third Wave Coffee', date: ym(m, 7), time: '17:00', note: 'Coffee & snacks' }, m * 100000 + 600);
        pushTx({ type: 'Expense', amount: '3400.00', categoryId: diningCat, accountId: walletId, payee: 'Swiggy', date: ym(m, 16), time: '21:10', note: 'Weekend dinner' }, m * 100000 + 700);
        pushTx({ type: 'Expense', amount: '2100.00', categoryId: utilCat, accountId: sbiId, payee: 'BESCOM & Airtel', date: ym(m, 8), time: '11:20', note: 'Electricity & Fiber' }, m * 100000 + 800);
        pushTx({ type: 'Expense', amount: '1800.00', categoryId: fuelCat, accountId: walletId, payee: 'IndianOil', date: ym(m, 11), time: '08:45', note: 'Petrol' }, m * 100000 + 900);
        pushTx({ type: 'Transfer', amount: '8000.00', accountId: hdfcId, toAccountId: walletId, date: ym(m, 4), time: '10:15', note: 'Wallet top-up' }, m * 100000 + 950);
        if (m > 0) {
          pushTx({ type: 'Expense', amount: '9280.00', categoryId: loanEmiCat, accountId: hdfcId, payee: 'Home Renovation Loan', date: ym(m, firstEmiDay), time: '09:00', note: `EMI #${3 - m}` }, m * 100000 + 980);
        }
      }
      // Rich last 7 days spending (lights up Dashboard 7-day chart & Daily/Weekly budgets)
      pushTx({ type: 'Expense', amount: '420.00', categoryId: diningCat, accountId: walletId, payee: 'Swiggy', date: fmtDate(addDays(now, -6)), time: '13:15', note: 'Office lunch' }, 95);
      pushTx({ type: 'Expense', amount: '890.00', categoryId: fuelCat, accountId: walletId, payee: 'HPCL Fuel', date: fmtDate(addDays(now, -5)), time: '09:10', note: 'Bike fuel' }, 90);
      pushTx({ type: 'Expense', amount: '1250.00', categoryId: groceriesCat, accountId: hdfcId, payee: 'DMart', date: fmtDate(addDays(now, -4)), time: '19:00', note: 'Weekly veggies' }, 85);
      pushTx({ type: 'Expense', amount: '6500.00', categoryId: diningCat, accountId: hdfcId, payee: 'Taj Vivanta', date: fmtDate(addDays(now, -2)), time: '20:30', note: 'Family dinner' }, 50);
      pushTx({ type: 'Expense', amount: '1700.00', categoryId: groceriesCat, accountId: sbiId, payee: 'Reliance Fresh', date: fmtDate(addDays(now, -1)), time: '18:00', note: 'Pantry restock' }, 20);
      pushTx({ type: 'Expense', amount: '180.00', categoryId: diningCat, accountId: walletId, payee: 'Chai Point', date: fmtDate(now), time: '10:30', note: 'Morning chai & snacks' }, 10);
      // Post-statement UNBILLED credit card spends (shows Bill ₹24,500 • Unbilled ₹7,500)
      pushTx({ type: 'Expense', amount: '4800.00', categoryId: utilCat, accountId: axisCardId, payee: 'Amazon India', date: fmtDate(addDays(now, -3)), time: '14:20', note: 'Home router (unbilled)' }, 40);
      pushTx({ type: 'Expense', amount: '2700.00', categoryId: diningCat, accountId: axisCardId, payee: 'Zomato Gold', date: fmtDate(addDays(now, -1)), time: '21:05', note: 'Team dinner (unbilled)' }, 15);
      pushTx({ type: 'Transfer', amount: '5000.00', accountId: sbiId, toAccountId: hdfcId, date: fmtDate(addDays(now, -3)), time: '12:00', note: 'Internal transfer' }, 80);

      await db.transactions.bulkAdd(txs);

      const balMap = new Map<number, ReturnType<typeof toDecimal>>([
        [hdfcId, toDecimal(0)],
        [sbiId, toDecimal(0)],
        [walletId, toDecimal(0)],
      ]);
      for (const tx of txs) {
        if (tx.accountId === axisCardId) continue; // Axis Ace balance already includes billed + unbilled
        const amt = toDecimal(tx.amount);
        if (tx.type === 'Income') {
          balMap.set(tx.accountId, (balMap.get(tx.accountId) ?? toDecimal(0)).plus(amt));
        } else if (tx.type === 'Expense') {
          balMap.set(tx.accountId, (balMap.get(tx.accountId) ?? toDecimal(0)).minus(amt));
        } else if (tx.type === 'Transfer' && tx.toAccountId) {
          balMap.set(tx.accountId, (balMap.get(tx.accountId) ?? toDecimal(0)).minus(amt));
          balMap.set(tx.toAccountId, (balMap.get(tx.toAccountId) ?? toDecimal(0)).plus(amt));
        }
      }
      await db.accounts.update(hdfcId, { balance: (balMap.get(hdfcId) ?? toDecimal(0)).toFixed(2) });
      await db.accounts.update(sbiId, { balance: (balMap.get(sbiId) ?? toDecimal(0)).toFixed(2) });
      await db.accounts.update(walletId, { balance: (balMap.get(walletId) ?? toDecimal(0)).toFixed(2) });

      // Showcase all 4 budget periods (Daily, Weekly, Monthly, Yearly)
      await db.budgets.bulkAdd([
        { categoryId: diningCat, limit: '500.00', period: 'Daily', updatedAt: Date.now() },
        { categoryId: groceriesCat, limit: '4000.00', period: 'Weekly', updatedAt: Date.now() },
        { categoryId: utilCat, limit: '6000.00', period: 'Monthly', updatedAt: Date.now() },
        { categoryId: rentCat, limit: '25000.00', period: 'Monthly', updatedAt: Date.now() },
        { categoryId: fuelCat, limit: '24000.00', period: 'Yearly', updatedAt: Date.now() },
      ]);

      const staleDate = fmtDate(addDays(now, -35));
      const fdMatDate = fmtDate(addDays(now, 5));
      await db.investments.bulkAdd([
        {
          type: 'Mutual Fund',
          name: 'Nifty 50 Index SIP',
          categoryTag: 'Large Cap',
          mfMode: 'SIP',
          investedAmount: '45000.00',
          currentValue: '51400.00',
          balanceAsOf: fmtDate(now),
          monthlySipAmount: '5000.00',
          sipDay: 10,
          sourceAccountId: hdfcId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          type: 'Mutual Fund',
          name: 'Flexi Cap Lumpsum',
          categoryTag: 'Flexi Cap',
          mfMode: 'Lumpsum',
          investedAmount: '25000.00',
          currentValue: '24100.00',
          balanceAsOf: staleDate,
          createdAt: Date.now(),
          updatedAt: Date.now() - 35 * 86400000,
        },
        {
          type: 'FD',
          name: 'SBI Tax Saver FD',
          investedAmount: '50000.00',
          currentValue: '50000.00',
          interestRate: '7.10',
          startDate: ym(12, now.getDate()),
          tenureMonths: 12,
          compounding: 'Quarterly',
          maturityDate: fdMatDate,
          maturityValue: '53645.00',
          sourceAccountId: sbiId,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          type: 'EPF',
          name: 'My EPF',
          investedAmount: '142000.00',
          currentValue: '142000.00',
          balanceAsOf: fmtDate(addDays(now, -2)),
          interestRate: '8.25',
          monthlyEmployee: '3600.00',
          monthlyEmployer: '3600.00',
          epfHistory: [
            {
              date: fmtDate(addDays(now, -2)),
              total: '142000.00',
              employee: '3600.00',
              employer: '3600.00',
              totalDelta: '7200.00',
              kind: 'balance',
              updatedAt: Date.now() - 2 * 86400000,
            },
            {
              date: ym(1, 28),
              total: '134800.00',
              employee: '3600.00',
              employer: '3600.00',
              totalDelta: '7600.00',
              kind: 'both',
              updatedAt: Date.now() - 32 * 86400000,
            },
            {
              date: ym(2, 28),
              total: '127200.00',
              employee: '3200.00',
              employer: '3200.00',
              totalDelta: '0.00',
              kind: 'initial',
              updatedAt: Date.now() - 62 * 86400000,
            },
          ],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ]);

      await db.recurring.bulkAdd([
        {
          type: 'Income',
          name: 'Salary',
          amount: '85000.00',
          categoryId: salaryCat,
          accountId: hdfcId,
          frequency: 'Monthly',
          nextDate: fmtDate(addDays(now, 14)),
          autoExecute: false,
          note: 'Monthly paycheck (powers Safe Today horizon)',
          createdAt: Date.now(),
        },
        {
          type: 'Expense',
          name: 'Netflix Premium',
          amount: '649.00',
          categoryId: utilCat,
          accountId: hdfcId,
          frequency: 'Monthly',
          nextDate: fmtDate(addDays(now, 3)),
          autoExecute: false,
          note: 'Monthly subscription',
          createdAt: Date.now(),
        },
        {
          type: 'Expense',
          name: 'Airtel Fiber Broadband',
          amount: '943.00',
          categoryId: utilCat,
          accountId: sbiId,
          frequency: 'Monthly',
          nextDate: fmtDate(addDays(now, 6)),
          autoExecute: false,
          note: 'Home internet bill',
          createdAt: Date.now(),
        },
      ]);

      await db.lentBorrowed.bulkAdd([
        {
          type: 'Lent',
          person: 'Rahul Sharma',
          amount: '1500.00',
          date: fmtDate(addDays(now, -4)),
          note: 'Dinner split',
          createdAt: Date.now(),
        },
        {
          type: 'Borrowed',
          person: 'Amit Verma',
          amount: '800.00',
          date: fmtDate(addDays(now, -2)),
          note: 'Cab fare',
          createdAt: Date.now(),
        },
      ]);

      await db.goals.bulkAdd([
        {
          name: 'Emergency Fund',
          icon: '🛡️',
          targetAmount: '150000.00',
          savedAmount: '95000.00',
          targetDate: ym(-6, 1),
          linkedAccountId: hdfcId,
          color: '#1B4332',
          status: 'active',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          name: 'Laptop Upgrade',
          icon: '💻',
          targetAmount: '120000.00',
          savedAmount: '45000.00',
          targetDate: ym(-4, 15),
          linkedAccountId: sbiId,
          color: '#15803D',
          status: 'active',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ]);
    }
  );
}
