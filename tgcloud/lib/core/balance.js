// tgcloud/lib/core/balance.js
import { DIRECTIONS, ENTRY_SCOPES } from './ledger.js';

export function computeMemberBalances(ledgerEntries) {
  const balances = new Map();

  for (const entry of ledgerEntries) {
    if (entry.scope !== ENTRY_SCOPES.MEMBER_BALANCE || !entry.memberId) continue;

    const current = balances.get(entry.memberId) ?? 0;
    const delta = entry.direction === DIRECTIONS.CREDIT ? entry.amount : -entry.amount;
    balances.set(entry.memberId, current + delta);
  }

  let totalNet = 0;
  for (const val of balances.values()) {
    totalNet += val;
  }
  if (totalNet !== 0) {
    throw new Error(`ZERO_SUM_VIOLATION: Sum of all member balances must be 0 (got: ${totalNet})`);
  }

  return Object.fromEntries(balances);
}

export function computeAccountBalances(accounts, ledgerEntries) {
  const balances = new Map();

  for (const acc of accounts) {
    balances.set(acc.id, acc.initialBalance ?? 0);
  }

  for (const entry of ledgerEntries) {
    if (entry.scope !== ENTRY_SCOPES.ACCOUNT || !entry.accountId) continue;

    const current = balances.get(entry.accountId) ?? 0;
    const delta = entry.direction === DIRECTIONS.DEBIT ? entry.amount : -entry.amount;
    balances.set(entry.accountId, current + delta);
  }

  return Object.fromEntries(balances);
}
