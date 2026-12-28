// tgcloud/lib/core/ledger.js
import { assertPositiveAmount } from './money.js';

export const TX_TYPES = Object.freeze({
  EXPENSE: 'EXPENSE',
  INCOME: 'INCOME',
  TRANSFER: 'TRANSFER',
  SETTLEMENT: 'SETTLEMENT',
  REFUND: 'REFUND',
  ADJUSTMENT: 'ADJUSTMENT',
});

export const ENTRY_SCOPES = Object.freeze({
  ACCOUNT: 'ACCOUNT',
  MEMBER_BALANCE: 'MEMBER_BALANCE',
});

export const DIRECTIONS = Object.freeze({
  DEBIT: 'DEBIT',
  CREDIT: 'CREDIT',
});

export function buildLedgerEntries(tx) {
  if (tx.status && tx.status !== 'ACTIVE') {
    return [];
  }

  assertPositiveAmount(tx.baseAmount, 'tx.baseAmount');
  const entries = [];

  switch (tx.type) {
    case TX_TYPES.EXPENSE: {
      if (!tx.payerMemberId) throw new Error('MISSING_PAYER: payerMemberId is required');
      if (!Array.isArray(tx.splits) || tx.splits.length === 0) {
        throw new Error('MISSING_SPLITS: splits are required for EXPENSE');
      }

      const splitSum = tx.splits.reduce((s, x) => s + x.baseAmount, 0);
      if (splitSum !== tx.baseAmount) {
        throw new Error(`LEDGER_IMBALANCE: Split sum (${splitSum}) != baseAmount (${tx.baseAmount})`);
      }

      if (tx.fromAccountId) {
        entries.push({
          scope: ENTRY_SCOPES.ACCOUNT,
          accountId: tx.fromAccountId,
          memberId: null,
          direction: DIRECTIONS.CREDIT,
          amount: tx.baseAmount,
        });
      }

      entries.push({
        scope: ENTRY_SCOPES.MEMBER_BALANCE,
        accountId: null,
        memberId: tx.payerMemberId,
        direction: DIRECTIONS.CREDIT,
        amount: tx.baseAmount,
      });

      for (const split of tx.splits) {
        if (split.baseAmount > 0) {
          entries.push({
            scope: ENTRY_SCOPES.MEMBER_BALANCE,
            accountId: null,
            memberId: split.memberId,
            direction: DIRECTIONS.DEBIT,
            amount: split.baseAmount,
          });
        }
      }
      break;
    }

    case TX_TYPES.INCOME: {
      if (!tx.payerMemberId) throw new Error('MISSING_RECEIVER: payerMemberId (receiver) is required');

      if (tx.toAccountId) {
        entries.push({
          scope: ENTRY_SCOPES.ACCOUNT,
          accountId: tx.toAccountId,
          memberId: null,
          direction: DIRECTIONS.DEBIT,
          amount: tx.baseAmount,
        });
      }

      if (Array.isArray(tx.splits) && tx.splits.length > 0) {
        const splitSum = tx.splits.reduce((s, x) => s + x.baseAmount, 0);
        if (splitSum !== tx.baseAmount) {
          throw new Error(`LEDGER_IMBALANCE: Income split sum (${splitSum}) != baseAmount (${tx.baseAmount})`);
        }

        entries.push({
          scope: ENTRY_SCOPES.MEMBER_BALANCE,
          accountId: null,
          memberId: tx.payerMemberId,
          direction: DIRECTIONS.DEBIT,
          amount: tx.baseAmount,
        });

        for (const split of tx.splits) {
          if (split.baseAmount > 0) {
            entries.push({
              scope: ENTRY_SCOPES.MEMBER_BALANCE,
              accountId: null,
              memberId: split.memberId,
              direction: DIRECTIONS.CREDIT,
              amount: split.baseAmount,
            });
          }
        }
      }
      break;
    }

    case TX_TYPES.TRANSFER: {
      if (!tx.fromAccountId || !tx.toAccountId) {
        throw new Error('INVALID_TRANSFER: Both fromAccountId and toAccountId are required');
      }
      if (tx.fromAccountId === tx.toAccountId) {
        throw new Error('INVALID_TRANSFER: Source and destination accounts must differ');
      }

      entries.push({
        scope: ENTRY_SCOPES.ACCOUNT,
        accountId: tx.fromAccountId,
        memberId: null,
        direction: DIRECTIONS.CREDIT,
        amount: tx.baseAmount,
      });
      entries.push({
        scope: ENTRY_SCOPES.ACCOUNT,
        accountId: tx.toAccountId,
        memberId: null,
        direction: DIRECTIONS.DEBIT,
        amount: tx.baseAmount,
      });
      break;
    }

    case TX_TYPES.SETTLEMENT: {
      if (!tx.payerMemberId || !tx.receiverMemberId) {
        throw new Error('INVALID_SETTLEMENT: payerMemberId and receiverMemberId are required');
      }
      if (tx.payerMemberId === tx.receiverMemberId) {
        throw new Error('INVALID_SETTLEMENT: Payer and receiver cannot be the same member');
      }

      if (tx.fromAccountId) {
        entries.push({
          scope: ENTRY_SCOPES.ACCOUNT,
          accountId: tx.fromAccountId,
          memberId: null,
          direction: DIRECTIONS.CREDIT,
          amount: tx.baseAmount,
        });
      }
      if (tx.toAccountId) {
        entries.push({
          scope: ENTRY_SCOPES.ACCOUNT,
          accountId: tx.toAccountId,
          memberId: null,
          direction: DIRECTIONS.DEBIT,
          amount: tx.baseAmount,
        });
      }

      entries.push({
        scope: ENTRY_SCOPES.MEMBER_BALANCE,
        accountId: null,
        memberId: tx.payerMemberId,
        direction: DIRECTIONS.CREDIT,
        amount: tx.baseAmount,
      });
      entries.push({
        scope: ENTRY_SCOPES.MEMBER_BALANCE,
        accountId: null,
        memberId: tx.receiverMemberId,
        direction: DIRECTIONS.DEBIT,
        amount: tx.baseAmount,
      });
      break;
    }

    default:
      throw new Error(`UNSUPPORTED_TX_TYPE: ${tx.type}`);
  }

  return entries;
}
