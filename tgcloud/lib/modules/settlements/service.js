// tgcloud/lib/modules/settlements/service.js
import { newId, nowIso } from '../../infra/db.js';
import { assertPositiveAmount } from '../../core/money.js';
import { buildLedgerEntries, TX_TYPES } from '../../core/ledger.js';
import { computeMemberBalances } from '../../core/balance.js';
import { computeSmartSettlements } from '../../core/settlement.js';
import { requirePermission } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

export async function listSettlements(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_BALANCES');
  return db.all(
    `SELECT s.*, p.display_name AS payer_name, r.display_name AS receiver_name
     FROM settlements s
     LEFT JOIN workspace_members p ON p.id = s.payer_member_id
     LEFT JOIN workspace_members r ON r.id = s.receiver_member_id
     WHERE s.workspace_id = ?
     ORDER BY s.created_at DESC
     LIMIT 50`,
    [workspaceId]
  );
}

export async function getSmartSettlementSuggestions(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_BALANCES');

  const entries = await db.all(
    `SELECT entry_scope AS scope, account_id AS accountId, member_id AS memberId, direction, amount
     FROM ledger_entries WHERE workspace_id = ?`,
    [workspaceId]
  );

  const balances = computeMemberBalances(entries);
  const suggestions = computeSmartSettlements(balances);

  return { balances, suggestions };
}

export async function requestSettlement(db, workspaceId, actorUserId, payload) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'CREATE_SETTLEMENT');
  const {
    idempotencyKey,
    payerMemberId = actor.id,
    receiverMemberId,
    amount,
    fromAccountId = null,
    toAccountId = null,
    note = null,
  } = payload;

  if (!idempotencyKey) throw new Error('MISSING_IDEMPOTENCY_KEY');
  assertPositiveAmount(amount, 'amount');
  if (payerMemberId === receiverMemberId) {
    throw new Error('INVALID_SETTLEMENT: Payer and receiver cannot be identical');
  }

  const duplicate = await db.first(
    `SELECT id FROM settlements WHERE workspace_id = ? AND idempotency_key = ?`,
    [workspaceId, idempotencyKey]
  );
  if (duplicate) return { settlementId: duplicate.id, deduplicated: true };

  await db.assertExistsInWorkspace('workspace_members', payerMemberId, workspaceId, 'PAYER_NOT_FOUND');
  await db.assertExistsInWorkspace('workspace_members', receiverMemberId, workspaceId, 'RECEIVER_NOT_FOUND');

  const ws = await db.first(`SELECT base_currency FROM workspaces WHERE id = ?`, [workspaceId]);
  const payer = await db.first(`SELECT display_name FROM workspace_members WHERE id = ?`, [payerMemberId]);
  const receiver = await db.first(`SELECT display_name FROM workspace_members WHERE id = ?`, [receiverMemberId]);

  const settlementId = newId();
  const now = nowIso();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO settlements
        (id, workspace_id, idempotency_key, payer_member_id, receiver_member_id, from_account_id, to_account_id,
         amount, currency, base_amount, status, note, requested_by_member_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?)`,
      [
        settlementId, workspaceId, idempotencyKey, payerMemberId, receiverMemberId,
        fromAccountId, toAccountId, amount, ws.base_currency, amount, note, actor.id, now,
      ]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'SETTLEMENT_REQUESTED',
      entityType: 'SETTLEMENT',
      entityId: settlementId,
      after: { payerMemberId, receiverMemberId, amount, note },
    });
  });

  return {
    settlementId,
    deduplicated: false,
    payerName: payer?.display_name || '',
    receiverName: receiver?.display_name || '',
    payerMemberId,
    receiverMemberId,
    amount,
  };
}

export async function decideSettlement(db, workspaceId, actorUserId, { settlementId, decision, reason = null }) {
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw new Error('INVALID_DECISION: Must be APPROVED or REJECTED');
  }

  const settlement = await db.first(
    `SELECT * FROM settlements WHERE id = ? AND workspace_id = ? AND status = 'PENDING'`,
    [settlementId, workspaceId]
  );
  if (!settlement) throw new Error('NOT_FOUND: Pending settlement not found');

  const member = await db.first(
    `SELECT id, role_code FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    [workspaceId, actorUserId]
  );
  if (!member) throw new Error('FORBIDDEN');

  const isReceiver = member.id === settlement.receiver_member_id;
  if (!isReceiver) {
    await requirePermission(db, workspaceId, actorUserId, 'APPROVE_SETTLEMENT');
  }

  const now = nowIso();
  let txId = null;

  await db.transaction(async (tx) => {
    if (decision === 'APPROVED') {
      txId = newId();
      const ledgerEntries = buildLedgerEntries({
        type: TX_TYPES.SETTLEMENT,
        status: 'ACTIVE',
        baseAmount: settlement.base_amount,
        payerMemberId: settlement.payer_member_id,
        receiverMemberId: settlement.receiver_member_id,
        fromAccountId: settlement.from_account_id,
        toAccountId: settlement.to_account_id,
      });

      await tx.run(
        `INSERT INTO transactions
          (id, workspace_id, idempotency_key, type, status, title, amount, currency, base_amount,
           payer_member_id, receiver_member_id, from_account_id, to_account_id, occurred_at,
           created_by_member_id, created_at, updated_at)
         VALUES (?, ?, ?, 'SETTLEMENT', 'ACTIVE', 'تسویه حساب', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          txId, workspaceId, `set_${settlement.id}`, settlement.amount, settlement.currency,
          settlement.base_amount, settlement.payer_member_id, settlement.receiver_member_id,
          settlement.from_account_id, settlement.to_account_id, now, member.id, now, now,
        ]
      );

      for (const e of ledgerEntries) {
        await tx.run(
          `INSERT INTO ledger_entries (id, workspace_id, transaction_id, entry_scope, account_id, member_id, direction, amount, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newId(), workspaceId, txId, e.scope, e.accountId, e.memberId, e.direction, e.amount, now]
        );
      }
    }

    await tx.run(
      `UPDATE settlements
       SET status = ?, transaction_id = ?, decided_by_member_id = ?, decided_at = ?, reject_reason = ?
       WHERE id = ?`,
      [decision, txId, member.id, now, reason, settlement.id]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: member.id,
      action: decision === 'APPROVED' ? 'SETTLEMENT_APPROVED' : 'SETTLEMENT_REJECTED',
      entityType: 'SETTLEMENT',
      entityId: settlement.id,
      after: { decision, transactionId: txId },
      reason,
    });
  });

  return {
    decision,
    transactionId: txId,
    amount: settlement.amount,
    relatedMemberIds: [settlement.payer_member_id, settlement.receiver_member_id],
  };
}
