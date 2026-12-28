// tgcloud/lib/modules/permissions/guard.js

export const ROLES = Object.freeze({
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  ACCOUNTANT: 'ACCOUNTANT',
  MEMBER: 'MEMBER',
  VIEWER: 'VIEWER',
});

export const ALL_PERMISSIONS = Object.freeze([
  'MANAGE_MEMBERS',
  'MANAGE_INVITES',
  'APPROVE_MEMBERS',
  'CREATE_EXPENSE',
  'EDIT_OWN_EXPENSE',
  'EDIT_ANY_EXPENSE',
  'REQUEST_DELETE_EXPENSE',
  'VOID_EXPENSE',
  'CREATE_INCOME',
  'MANAGE_ACCOUNTS',
  'MANAGE_CATEGORIES',
  'CREATE_SETTLEMENT',
  'APPROVE_SETTLEMENT',
  'VIEW_BALANCES',
  'VIEW_REPORTS',
  'MANAGE_PUBLIC_REPORTS',
  'VIEW_AUDIT_LOG',
  'MANAGE_BACKUP',
  'MANAGE_NOTIFICATIONS',
]);

export async function requirePermission(db, workspaceId, userId, permissionCode) {
  await db.ensureSeeded();

  const member = await db.first(
    `SELECT id, workspace_id, user_id, display_name, role_code, status
     FROM workspace_members
     WHERE workspace_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    [workspaceId, userId]
  );

  if (!member) {
    throw new Error('FORBIDDEN: Not an active member of this workspace');
  }

  // هر کسی که سازنده (OWNER) آن Workspace است کنترل کامل همان فضا را دارد
  if (member.role_code === ROLES.OWNER) {
    return member;
  }

  const override = await db.first(
    `SELECT effect FROM member_permissions
     WHERE workspace_id = ? AND member_id = ? AND permission_code = ?`,
    [workspaceId, member.id, permissionCode]
  );

  if (override) {
    if (override.effect === 'ALLOW') return member;
    throw new Error(`PERMISSION_DENIED: Explicitly denied ${permissionCode}`);
  }

  const rolePerm = await db.first(
    `SELECT id FROM role_permissions
     WHERE role_code = ? AND permission_code = ?`,
    [member.role_code, permissionCode]
  );

  if (!rolePerm) {
    throw new Error(`PERMISSION_DENIED: Missing ${permissionCode}`);
  }

  return member;
}

export async function getMemberEffectivePermissions(db, workspaceId, member) {
  await db.ensureSeeded();
  if (member.role_code === ROLES.OWNER) {
    return [...ALL_PERMISSIONS];
  }

  const roleRows = await db.all(
    `SELECT permission_code FROM role_permissions WHERE role_code = ?`,
    [member.role_code]
  );
  const perms = new Set(roleRows.map((r) => r.permission_code));

  const overrides = await db.all(
    `SELECT permission_code, effect FROM member_permissions WHERE workspace_id = ? AND member_id = ?`,
    [workspaceId, member.id]
  );
  for (const ov of overrides) {
    if (ov.effect === 'ALLOW') perms.add(ov.permission_code);
    if (ov.effect === 'DENY') perms.delete(ov.permission_code);
  }
  return Array.from(perms);
}
