// tgcloud/lib/modules/audit/service.js
import { newId, nowIso } from '../../infra/db.js';
import { requirePermission } from '../permissions/guard.js';

export async function recordAudit(db, {
  workspaceId,
  actorMemberId = null,
  action,
  entityType,
  entityId,
  before = null,
  after = null,
  reason = null,
}) {
  await db.run(
    `INSERT INTO audit_logs
      (id, workspace_id, actor_member_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      workspaceId,
      actorMemberId,
      action,
      entityType,
      entityId,
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      reason,
      nowIso(),
    ]
  );
}

export async function listAuditLogs(db, workspaceId, actorUserId, { limit = 50 } = {}) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_AUDIT_LOG');
  return db.all(
    `SELECT a.*, wm.display_name AS actor_name
     FROM audit_logs a
     LEFT JOIN workspace_members wm ON wm.id = a.actor_member_id
     WHERE a.workspace_id = ?
     ORDER BY a.created_at DESC
     LIMIT ?`,
    [workspaceId, Math.min(Number(limit) || 50, 200)]
  );
}
