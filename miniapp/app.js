// miniapp/app.js
// اتصال رسمی به Telegram Serverless با الگوی Callback مطابق داکیومنتیشن
const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const UI_STRINGS = {
  fa: {
    tab_dashboard: 'داشبورد', tab_tx: 'ثبت', tab_settlement: 'تسویه', tab_members: 'اعضا', tab_settings: 'تنظیمات',
    your_balance: 'وضعیت خالص شما', total_expense: 'کل هزینه:', total_income: 'کل درآمد:',
    recent_tx: 'تراکنش‌های اخیر', btn_csv: 'خروجی CSV', category_breakdown: 'خلاصه دسته‌بندی‌ها', accounts_title: 'موجودی حساب‌ها',
    tx_expense: 'هزینه', tx_income: 'درآمد', tx_transfer: 'انتقال داخلی',
    lbl_title: 'عنوان', lbl_amount: 'مبلغ (عدد صحیح)', lbl_currency: 'ارز', lbl_fx_num: 'نرخ تبدیل (صورت)', lbl_fx_den: 'مخرج نرخ',
    lbl_payer: 'پرداخت‌کننده', lbl_receiver: 'دریافت‌کننده', lbl_from_acc: 'حساب مبدأ', lbl_to_acc: 'حساب مقصد', lbl_category: 'دسته‌بندی',
    lbl_split_method: 'روش تقسیم', split_equal: 'تقسیم مساوی', split_exact: 'مبلغ دلخواه', split_percent: 'درصدی (مجموع ۱۰۰٪)', split_weight: 'ضریبی',
    lbl_participants: 'افراد مشمول:', btn_submit_tx: 'ثبت نهایی',
    smart_settlements: 'پیشنهاد تسویه هوشمند', pending_settlements: 'تسویه‌ها',
    join_requests_title: 'درخواست‌های عضویت', members_list_title: 'اعضای فعال', add_offline_title: 'افزودن عضو بدون تلگرام',
    btn_add_offline: 'افزودن عضو', invite_tools_title: 'دعوت‌نامه امن', btn_create_invite: 'ساخت کد و لینک دعوت',
    add_account_title: 'تعریف حساب / صندوق جدید', btn_add_acc: 'ساخت حساب', add_cat_title: 'ساخت دسته‌بندی جدید', btn_add_cat: 'ساخت دسته‌بندی',
    public_report_title: 'انتشار گزارش عمومی وب (GitHub Pages)', lbl_pub_balances: 'نمایش بدهی و طلب فردی اعضا (پیش‌فرض خاموش)',
    btn_pub_create: 'ایجاد لینک گزارش عمومی', backup_github_title: 'تنظیمات بکاپ تلگرام و GitHub Pages',
    btn_save_settings: 'ذخیره امن تنظیمات', btn_backup: 'دریافت / ارسال بکاپ JSON',
    audit_title: 'تاریخچه رویدادها (Audit Log)', btn_refresh: 'بارگذاری',
    empty: 'موردی ثبت نشده است.', prompt_ws_name: 'نام فضای حسابداری جدید را وارد کنید:', saved: 'با موفقیت انجام شد.',
    btn_pay: 'ثبت پرداخت', btn_approve: 'تأیید', btn_reject: 'رد', btn_void: 'لغو', btn_req_del: 'درخواست حذف', btn_revoke: 'لغو لینک',
  },
  en: {
    tab_dashboard: 'Dashboard', tab_tx: 'Add', tab_settlement: 'Settle', tab_members: 'Members', tab_settings: 'Settings',
    your_balance: 'Your Net Balance', total_expense: 'Total Expense:', total_income: 'Total Income:',
    recent_tx: 'Recent Transactions', btn_csv: 'Export CSV', category_breakdown: 'By Category', accounts_title: 'Accounts',
    tx_expense: 'Expense', tx_income: 'Income', tx_transfer: 'Transfer',
    lbl_title: 'Title', lbl_amount: 'Amount (Integer)', lbl_currency: 'Currency', lbl_fx_num: 'FX Rate Numerator', lbl_fx_den: 'Denominator',
    lbl_payer: 'Payer', lbl_receiver: 'Receiver', lbl_from_acc: 'From Account', lbl_to_acc: 'To Account', lbl_category: 'Category',
    lbl_split_method: 'Split Method', split_equal: 'Equal Split', split_exact: 'Exact Amounts', split_percent: 'Percentage (100%)', split_weight: 'By Weight',
    lbl_participants: 'Participants:', btn_submit_tx: 'Save',
    smart_settlements: 'Smart Settlement Suggestions', pending_settlements: 'Settlements',
    join_requests_title: 'Pending Join Requests', members_list_title: 'Active Members', add_offline_title: 'Add Offline Member',
    btn_add_offline: 'Add Member', invite_tools_title: 'Secure Invitations', btn_create_invite: 'Generate Code & Link',
    add_account_title: 'Create Account / Wallet', btn_add_acc: 'Create Account', add_cat_title: 'Create Category', btn_add_cat: 'Create Category',
    public_report_title: 'Public Web Report (GitHub Pages)', lbl_pub_balances: 'Include individual balances (off by default)',
    btn_pub_create: 'Publish Public Report', backup_github_title: 'Telegram Backup & GitHub Pages Settings',
    btn_save_settings: 'Save Settings Securely', btn_backup: 'Export / Send JSON Backup',
    audit_title: 'Audit Log', btn_refresh: 'Load',
    empty: 'Nothing here yet.', prompt_ws_name: 'Enter new workspace name:', saved: 'Saved successfully.',
    btn_pay: 'Record Payment', btn_approve: 'Approve', btn_reject: 'Reject', btn_void: 'Void', btn_req_del: 'Req Delete', btn_revoke: 'Revoke',
  },
};

