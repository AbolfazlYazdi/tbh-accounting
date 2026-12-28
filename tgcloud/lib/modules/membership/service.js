// tgcloud/lib/modules/membership/service.js
import { newId, nowIso } from '../../infra/db.js';
import { generateInviteCode } from '../../infra/crypto.js';
import { requirePermission, ROLES } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

export async function listMembers(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_BALANCES');
  return db.all(
    `SELECT id, user_id, display_name, role_code, is_telegram_user, status, joined_at
     FROM workspace_members
     WHERE workspace_id = ? AND status = 'ACTIVE'
     ORDER BY joined_at ASC`,
    [workspaceId]
  );
}

export async function addOfflineMember(db, workspaceId, actorUserId, { displayName, roleCode = ROLES.MEMBER }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_MEMBERS');
  if (!displayName || !displayName.trim()) throw new Error('INVALID_INPUT: displayName is required');
  if (roleCode === ROLES.OWNER) throw new Error('FORBIDDEN: Cannot assign OWNER role directly');

  const now = nowIso();
  const memberId = newId();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO workspace_members (id, workspace_id, user_id, display_name, role_code, is_telegram_user, status, joined_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, 0, 'ACTIVE', ?, ?)`,
      [memberId, workspaceId, displayName.trim(), roleCode, now, now]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'OFFLINE_MEMBER_ADDED',
      entityType: 'MEMBER',
      entityId: memberId,
      after: { displayName: displayName.trim(), roleCode },
    });
  });

  return { memberId };
}

export async function updateMemberRole(db, workspaceId, actorUserId, { memberId, roleCode }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_MEMBERS');
  if (![ROLES.ADMIN, ROLES.ACCOUNTANT, ROLES.MEMBER, ROLES.VIEWER].includes(roleCode)) {
    throw new Error('INVALID_ROLE: Disallowed target role');
  }

  const target = await db.first(
    `SELECT * FROM workspace_members WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE'`,
    [memberId, workspaceId]
  );
  if (!target) throw new Error('MEMBER_NOT_FOUND: Member not found');
  if (target.role_code === ROLES.OWNER) {
    throw new Error('FORBIDDEN: Cannot change OWNER role');
  }

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE workspace_members SET role_code = ?, updated_at = ? WHERE id = ? AND workspace_id = ?`,
      [roleCode, nowIso(), memberId, workspaceId]
    );
    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'MEMBER_ROLE_UPDATED',
      entityType: 'MEMBER',
      entityId: memberId,
      before: { roleCode: target.role_code },
      after: { roleCode },
    });
  });

  return { ok: true };
}

export async function setMemberPermission(db, workspaceId, actorUserId, { memberId, permissionCode, effect }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_MEMBERS');
  if (!['ALLOW', 'DENY', 'RESET'].includes(effect)) throw new Error('INVALID_EFFECT: Must be ALLOW, DENY, or RESET');
  await db.assertExistsInWorkspace('workspace_members', memberId, workspaceId, 'MEMBER_NOT_FOUND');

  const now = nowIso();
  const id = `${workspaceId}:${memberId}:${permissionCode}`;

  await db.transaction(async (tx) => {
    if (effect === 'RESET') {
      await tx.run(`DELETE FROM member_permissions WHERE id = ?`, [id]);
    } else {
      await tx.run(
        `INSERT INTO member_permissions (id, workspace_id, member_id, permission_code, effect, updated_by_member_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id, member_id, permission_code)
         DO UPDATE SET effect = excluded.effect, updated_by_member_id = excluded.updated_by_member_id, updated_at = excluded.updated_at`,
        [id, workspaceId, memberId, permissionCode, effect, actor.id, now]
      );
    }

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'MEMBER_PERMISSION_UPDATED',
      entityType: 'MEMBER',
      entityId: memberId,
      after: { permissionCode, effect },
    });
  });

  return { ok: true };
}

export async function listInvitations(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'MANAGE_INVITES');
  return db.all(
    `SELECT * FROM invitations WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 30`,
    [workspaceId]
  );
}

export async function createInvitation(db, tg, workspaceId, actorUserId, { type = 'CODE', maxUses = null, expiresAt = null } = {}) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_INVITES');
  const now = nowIso();
  const id = newId();
  const code = generateInviteCode(8);

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO invitations (id, workspace_id, code, type, created_by_member_id, max_uses, used_count, expires_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'ACTIVE', ?)`,
      [id, workspaceId, code, type, actor.id, maxUses, expiresAt, now]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'INVITATION_CREATED',
      entityType: 'INVITATION',
      entityId: id,
      after: { type, maxUses, expiresAt },
    });
  });

  let botUsername = '';
  try {
    botUsername = tg ? await tg.getBotUsername() : '';
  } catch {
    botUsername = '';
  }
  const inviteLink = botUsername ? `https://t.me/${botUsername}?start=inv_${code}` : null;

  return { id, code, inviteLink };
}

