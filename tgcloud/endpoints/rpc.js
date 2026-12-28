// tgcloud/endpoints/rpc.js
// Endpoint رسمی Telegram Mini App — احراز هویت از طریق ctx.initData.user
import { EndpointError } from 'sdk';
import { createDb, nowIso } from '../lib/infra/db.js';
import { createTelegramClient } from '../lib/infra/telegram.js';
import { getWorkspaceSecrets, saveWorkspaceSecrets } from '../lib/infra/secrets.js';
import { ensureUser, createWorkspace, listUserWorkspaces, setActiveWorkspace } from '../lib/modules/workspaces/service.js';
import { requirePermission, getMemberEffectivePermissions, ALL_PERMISSIONS } from '../lib/modules/permissions/guard.js';
import {
  listMembers,
  addOfflineMember,
  updateMemberRole,
  setMemberPermission,
  listInvitations,
  createInvitation,
  revokeInvitation,
  listJoinRequests,
  reviewJoinRequest,
} from '../lib/modules/membership/service.js';
import {
  listAccounts,
  createAccount,
  listCategories,
  createCategory,
  deactivateCategory,
} from '../lib/modules/accounts/service.js';
import {
  createExpense,
  createTransfer,
  requestDeleteTransaction,
  voidTransaction,
} from '../lib/modules/transactions/service.js';
import {
  createIncome,
  updateExpense,
  listTransactions,
} from '../lib/modules/transactions/extensions.js';
import {
  listSettlements,
  getSmartSettlementSuggestions,
  requestSettlement,
  decideSettlement,
} from '../lib/modules/settlements/service.js';
import { listNotificationSettings, updateNotificationSetting, notifyWorkspaceEvent } from '../lib/modules/notifications/service.js';
import { getWorkspaceSummary, exportTransactionsCsv } from '../lib/modules/reports/service.js';
import { listPublicReportLinks, createPublicReportLink, revokePublicReportLink } from '../lib/modules/public_reports/service.js';
import { listAuditLogs } from '../lib/modules/audit/service.js';
import { exportWorkspaceBackup } from '../lib/modules/backup/service.js';
import { restoreWorkspaceFromBackup } from '../lib/modules/backup/restore.js';
import { t } from '../lib/modules/i18n/index.js';

