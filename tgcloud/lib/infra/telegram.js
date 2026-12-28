// tgcloud/lib/infra/telegram.js
// آداپتور رسمی Telegram Bot API از طریق 'sdk' (بدون نیاز به BOT_TOKEN)
import { api, InputFile, cache } from 'sdk';
import { BOT_USERNAME } from '../config.js';

export function createTelegramClient() {
  return {
    sendMessage(chatId, text, extra = {}) {
      return api.sendMessage({ chat_id: chatId, text, ...extra });
    },

    editMessageText(chatId, messageId, text, extra = {}) {
      return api.editMessageText({ chat_id: chatId, message_id: messageId, text, ...extra });
    },

    answerCallbackQuery(callbackQueryId, text = '', showAlert = false) {
      return api.answerCallbackQuery({
        callback_query_id: callbackQueryId,
        text,
        show_alert: showAlert,
      });
    },

    async getBotUsername() {
      if (BOT_USERNAME) return BOT_USERNAME;
      const cached = await cache.get('sys:bot_username');
      if (cached) return cached;
      const me = await api.getMe();
      if (me?.username) {
        await cache.set('sys:bot_username', me.username, { ttl: 86400 });
        return me.username;
      }
      return '';
    },

    async sendJsonDocument(chatId, filename, jsonObject, caption = '') {
      const bytes = new TextEncoder().encode(JSON.stringify(jsonObject, null, 2));
      const doc = new InputFile(bytes, filename, { type: 'application/json' });
      return api.sendDocument({
        chat_id: chatId,
        document: doc,
        caption,
      });
    },
  };
}