export async function revokeInvitation(db, workspaceId, actorUserId, { invitationId }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_INVITES');
  await db.assertExistsInWorkspace('invitations', invitationId, workspaceId, 'INVITATION_NOT_FOUND');

  await db.transaction(async (tx) => {
    await tx.run(`UPDATE invitations SET status = 'REVOKED' WHERE id = ? AND workspace_id = ?`, [
      invitationId,
      workspaceId,
    ]);
    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'INVITATION_REVOKED',
      entityType: 'INVITATION',
      entityId: invitationId,
    });
  });

  return { ok: true };
}

export async function listJoinRequests(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'APPROVE_MEMBERS');
  return db.all(
    `SELECT * FROM join_requests WHERE workspace_id = ? AND status = 'PENDING' ORDER BY created_at DESC`,
    [workspaceId]
  );
}

export async function submitJoinRequest(db, { code, telegramId, applicantName }) {
  const invite = await db.first(
    `SELECT * FROM invitations WHERE code = ? AND status = 'ACTIVE'`,
    [code.trim().toUpperCase()]
  );

  if (!invite) throw new Error('INVALID_INVITE: Invitation not found or inactive');
  if (invite.expires_at && invite.expires_at < nowIso()) {
    throw new Error('EXPIRED_INVITE: Invitation has expired');
  }
  if (invite.max_uses !== null && invite.used_count >= invite.max_uses) {
    throw new Error('INVITE_LIMIT_REACHED: Invitation usage limit reached');
  }

  const existingUser = await db.first(`SELECT id FROM users WHERE telegram_id = ?`, [telegramId]);
  if (existingUser) {
    const alreadyMember = await db.first(
      `SELECT id FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'ACTIVE'`,
      [invite.workspace_id, existingUser.id]
    );
    if (alreadyMember) throw new Error('ALREADY_MEMBER: User is already in this workspace');
  }

  const pendingDup = await db.first(
    `SELECT id FROM join_requests WHERE workspace_id = ? AND telegram_id = ? AND status = 'PENDING'`,
    [invite.workspace_id, telegramId]
  );
  if (pendingDup) return { requestId: pendingDup.id, workspaceId: invite.workspace_id, deduplicated: true };

  const requestId = newId();
  await db.run(
    `INSERT INTO join_requests (id, workspace_id, invitation_id, telegram_id, applicant_name, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
    [requestId, invite.workspace_id, invite.id, telegramId, applicantName, nowIso()]
  );

  return { requestId, workspaceId: invite.workspace_id, deduplicated: false };
}

export async function reviewJoinRequest(db, workspaceId, actorUserId, { requestId, decision, note = null }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'APPROVE_MEMBERS');
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw new Error('INVALID_DECISION: Must be APPROVED or REJECTED');
  }

  const req = await db.first(
    `SELECT * FROM join_requests WHERE id = ? AND workspace_id = ? AND status = 'PENDING'`,
    [requestId, workspaceId]
  );
  if (!req) throw new Error('NOT_FOUND: Pending join request not found');

  const now = nowIso();
  let newMemberId = null;

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE join_requests SET status = ?, reviewed_by_member_id = ?, reviewed_at = ?, note = ? WHERE id = ?`,
      [decision, actor.id, now, note, req.id]
    );

    if (decision === 'APPROVED') {
      const user = await tx.first(`SELECT id FROM users WHERE telegram_id = ?`, [req.telegram_id]);
      if (!user) throw new Error('USER_NOT_FOUND: Applicant must start the bot first');

      newMemberId = newId();
      await tx.run(
        `INSERT INTO workspace_members (id, workspace_id, user_id, display_name, role_code, is_telegram_user, status, joined_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 'ACTIVE', ?, ?)`,
        [newMemberId, workspaceId, user.id, req.applicant_name, ROLES.MEMBER, now, now]
      );

      await tx.run(`UPDATE invitations SET used_count = used_count + 1 WHERE id = ?`, [req.invitation_id]);
      await tx.run(`UPDATE users SET active_workspace_id = COALESCE(active_workspace_id, ?), updated_at = ? WHERE id = ?`, [
        workspaceId,
        now,
        user.id,
      ]);
    }

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: decision === 'APPROVED' ? 'JOIN_REQUEST_APPROVED' : 'JOIN_REQUEST_REJECTED',
      entityType: 'JOIN_REQUEST',
      entityId: req.id,
      after: { decision, newMemberId, note },
    });
  });

  return { decision, newMemberId, applicantTelegramId: req.telegram_id };
}
