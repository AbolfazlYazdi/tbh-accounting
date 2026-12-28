// tgcloud/lib/infra/db.js
// لایه دیتابیس رسمی روی { db } از 'sdk' و { sql } از 'sdk/db'
import { db as sdkDb } from 'sdk';
import { sql } from 'sdk/db';

const DEFAULT_ROLE_PERMISSIONS = [
  ['ADMIN', 'MANAGE_MEMBERS'], ['ADMIN', 'MANAGE_INVITES'], ['ADMIN', 'APPROVE_MEMBERS'],
  ['ADMIN', 'CREATE_EXPENSE'], ['ADMIN', 'EDIT_OWN_EXPENSE'], ['ADMIN', 'EDIT_ANY_EXPENSE'],
  ['ADMIN', 'REQUEST_DELETE_EXPENSE'], ['ADMIN', 'VOID_EXPENSE'], ['ADMIN', 'CREATE_INCOME'],
  ['ADMIN', 'MANAGE_ACCOUNTS'], ['ADMIN', 'MANAGE_CATEGORIES'], ['ADMIN', 'CREATE_SETTLEMENT'],
  ['ADMIN', 'APPROVE_SETTLEMENT'], ['ADMIN', 'VIEW_BALANCES'], ['ADMIN', 'VIEW_REPORTS'],
  ['ADMIN', 'MANAGE_PUBLIC_REPORTS'], ['ADMIN', 'VIEW_AUDIT_LOG'], ['ADMIN', 'MANAGE_BACKUP'],
  ['ADMIN', 'MANAGE_NOTIFICATIONS'],
  ['ACCOUNTANT', 'CREATE_EXPENSE'], ['ACCOUNTANT', 'EDIT_OWN_EXPENSE'], ['ACCOUNTANT', 'EDIT_ANY_EXPENSE'],
  ['ACCOUNTANT', 'REQUEST_DELETE_EXPENSE'], ['ACCOUNTANT', 'CREATE_INCOME'],
  ['ACCOUNTANT', 'MANAGE_ACCOUNTS'], ['ACCOUNTANT', 'MANAGE_CATEGORIES'],
  ['ACCOUNTANT', 'CREATE_SETTLEMENT'], ['ACCOUNTANT', 'VIEW_BALANCES'],
  ['ACCOUNTANT', 'VIEW_REPORTS'], ['ACCOUNTANT', 'VIEW_AUDIT_LOG'],
  ['MEMBER', 'CREATE_EXPENSE'], ['MEMBER', 'EDIT_OWN_EXPENSE'],
  ['MEMBER', 'REQUEST_DELETE_EXPENSE'], ['MEMBER', 'CREATE_INCOME'],
  ['MEMBER', 'CREATE_SETTLEMENT'], ['MEMBER', 'VIEW_BALANCES'], ['MEMBER', 'VIEW_REPORTS'],
  ['VIEWER', 'VIEW_BALANCES'], ['VIEWER', 'VIEW_REPORTS'],
];

let seededRoles = false;

export function nowIso() {
  return new Date().toISOString();
}

export function newId() {
  return crypto.randomUUID();
}

/**
 * تبدیل کوئری با پارامترهای ? به Tagged Template رسمی sql از 'sdk/db'
 * تمام مقادیر به صورت Bound Parameter ارسال می‌شوند (مقاوم در برابر SQL Injection)
 */
export function buildSqlQuery(queryText, params = []) {
  if (!params || params.length === 0) {
    return sql.raw(queryText);
  }
  const parts = queryText.split('?');
  if (parts.length - 1 !== params.length) {
    throw new Error(`SQL_PARAM_MISMATCH: expected ${parts.length - 1} params, got ${params.length}`);
  }
  const strings = Object.assign([...parts], { raw: [...parts] });
  return sql(strings, ...params);
}

export function createDb(client = sdkDb) {
  const wrapper = {
    async all(queryText, params = []) {
      const q = buildSqlQuery(queryText, params);
      const rows = await client.all(q);
      return Array.isArray(rows) ? rows : [];
    },

    async first(queryText, params = []) {
      const q = buildSqlQuery(queryText, params);
      const row = await client.get(q);
      return row ?? null;
    },

    async run(queryText, params = []) {
      const q = buildSqlQuery(queryText, params);
      return await client.run(q);
    },

    async transaction(fn) {
      if (typeof client.transaction === 'function') {
        return await client.transaction(async (txClient) => fn(createDb(txClient)));
      }
      return await fn(this);
    },

    async ensureSeeded() {
      if (seededRoles) return;
      const existing = await this.first(`SELECT id FROM role_permissions LIMIT 1`);
      if (!existing) {
        for (const [roleCode, permCode] of DEFAULT_ROLE_PERMISSIONS) {
          await this.run(
            `INSERT OR IGNORE INTO role_permissions (id, role_code, permission_code) VALUES (?, ?, ?)`,
            [`${roleCode}:${permCode}`, roleCode, permCode]
          );
        }
      }
      seededRoles = true;
    },

    async assertExistsInWorkspace(tableName, id, workspaceId, errorCode = 'NOT_FOUND') {
      const allowedTables = new Set([
        'workspace_members',
        'accounts',
        'categories',
        'tags',
        'transactions',
        'settlements',
        'invitations',
      ]);
      if (!allowedTables.has(tableName)) {
        throw new Error(`INTERNAL_ERROR: Disallowed table ${tableName}`);
      }
      const row = await this.first(
        `SELECT id FROM ${tableName} WHERE id = ? AND workspace_id = ?`,
        [id, workspaceId]
      );
      if (!row) {
        throw new Error(`${errorCode}: Record ${id} not found in workspace`);
      }
      return row;
    },
  };

  return wrapper;
}
