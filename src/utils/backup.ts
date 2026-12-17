import {
  db,
  SCHEMA_VERSION,
  type Account,
  type Budget,
  type Category,
  type TransactionRecord,
} from '../db/schema';

export interface BackupPayload {
  schemaVersion: number;
  exportedAt: string;
  data: {
    accounts: Account[];
    categories: Category[];
    transactions: TransactionRecord[];
    budgets: Budget[];
  };
}

export async function exportBackupJSON(): Promise<BackupPayload> {
  const [accounts, categories, transactions, budgets] = await Promise.all([
    db.accounts.toArray(),
    db.categories.toArray(),
    db.transactions.toArray(),
    db.budgets.toArray(),
  ]);

  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      accounts,
      categories,
      transactions,
      budgets,
    },
  };
}

export function downloadBackupFile(payload: BackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const datePart = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `money-manager-backup-${datePart}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function validateBackupPayload(raw: unknown): raw is BackupPayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.schemaVersion !== 'number' || obj.schemaVersion < 1) return false;
  if (typeof obj.exportedAt !== 'string') return false;
  if (!obj.data || typeof obj.data !== 'object') return false;

  const data = obj.data as Record<string, unknown>;
  if (
    !Array.isArray(data.accounts) ||
    !Array.isArray(data.categories) ||
    !Array.isArray(data.transactions) ||
    !Array.isArray(data.budgets)
  ) {
    return false;
  }

  for (const acc of data.accounts) {
    if (!acc || typeof acc !== 'object') return false;
    const a = acc as Record<string, unknown>;
    if (typeof a.name !== 'string' || typeof a.type !== 'string' || typeof a.balance !== 'string') {
      return false;
    }
  }

  for (const cat of data.categories) {
    if (!cat || typeof cat !== 'object') return false;
    const c = cat as Record<string, unknown>;
    if (
      typeof c.name !== 'string' ||
      (c.type !== 'Income' && c.type !== 'Expense') ||
      typeof c.color !== 'string' ||
      typeof c.icon !== 'string'
    ) {
      return false;
    }
  }

  for (const tx of data.transactions) {
    if (!tx || typeof tx !== 'object') return false;
    const t = tx as Record<string, unknown>;
    if (
      (t.type !== 'Income' && t.type !== 'Expense' && t.type !== 'Transfer') ||
      typeof t.amount !== 'string' ||
      typeof t.accountId !== 'number' ||
      typeof t.date !== 'string'
    ) {
      return false;
    }
  }

  for (const b of data.budgets) {
    if (!b || typeof b !== 'object') return false;
    const budget = b as Record<string, unknown>;
    if (typeof budget.categoryId !== 'number' || typeof budget.limit !== 'string') {
      return false;
    }
  }

  return true;
}

export async function importBackupData(
  payload: BackupPayload,
  mode: 'replace' | 'merge'
): Promise<void> {
  await db.transaction(
    'rw',
    db.accounts,
    db.categories,
    db.transactions,
    db.budgets,
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.accounts.clear(),
          db.categories.clear(),
          db.transactions.clear(),
          db.budgets.clear(),
        ]);

        if (payload.data.accounts.length > 0) {
          await db.accounts.bulkAdd(payload.data.accounts);
        }
        if (payload.data.categories.length > 0) {
          await db.categories.bulkAdd(payload.data.categories);
        }
        if (payload.data.transactions.length > 0) {
          await db.transactions.bulkAdd(payload.data.transactions);
        }
        if (payload.data.budgets.length > 0) {
          await db.budgets.bulkAdd(payload.data.budgets);
        }
      } else {
        // Merge mode: remap IDs to avoid collisions
        const accountIdMap = new Map<number, number>();
        for (const acc of payload.data.accounts) {
          const oldId = acc.id;
          const { id: _id, ...rest } = acc;
          const newId = await db.accounts.add(rest);
          if (oldId !== undefined) {
            accountIdMap.set(oldId, newId);
          }
        }

        const categoryIdMap = new Map<number, number>();
        for (const cat of payload.data.categories) {
          const oldId = cat.id;
          const { id: _id, ...rest } = cat;
          const newId = await db.categories.add(rest);
          if (oldId !== undefined) {
            categoryIdMap.set(oldId, newId);
          }
        }

        for (const tx of payload.data.transactions) {
          const { id: _id, ...rest } = tx;
          const mappedAccountId = accountIdMap.get(tx.accountId);
          if (mappedAccountId === undefined) continue;
          const mappedToAccountId =
            tx.toAccountId !== undefined ? accountIdMap.get(tx.toAccountId) : undefined;
          const mappedCategoryId =
            tx.categoryId !== undefined ? categoryIdMap.get(tx.categoryId) : undefined;

          await db.transactions.add({
            ...rest,
            accountId: mappedAccountId,
            toAccountId: mappedToAccountId,
            categoryId: mappedCategoryId,
          });
        }

        for (const b of payload.data.budgets) {
          const { id: _id, ...rest } = b;
          const mappedCategoryId = categoryIdMap.get(b.categoryId);
          if (mappedCategoryId === undefined) continue;
          await db.budgets.put({
            ...rest,
            categoryId: mappedCategoryId,
          });
        }
      }
    }
  );
}
