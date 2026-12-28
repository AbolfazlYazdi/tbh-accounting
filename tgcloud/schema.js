// tgcloud/schema.js
// اسکیمای رسمی SQLite مطابق داکیومنتیشن Telegram Serverless (Drizzle-like DSL)
// بدون Foreign Key — یکپارچگی ارجاعی در لایه برنامه کنترل می‌شود.
import { table, text, integer, index, uniqueIndex } from 'sdk/db';

export const users = table('users', {
  id: text('id').primaryKey(),
  telegramId: integer('telegram_id').unique().notNull(),
  username: text('username'),
  firstName: text('first_name').notNull(),
  lastName: text('last_name'),
  language: text('language').notNull().default('fa'),
  numeralSystem: text('numeral_system').notNull().default('fa'),
  activeWorkspaceId: text('active_workspace_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const workspaces = table('workspaces', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').notNull().default('GROUP'),
  ownerUserId: text('owner_user_id').notNull(),
  baseCurrency: text('base_currency').notNull().default('IRT'),
  timezone: text('timezone').notNull().default('Asia/Tehran'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const workspaceMembers = table('workspace_members', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  userId: text('user_id'),
  displayName: text('display_name').notNull(),
  roleCode: text('role_code').notNull(),
  isTelegramUser: integer('is_telegram_user').notNull().default(1),
  status: text('status').notNull().default('ACTIVE'),
  joinedAt: text('joined_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => ({
  wsUserIdx: index('idx_wm_ws_user').on(t.workspaceId, t.userId),
  userStatusIdx: index('idx_wm_user_status').on(t.userId, t.status),
}));

export const rolePermissions = table('role_permissions', {
  id: text('id').primaryKey(),
  roleCode: text('role_code').notNull(),
  permissionCode: text('permission_code').notNull(),
}, (t) => ({
  uqRolePerm: uniqueIndex('uidx_role_perm').on(t.roleCode, t.permissionCode),
}));

export const memberPermissions = table('member_permissions', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  memberId: text('member_id').notNull(),
  permissionCode: text('permission_code').notNull(),
  effect: text('effect').notNull(),
  updatedByMemberId: text('updated_by_member_id').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => ({
  uqMemberPerm: uniqueIndex('uidx_member_perm').on(t.workspaceId, t.memberId, t.permissionCode),
}));

export const invitations = table('invitations', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  code: text('code').unique().notNull(),
  type: text('type').notNull(),
  createdByMemberId: text('created_by_member_id').notNull(),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: text('expires_at'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  wsStatusIdx: index('idx_inv_ws_status').on(t.workspaceId, t.status),
}));

export const joinRequests = table('join_requests', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  invitationId: text('invitation_id').notNull(),
  telegramId: integer('telegram_id').notNull(),
  applicantName: text('applicant_name').notNull(),
  status: text('status').notNull().default('PENDING'),
  reviewedByMemberId: text('reviewed_by_member_id'),
  reviewedAt: text('reviewed_at'),
  note: text('note'),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  wsStatusIdx: index('idx_jr_ws_status').on(t.workspaceId, t.status),
}));

export const accounts = table('accounts', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  ownerMemberId: text('owner_member_id'),
  currency: text('currency').notNull().default('IRT'),
  initialBalance: integer('initial_balance').notNull().default(0),
  status: text('status').notNull().default('ACTIVE'),
  description: text('description'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => ({
  wsStatusIdx: index('idx_acc_ws_status').on(t.workspaceId, t.status),
}));

export const categories = table('categories', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  type: text('type').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  wsTypeIdx: index('idx_cat_ws_type').on(t.workspaceId, t.type, t.status),
}));

export const tags = table('tags', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  uqWsTag: uniqueIndex('uidx_ws_tag').on(t.workspaceId, t.name),
}));

