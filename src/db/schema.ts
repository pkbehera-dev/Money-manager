import Dexie, { type Table } from 'dexie';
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
  balance: string;
  cardLimit?: string;
  statementDay?: number;
  dueDate?: number;
  // Loan fields
  principal?: string;
  processingFee?: string;
  feeMode?: 'deducted' | 'separate';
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
  createdAt: number;
}

export interface Budget {
  id?: number;
  categoryId: number;
  limit: string;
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

export const SCHEMA_VERSION = 3;

export class MoneyManagerDB extends Dexie {
  accounts!: Table<Account, number>;
  categories!: Table<Category, number>;
  transactions!: Table<TransactionRecord, number>;
  budgets!: Table<Budget, number>;
  lentBorrowed!: Table<LentBorrowedRecord, number>;
  recurring!: Table<RecurringRecord, number>;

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
    this.version(SCHEMA_VERSION).stores({
      accounts: '++id, name, type, createdAt',
      categories: '++id, name, type',
      transactions: '++id, type, categoryId, accountId, toAccountId, date, createdAt',
      budgets: '++id, &categoryId',
      lentBorrowed: '++id, type, person, date, createdAt',
      recurring: '++id, type, nextDate, autoExecute, createdAt',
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

const SYSTEM_CATEGORIES: Omit<Category, 'id'>[] = [
  { name: 'Loan & EMI', type: 'Expense', color: '#C2410C', icon: 'card' },
  { name: 'Bills', type: 'Expense', color: '#3b82f6', icon: 'utilities' },
  { name: 'Recurring', type: 'Expense', color: '#8b5cf6', icon: 'sparkles' },
  { name: 'Fees', type: 'Expense', color: '#64748b', icon: 'wallet' },
  { name: 'Loans', type: 'Income', color: '#15803D', icon: 'trending' },
];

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
    const newBal = reverse
      ? subtractAmount(srcAccount.balance, amount)
      : addAmount(srcAccount.balance, amount);
    await db.accounts.update(srcAccount.id!, { balance: newBal });
  } else if (tx.type === 'Expense') {
    const newBal = reverse
      ? addAmount(srcAccount.balance, amount)
      : subtractAmount(srcAccount.balance, amount);
    await db.accounts.update(srcAccount.id!, { balance: newBal });
  } else if (tx.type === 'Transfer') {
    if (!tx.toAccountId) {
      throw new Error('Destination account is required for transfers.');
    }
    if (tx.toAccountId === tx.accountId) {
      throw new Error('Source and destination accounts must be different.');
    }
    const destAccount = await db.accounts.get(tx.toAccountId);
    if (!destAccount) {
      throw new Error('Destination account not found.');
    }

    const totalOut = addAmount(amount, fee);
    const newSrcBal = reverse
      ? addAmount(srcAccount.balance, totalOut)
      : subtractAmount(srcAccount.balance, totalOut);
    const newDestBal = reverse
      ? subtractAmount(destAccount.balance, amount)
      : addAmount(destAccount.balance, amount);

    await db.accounts.update(srcAccount.id!, { balance: newSrcBal });
    await db.accounts.update(destAccount.id!, { balance: newDestBal });
  }
}

export async function addTransactionAtomic(
  input: Omit<TransactionRecord, 'id' | 'createdAt'>
): Promise<number> {
  return db.transaction('rw', db.accounts, db.categories, db.transactions, async () => {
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
  await db.transaction('rw', db.accounts, db.transactions, async () => {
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
  await db.transaction('rw', db.accounts, db.transactions, async () => {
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
  return db.transaction('rw', db.accounts, db.categories, db.transactions, async () => {
    const loanId = await db.accounts.add({
      ...loanInput,
      createdAt: Date.now(),
    });

    if (loanInput.disbursementAccountId) {
      const bankAcc = await db.accounts.get(loanInput.disbursementAccountId);
      if (bankAcc) {
        const fee = loanInput.processingFee ? toDecimal(loanInput.processingFee).toFixed(2) : '0.00';
        const credited =
          loanInput.feeMode === 'separate'
            ? subtractAmount(netDisbursed, fee)
            : netDisbursed;
        await db.accounts.update(bankAcc.id!, {
          balance: addAmount(bankAcc.balance, credited),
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

        // If processing fee paid separately, log under "Fees"
        if (loanInput.feeMode === 'separate' && toDecimal(fee).greaterThan(0)) {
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
            amount: fee,
            categoryId: feesCatId,
            accountId: bankAcc.id!,
            payee: loanInput.name,
            date: today,
            time: nowTime,
            note: `Loan processing fee: ${loanInput.name}`,
            createdAt: Date.now() + 1,
          });
        }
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

    // Deduct EMI from source bank/other account
    await db.accounts.update(fromAcc.id!, {
      balance: subtractAmount(fromAcc.balance, emiAmt),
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
    db.accounts,
    db.categories,
    db.transactions,
    db.budgets,
    db.lentBorrowed,
    db.recurring,
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.budgets.clear(),
        db.lentBorrowed.clear(),
        db.recurring.clear(),
      ]);
    }
  );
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
  const today = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toTimeString().slice(0, 5);

  await db.transaction(
    'rw',
    db.accounts,
    db.categories,
    db.transactions,
    db.budgets,
    db.lentBorrowed,
    async () => {
      const bankId = await db.accounts.add({
        name: 'HDFC Savings',
        type: 'Bank',
        last4: '4821',
        balance: '45000.00',
        createdAt: Date.now(),
      });
      const cashId = await db.accounts.add({
        name: 'Cash Wallet',
        type: 'Others',
        balance: '3500.00',
        createdAt: Date.now(),
      });
      await db.accounts.add({
        name: 'Axis Ace Card',
        type: 'Credit Card',
        last4: '9012',
        balance: '4200.00',
        cardLimit: '100000.00',
        statementDay: 15,
        dueDate: 5,
        createdAt: Date.now(),
      });

      const salaryCat = await db.categories.add({
        name: 'Salary',
        type: 'Income',
        color: '#15803D',
        icon: 'briefcase',
      });
      const foodCat = await db.categories.add({
        name: 'Food & Dining',
        type: 'Expense',
        color: '#C2410C',
        icon: 'utensils',
      });
      const groceriesCat = await db.categories.add({
        name: 'Groceries',
        type: 'Expense',
        color: '#10b981',
        icon: 'shopping',
      });

      await db.transactions.add({
        type: 'Income',
        amount: '65000.00',
        categoryId: salaryCat,
        accountId: bankId,
        payee: 'Employer',
        date: today,
        time: nowTime,
        note: 'Monthly salary',
        createdAt: Date.now() - 2000,
      });
      await db.transactions.add({
        type: 'Expense',
        amount: '1250.00',
        categoryId: foodCat,
        accountId: cashId,
        payee: 'Cafe',
        date: today,
        time: nowTime,
        note: 'Dinner',
        createdAt: Date.now() - 1000,
      });
      await db.transactions.add({
        type: 'Expense',
        amount: '2400.00',
        categoryId: groceriesCat,
        accountId: bankId,
        payee: 'Supermarket',
        date: today,
        time: nowTime,
        createdAt: Date.now(),
      });

      await db.budgets.add({
        categoryId: foodCat,
        limit: '5000.00',
        updatedAt: Date.now(),
      });
      await db.budgets.add({
        categoryId: groceriesCat,
        limit: '8000.00',
        updatedAt: Date.now(),
      });

      await db.lentBorrowed.add({
        type: 'Lent',
        person: 'Rahul',
        amount: '1500.00',
        date: today,
        note: 'Lunch split',
        createdAt: Date.now(),
      });
    }
  );
}
