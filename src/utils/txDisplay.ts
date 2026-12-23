import type { Account, GoalRecord, InvestmentRecord, TransactionRecord } from '../db/schema';

export function getTransferEndpoints(
  tx: TransactionRecord,
  accountMap: Map<number | undefined, Account>,
  invMap: Map<number | undefined, InvestmentRecord>,
  goalMap: Map<number | undefined, GoalRecord>
): { from: string; to: string; label: string; isExternal: boolean } {
  const srcName = accountMap.get(tx.accountId)?.name ?? 'Account';

  if (tx.toAccountId) {
    const destName = accountMap.get(tx.toAccountId)?.name ?? 'Account';
    return {
      from: srcName,
      to: destName,
      label: `${srcName} → ${destName}`,
      isExternal: false,
    };
  }

  // Single-account external transfer: Investment or Goal
  const isOut =
    tx.externalDir === 'out' ||
    (!tx.externalDir &&
      Boolean(tx.note) &&
      /withdrawal|principal|refund|return/i.test(tx.note!));

  let externalName = '';
  if (tx.investmentId && invMap.has(tx.investmentId)) {
    externalName = invMap.get(tx.investmentId)!.name;
  } else if (tx.goalId && goalMap.has(tx.goalId)) {
    externalName = goalMap.get(tx.goalId)!.name;
  } else if (tx.note) {
    const invMatch = tx.note.match(
      /^(?:Investment|MF Withdrawal|SIP|SIP Auto-Debit|FD Principal):\s*(.+)$/i
    );
    const goalMatch = tx.note.match(/^Goal\s+(?:Contribution|Withdrawal):\s*(.+)$/i);
    if (invMatch) externalName = invMatch[1].trim();
    else if (goalMatch) externalName = goalMatch[1].trim();
    else externalName = tx.note.trim();
  }

  if (!externalName) externalName = 'External';

  const from = isOut ? externalName : srcName;
  const to = isOut ? srcName : externalName;
  return {
    from,
    to,
    label: `${from} → ${to}`,
    isExternal: true,
  };
}
