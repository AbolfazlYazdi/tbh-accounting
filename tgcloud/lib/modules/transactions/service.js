// tgcloud/lib/modules/transactions/service.js
import { newId, nowIso } from '../../infra/db.js';
import { convertAmount, assertPositiveAmount } from '../../core/money.js';
import { calculateSplits } from '../../core/splitter.js';
import { buildLedgerEntries, TX_TYPES } from '../../core/ledger.js';
import { requirePermission } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

async function insertLedgerEntries(tx, workspaceId, transactionId, entries, now) {
  for (const e of entries) {
    await tx.run(
      `INSERT INTO ledger_entries (id, workspace_id, transaction_id, entry_scope, account_id, member_id, direction, amount, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [newId(), workspaceId, transactionId, e.scope, e.accountId, e.memberId, e.direction, e.amount, now]
    );
  }
}

export async function createExpense(db, workspaceId, actorUserId, payload) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'CREATE_EXPENSE');
  const {
    idempotencyKey,
    amount,
    currency,
    rateNumerator = 1,
    rateDenominator = 1,
    title,
    description = null,
    payerMemberId = actor.id,
    fromAccountId = null,
    categoryId = null,
    splitMethod,
    participants,
    occurredAt = nowIso(),
    receiptFileId = null,
  } = payload;

  if (!idempotencyKey) throw new Error('MISSING_IDEMPOTENCY_KEY');
  if (!title || !title.trim()) throw new Error('INVALID_INPUT: Expense title is required');
  assertPositiveAmount(amount, 'amount');

  const duplicate = await db.first(
    `SELECT id FROM transactions WHERE workspace_id = ? AND idempotency_key = ?`,
    [workspaceId, idempotencyKey]
  );
  if (duplicate) return { transactionId: duplicate.id, deduplicated: true };

  const ws = await db.first(`SELECT base_currency FROM workspaces WHERE id = ?`, [workspaceId]);
  const txCurrency = currency || ws.base_currency;
  const baseAmount =
    txCurrency === ws.base_currency ? amount : convertAmount(amount, rateNumerator, rateDenominator);

  await db.assertExistsInWorkspace('workspace_members', payerMemberId, workspaceId, 'PAYER_NOT_FOUND');
  if (fromAccountId) await db.assertExistsInWorkspace('accounts', fromAccountId, workspaceId, 'ACCOUNT_NOT_FOUND');
  if (categoryId) await db.assertExistsInWorkspace('categories', categoryId, workspaceId, 'CATEGORY_NOT_FOUND');
  for (const p of participants) {
    await db.assertExistsInWorkspace('workspace_members', p.memberId, workspaceId, 'PARTICIPANT_NOT_FOUND');
  }

  const rawSplits = calculateSplits(amount, splitMethod, participants);
  const baseSplits =
    txCurrency === ws.base_currency
      ? rawSplits
      : calculateSplits(baseAmount, splitMethod, participants);

  const mergedSplits = rawSplits.map((s, idx) => ({
    memberId: s.memberId,
    shareInput: s.shareInput,
    amount: s.amount,
    baseAmount: baseSplits[idx].amount,
  }));

  const ledgerEntries = buildLedgerEntries({
    type: TX_TYPES.EXPENSE,
    status: 'ACTIVE',
    baseAmount,
    payerMemberId,
    fromAccountId,
    splits: mergedSplits,
  });

  const now = nowIso();
  const txId = newId();
  const rateSnapshot =
    txCurrency === ws.base_currency
      ? null
      : JSON.stringify({ from: txCurrency, to: ws.base_currency, rateNumerator, rateDenominator });

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO transactions
        (id, workspace_id, idempotency_key, type, status, title, description, amount, currency, base_amount,
         exchange_rate_snapshot, category_id, payer_member_id, from_account_id, split_method, receipt_file_id,
         occurred_at, created_by_member_id, created_at, updated_at)
       VALUES (?, ?, ?, 'EXPENSE', 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        txId, workspaceId, idempotencyKey, title.trim(), description, amount, txCurrency, baseAmount,
        rateSnapshot, categoryId, payerMemberId, fromAccountId, splitMethod, receiptFileId,
        occurredAt, actor.id, now, now,
      ]
    );

    for (const s of mergedSplits) {
      await tx.run(
        `INSERT INTO transaction_splits (id, workspace_id, transaction_id, member_id, share_input, amount, base_amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), workspaceId, txId, s.memberId, s.shareInput, s.amount, s.baseAmount, now]
      );
    }

    await insertLedgerEntries(tx, workspaceId, txId, ledgerEntries, now);

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'EXPENSE_CREATED',
      entityType: 'TRANSACTION',
      entityId: txId,
      after: { title: title.trim(), amount, txCurrency, baseAmount, payerMemberId, splits: mergedSplits },
    });
  });

  return { transactionId: txId, deduplicated: false };
}

