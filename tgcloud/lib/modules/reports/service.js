// tgcloud/lib/modules/reports/service.js
import { requirePermission } from '../permissions/guard.js';
import { computeMemberBalances, computeAccountBalances } from '../../core/balance.js';

export async function getWorkspaceSummary(db, workspaceId, actorUserId, { fromDate = null, toDate = null } = {}) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_REPORTS');

  const dateFilter = [];
  const params = [workspaceId];
  if (fromDate) {
    dateFilter.push('occurred_at >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    dateFilter.push('occurred_at <= ?');
    params.push(toDate);
  }
  const whereDate = dateFilter.length ? `AND ${dateFilter.join(' AND ')}` : '';

  const totals = await db.all(
    `SELECT type, SUM(base_amount) AS total, COUNT(*) AS count
     FROM transactions
     WHERE workspace_id = ? AND status = 'ACTIVE' ${whereDate}
     GROUP BY type`,
    params
  );

  const byCategory = await db.all(
    `SELECT c.name AS category_name, t.type, SUM(t.base_amount) AS total
     FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.workspace_id = ? AND t.status = 'ACTIVE' AND t.type IN ('EXPENSE', 'INCOME') ${whereDate}
     GROUP BY t.category_id, t.type
     ORDER BY total DESC`,
    params
  );

  const entries = await db.all(
    `SELECT entry_scope AS scope, account_id AS accountId, member_id AS memberId, direction, amount
     FROM ledger_entries WHERE workspace_id = ?`,
    [workspaceId]
  );

  const accounts = await db.all(
    `SELECT id, name, currency, initial_balance AS initialBalance
     FROM accounts WHERE workspace_id = ? AND status = 'ACTIVE'`,
    [workspaceId]
  );

  const accBalancesMap = computeAccountBalances(accounts, entries);
  const accountDetails = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    currency: a.currency,
    balance: accBalancesMap[a.id] ?? 0,
  }));

  return {
    totals,
    byCategory,
    memberBalances: computeMemberBalances(entries),
    accountBalances: accBalancesMap,
    accountDetails,
  };
}

export async function exportTransactionsCsv(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'VIEW_REPORTS');

  const rows = await db.all(
    `SELECT occurred_at, type, status, title, amount, currency, base_amount
     FROM transactions WHERE workspace_id = ? ORDER BY occurred_at DESC`,
    [workspaceId]
  );

  const escape = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const header = 'occurred_at,type,status,title,amount,currency,base_amount';
  const lines = rows.map((r) =>
    [r.occurred_at, r.type, r.status, r.title, r.amount, r.currency, r.base_amount].map(escape).join(',')
  );

  return [header, ...lines].join('\n');
}
