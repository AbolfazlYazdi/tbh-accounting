// tgcloud/handlers/callback_query.js
// هندلر رسمی دکمه‌های شیشه‌ای (منوها، تعویض فضا، تأیید/رد عضویت و تسویه)
import { kv } from 'sdk';
import { createDb, nowIso } from '../lib/infra/db.js';
import { createTelegramClient } from '../lib/infra/telegram.js';
import { ensureUser, listUserWorkspaces, setActiveWorkspace } from '../lib/modules/workspaces/service.js';
import { reviewJoinRequest } from '../lib/modules/membership/service.js';
import { decideSettlement } from '../lib/modules/settlements/service.js';
import { t } from '../lib/modules/i18n/index.js';

export default async function onCallbackQuery(cq) {
  if (!cq?.from) return;

  const db = createDb();
  const tg = createTelegramClient();
  const user = await ensureUser(db, cq.from);
  const chatId = cq.message?.chat?.id ?? cq.from.id;
  const [prefix, action, arg1, arg2] = (cq.data || '').split(':');

  try {
    if (prefix === 'nav') {
      if (action === 'new_ws') {
        await kv.set(`dialog:${chatId}`, { step: 'await_ws_name' }, { ttl: 600 });
        await tg.sendMessage(chatId, t(user.language, 'ask_ws_name'));
      } else if (action === 'join_ws') {
        await kv.set(`dialog:${chatId}`, { step: 'await_invite_code' }, { ttl: 600 });
        await tg.sendMessage(chatId, t(user.language, 'ask_invite_code'));
      } else if (action === 'my_ws') {
        const list = await listUserWorkspaces(db, user.id);
        if (list.length === 0) {
          await tg.sendMessage(chatId, t(user.language, 'no_workspace'));
        } else {
          await tg.sendMessage(chatId, t(user.language, 'ws_list_header'), {
            reply_markup: {
              inline_keyboard: list.map((w) => [
                {
                  text: `${w.id === user.active_workspace_id ? '✅ ' : ''}${w.name} (${w.role_code})`,
                  callback_data: `ws:sel:${w.id}`,
                },
              ]),
            },
          });
        }
      } else if (action === 'toggle_lang') {
        const nextLang = user.language === 'fa' ? 'en' : 'fa';
        await db.run(`UPDATE users SET language = ?, numeral_system = ?, updated_at = ? WHERE id = ?`, [
          nextLang,
          nextLang,
          nowIso(),
          user.id,
        ]);
        await tg.sendMessage(chatId, t(nextLang, 'lang_updated'));
      }
      await tg.answerCallbackQuery(cq.id);
      return;
    }

    if (prefix === 'ws' && action === 'sel') {
      await setActiveWorkspace(db, user.id, arg1);
      const ws = await db.first(`SELECT name FROM workspaces WHERE id = ?`, [arg1]);
      await tg.sendMessage(chatId, t(user.language, 'ws_switched', { name: ws?.name || '' }));
      await tg.answerCallbackQuery(cq.id, t(user.language, 'action_done'));
      return;
    }

    if (prefix === 'jr') {
      const decision = action === 'ok' ? 'APPROVED' : 'REJECTED';
      const res = await reviewJoinRequest(db, arg1, user.id, { requestId: arg2, decision });
      const ws = await db.first(`SELECT name FROM workspaces WHERE id = ?`, [arg1]);
      const applicant = await db.first(`SELECT language FROM users WHERE telegram_id = ?`, [res.applicantTelegramId]);
      const appLang = applicant?.language || 'fa';
      try {
        await tg.sendMessage(
          res.applicantTelegramId,
          t(appLang, decision === 'APPROVED' ? 'notif_join_approved' : 'notif_join_rejected', { ws: ws?.name || '' })
        );
      } catch {
        // ignore
      }
      await tg.answerCallbackQuery(cq.id, t(user.language, 'action_done'));
      return;
    }

    if (prefix === 'set') {
      const decision = action === 'ok' ? 'APPROVED' : 'REJECTED';
      await decideSettlement(db, arg1, user.id, { settlementId: arg2, decision });
      await tg.answerCallbackQuery(cq.id, t(user.language, 'action_done'));
      return;
    }

    await tg.answerCallbackQuery(cq.id);
  } catch (err) {
    await tg.answerCallbackQuery(cq.id, String(err.message || 'Error').slice(0, 180), true);
  }
}
