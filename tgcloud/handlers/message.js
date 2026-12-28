// tgcloud/handlers/message.js
// هندلر رسمی پیام‌های متنی ربات در Telegram Serverless
import { kv } from 'sdk';
import { createDb, nowIso } from '../lib/infra/db.js';
import { createTelegramClient } from '../lib/infra/telegram.js';
import { MINIAPP_URL } from '../lib/config.js';
import { ensureUser, createWorkspace, listUserWorkspaces } from '../lib/modules/workspaces/service.js';
import { submitJoinRequest } from '../lib/modules/membership/service.js';
import { getSmartSettlementSuggestions } from '../lib/modules/settlements/service.js';
import { notifyWorkspaceEvent } from '../lib/modules/notifications/service.js';
import { t, formatNumber } from '../lib/modules/i18n/index.js';

function buildMainMenu(lang) {
  const rows = [];
  if (MINIAPP_URL) {
    rows.push([{ text: t(lang, 'open_panel'), web_app: { url: MINIAPP_URL } }]);
  }
  rows.push([
    { text: t(lang, 'btn_new_ws'), callback_data: 'nav:new_ws' },
    { text: t(lang, 'btn_join_ws'), callback_data: 'nav:join_ws' },
  ]);
  rows.push([
    { text: t(lang, 'btn_my_ws'), callback_data: 'nav:my_ws' },
    { text: t(lang, 'btn_lang'), callback_data: 'nav:toggle_lang' },
  ]);
  return { inline_keyboard: rows };
}

async function handleJoinCode(db, tg, user, chatId, code) {
  try {
    const res = await submitJoinRequest(db, {
      code,
      telegramId: user.telegram_id,
      applicantName: [user.first_name, user.last_name].filter(Boolean).join(' '),
    });
    await tg.sendMessage(chatId, t(user.language, 'join_req_sent'));

    if (!res.deduplicated) {
      await notifyWorkspaceEvent(db, tg, res.workspaceId, 'JOIN_REQUEST', {
        defaultScope: 'ADMINS',
        messageKey: 'notif_join_req',
        vars: { name: [user.first_name, user.last_name].filter(Boolean).join(' ') },
        buildReplyMarkup: (adminLang) => ({
          inline_keyboard: [[
            { text: t(adminLang, 'btn_approve'), callback_data: `jr:ok:${res.workspaceId}:${res.requestId}` },
            { text: t(adminLang, 'btn_reject'), callback_data: `jr:no:${res.workspaceId}:${res.requestId}` },
          ]],
        }),
      });
    }
  } catch (err) {
    await tg.sendMessage(chatId, err.message);
  }
}

export default async function onMessage(msg) {
  if (!msg?.text || !msg.from) return;

  const db = createDb();
  const tg = createTelegramClient();
  const user = await ensureUser(db, msg.from);
  const text = msg.text.trim();
  const chatId = msg.chat.id;

  // دستورات پایه
  if (text.startsWith('/start')) {
    await kv.delete(`dialog:${chatId}`);
    const payload = text.split(' ')[1];
    if (payload && payload.startsWith('inv_')) {
      await handleJoinCode(db, tg, user, chatId, payload.slice(4));
      return;
    }
    await tg.sendMessage(chatId, t(user.language, 'welcome'), {
      reply_markup: buildMainMenu(user.language),
    });
    return;
  }

  if (text === '/new') {
    await kv.set(`dialog:${chatId}`, { step: 'await_ws_name' }, { ttl: 600 });
    await tg.sendMessage(chatId, t(user.language, 'ask_ws_name'));
    return;
  }

  if (text.startsWith('/join ')) {
    await kv.delete(`dialog:${chatId}`);
    await handleJoinCode(db, tg, user, chatId, text.slice(6).trim());
    return;
  }

  if (text === '/lang') {
    const nextLang = user.language === 'fa' ? 'en' : 'fa';
    await db.run(`UPDATE users SET language = ?, numeral_system = ?, updated_at = ? WHERE id = ?`, [
      nextLang,
      nextLang,
      nowIso(),
      user.id,
    ]);
    await tg.sendMessage(chatId, t(nextLang, 'lang_updated'), {
      reply_markup: buildMainMenu(nextLang),
    });
    return;
  }

  if (text === '/balance') {
    if (!user.active_workspace_id) {
      await tg.sendMessage(chatId, t(user.language, 'no_workspace'), {
        reply_markup: buildMainMenu(user.language),
      });
      return;
    }
    const ws = await db.first(`SELECT name, base_currency FROM workspaces WHERE id = ?`, [user.active_workspace_id]);
    const member = await db.first(
      `SELECT id FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'ACTIVE'`,
      [user.active_workspace_id, user.id]
    );
    if (!ws || !member) {
      await tg.sendMessage(chatId, t(user.language, 'no_workspace'));
      return;
    }
    const { balances } = await getSmartSettlementSuggestions(db, user.active_workspace_id, user.id);
    const net = balances[member.id] ?? 0;

    const key = net > 0 ? 'balance_credit' : net < 0 ? 'balance_debit' : 'balance_zero';
    await tg.sendMessage(
      chatId,
      t(user.language, key, {
        ws: ws.name,
        amount: formatNumber(Math.abs(net), user.numeral_system),
        currency: ws.base_currency,
      })
    );
    return;
  }

  if (text === '/workspaces') {
    const list = await listUserWorkspaces(db, user.id);
    if (list.length === 0) {
      await tg.sendMessage(chatId, t(user.language, 'no_workspace'), {
        reply_markup: buildMainMenu(user.language),
      });
      return;
    }
    await tg.sendMessage(chatId, t(user.language, 'ws_list_header'), {
      reply_markup: {
        inline_keyboard: list.map((w) => [
          {
            text: `${w.id === user.active_workspace_id ? '✅ ' : ''}${w.name} (${w.role_code} - ${w.base_currency})`,
            callback_data: `ws:sel:${w.id}`,
          },
        ]),
      },
    });
    return;
  }

  // بررسی وضعیت دیالوگ‌های چندمرحله‌ای ذخیره‌شده در kv
  const dialog = await kv.get(`dialog:${chatId}`);
  if (dialog?.step === 'await_ws_name') {
    await kv.delete(`dialog:${chatId}`);
    try {
      await createWorkspace(db, user, { name: text });
      await tg.sendMessage(chatId, t(user.language, 'ws_created_bot', { name: text }), {
        reply_markup: buildMainMenu(user.language),
      });
    } catch (err) {
      await tg.sendMessage(chatId, err.message);
    }
    return;
  }

  if (dialog?.step === 'await_invite_code') {
    await kv.delete(`dialog:${chatId}`);
    await handleJoinCode(db, tg, user, chatId, text);
    return;
  }

  await tg.sendMessage(chatId, t(user.language, 'welcome'), {
    reply_markup: buildMainMenu(user.language),
  });
}
