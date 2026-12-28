// tgcloud/lib/modules/accounts/service.js
import { newId, nowIso } from '../../infra/db.js';
import { assertSafeAmount } from '../../core/money.js';
import { requirePermission } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

export async function listAccounts(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_BALANCES');
  return db.all(
    `SELECT * FROM accounts WHERE workspace_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC`,
    [workspaceId]
  );
}

export async function createAccount(db, workspaceId, actorUserId, { name, type = 'CASH', currency = 'IRT', initialBalance = 0, ownerMemberId = null, description = null }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_ACCOUNTS');
  if (!name?.trim()) throw new Error('INVALID_INPUT: Account name is required');
  assertSafeAmount(initialBalance, 'initialBalance');

  if (ownerMemberId) {
    await db.assertExistsInWorkspace('workspace_members', ownerMemberId, workspaceId, 'MEMBER_NOT_FOUND');
  }

  const id = newId();
  const now = nowIso();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO accounts (id, workspace_id, name, type, owner_member_id, currency, initial_balance, status, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)`,
      [id, workspaceId, name.trim(), type, ownerMemberId, currency, initialBalance, description, now, now]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'ACCOUNT_CREATED',
      entityType: 'ACCOUNT',
      entityId: id,
      after: { name: name.trim(), type, currency, initialBalance },
    });
  });

  return { accountId: id };
}

export async function listCategories(db, workspaceId, actorUserId, { type = null } = {}) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_REPORTS');
  if (type) {
    return db.all(
      `SELECT * FROM categories WHERE workspace_id = ? AND type = ? AND status = 'ACTIVE' ORDER BY name ASC`,
      [workspaceId, type]
    );
  }
  return db.all(
    `SELECT * FROM categories WHERE workspace_id = ? AND status = 'ACTIVE' ORDER BY type, name ASC`,
    [workspaceId]
  );
}

export async function createCategory(db, workspaceId, actorUserId, { name, type = 'EXPENSE', parentId = null }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_CATEGORIES');
  if (!name?.trim()) throw new Error('INVALID_INPUT: Category name is required');
  if (!['EXPENSE', 'INCOME'].includes(type)) throw new Error('INVALID_INPUT: Invalid category type');
  if (parentId) await db.assertExistsInWorkspace('categories', parentId, workspaceId, 'PARENT_CATEGORY_NOT_FOUND');

  const id = newId();
  const now = nowIso();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO categories (id, workspace_id, parent_id, name, type, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      [id, workspaceId, parentId, name.trim(), type, now]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'CATEGORY_CREATED',
      entityType: 'CATEGORY',
      entityId: id,
      after: { name: name.trim(), type, parentId },
    });
  });

  return { categoryId: id };
}

export async function deactivateCategory(db, workspaceId, actorUserId, { categoryId }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_CATEGORIES');
  await db.assertExistsInWorkspace('categories', categoryId, workspaceId, 'CATEGORY_NOT_FOUND');

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE categories SET status = 'INACTIVE' WHERE id = ? AND workspace_id = ?`,
      [categoryId, workspaceId]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'CATEGORY_DEACTIVATED',
      entityType: 'CATEGORY',
      entityId: categoryId,
    });
  });

  return { ok: true };
}
