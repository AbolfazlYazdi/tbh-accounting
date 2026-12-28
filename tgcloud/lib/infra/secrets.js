// tgcloud/lib/infra/secrets.js
// نگهداری امن تنظیمات اختصاصی هر Workspace در kv (جدا از جداول دیتابیس تا در بکاپ نشت نکند)
import { kv } from 'sdk';

export async function getWorkspaceSecrets(workspaceId) {
  return (await kv.get(`ws_secrets:${workspaceId}`)) || {};
}

export async function saveWorkspaceSecrets(workspaceId, patch) {
  const current = await getWorkspaceSecrets(workspaceId);
  const next = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === '') {
      delete next[k];
    } else if (v !== undefined) {
      next[k] = v;
    }
  }
  await kv.set(`ws_secrets:${workspaceId}`, next);
  return next;
}