const state = {
  user: null,
  workspaces: [],
  activeWorkspaceId: null,
  myRole: 'MEMBER',
  myPerms: new Set(),
  members: [],
  accounts: [],
  categories: [],
  txType: 'EXPENSE',
  lang: 'fa',
};

/**
 * فراخوانی رسمی Endpoint در Telegram Serverless (مبتنی بر Callback)
 */
function rpc(method, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!tg?.Serverless?.call) {
      return reject(new Error('Telegram Serverless SDK is not available'));
    }
    tg.Serverless.call('rpc', { method, payload }, (err, res) => {
      if (err) {
        return reject(new Error(err.message || err.type || 'RPC Error'));
      }
      resolve(res?.data ?? res);
    });
  });
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2800);
}

function fmt(num) {
  const str = Number(num || 0).toLocaleString('en-US');
  if (state.lang !== 'fa') return str;
  const fa = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/\d/g, (d) => fa[Number(d)]);
}

function applyLanguage(lang) {
  state.lang = lang;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  const dict = UI_STRINGS[lang] || UI_STRINGS.fa;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (dict[key]) el.textContent = dict[key];
  });
}

function memberName(id) {
  return state.members.find((m) => m.id === id)?.display_name || (id ? id.slice(0, 6) : '—');
}

function downloadText(filename, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

function renderParticipantsPicker() {
  const method = document.getElementById('txSplitMethod').value;
  const needsValue = ['EXACT', 'PERCENT', 'WEIGHT'].includes(method);
  const placeholder = method === 'PERCENT' ? '%' : method === 'WEIGHT' ? '×' : 'مبلغ';

  const box = document.getElementById('participantsList');
  box.innerHTML = state.members
    .map(
      (m) => `
      <div class="list-row">
        <label class="row-check">
          <input type="checkbox" class="part-check" value="${m.id}" checked />
          <span>${m.display_name} ${m.is_telegram_user ? '' : '(آفلاین)'}</span>
        </label>
        ${needsValue ? `<input type="number" class="part-val" data-member="${m.id}" min="0" step="1" placeholder="${placeholder}" style="width:95px;padding:5px;" />` : ''}
      </div>`
    )
    .join('');
}

function updateTxFormVisibility() {
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const isTransfer = state.txType === 'TRANSFER';
  const isIncome = state.txType === 'INCOME';

  document.getElementById('txMemberRow').classList.toggle('hidden', isTransfer);
  document.getElementById('splitSection').classList.toggle('hidden', isTransfer);
  document.getElementById('catWrap').classList.toggle('hidden', isTransfer);
  document.getElementById('fromAccWrap').classList.toggle('hidden', isIncome);
  document.getElementById('toAccWrap').classList.toggle('hidden', !isIncome && !isTransfer);

  const lbl = document.getElementById('lblPayerReceiver');
  lbl.textContent = UI_STRINGS[state.lang][isIncome ? 'lbl_receiver' : 'lbl_payer'];

  const txCur = document.getElementById('txCurrency').value;
  document.getElementById('fxRateBox').classList.toggle('hidden', !ws || txCur === ws.base_currency);

  const cats = state.categories.filter((c) => c.type === (isIncome ? 'INCOME' : 'EXPENSE'));
  document.getElementById('txCategory').innerHTML =
    `<option value="">—</option>` + cats.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
}

async function loadWorkspaceData() {
  if (!state.activeWorkspaceId) return;
  const wsId = state.activeWorkspaceId;
  const ws = state.workspaces.find((w) => w.id === wsId);
  const dict = UI_STRINGS[state.lang];

  const [permInfo, summary, settle, members, accounts, categories, txs, settleList] = await Promise.all([
    rpc('workspace.getMyPermissions', { workspaceId: wsId }),
    rpc('report.getSummary', { workspaceId: wsId }),
    rpc('settlement.getSuggestions', { workspaceId: wsId }),
    rpc('member.list', { workspaceId: wsId }),
    rpc('account.list', { workspaceId: wsId }),
    rpc('category.list', { workspaceId: wsId }),
    rpc('tx.list', { workspaceId: wsId, limit: 25 }),
    rpc('settlement.list', { workspaceId: wsId }),
  ]);

  state.myRole = permInfo.role;
  state.myPerms = new Set(permInfo.permissions);
  state.members = members;
  state.accounts = accounts;
  state.categories = categories;

  // داشبورد
  const myBal = summary.memberBalances[ws.member_id] ?? 0;
  const balEl = document.getElementById('myBalanceValue');
  balEl.textContent = `${fmt(myBal)} ${ws.base_currency}`;
  balEl.className = `balance-big ${myBal > 0 ? 'balance-pos' : myBal < 0 ? 'balance-neg' : ''}`;

  const expRow = summary.totals.find((x) => x.type === 'EXPENSE');
  const incRow = summary.totals.find((x) => x.type === 'INCOME');
  document.getElementById('totalExpenseVal').textContent = `${fmt(expRow?.total || 0)} ${ws.base_currency}`;
  document.getElementById('totalIncomeVal').textContent = `${fmt(incRow?.total || 0)} ${ws.base_currency}`;

  // لیست تراکنش‌ها با دکمه لغو / درخواست حذف
  const canVoid = state.myPerms.has('VOID_EXPENSE');
  document.getElementById('txList').innerHTML = txs.length
    ? txs
        .map(
          (t) => `
          <div class="list-row">
            <div>
              <strong>${t.title}</strong> <span class="muted">(${t.type})</span>
              <div class="muted">${t.payer_name || '—'} • ${fmt(t.base_amount)} ${ws.base_currency}</div>
            </div>
            ${
              canVoid
                ? `<button class="btn-sm btn-danger" data-void-tx="${t.id}">${dict.btn_void}</button>`
                : `<button class="btn-sm" data-reqdel-tx="${t.id}">${dict.btn_req_del}</button>`
            }
          </div>`
        )
        .join('')
    : `<div class="muted">${dict.empty}</div>`;

  // دسته‌بندی‌ها و حساب‌ها
  document.getElementById('categoryList').innerHTML = summary.byCategory.length
    ? summary.byCategory
        .map((c) => `<div class="list-row"><span>${c.category_name || '—'}</span><strong>${fmt(c.total)}</strong></div>`)
        .join('')
    : `<div class="muted">${dict.empty}</div>`;

  document.getElementById('accountList').innerHTML = summary.accountDetails.length
    ? summary.accountDetails
        .map((a) => `<div class="list-row"><span>${a.name}</span><strong>${fmt(a.balance)} ${a.currency}</strong></div>`)
        .join('')
    : `<div class="muted">${dict.empty}</div>`;

  // پر کردن فرم ثبت تراکنش
  document.getElementById('txCurrency').value = ws.base_currency;
  document.getElementById('txPayerMember').innerHTML = members
    .map((m) => `<option value="${m.id}" ${m.id === ws.member_id ? 'selected' : ''}>${m.display_name}</option>`)
    .join('');
  const accOpts = `<option value="">—</option>` + accounts.map((a) => `<option value="${a.id}">${a.name}</option>`).join('');
  document.getElementById('txFromAccount').innerHTML = accOpts;
  document.getElementById('txToAccount').innerHTML = accOpts;
  renderParticipantsPicker();
  updateTxFormVisibility();

  // تسویه هوشمند و تاریخچه
  document.getElementById('settlementSuggestions').innerHTML = settle.suggestions.length
    ? settle.suggestions
        .map(
          (s) => `
          <div class="list-row">
            <span>${memberName(s.fromMemberId)} ➔ ${memberName(s.toMemberId)} (${fmt(s.amount)})</span>
            <button class="btn-sm" data-pay-from="${s.fromMemberId}" data-pay-to="${s.toMemberId}" data-pay-amt="${s.amount}">${dict.btn_pay}</button>
          </div>`
        )
        .join('')
    : `<div class="muted">${dict.empty}</div>`;

  document.getElementById('settlementHistory').innerHTML = settleList.length
    ? settleList
        .map(
          (s) => `
          <div class="list-row">
            <div>
              <strong>${s.payer_name || '—'} ➔ ${s.receiver_name || '—'}</strong>
              <div class="muted">${fmt(s.amount)} ${s.currency} • ${s.status}</div>
            </div>
            ${
              s.status === 'PENDING' && (s.receiver_member_id === ws.member_id || state.myPerms.has('APPROVE_SETTLEMENT'))
                ? `<div class="row-gap">
                     <button class="btn-sm" data-set-dec="APPROVED" data-set-id="${s.id}">${dict.btn_approve}</button>
                     <button class="btn-sm btn-danger" data-set-dec="REJECTED" data-set-id="${s.id}">${dict.btn_reject}</button>
                   </div>`
                : ''
            }
          </div>`
        )
        .join('')
    : `<div class="muted">${dict.empty}</div>`;

  // اعضا
  document.getElementById('membersList').innerHTML = members
    .map(
      (m) => `
      <div class="list-row">
        <span>${m.display_name} ${m.is_telegram_user ? '' : '(آفلاین)'}</span>
        <span class="muted">${m.role_code}</span>
      </div>`
    )
    .join('');

  // درخواست‌های عضویت (فقط برای مدیران)
  if (state.myPerms.has('APPROVE_MEMBERS')) {
    const jrs = await rpc('invite.listJoinRequests', { workspaceId: wsId });
    document.getElementById('joinRequestsList').innerHTML = jrs.length
      ? jrs
          .map(
            (r) => `
            <div class="list-row">
              <span>${r.applicant_name}</span>
              <div class="row-gap">
                <button class="btn-sm" data-jr-dec="APPROVED" data-jr-id="${r.id}">${dict.btn_approve}</button>
                <button class="btn-sm btn-danger" data-jr-dec="REJECTED" data-jr-id="${r.id}">${dict.btn_reject}</button>
              </div>
            </div>`
          )
          .join('')
      : `<div class="muted">${dict.empty}</div>`;
  } else {
    document.getElementById('joinRequestsList').innerHTML = `<div class="muted">${dict.empty}</div>`;
  }

  // لینک‌های گزارش عمومی و تنظیمات یکپارچه‌سازی (فقط برای مدیران)
  if (state.myPerms.has('MANAGE_PUBLIC_REPORTS')) {
    const links = await rpc('publicReport.list', { workspaceId: wsId });
    document.getElementById('publicReportsList').innerHTML = links
      .filter((l) => l.status === 'ACTIVE')
      .map(
        (l) => `
        <div class="list-row">
          <span class="muted">${(l.created_at || '').slice(0, 10)}</span>
          <button class="btn-sm btn-danger" data-revoke-pub="${l.id}">${dict.btn_revoke}</button>
        </div>`
      )
      .join('');
  }

  if (state.myPerms.has('MANAGE_BACKUP')) {
    const cfg = await rpc('workspace.getIntegrationSettings', { workspaceId: wsId });
    document.getElementById('setBackupChannel').value = cfg.backupChannelId || '';
    document.getElementById('setGithubRepo').value = cfg.githubRepo || '';
  }
}

async function init() {
  try {
    const boot = await rpc('user.bootstrap');
    state.user = boot.user;
    state.workspaces = boot.workspaces;
    applyLanguage(boot.user.language || 'fa');

    const sel = document.getElementById('workspaceSelect');
    sel.innerHTML = state.workspaces
      .map((w) => `<option value="${w.id}">${w.name} (${w.base_currency})</option>`)
      .join('');

    if (state.workspaces.length > 0) {
      state.activeWorkspaceId = boot.user.active_workspace_id && state.workspaces.some((w) => w.id === boot.user.active_workspace_id)
        ? boot.user.active_workspace_id
        : state.workspaces[0].id;
      sel.value = state.activeWorkspaceId;
      await loadWorkspaceData();
    }
  } catch (err) {
    showToast(err.message);
  }
}

// ناوبری تب‌ها
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab, .view').forEach((el) => el.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`view-${btn.dataset.tab}`).classList.add('active');
  });
});

