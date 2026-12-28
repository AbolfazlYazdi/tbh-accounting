// tgcloud/lib/modules/public_reports/service.js
// انتشار گزارش عمومی وب روی GitHub Pages (از طریق sdk fetch) با حفظ حریم خصوصی بدهی/طلب فردی
import { fetch } from 'sdk';
import { newId, nowIso } from '../../infra/db.js';
import { generateSecureToken, sha256Hex, utf8ToBase64 } from '../../infra/crypto.js';
import { getWorkspaceSecrets } from '../../infra/secrets.js';
import { computeMemberBalances } from '../../core/balance.js';
import { requirePermission } from '../permissions/guard.js';
import { recordAudit } from '../audit/service.js';

async function publishToGitHubPages(ghConfig, tokenHash, snapshot) {
  const { githubRepo, githubToken, githubBranch = 'main', githubPagesBaseUrl = '' } = ghConfig;
  const filePath = `docs/public-report/reports/${tokenHash}.json`;
  const apiUrl = `https://api.github.com/repos/${githubRepo}/contents/${filePath}`;

  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${githubToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TbH-Accounting-Bot',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `Publish read-only report snapshot ${tokenHash.slice(0, 8)}`,
      content: utf8ToBase64(JSON.stringify(snapshot, null, 2)),
      branch: githubBranch,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GITHUB_PUBLISH_ERROR: ${res.status} ${errText}`);
  }

  return githubPagesBaseUrl || `https://${githubRepo.split('/')[0]}.github.io/${githubRepo.split('/')[1]}/`;
}

async function deleteFromGitHubPages(ghConfig, tokenHash) {
  const { githubRepo, githubToken, githubBranch = 'main' } = ghConfig;
  const filePath = `docs/public-report/reports/${tokenHash}.json`;
  const apiUrl = `https://api.github.com/repos/${githubRepo}/contents/${filePath}`;

  const getRes = await fetch(`${apiUrl}?ref=${githubBranch}`, {
    headers: {
      Authorization: `Bearer ${githubToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TbH-Accounting-Bot',
    },
  });
  if (!getRes.ok) return;
  const meta = await getRes.json();

  await fetch(apiUrl, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${githubToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TbH-Accounting-Bot',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: `Revoke report snapshot ${tokenHash.slice(0, 8)}`,
      sha: meta.sha,
      branch: githubBranch,
    }),
  });
}

export async function listPublicReportLinks(db, workspaceId, actorUserId) {
  await requirePermission(db, workspaceId, actorUserId, 'MANAGE_PUBLIC_REPORTS');
  return db.all(
    `SELECT id, include_member_balances, public_url, expires_at, status, created_at, revoked_at
     FROM public_report_links WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20`,
    [workspaceId]
  );
}

export async function createPublicReportLink(db, workspaceId, actorUserId, config = {}) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_PUBLIC_REPORTS');

  const {
    fromDate = null,
    toDate = null,
    expiresAt = null,
    includeMemberBalances = false, // پیش‌فرض خاموش مطابق سیاست حریم خصوصی سند مادر
  } = config;

  const rawToken = generateSecureToken();
  const tokenHash = await sha256Hex(rawToken);
  const linkId = newId();
  const now = nowIso();

  const ws = await db.first(`SELECT name, base_currency FROM workspaces WHERE id = ?`, [workspaceId]);
  const members = await db.all(
    `SELECT id, display_name FROM workspace_members WHERE workspace_id = ? AND status = 'ACTIVE'`,
    [workspaceId]
  );
  const transactions = await db.all(
    `SELECT title, type, amount, currency, base_amount, occurred_at, payer_member_id
     FROM transactions
     WHERE workspace_id = ? AND status = 'ACTIVE'
       AND (? IS NULL OR occurred_at >= ?)
       AND (? IS NULL OR occurred_at <= ?)
     ORDER BY occurred_at DESC`,
    [workspaceId, fromDate, fromDate, toDate, toDate]
  );

  const snapshot = {
    workspaceName: ws.name,
    baseCurrency: ws.base_currency,
    generatedAt: now,
    expiresAt,
    members: members.map((m) => ({ id: m.id, name: m.display_name })),
    transactions,
  };

  if (includeMemberBalances) {
    const entries = await db.all(
      `SELECT entry_scope AS scope, account_id AS accountId, member_id AS memberId, direction, amount
       FROM ledger_entries WHERE workspace_id = ?`,
      [workspaceId]
    );
    snapshot.memberBalances = computeMemberBalances(entries);
  }

  let publicUrl = null;
  const secrets = await getWorkspaceSecrets(workspaceId);
  if (secrets.githubRepo && secrets.githubToken) {
    const baseUrl = await publishToGitHubPages(secrets, tokenHash, snapshot);
    const sep = baseUrl.endsWith('/') ? '' : '/';
    publicUrl = `${baseUrl}${sep}?t=${rawToken}`;
  }

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO public_report_links
        (id, workspace_id, token_hash, created_by_member_id, config_json, include_member_balances, public_url, expires_at, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      [linkId, workspaceId, tokenHash, actor.id, JSON.stringify({ fromDate, toDate }), includeMemberBalances ? 1 : 0, publicUrl, expiresAt, now]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'PUBLIC_REPORT_CREATED',
      entityType: 'PUBLIC_REPORT',
      entityId: linkId,
      after: { includeMemberBalances, expiresAt, publishedToGitHub: Boolean(publicUrl) },
    });
  });

  return { linkId, token: rawToken, publicUrl, snapshot };
}

export async function revokePublicReportLink(db, workspaceId, actorUserId, { linkId }) {
  const actor = await requirePermission(db, workspaceId, actorUserId, 'MANAGE_PUBLIC_REPORTS');
  const link = await db.first(
    `SELECT * FROM public_report_links WHERE id = ? AND workspace_id = ? AND status = 'ACTIVE'`,
    [linkId, workspaceId]
  );
  if (!link) throw new Error('NOT_FOUND: Active public report link not found');

  const secrets = await getWorkspaceSecrets(workspaceId);
  if (secrets.githubRepo && secrets.githubToken) {
    await deleteFromGitHubPages(secrets, link.token_hash);
  }

  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE public_report_links SET status = 'REVOKED', revoked_at = ? WHERE id = ?`,
      [nowIso(), linkId]
    );

    await recordAudit(tx, {
      workspaceId,
      actorMemberId: actor.id,
      action: 'PUBLIC_REPORT_REVOKED',
      entityType: 'PUBLIC_REPORT',
      entityId: linkId,
    });
  });

  return { ok: true };
}