export async function createTransfer(db, workspaceId, actorUserId, { idempotencyKey, amount, fromAccountId, toAccountId, title = 'انتقال داخلی', occurredAt = nowIso() }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_ACCOUNTS');
  if (!idempotencyKey) throw new Error('MISSING_IDEMPOTENCY_KEY');
  assertPositiveAmount(amount, 'amount');

  const duplicate = await db.first(
    `SELECT id FROM transactions WHERE workspace_id = ? AND idempotency_key = ?`,
    [workspaceId, idempotencyKey]
  );
  if (duplicate) return { transactionId: duplicate.id, deduplicated: true };

  await db.assertExistsInWorkspace('accounts', fromAccountId, workspaceId, 'FROM_ACCOUNT_NOT_FOUND');
  await db.assertExistsInWorkspace('accounts', toAccountId, workspaceId, 'TO_ACCOUNT_NOT_FOUND');

  const ws = await db.first(`SELECT base_currency FROM workspaces WHERE id = ?`, [workspaceId]);
  const ledgerEntries = buildLedgerEntries({
    type: TX_TYPES.TRANSFER,
    status: 'ACTIVE',
    baseAmount: amount,
    fromAccountId,
    toAccountId,
  });

  const now = nowIso();
  const txId = newId();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO transactions
        (id, workspace_id, idempotency_key, type, status, title, amount, currency, base_amount,
         from_account_id, to_account_id, occurred_at, created_by_member_id, created_at, updated_at)
       VALUES (?, ?, ?, 'TRANSFER', 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [txId, workspaceId, idempotencyKey, title, amount, ws.base_currency, amount, fromAccountId, toAccountId, occurredAt, actor.id, now, now]
    );

    await insertLedgerEntries(tx, workspaceId, txId, ledgerEntries, now);

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'TRANSFER_CREATED',
      entityType: 'TRANSACTION',
      entityId: txId,
      after: { amount, fromAccountId, toAccountId },
    });
  });

  return { transactionId: txId, deduplicated: false };
}

export async function requestDeleteTransaction(db, workspaceId, actorUserId, { transactionId, reason = '' }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'REQUEST_DELETE_EXPENSE');
  const existing = await db.first(
    `SELECT * FROM transactions WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE'`,
    [transactionId, workspaceId]
  );
  if (!existing) throw new Error('NOT_FOUND: Active transaction not found');

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE transactions SET status = 'PENDING_DELETE', updated_at = ? WHERE id = ?`,
      [nowIso(), transactionId]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'TRANSACTION_DELETE_REQUESTED',
      entityType: 'TRANSACTION',
      entityId: transactionId,
      reason,
    });
  });

  return { ok: true, transaction: existing, actorName: actor.display_name };
}

export async function voidTransaction(db, workspaceId, actorUserId, { transactionId, reason = null }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'VOID_EXPENSE');
  const existing = await db.first(
    `SELECT * FROM transactions WHERE id = ? AND workspace_id = ? AND status IN ('ACTIVE', 'PENDING_DELETE')`,
    [transactionId, workspaceId]
  );
  if (!existing) throw new Error('NOT_FOUND: Transaction not found or already voided');

  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE transactions
       SET status = 'VOIDED', voided_by_member_id = ?, voided_at = ?, void_reason = ?, updated_at = ?
       WHERE id = ?`,
      [actor.id, now, reason, now, transactionId]
    );

    await tx.run(
      `DELETE FROM ledger_entries WHERE workspace_id = ? AND transaction_id = ?`,
      [workspaceId, transactionId]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'TRANSACTION_VOIDED',
      entityType: 'TRANSACTION',
      entityId: transactionId,
      before: { status: existing.status, amount: existing.amount },
      after: { status: 'VOIDED' },
      reason,
    });
  });

  return { ok: true, title: existing.title };
}