document.querySelectorAll('.subtab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.subtab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.txType = btn.dataset.txtype;
    updateTxFormVisibility();
  });
});

document.getElementById('workspaceSelect').addEventListener('change', async (e) => {
  state.activeWorkspaceId = e.target.value;
  await rpc('user.setActiveWorkspace', { workspaceId: state.activeWorkspaceId });
  await loadWorkspaceData();
});

document.getElementById('txCurrency').addEventListener('change', updateTxFormVisibility);
document.getElementById('txSplitMethod').addEventListener('change', renderParticipantsPicker);

document.getElementById('btnToggleLang').addEventListener('click', async () => {
  const next = state.lang === 'fa' ? 'en' : 'fa';
  await rpc('user.updatePreferences', { language: next, numeralSystem: next });
  applyLanguage(next);
  await loadWorkspaceData();
});

document.getElementById('btnNewWs').addEventListener('click', async () => {
  const name = prompt(UI_STRINGS[state.lang].prompt_ws_name);
  if (!name) return;
  try {
    await rpc('workspace.create', { name });
    showToast(UI_STRINGS[state.lang].saved);
    await init();
  } catch (err) {
    showToast(err.message);
  }
});

// ثبت هزینه / درآمد / انتقال داخلی
document.getElementById('txForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!state.activeWorkspaceId) return;
  try {
    const amount = Number(document.getElementById('txAmount').value);
    const title = document.getElementById('txTitle').value;
    const currency = document.getElementById('txCurrency').value;
    const rateNumerator = Number(document.getElementById('txRateNum').value) || 1;
    const rateDenominator = Number(document.getElementById('txRateDen').value) || 1;
    const fromAccountId = document.getElementById('txFromAccount').value || null;
    const toAccountId = document.getElementById('txToAccount').value || null;
    const categoryId = document.getElementById('txCategory').value || null;

    if (state.txType === 'TRANSFER') {
      await rpc('tx.createTransfer', {
        workspaceId: state.activeWorkspaceId,
        idempotencyKey: crypto.randomUUID(),
        title, amount, fromAccountId, toAccountId,
      });
    } else {
      const splitMethod = document.getElementById('txSplitMethod').value;
      const checks = Array.from(document.querySelectorAll('.part-check:checked'));
      const participants = checks.map((chk) => {
        const memberId = chk.value;
        if (splitMethod === 'EQUAL') return { memberId };
        const rawVal = Number(document.querySelector(`.part-val[data-member="${memberId}"]`)?.value || 0);
        return { memberId, value: splitMethod === 'PERCENT' ? Math.round(rawVal * 100) : rawVal };
      });
      const memberId = document.getElementById('txPayerMember').value;

      if (state.txType === 'EXPENSE') {
        await rpc('tx.createExpense', {
          workspaceId: state.activeWorkspaceId,
          idempotencyKey: crypto.randomUUID(),
          title, amount, currency, rateNumerator, rateDenominator,
          payerMemberId: memberId, fromAccountId, categoryId, splitMethod, participants,
        });
      } else {
        await rpc('tx.createIncome', {
          workspaceId: state.activeWorkspaceId,
          idempotencyKey: crypto.randomUUID(),
          title, amount, currency, rateNumerator, rateDenominator,
          receiverMemberId: memberId, toAccountId, categoryId, splitMethod, participants,
        });
      }
    }
    e.target.reset();
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

// لغو یا درخواست حذف تراکنش
document.getElementById('txList').addEventListener('click', async (e) => {
  const voidBtn = e.target.closest('[data-void-tx]');
  const reqBtn = e.target.closest('[data-reqdel-tx]');
  try {
    if (voidBtn) {
      const reason = prompt('دلیل لغو تراکنش:') || '';
      await rpc('tx.voidTransaction', { workspaceId: state.activeWorkspaceId, transactionId: voidBtn.dataset.voidTx, reason });
      showToast(UI_STRINGS[state.lang].saved);
      await loadWorkspaceData();
    } else if (reqBtn) {
      const reason = prompt('دلیل درخواست حذف:') || '';
      await rpc('tx.requestDelete', { workspaceId: state.activeWorkspaceId, transactionId: reqBtn.dataset.reqdelTx, reason });
      showToast(UI_STRINGS[state.lang].saved);
      await loadWorkspaceData();
    }
  } catch (err) {
    showToast(err.message);
  }
});

// خروجی CSV
document.getElementById('btnExportCsv').addEventListener('click', async () => {
  try {
    const res = await rpc('report.exportCsv', { workspaceId: state.activeWorkspaceId });
    downloadText(`tbh_report_${Date.now()}.csv`, res.csv, 'text/csv;charset=utf-8');
  } catch (err) {
    showToast(err.message);
  }
});

// تسویه
document.getElementById('settlementSuggestions').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-pay-amt]');
  if (!btn) return;
  try {
    await rpc('settlement.request', {
      workspaceId: state.activeWorkspaceId,
      idempotencyKey: crypto.randomUUID(),
      payerMemberId: btn.dataset.payFrom,
      receiverMemberId: btn.dataset.payTo,
      amount: Number(btn.dataset.payAmt),
    });
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('settlementHistory').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-set-dec]');
  if (!btn) return;
  try {
    await rpc('settlement.decide', {
      workspaceId: state.activeWorkspaceId,
      settlementId: btn.dataset.setId,
      decision: btn.dataset.setDec,
    });
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

// اعضا و دعوت‌نامه‌ها
document.getElementById('joinRequestsList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-jr-dec]');
  if (!btn) return;
  try {
    await rpc('invite.reviewJoinRequest', {
      workspaceId: state.activeWorkspaceId,
      requestId: btn.dataset.jrId,
      decision: btn.dataset.jrDec,
    });
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnAddOffline').addEventListener('click', async () => {
  const input = document.getElementById('offlineMemberName');
  if (!input.value.trim()) return;
  try {
    await rpc('member.addOffline', { workspaceId: state.activeWorkspaceId, displayName: input.value.trim() });
    input.value = '';
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnCreateInvite').addEventListener('click', async () => {
  try {
    const res = await rpc('invite.create', { workspaceId: state.activeWorkspaceId, type: 'LINK' });
    const box = document.getElementById('inviteCodeBox');
    box.textContent = res.inviteLink ? `کد: ${res.code} | لینک: ${res.inviteLink}` : `کد دعوت: ${res.code}`;
    box.classList.remove('hidden');
  } catch (err) {
    showToast(err.message);
  }
});

// تنظیمات، حساب، دسته، گزارش عمومی، بکاپ و Audit
document.getElementById('btnCreateAccount').addEventListener('click', async () => {
  const name = document.getElementById('newAccName').value.trim();
  if (!name) return;
  try {
    await rpc('account.create', {
      workspaceId: state.activeWorkspaceId,
      name,
      type: document.getElementById('newAccType').value,
      initialBalance: Number(document.getElementById('newAccInit').value) || 0,
    });
    document.getElementById('newAccName').value = '';
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnCreateCat').addEventListener('click', async () => {
  const name = document.getElementById('newCatName').value.trim();
  if (!name) return;
  try {
    await rpc('category.create', {
      workspaceId: state.activeWorkspaceId,
      name,
      type: document.getElementById('newCatType').value,
    });
    document.getElementById('newCatName').value = '';
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnCreatePublicReport').addEventListener('click', async () => {
  try {
    const includeMemberBalances = document.getElementById('pubIncludeBalances').checked;
    const res = await rpc('publicReport.create', { workspaceId: state.activeWorkspaceId, includeMemberBalances });
    const box = document.getElementById('publicReportBox');
    box.textContent = res.publicUrl
      ? `لینک گزارش عمومی: ${res.publicUrl}`
      : `گزارش ساخته شد (برای انتشار خودکار روی GitHub Pages، تنظیمات گیت‌هاب را پایین ذخیره کنید). توکن: ${res.token}`;
    box.classList.remove('hidden');
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('publicReportsList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-revoke-pub]');
  if (!btn) return;
  try {
    await rpc('publicReport.revoke', { workspaceId: state.activeWorkspaceId, linkId: btn.dataset.revokePub });
    showToast(UI_STRINGS[state.lang].saved);
    await loadWorkspaceData();
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnSaveIntegrations').addEventListener('click', async () => {
  try {
    await rpc('workspace.saveIntegrationSettings', {
      workspaceId: state.activeWorkspaceId,
      backupChannelId: document.getElementById('setBackupChannel').value.trim() || null,
      backupSecretHex: document.getElementById('setBackupSecret').value.trim() || undefined,
      githubRepo: document.getElementById('setGithubRepo').value.trim() || null,
      githubToken: document.getElementById('setGithubToken').value.trim() || undefined,
    });
    showToast(UI_STRINGS[state.lang].saved);
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnExportBackup').addEventListener('click', async () => {
  try {
    const res = await rpc('backup.exportJson', { workspaceId: state.activeWorkspaceId });
    downloadText(`tbh_backup_${Date.now()}.json`, JSON.stringify(res.payload, null, 2), 'application/json');
    showToast(`بکاپ آماده شد (SHA256: ${res.checksum.slice(0, 8)})`);
  } catch (err) {
    showToast(err.message);
  }
});

document.getElementById('btnLoadAudit').addEventListener('click', async () => {
  try {
    const logs = await rpc('audit.list', { workspaceId: state.activeWorkspaceId, limit: 30 });
    document.getElementById('auditList').innerHTML = logs.length
      ? logs
          .map((l) => `<div class="list-row"><span>${l.action} (${l.actor_name || '—'})</span><span class="muted">${(l.created_at || '').slice(0, 16).replace('T', ' ')}</span></div>`)
          .join('')
      : `<div class="muted">${UI_STRINGS[state.lang].empty}</div>`;
  } catch (err) {
    showToast(err.message);
  }
});

init();