export default async function rpcEndpoint(input, ctx) {
  const db = createDb();
  const tg = createTelegramClient();

  try {
    const tgUser = ctx?.initData?.user;
    if (!tgUser?.id) {
      throw new EndpointError('Missing verified Telegram user', { code: 'UNAUTHORIZED' });
    }

    const user = await ensureUser(db, tgUser);
    const { method, payload = {} } = input || {};

    let data;
    switch (method) {
      case 'user.bootstrap':
        data = {
          user,
          workspaces: await listUserWorkspaces(db, user.id),
          allPermissions: ALL_PERMISSIONS,
        };
        break;
      case 'user.updatePreferences':
        await db.run(`UPDATE users SET language = ?, numeral_system = ?, updated_at = ? WHERE id = ?`, [
          payload.language || user.language,
          payload.numeralSystem || user.numeral_system,
          nowIso(),
          user.id,
        ]);
        data = { ok: true };
        break;
      case 'user.setActiveWorkspace':
        data = await setActiveWorkspace(db, user.id, payload.workspaceId);
        break;
      case 'workspace.create':
        data = await createWorkspace(db, user, payload);
        break;
      case 'workspace.list':
        data = await listUserWorkspaces(db, user.id);
        break;
      case 'workspace.getMyPermissions': {
        const m = await requirePermission(db, payload.workspaceId, user.id, 'VIEW_BALANCES');
        data = { role: m.role_code, permissions: await getMemberEffectivePermissions(db, payload.workspaceId, m) };
        break;
      }
      case 'workspace.getIntegrationSettings': {
        await requirePermission(db, payload.workspaceId, user.id, 'MANAGE_BACKUP');
        const sec = await getWorkspaceSecrets(payload.workspaceId);
        data = {
          backupChannelId: sec.backupChannelId || '',
          hasBackupSecret: Boolean(sec.backupSecretHex),
          githubRepo: sec.githubRepo || '',
          githubBranch: sec.githubBranch || 'main',
          githubPagesBaseUrl: sec.githubPagesBaseUrl || '',
          hasGithubToken: Boolean(sec.githubToken),
        };
        break;
      }
      case 'workspace.saveIntegrationSettings': {
        await requirePermission(db, payload.workspaceId, user.id, 'MANAGE_BACKUP');
        await saveWorkspaceSecrets(payload.workspaceId, {
          backupChannelId: payload.backupChannelId,
          backupSecretHex: payload.backupSecretHex,
          githubRepo: payload.githubRepo,
          githubBranch: payload.githubBranch,
          githubPagesBaseUrl: payload.githubPagesBaseUrl,
          githubToken: payload.githubToken,
        });
        data = { ok: true };
        break;
      }
      case 'member.list':
        data = await listMembers(db, payload.workspaceId, user.id);
        break;
      case 'member.addOffline':
        data = await addOfflineMember(db, payload.workspaceId, user.id, payload);
        break;
      case 'member.updateRole':
        data = await updateMemberRole(db, payload.workspaceId, user.id, payload);
        break;
      case 'member.setPermission':
        data = await setMemberPermission(db, payload.workspaceId, user.id, payload);
        break;
      case 'invite.list':
        data = await listInvitations(db, payload.workspaceId, user.id);
        break;
      case 'invite.create':
        data = await createInvitation(db, tg, payload.workspaceId, user.id, payload);
        break;
      case 'invite.revoke':
        data = await revokeInvitation(db, payload.workspaceId, user.id, payload);
        break;
      case 'invite.listJoinRequests':
        data = await listJoinRequests(db, payload.workspaceId, user.id);
        break;
      case 'invite.reviewJoinRequest': {
        data = await reviewJoinRequest(db, payload.workspaceId, user.id, payload);
        const ws = await db.first(`SELECT name FROM workspaces WHERE id = ?`, [payload.workspaceId]);
        const applicant = await db.first(`SELECT language FROM users WHERE telegram_id = ?`, [data.applicantTelegramId]);
        try {
          await tg.sendMessage(
            data.applicantTelegramId,
            t(applicant?.language || 'fa', data.decision === 'APPROVED' ? 'notif_join_approved' : 'notif_join_rejected', { ws: ws?.name || '' })
          );
        } catch {
          // ignore
        }
        break;
      }
      case 'account.list':
        data = await listAccounts(db, payload.workspaceId, user.id);
        break;
      case 'account.create':
        data = await createAccount(db, payload.workspaceId, user.id, payload);
        break;
      case 'category.list':
        data = await listCategories(db, payload.workspaceId, user.id, payload);
        break;
      case 'category.create':
        data = await createCategory(db, payload.workspaceId, user.id, payload);
        break;
      case 'category.deactivate':
        data = await deactivateCategory(db, payload.workspaceId, user.id, payload);
        break;
      case 'tx.createExpense':
        data = await createExpense(db, payload.workspaceId, user.id, payload);
        if (!data.deduplicated) {
          await notifyWorkspaceEvent(db, tg, payload.workspaceId, 'EXPENSE_CREATED', {
            defaultScope: 'ALL',
            messageKey: 'notif_expense',
            rawAmount: payload.amount,
            vars: { title: payload.title, payer: user.first_name },
          });
        }
        break;
      case 'tx.createIncome':
        data = await createIncome(db, payload.workspaceId, user.id, payload);
        if (!data.deduplicated) {
          await notifyWorkspaceEvent(db, tg, payload.workspaceId, 'INCOME_CREATED', {
            defaultScope: 'ALL',
            messageKey: 'notif_income',
            rawAmount: payload.amount,
            vars: { title: payload.title, payer: user.first_name },
          });
        }
        break;
      case 'tx.updateExpense':
        data = await updateExpense(db, payload.workspaceId, user.id, payload);
        break;
      case 'tx.list':
        data = await listTransactions(db, payload.workspaceId, user.id, payload);
        break;
      case 'tx.createTransfer':
        data = await createTransfer(db, payload.workspaceId, user.id, payload);
        break;
      case 'tx.requestDelete':
        data = await requestDeleteTransaction(db, payload.workspaceId, user.id, payload);
        await notifyWorkspaceEvent(db, tg, payload.workspaceId, 'DELETE_REQUESTED', {
          defaultScope: 'ADMINS',
          messageKey: 'notif_delete_req',
          rawAmount: data.transaction.amount,
          vars: { title: data.transaction.title, actor: data.actorName, reason: payload.reason || '—' },
        });
        break;
      case 'tx.voidTransaction':
        data = await voidTransaction(db, payload.workspaceId, user.id, payload);
        await notifyWorkspaceEvent(db, tg, payload.workspaceId, 'TRANSACTION_VOIDED', {
          defaultScope: 'ALL',
          messageKey: 'notif_voided',
          vars: { title: data.title },
        });
        break;
      case 'settlement.list':
        data = await listSettlements(db, payload.workspaceId, user.id);
        break;
      case 'settlement.getSuggestions':
        data = await getSmartSettlementSuggestions(db, payload.workspaceId, user.id);
        break;
      case 'settlement.request':
        data = await requestSettlement(db, payload.workspaceId, user.id, payload);
        if (!data.deduplicated) {
          await notifyWorkspaceEvent(db, tg, payload.workspaceId, 'SETTLEMENT_REQUESTED', {
            defaultScope: 'RELATED',
            relatedMemberIds: [data.receiverMemberId],
            messageKey: 'notif_settlement_req',
            rawAmount: data.amount,
            vars: { payer: data.payerName, receiver: data.receiverName },
            buildReplyMarkup: (lang) => ({
              inline_keyboard: [[
                { text: t(lang, 'btn_approve'), callback_data: `set:ok:${payload.workspaceId}:${data.settlementId}` },
                { text: t(lang, 'btn_reject'), callback_data: `set:no:${payload.workspaceId}:${data.settlementId}` },
              ]],
            }),
          });
        }
        break;
      case 'settlement.decide':
        data = await decideSettlement(db, payload.workspaceId, user.id, payload);
        break;
      case 'notification.listSettings':
        data = await listNotificationSettings(db, payload.workspaceId, user.id);
        break;
      case 'notification.updateSetting':
        data = await updateNotificationSetting(db, payload.workspaceId, user.id, payload);
        break;
      case 'report.getSummary':
        data = await getWorkspaceSummary(db, payload.workspaceId, user.id, payload);
        break;
      case 'report.exportCsv':
        data = { csv: await exportTransactionsCsv(db, payload.workspaceId, user.id) };
        break;
      case 'publicReport.list':
        data = await listPublicReportLinks(db, payload.workspaceId, user.id);
        break;
      case 'publicReport.create':
        data = await createPublicReportLink(db, payload.workspaceId, user.id, payload);
        break;
      case 'publicReport.revoke':
        data = await revokePublicReportLink(db, payload.workspaceId, user.id, payload);
        break;
      case 'audit.list':
        data = await listAuditLogs(db, payload.workspaceId, user.id, payload);
        break;
      case 'backup.exportJson':
        data = await exportWorkspaceBackup(db, tg, payload.workspaceId, user.id);
        break;
      case 'backup.restore':
        data = await restoreWorkspaceFromBackup(db, payload.workspaceId, user.id, payload.backupPayload);
        break;
      default:
        throw new Error(`UNKNOWN_METHOD: ${method}`);
    }

    return { ok: true, data, serverTime: nowIso() };
  } catch (err) {
    if (err instanceof EndpointError) throw err;
    const [code = 'INTERNAL_ERROR', ...rest] = String(err.message || 'INTERNAL_ERROR').split(':');
    throw new EndpointError(rest.join(':').trim() || code.trim(), { code: code.trim() });
  }
}
