import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import {
  db,
  SCHEMA_VERSION,
  SYSTEM_CATEGORIES,
  type Account,
  type Budget,
  type Category,
  type GoalRecord,
  type InvestmentRecord,
  type LentBorrowedRecord,
  type RecurringRecord,
  type TransactionRecord,
} from '../db/schema';
import {
  getAlertPreferences,
  markBackupCompleted,
  saveAlertPreferences,
  type AlertPreferences,
} from './alerts';

export interface BackupPayload {
  app?: string;
  schemaVersion: number;
  exportedAt: string;
  data: {
    accounts: Account[];
    categories: Category[];
    transactions: TransactionRecord[];
    budgets: Budget[];
    investments?: InvestmentRecord[];
    lentBorrowed?: LentBorrowedRecord[];
    recurring?: RecurringRecord[];
    goals?: GoalRecord[];
  };
  settings?: {
    alertPreferences?: AlertPreferences;
  };
}

export async function exportBackupJSON(): Promise<BackupPayload> {
  const [accounts, categories, transactions, budgets, investments, lentBorrowed, recurring, goals] =
    await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.investments.toArray(),
      db.lentBorrowed.toArray(),
      db.recurring.toArray(),
      db.goals.toArray(),
    ]);

  markBackupCompleted();

  return {
    app: 'money-manager',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      accounts,
      categories,
      transactions,
      budgets,
      investments,
      lentBorrowed,
      recurring,
      goals,
    },
    settings: {
      alertPreferences: getAlertPreferences(),
    },
  };
}

export async function downloadBackupFile(payload: BackupPayload): Promise<void> {
  const json = JSON.stringify(payload, null, 2);
  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `money-manager-backup-${datePart}.json`;

  if (Capacitor.isNativePlatform()) {
    const written = await Filesystem.writeFile({
      path: fileName,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: 'Money Manager Backup',
      text: `Backup exported on ${datePart}`,
      url: written.uri,
      dialogTitle: 'Save or share backup JSON',
    });
    return;
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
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

  for (const key of ['investments', 'lentBorrowed', 'recurring', 'goals'] as const) {
    if (data[key] !== undefined && !Array.isArray(data[key])) {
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
    [
      db.accounts,
      db.categories,
      db.transactions,
      db.budgets,
      db.investments,
      db.lentBorrowed,
      db.recurring,
      db.goals,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.accounts.clear(),
          db.categories.clear(),
          db.transactions.clear(),
          db.budgets.clear(),
          db.investments.clear(),
          db.lentBorrowed.clear(),
          db.recurring.clear(),
          db.goals.clear(),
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
        if (payload.data.investments && payload.data.investments.length > 0) {
          await db.investments.bulkAdd(payload.data.investments);
        }
        if (payload.data.lentBorrowed && payload.data.lentBorrowed.length > 0) {
          await db.lentBorrowed.bulkAdd(payload.data.lentBorrowed);
        }
        if (payload.data.recurring && payload.data.recurring.length > 0) {
          await db.recurring.bulkAdd(payload.data.recurring);
        }
        if (payload.data.goals && payload.data.goals.length > 0) {
          await db.goals.bulkAdd(payload.data.goals);
        }

        // Ensure all 4 required system categories exist even when restoring an older backup.
        const currentCats = await db.categories.toArray();
        const catKeys = new Set(currentCats.map((c) => `${c.type}:${c.name.trim().toLowerCase()}`));
        for (const sysCat of SYSTEM_CATEGORIES) {
          const key = `${sysCat.type}:${sysCat.name.toLowerCase()}`;
          if (!catKeys.has(key)) {
            await db.categories.add(sysCat);
            catKeys.add(key);
          }
        }
      } else {
        // Merge mode: remap IDs and deduplicate categories by type+name
        const accountIdMap = new Map<number, number>();
        const loansToRemap: Array<{ newId: number; oldDisbursementId: number }> = [];
        for (const acc of payload.data.accounts) {
          const oldId = acc.id;
          const { id: _id, ...rest } = acc;
          const newId = await db.accounts.add(rest);
          if (oldId !== undefined) {
            accountIdMap.set(oldId, newId);
          }
          if (rest.disbursementAccountId !== undefined) {
            loansToRemap.push({ newId, oldDisbursementId: rest.disbursementAccountId });
          }
        }
        for (const item of loansToRemap) {
          const mapped = accountIdMap.get(item.oldDisbursementId);
          if (mapped !== undefined) {
            await db.accounts.update(item.newId, { disbursementAccountId: mapped });
          }
        }

        const existingCats = await db.categories.toArray();
        const existingCatByKey = new Map<string, number>();
        for (const c of existingCats) {
          if (c.id !== undefined) {
            existingCatByKey.set(`${c.type}:${c.name.trim().toLowerCase()}`, c.id);
          }
        }

        const categoryIdMap = new Map<number, number>();
        for (const cat of payload.data.categories) {
          const oldId = cat.id;
          const key = `${cat.type}:${cat.name.trim().toLowerCase()}`;
          const existingId = existingCatByKey.get(key);
          if (existingId !== undefined) {
            if (oldId !== undefined) categoryIdMap.set(oldId, existingId);
          } else {
            const { id: _id, ...rest } = cat;
            const newId = await db.categories.add(rest);
            existingCatByKey.set(key, newId);
            if (oldId !== undefined) categoryIdMap.set(oldId, newId);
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

        if (payload.data.investments) {
          for (const inv of payload.data.investments) {
            const { id: _id, ...rest } = inv;
            await db.investments.add({
              ...rest,
              sourceAccountId:
                inv.sourceAccountId !== undefined
                  ? accountIdMap.get(inv.sourceAccountId)
                  : undefined,
            });
          }
        }
        if (payload.data.lentBorrowed) {
          for (const lb of payload.data.lentBorrowed) {
            const { id: _id, ...rest } = lb;
            await db.lentBorrowed.add(rest);
          }
        }
        if (payload.data.recurring) {
          for (const rec of payload.data.recurring) {
            const { id: _id, ...rest } = rec;
            const mappedAccountId = accountIdMap.get(rec.accountId);
            if (mappedAccountId === undefined) continue;
            await db.recurring.add({
              ...rest,
              accountId: mappedAccountId,
              toAccountId:
                rec.toAccountId !== undefined ? accountIdMap.get(rec.toAccountId) : undefined,
              categoryId:
                rec.categoryId !== undefined ? categoryIdMap.get(rec.categoryId) : undefined,
            });
          }
        }
        if (payload.data.goals) {
          for (const g of payload.data.goals) {
            const { id: _id, ...rest } = g;
            await db.goals.add({
              ...rest,
              linkedAccountId:
                g.linkedAccountId !== undefined
                  ? accountIdMap.get(g.linkedAccountId)
                  : undefined,
            });
          }
        }
      }

      if (payload.settings?.alertPreferences) {
        saveAlertPreferences(payload.settings.alertPreferences);
      }
    }
  );
}
