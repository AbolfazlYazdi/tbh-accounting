// tgcloud/lib/modules/workspaces/service.js
import { newId, nowIso } from '../../infra/db.js';
import { ROLES } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

export async function ensureUser(db, tgUser) {
  await db.ensureSeeded();
  const now = nowIso();
  const existing = await db.first(
    `SELECT * FROM users WHERE telegram_id = ?`,
    [tgUser.id]
  );

  if (existing) {
    await db.run(
      `UPDATE users SET username = ?, first_name = ?, last_name = ?, updated_at = ? WHERE id = ?`,
      [tgUser.username ?? null, tgUser.first_name || 'User', tgUser.last_name ?? null, now, existing.id]
    );
    return {
      ...existing,
      username: tgUser.username ?? null,
      first_name: tgUser.first_name || existing.first_name,
      last_name: tgUser.last_name ?? existing.last_name,
    };
  }

  const user = {
    id: newId(),
    telegram_id: tgUser.id,
    username: tgUser.username ?? null,
    first_name: tgUser.first_name || 'User',
    last_name: tgUser.last_name ?? null,
    language: 'fa',
    numeral_system: 'fa',
    active_workspace_id: null,
    created_at: now,
    updated_at: now,
  };

  await db.run(
    `INSERT INTO users
      (id, telegram_id, username, first_name, last_name, language, numeral_system, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [user.id, user.telegram_id, user.username, user.first_name, user.last_name, user.language, user.numeral_system, now, now]
  );

  return user;
}

/**
 * هر کاربری که Workspace جدیدی بسازد، خودکار OWNER (مدیر اصلی) همان فضا می‌شود.
 */
export async function createWorkspace(db, user, { name, baseCurrency = 'IRT', timezone = 'Asia/Tehran', type = 'GROUP' }) {
  if (!name || !name.trim()) throw new Error('INVALID_INPUT: Workspace name is required');

  const now = nowIso();
  const workspaceId = newId();
  const ownerMemberId = newId();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO workspaces (id, name, type, owner_user_id, base_currency, timezone, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      [workspaceId, name.trim(), type, user.id, baseCurrency, timezone, now, now]
    );

    const displayName = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Owner';
    await tx.run(
      `INSERT INTO workspace_members (id, workspace_id, user_id, display_name, role_code, is_telegram_user, status, joined_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, 'ACTIVE', ?, ?)`,
      [ownerMemberId, workspaceId, user.id, displayName, ROLES.OWNER, now, now]
    );

    await tx.run(
      `INSERT INTO accounts (id, workspace_id, name, type, currency, initial_balance, status, created_at, updated_at)
       VALUES (?, ?, ?, 'SHARED_WALLET', ?, 0, 'ACTIVE', ?, ?)`,
      [newId(), workspaceId, 'صندوق مشترک', baseCurrency, now, now]
    );

    const defaultCategories = [
      ['غذا و رستوران', 'EXPENSE'],
      ['حمل‌ونقل و سوخت', 'EXPENSE'],
      ['اقامت و خرید', 'EXPENSE'],
      ['سایر هزینه‌ها', 'EXPENSE'],
      ['درآمد مشترک', 'INCOME'],
    ];
    for (const [catName, catType] of defaultCategories) {
      await tx.run(
        `INSERT INTO categories (id, workspace_id, name, type, status, created_at)
         VALUES (?, ?, ?, ?, 'ACTIVE', ?)`,
        [newId(), workspaceId, catName, catType, now]
      );
    }

    await tx.run(`UPDATE users SET active_workspace_id = ?, updated_at = ? WHERE id = ?`, [
      workspaceId,
      now,
      user.id,
    ]);

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: ownerMemberId,
      action: 'WORKSPACE_CREATED',
      entityType: 'WORKSPACE',
      entityId: workspaceId,
      after: { name: name.trim(), baseCurrency, timezone, type },
    });
  });

  return { workspaceId, ownerMemberId };
}

export async function listUserWorkspaces(db, userId) {
  return db.all(
    `SELECT w.id, w.name, w.type, w.base_currency, w.timezone, wm.id AS member_id, wm.role_code
     FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = ? AND wm.status = 'ACTIVE' AND w.status = 'ACTIVE'
     ORDER BY w.created_at DESC`,
    [userId]
  );
}

export async function setActiveWorkspace(db, userId, workspaceId) {
  const member = await db.first(
    `SELECT id FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    [workspaceId, userId]
  );
  if (!member) throw new Error('FORBIDDEN: Not a member of this workspace');
  await db.run(`UPDATE users SET active_workspace_id = ?, updated_at = ? WHERE id = ?`, [
    workspaceId,
    nowIso(),
    userId,
  ]);
  return { ok: true };
}
