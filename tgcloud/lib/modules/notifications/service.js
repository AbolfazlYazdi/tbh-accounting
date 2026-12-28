// tgcloud/lib/modules/notifications/service.js
import { nowIso } from '../../infra/db.js';
import { requirePermission } from '../permissions/guard.js';
import { t, formatNumber } from '../i18n/index.js';

export async function listNotificationSettings(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'MANAGE_NOTIFICATIONS');
  return db.all(
    `SELECT * FROM notification_settings WHERE workspace_id = ?`,
    [workspaceId]
  );
}

export async function updateNotificationSetting(db, workspaceId, actorUserId, { eventType, isEnabled = 1, recipientScope = 'ALL', scheduleMode = 'INSTANT', scheduleHourLocal = null, scheduleDayOfWeek = null }) {
  await requirePermission(db, workspaceId, actorUserId, 'MANAGE_NOTIFICATIONS');
  const id = `${workspaceId}:${eventType}`;
  const now = nowIso();
  await db.run(
    `INSERT INTO notification_settings
      (id, workspace_id, event_type, is_enabled, recipient_scope, schedule_mode, schedule_hour_local, schedule_day_of_week, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(workspace_id, event_type)
     DO UPDATE SET is_enabled = excluded.is_enabled, recipient_scope = excluded.recipient_scope,
       schedule_mode = excluded.schedule_mode, schedule_hour_local = excluded.schedule_hour_local,
       schedule_day_of_week = excluded.schedule_day_of_week, updated_at = excluded.updated_at`,
    [id, workspaceId, eventType, isEnabled ? 1 : 0, recipientScope, scheduleMode, scheduleHourLocal, scheduleDayOfWeek, now]
  );
  return { ok: true };
}

export async function notifyWorkspaceEvent(db, tg, workspaceId, eventType, payload) {
  const setting = await db.first(
    `SELECT is_enabled, recipient_scope, schedule_mode
     FROM notification_settings WHERE workspace_id = ? AND event_type = ?`,
    [workspaceId, eventType]
  );

  if (setting && (setting.is_enabled === 0 || setting.schedule_mode !== 'INSTANT')) {
    return { sent: 0 };
  }

  const scope = setting?.recipient_scope || payload.defaultScope || 'ALL';
  const ws = await db.first(`SELECT name, base_currency FROM workspaces WHERE id = ?`, [workspaceId]);
  if (!ws) return { sent: 0 };

  let recipients = [];
  if (scope === 'ADMINS') {
    recipients = await db.all(
      `SELECT u.telegram_id, u.language, u.numeral_system, wm.id AS member_id
       FROM workspace_members wm JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ? AND wm.status = 'ACTIVE' AND wm.role_code IN ('OWNER', 'ADMIN')`,
      [workspaceId]
    );
  } else if (scope === 'RELATED' && Array.isArray(payload.relatedMemberIds) && payload.relatedMemberIds.length > 0) {
    const placeholders = payload.relatedMemberIds.map(() => '?').join(',');
    recipients = await db.all(
      `SELECT u.telegram_id, u.language, u.numeral_system, wm.id AS member_id
       FROM workspace_members wm JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ? AND wm.status = 'ACTIVE' AND wm.id IN (${placeholders})`,
      [workspaceId, ...payload.relatedMemberIds]
    );
  } else {
    recipients = await db.all(
      `SELECT u.telegram_id, u.language, u.numeral_system, wm.id AS member_id
       FROM workspace_members wm JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = ? AND wm.status = 'ACTIVE' AND wm.is_telegram_user = 1`,
      [workspaceId]
    );
  }

  let sent = 0;
  for (const r of recipients) {
    const text = t(r.language, payload.messageKey, {
      ws: ws.name,
      currency: ws.base_currency,
      ...payload.vars,
      amount: payload.rawAmount !== undefined ? formatNumber(payload.rawAmount, r.numeral_system) : '',
    });

    const extra = payload.buildReplyMarkup ? { reply_markup: payload.buildReplyMarkup(r.language) } : {};
    try {
      await tg.sendMessage(r.telegram_id, text, extra);
      sent++;
    } catch {
      // ignore blocked bot or deleted account errors
    }
  }

  return { sent };
}
