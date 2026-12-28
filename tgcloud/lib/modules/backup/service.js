// tgcloud/lib/modules/backup/service.js
import { newId, nowIso } from '../../infra/db.js';
import { sha256Hex, encryptJson } from '../../infra/crypto.js';
import { getWorkspaceSecrets } from '../../infra/secrets.js';
import { requirePermission } from '../permissions/guard.js';

const SCHEMA_VERSION = 1;
const WORKSPACE_TABLES = [
  'workspace_members',
  'member_permissions',
  'accounts',
  'categories',
  'tags',
  'transactions',
  'transaction_splits',
  'transaction_tags',
  'ledger_entries',
  'settlements',
  'notification_settings',
  'audit_logs',
];

export async function exportWorkspaceBackup(db, tg, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'MANAGE_BACKUP');

  const workspace = await db.first(`SELECT * FROM workspaces WHERE id = ?`, [workspaceId]);
  const tables = {};
  for (const tableName of WORKSPACE_TABLES) {
    tables[tableName] = await db.all(`SELECT * FROM ${tableName} WHERE workspace_id = ?`, [workspaceId]);
  }

  const rawBackup = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    workspace,
    tables,
  };

  const checksum = await sha256Hex(JSON.stringify(rawBackup));
  const secrets = await getWorkspaceSecrets(workspaceId);
  const payload = secrets.backupSecretHex
    ? { encrypted: true, checksum, ...(await encryptJson(rawBackup, secrets.backupSecretHex)) }
    : { encrypted: false, checksum, data: rawBackup };

  let telegramMessageId = null;
  if (tg && secrets.backupChannelId) {
    const filename = `tbh_backup_${workspaceId.slice(0, 8)}_${Date.now()}.json`;
    const msg = await tg.sendJsonDocument(
      secrets.backupChannelId,
      filename,
      payload,
      `Backup: ${workspace.name} | SHA256: ${checksum.slice(0, 12)}`
    );
    telegramMessageId = msg?.message_id ?? null;
  }

  const backupId = newId();
  await db.run(
    `INSERT INTO backups (id, workspace_id, schema_version, checksum_sha256, telegram_message_id, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [backupId, workspaceId, SCHEMA_VERSION, checksum, telegramMessageId, actorUserId, nowIso()]
  );

  return { backupId, checksum, telegramMessageId, payload };
}