export const exchangeRates = table('exchange_rates', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  fromCurrency: text('from_currency').notNull(),
  toCurrency: text('to_currency').notNull(),
  rateNumerator: integer('rate_numerator').notNull(),
  rateDenominator: integer('rate_denominator').notNull().default(1),
  source: text('source').notNull().default('MANUAL'),
  effectiveAt: text('effective_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const transactions = table('transactions', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  type: text('type').notNull(),
  status: text('status').notNull().default('ACTIVE'),
  title: text('title').notNull(),
  description: text('description'),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull(),
  baseAmount: integer('base_amount').notNull(),
  exchangeRateSnapshot: text('exchange_rate_snapshot'),
  categoryId: text('category_id'),
  payerMemberId: text('payer_member_id'),
  receiverMemberId: text('receiver_member_id'),
  fromAccountId: text('from_account_id'),
  toAccountId: text('to_account_id'),
  splitMethod: text('split_method'),
  receiptFileId: text('receipt_file_id'),
  occurredAt: text('occurred_at').notNull(),
  createdByMemberId: text('created_by_member_id').notNull(),
  voidedByMemberId: text('voided_by_member_id'),
  voidedAt: text('voided_at'),
  voidReason: text('void_reason'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => ({
  uqIdem: uniqueIndex('uidx_tx_idem').on(t.workspaceId, t.idempotencyKey),
  wsDateIdx: index('idx_tx_ws_date').on(t.workspaceId, t.status, t.occurredAt),
}));

export const transactionSplits = table('transaction_splits', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  transactionId: text('transaction_id').notNull(),
  memberId: text('member_id').notNull(),
  shareInput: integer('share_input'),
  amount: integer('amount').notNull(),
  baseAmount: integer('base_amount').notNull(),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  txIdx: index('idx_ts_tx').on(t.workspaceId, t.transactionId),
  memberIdx: index('idx_ts_member').on(t.workspaceId, t.memberId),
}));

export const transactionTags = table('transaction_tags', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  transactionId: text('transaction_id').notNull(),
  tagId: text('tag_id').notNull(),
}, (t) => ({
  uqTxTag: uniqueIndex('uidx_tx_tag').on(t.workspaceId, t.transactionId, t.tagId),
}));

export const ledgerEntries = table('ledger_entries', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  transactionId: text('transaction_id').notNull(),
  entryScope: text('entry_scope').notNull(),
  accountId: text('account_id'),
  memberId: text('member_id'),
  direction: text('direction').notNull(),
  amount: integer('amount').notNull(),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  txIdx: index('idx_le_tx').on(t.workspaceId, t.transactionId),
  memberIdx: index('idx_le_member').on(t.workspaceId, t.memberId),
  accIdx: index('idx_le_acc').on(t.workspaceId, t.accountId),
}));

export const settlements = table('settlements', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  payerMemberId: text('payer_member_id').notNull(),
  receiverMemberId: text('receiver_member_id').notNull(),
  fromAccountId: text('from_account_id'),
  toAccountId: text('to_account_id'),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull(),
  baseAmount: integer('base_amount').notNull(),
  status: text('status').notNull().default('PENDING'),
  transactionId: text('transaction_id'),
  note: text('note'),
  requestedByMemberId: text('requested_by_member_id').notNull(),
  decidedByMemberId: text('decided_by_member_id'),
  decidedAt: text('decided_at'),
  rejectReason: text('reject_reason'),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  uqSetIdem: uniqueIndex('uidx_set_idem').on(t.workspaceId, t.idempotencyKey),
  wsStatusIdx: index('idx_set_ws_status').on(t.workspaceId, t.status),
}));

export const notificationSettings = table('notification_settings', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  eventType: text('event_type').notNull(),
  isEnabled: integer('is_enabled').notNull().default(1),
  recipientScope: text('recipient_scope').notNull(),
  scheduleMode: text('schedule_mode').notNull().default('INSTANT'),
  scheduleHourLocal: integer('schedule_hour_local'),
  scheduleDayOfWeek: integer('schedule_day_of_week'),
  updatedAt: text('updated_at').notNull(),
}, (t) => ({
  uqWsEvent: uniqueIndex('uidx_ns_ws_event').on(t.workspaceId, t.eventType),
}));

export const publicReportLinks = table('public_report_links', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  tokenHash: text('token_hash').unique().notNull(),
  createdByMemberId: text('created_by_member_id').notNull(),
  configJson: text('config_json').notNull(),
  includeMemberBalances: integer('include_member_balances').notNull().default(0),
  publicUrl: text('public_url'),
  expiresAt: text('expires_at'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: text('created_at').notNull(),
  revokedAt: text('revoked_at'),
});

export const auditLogs = table('audit_logs', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id').notNull(),
  actorMemberId: text('actor_member_id'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  beforeJson: text('before_json'),
  afterJson: text('after_json'),
  reason: text('reason'),
  createdAt: text('created_at').notNull(),
}, (t) => ({
  wsDateIdx: index('idx_al_ws_date').on(t.workspaceId, t.createdAt),
}));

export const backups = table('backups', {
  id: text('id').primaryKey(),
  workspaceId: text('workspace_id'),
  schemaVersion: integer('schema_version').notNull(),
  checksumSha256: text('checksum_sha256').notNull(),
  telegramMessageId: integer('telegram_message_id'),
  createdByUserId: text('created_by_user_id'),
  createdAt: text('created_at').notNull(),
});
