// tgcloud/lib/modules/transactions/extensions.js
import { newId, nowIso } from '../../infra/db.js';
import { convertAmount, assertPositiveAmount } from '../../core/money.js';
import { calculateSplits } from '../../core/splitter.js';
import { buildLedgerEntries, TX_TYPES } from '../../core/ledger.js';
import { requirePermission } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

export async function createIncome(db, workspaceId, actorUserId, payload) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'CREATE_INCOME');
  const {
    idempotencyKey,
    amount,
    currency,
    rateNumerator = 1,
    rateDenominator = 1,
    title,
    description = null,
    receiverMemberId = actor.id,
    toAccountId = null,
    categoryId = null,
    splitMethod = null,
    participants = [],
    occurredAt = nowIso(),
  } = payload;

  if (!idempotencyKey) throw new Error('MISSING_IDEMPOTENCY_KEY');
  if (!title || !title.trim()) throw new Error('INVALID_INPUT: Income title is required');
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

  await db.assertExistsInWorkspace('workspace_members', receiverMemberId, workspaceId, 'RECEIVER_NOT_FOUND');
  if (toAccountId) await db.assertExistsInWorkspace('accounts', toAccountId, workspaceId, 'ACCOUNT_NOT_FOUND');
  if (categoryId) await db.assertExistsInWorkspace('categories', categoryId, workspaceId, 'CATEGORY_NOT_FOUND');

  let mergedSplits = [];
  if (participants.length > 0 && splitMethod) {
    for (const p of participants) {
      await db.assertExistsInWorkspace('workspace_members', p.memberId, workspaceId, 'PARTICIPANT_NOT_FOUND');
    }
    const rawSplits = calculateSplits(amount, splitMethod, participants);
    const baseSplits =
      txCurrency === ws.base_currency ? rawSplits : calculateSplits(baseAmount, splitMethod, participants);
    mergedSplits = rawSplits.map((s, idx) => ({
      memberId: s.memberId,
      shareInput: s.shareInput,
      amount: s.amount,
      baseAmount: baseSplits[idx].amount,
    }));
  }

  const ledgerEntries = buildLedgerEntries({
    type: TX_TYPES.INCOME,
    status: 'ACTIVE',
    baseAmount,
    payerMemberId: receiverMemberId,
    toAccountId,
    splits: mergedSplits,
  });

  const now = nowIso();
  const txId = newId();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO transactions
        (id, workspace_id, idempotency_key, type, status, title, description, amount, currency, base_amount,
         category_id, payer_member_id, to_account_id, split_method, occurred_at, created_by_member_id, created_at, updated_at)
       VALUES (?, ?, ?, 'INCOME', 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        txId, workspaceId, idempotencyKey, title.trim(), description, amount, txCurrency, baseAmount,
        categoryId, receiverMemberId, toAccountId, splitMethod, occurredAt, actor.id, now, now,
      ]
    );

    for (const s of mergedSplits) {
      await tx.run(
        `INSERT INTO transaction_splits (id, workspace_id, transaction_id, member_id, share_input, amount, base_amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), workspaceId, txId, s.memberId, s.shareInput, s.amount, s.baseAmount, now]
      );
    }

    for (const e of ledgerEntries) {
      await tx.run(
        `INSERT INTO ledger_entries (id, workspace_id, transaction_id, entry_scope, account_id, member_id, direction, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), workspaceId, txId, e.scope, e.accountId, e.memberId, e.direction, e.amount, now]
      );
    }

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'INCOME_CREATED',
      entityType: 'TRANSACTION',
      entityId: txId,
      after: { title: title.trim(), amount, baseAmount, receiverMemberId, splits: mergedSplits },
    });
  });

  return { transactionId: txId, deduplicated: false };
}

export async function updateExpense(db, workspaceId, actorUserId, payload) {
  const { transactionId, title, description, amount, payerMemberId, fromAccountId, categoryId, splitMethod, participants } = payload;

  const existing = await db.first(
    `SELECT * FROM transactions WHERE id = ? AND workspace_id = ? AND type = 'EXPENSE' AND status = 'ACTIVE'`,
    [transactionId, workspaceId]
  );
  if (!existing) throw new Error('NOT_FOUND: Active expense not found');

  const actorMember = await db.first(
    `SELECT id FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    [workspaceId, actorUserId]
  );
  if (!actorMember) throw new Error('FORBIDDEN');

  const requiredPerm =
    existing.created_by_member_id === actorMember.id ? 'EDIT_OWN_EXPENSE' : 'EDIT_ANY_EXPENSE';
  const actor = await requirePermission(db, workspaceId, actorUserId, requiredPerm);

  const newAmount = amount ?? existing.amount;
  assertPositiveAmount(newAmount, 'amount');
  const newPayer = payerMemberId ?? existing.payer_member_id;
  const newAccount = fromAccountId !== undefined ? fromAccountId : existing.from_account_id;
  const newCategory = categoryId !== undefined ? categoryId : existing.category_id;
  const newSplitMethod = splitMethod ?? existing.split_method;

  const newSplits = calculateSplits(newAmount, newSplitMethod, participants).map((s) => ({
    ...s,
    baseAmount: s.amount,
  }));

  const newLedger = buildLedgerEntries({
    type: TX_TYPES.EXPENSE,
    status: 'ACTIVE',
    baseAmount: newAmount,
    payerMemberId: newPayer,
    fromAccountId: newAccount,
    splits: newSplits,
  });

  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE transactions
       SET title = ?, description = ?, amount = ?, base_amount = ?, payer_member_id = ?,
           from_account_id = ?, category_id = ?, split_method = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`,
      [
        (title ?? existing.title).trim(),
        description !== undefined ? description : existing.description,
        newAmount,
        newAmount,
        newPayer,
        newAccount,
        newCategory,
        newSplitMethod,
        now,
        transactionId,
        workspaceId,
      ]
    );

    await tx.run(`DELETE FROM transaction_splits WHERE workspace_id = ? AND transaction_id = ?`, [workspaceId, transactionId]);
    await tx.run(`DELETE FROM ledger_entries WHERE workspace_id = ? AND transaction_id = ?`, [workspaceId, transactionId]);

    for (const s of newSplits) {
      await tx.run(
        `INSERT INTO transaction_splits (id, workspace_id, transaction_id, member_id, share_input, amount, base_amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), workspaceId, transactionId, s.memberId, s.shareInput, s.amount, s.baseAmount, now]
      );
    }

    for (const e of newLedger) {
      await tx.run(
        `INSERT INTO ledger_entries (id, workspace_id, transaction_id, entry_scope, account_id, member_id, direction, amount, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [newId(), workspaceId, transactionId, e.scope, e.accountId, e.memberId, e.direction, e.amount, now]
      );
    }

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'EXPENSE_UPDATED',
      entityType: 'TRANSACTION',
      entityId: transactionId,
      before: { title: existing.title, amount: existing.amount, payerMemberId: existing.payer_member_id },
      after: { title: (title ?? existing.title).trim(), amount: newAmount, payerMemberId: newPayer, splits: newSplits },
    });
  });

  return { ok: true };
}

export async function listTransactions(db, workspaceId, actorUserId, { limit = 50, offset = 0 } = {}) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_REPORTS');
  return db.all(
    `SELECT t.*, wm.display_name AS payer_name, c.name AS category_name
     FROM transactions t
     LEFT JOIN workspace_members wm ON wm.id = t.payer_member_id
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.workspace_id = ? AND t.status != 'VOIDED'
     ORDER BY t.occurred_at DESC
     LIMIT ? OFFSET ?`,
    [workspaceId, limit, offset]
  );
}
