// tgcloud/lib/modules/i18n/index.js

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

const DICT = {
  fa: {
    welcome: 'به پلتفرم حسابداری ماژولار TbH خوش آمدید.\n\nهر فضایی که بسازید (سفر، دورهمی، خانواده یا گروه)، شما مدیر کامل (Owner) آن خواهید بود.',
    open_panel: '📱 باز کردن پنل کامل (Mini App)',
    btn_new_ws: '➕ ساخت فضای جدید (سفر / دورهمی)',
    btn_join_ws: '🔑 پیوستن با کد دعوت',
    btn_my_ws: '📂 فضاهای من',
    btn_lang: '🌐 English',
    ask_ws_name: 'نام فضای جدید را بفرستید (مثلاً: سفر شمال):',
    ask_invite_code: 'کد دعوت ۸ کاراکتری را ارسال کنید:',
    ws_created_bot: '✅ فضای «{name}» با ارز پایه تومان ساخته شد و شما مدیر اصلی (Owner) آن هستید.\nاکنون می‌توانید از پنل یا دستور /balance کار را ادامه دهید.',
    no_workspace: 'هنوز عضو هیچ فضایی نیستید. با دکمه «ساخت فضای جدید» شروع کنید یا کد دعوت بزنید.',
    ws_list_header: '📂 فضاهای حسابداری شما (برای تغییر فضای فعال روی نام آن بزنید):',
    ws_switched: '✅ فضای فعال به «{name}» تغییر یافت.',
    balance_credit: 'وضعیت شما در «{ws}»: 🟢 طلبکار {amount} {currency}',
    balance_debit: 'وضعیت شما در «{ws}»: 🔴 بدهکار {amount} {currency}',
    balance_zero: 'وضعیت شما در «{ws}»: ⚪ تسویه (۰ {currency})',
    lang_updated: 'زبان شما به فارسی تغییر یافت.',
    join_req_sent: '✅ درخواست عضویت شما ثبت شد و برای مدیر ارسال گردید. پس از تأیید مدیر، دسترسی شما فعال می‌شود.',
    notif_join_req: '👤 درخواست عضویت جدید در «{ws}»:\nمتقاضی: {name}\nآیا عضویت این فرد را تأیید می‌کنید؟',
    notif_join_approved: '🎉 درخواست عضویت شما در «{ws}» توسط مدیر تأیید شد.',
    notif_join_rejected: '❌ درخواست عضویت شما در «{ws}» توسط مدیر رد شد.',
    notif_expense: '🧾 هزینه جدید در «{ws}»:\n{title} — {amount} {currency}\nپرداخت‌کننده: {payer}',
    notif_income: '💰 درآمد جدید در «{ws}»:\n{title} — {amount} {currency}\nدریافت‌کننده: {payer}',
    notif_delete_req: '🗑 درخواست حذف هزینه در «{ws}»:\n{title} ({amount} {currency})\nدرخواست‌کننده: {actor}\nدلیل: {reason}',
    notif_voided: '🚫 تراکنش «{title}» در «{ws}» توسط مدیر لغو (Void) شد و محاسبات به‌روز شدند.',
    notif_settlement_req: '⚖️ درخواست تسویه جدید در «{ws}»:\n{payer} ⬅️ {receiver}\nمبلغ: {amount} {currency}',
    notif_settlement_decided: '⚖️ درخواست تسویه به مبلغ {amount} {currency} در «{ws}» {status} شد.',
    btn_approve: '✅ تأیید',
    btn_reject: '❌ رد',
    action_done: 'عملیات با موفقیت انجام شد.',
  },
  en: {
    welcome: 'Welcome to TbH Modular Accounting Platform.\n\nAny workspace you create (trip, party, family, or group) makes you its full Owner.',
    open_panel: '📱 Open Full Panel (Mini App)',
    btn_new_ws: '➕ Create New Workspace',
    btn_join_ws: '🔑 Join with Invite Code',
    btn_my_ws: '📂 My Workspaces',
    btn_lang: '🌐 فارسی',
    ask_ws_name: 'Send the name of your new workspace (e.g., North Trip):',
    ask_invite_code: 'Send the 8-character invite code:',
    ws_created_bot: '✅ Workspace "{name}" created (base currency: IRT). You are its Owner.',
    no_workspace: 'You are not in any workspace yet. Create a new one or join with an invite code.',
    ws_list_header: '📂 Your workspaces (tap to switch active workspace):',
    ws_switched: '✅ Active workspace switched to "{name}".',
    balance_credit: 'Your status in "{ws}": 🟢 Owed {amount} {currency}',
    balance_debit: 'Your status in "{ws}": 🔴 You owe {amount} {currency}',
    balance_zero: 'Your status in "{ws}": ⚪ Settled (0 {currency})',
    lang_updated: 'Language switched to English.',
    join_req_sent: '✅ Your join request was sent to the admin for approval.',
    notif_join_req: '👤 New join request in "{ws}":\nApplicant: {name}\nApprove membership?',
    notif_join_approved: '🎉 Your join request for "{ws}" has been approved.',
    notif_join_rejected: '❌ Your join request for "{ws}" was rejected.',
    notif_expense: '🧾 New expense in "{ws}":\n{title} — {amount} {currency}\nPaid by: {payer}',
    notif_income: '💰 New income in "{ws}":\n{title} — {amount} {currency}\nReceived by: {payer}',
    notif_delete_req: '🗑 Delete request in "{ws}":\n{title} ({amount} {currency})\nBy: {actor}\nReason: {reason}',
    notif_voided: '🚫 Transaction "{title}" in "{ws}" was voided by admin.',
    notif_settlement_req: '⚖️ New settlement request in "{ws}":\n{payer} -> {receiver}\nAmount: {amount} {currency}',
    notif_settlement_decided: '⚖️ Settlement of {amount} {currency} in "{ws}" was {status}.',
    btn_approve: '✅ Approve',
    btn_reject: '❌ Reject',
    action_done: 'Action completed successfully.',
  },
};

export function formatNumber(value, numeralSystem = 'fa') {
  const formatted = Number(value || 0).toLocaleString('en-US');
  if (numeralSystem !== 'fa') return formatted;
  return formatted.replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

export function t(lang, key, vars = {}) {
  const dict = DICT[lang] || DICT.fa;
  let text = dict[key] || DICT.en[key] || key;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replaceAll(`{${k}}`, String(v));
  }
  return text;
}
