// tgcloud/tasks/hourly.js
// تسک پس‌زمینه زمان‌بندی‌شده (اجرای ساعتی بر مبنای UTC و تطبیق با منطقه زمانی هر Workspace)
import { createDb } from '../lib/infra/db.js';
import { createTelegramClient } from '../lib/infra/telegram.js';
import { getWorkspaceSecrets } from '../lib/infra/secrets.js';
import { exportWorkspaceBackup } from '../lib/modules/backup/service.js';

function getLocalHourAndDay(timezone) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || 'Asia/Tehran',
    hour: 'numeric',
    weekday: 'short',
    hour12: false,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dayOfWeek = weekdayMap[parts.find((p) => p.type === 'weekday')?.value] ?? 0;
  return { hour, dayOfWeek };
}

export default async function handleHourlyCron() {
  const db = createDb();
  const tg = createTelegramClient();

  const workspaces = await db.all(
    `SELECT id, name, owner_user_id, timezone FROM workspaces WHERE status = 'ACTIVE'`
  );

  for (const ws of workspaces) {
    const { hour, dayOfWeek } = getLocalHourAndDay(ws.timezone);

    // بکاپ هفتگی خودکار (جمعه‌ها ساعت ۳ بامداد به وقت محلی همان Workspace)
    if (dayOfWeek === 5 && hour === 3) {
      const secrets = await getWorkspaceSecrets(ws.id);
      if (secrets.backupChannelId) {
        try {
          await exportWorkspaceBackup(db, tg, ws.id, ws.owner_user_id);
        } catch (err) {
          console.error(`Auto-backup failed for workspace ${ws.id}:`, err.message);
        }
      }
    }

    const scheduled = await db.all(
      `SELECT event_type, schedule_mode, schedule_hour_local, schedule_day_of_week
       FROM notification_settings
       WHERE workspace_id = ? AND is_enabled = 1 AND schedule_mode IN ('DAILY', 'WEEKLY')`,
      [ws.id]
    );

    for (const s of scheduled) {
      const hourMatch = s.schedule_hour_local === hour;
      const dayMatch = s.schedule_mode === 'DAILY' || s.schedule_day_of_week === dayOfWeek;
      if (hourMatch && dayMatch) {
        console.log(`Scheduled ${s.schedule_mode} digest triggered for ${ws.id} (${s.event_type})`);
      }
    }
  }
}
