// tgcloud/lib/modules/backup/restore.js
import { sha256Hex, decryptJson } from '../../infra/crypto.js';
import { getWorkspaceSecrets } from '../../infra/secrets.js';
import { requirePermission } from '../permissions/guard.js';

export async function validateAndParseBackup(backupPayload, secretHex32Bytes = null) {
  let rawBackup;
  if (backupPayload.encrypted) {
    if (!secretHex32Bytes) throw new Error('MISSING_SECRET: Encryption key required to restore');
    rawBackup = await decryptJson(backupPayload, secretHex32Bytes);
  } else {
    rawBackup = backupPayload.data;
  }

  const computedChecksum = await sha256Hex(JSON.stringify(rawBackup));
  if (computedChecksum !== backupPayload.checksum) {
    throw new Error('CORRUPTED_BACKUP: SHA-256 checksum mismatch');
  }

  if (rawBackup.schemaVersion !== 1) {
    throw new Error(`UNSUPPORTED_SCHEMA_VERSION: ${rawBackup.schemaVersion}`);
  }

  return rawBackup;
}

export async function restoreWorkspaceFromBackup(db, workspaceId, actorUserId, backupPayload) {
  await requirePermission(db, workspaceId, actorUserId, 'MANAGE_BACKUP');
  const secrets = await getWorkspaceSecrets(workspaceId);
  const parsed = await validateAndParseBackup(backupPayload, secrets.backupSecretHex || null);

  if (parsed.workspace.id !== workspaceId) {
    throw new Error('WORKSPACE_MISMATCH: Backup belongs to a different workspace');
  }

  const allowedTables = new Set([
    'workspace_members', 'member_permissions', 'accounts', 'categories', 'tags',
    'transactions', 'transaction_splits', 'transaction_tags', 'ledger_entries',
    'settlements', 'notification_settings', 'audit_logs',
  ]);

  await db.transaction(async (tx) => {
    for (const [tableName, rows] of Object.entries(parsed.tables)) {
      if (!allowedTables.has(tableName)) continue;
      await tx.run(`DELETE FROM ${tableName} WHERE workspace_id = ?`, [workspaceId]);
      for (const row of rows) {
        const cols = Object.keys(row);
        const placeholders = cols.map(() => '?').join(',');
        await tx.run(
          `INSERT INTO ${tableName} (${cols.join(',')}) VALUES (${placeholders})`,
          Object.values(row)
        );
      }
    }
  });

  return { ok: true, restoredTables: Object.keys(parsed.tables).length };
}
