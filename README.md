# TbH — پلتفرم حسابداری ماژولار مبتنی بر Telegram Serverless (نسخه نهایی v3)

این نسخه **۱۰۰٪ مطابق با مستندات رسمی Telegram Serverless (`core.telegram.org/bots/serverless`)** و **سند مادر پروژه TbH** پیاده‌سازی شده است.

## ویژگی‌های کلیدی و تطابق فنی با داکیومنتیشن رسمی
- **اسکیمای رسمی SQLite (`tgcloud/schema.js`)**: تعریف تمام ۲۰ جدول با Drizzle-like DSL (`table`, `text`, `integer`, `index`, `uniqueIndex` از `'sdk/db'`) بدون `Foreign Key`.
- **دیتابیس رسمی (`sdk` + `sdk/db`)**: تمام کوئری‌ها از طریق `{ db } from 'sdk'` و `{ sql } from 'sdk/db'` با پارامترهای Bound امن اجرا می‌شوند.
- **ربات و Mini App یکپارچه (`tgcloud.jsonc`)**:
  - `static: { source: "miniapp" }` — با یک `tgcloud push` هم بک‌اند و هم Mini App روی `https://app<app_id>.tgcloud.ai/` مستقر می‌شوند.
  - `schedules` — اجرای ساعتی `tasks/hourly.js` بر مبنای UTC برای بکاپ هفتگی و اعلان‌های زمان‌بندی‌شده.
  - ارتباط Mini App با الگوی رسمی Callback در `Telegram.WebApp.Serverless.call('rpc', ..., callback)` و احراز هویت `ctx.initData.user`.
- **مالکیت مستقل هر Workspace**: هر کاربری که `/start` بزند و یک سفر، دورهمی یا گروه بسازد، خودکار **Owner (مدیر اصلی)** همان فضا می‌شود و داده‌ها، مجوزها، بکاپ و گزارش عمومی آن فضا کاملاً از سایر فضاها جداست.
- **یکپارچگی کامل GitHub**:
  - `.github/workflows/ci.yml`: اجرای خودکار تست‌های هسته مالی و استقرار اختیاری با `TGCLOUD_TOKEN`.
  - `.github/workflows/pages.yml` + `docs/public-report/index.html`: نمایشگر عمومی وب (فقط خواندنی، دوزبانه RTL/LTR) روی GitHub Pages با خاموش‌بودن پیش‌فرض بدهی/طلب فردی.

---

## راهنمای گام‌به‌گام استقرار (از پوشه دسکتاپ تا اجرای زنده در تلگرام)

### ۱. استخراج فایل و تست محلی هسته حسابداری
محتوای `tbh-accounting-v3.zip` را داخل `C:\Users\AY-LAP\Desktop\tbh-accounting` استخراج کنید و در CMD بزنید:
```cmd
cd C:\Users\AY-LAP\Desktop\tbh-accounting
node tests/core.test.js
```
*(باید پیام `🎉 All 6 core & crypto tests passed!` چاپ شود.)*

### ۲. اتصال به ربات (اگر هنوز لاگین نیستید)
```cmd
tgcloud login
```
*(CLI Access Token از مسیر `@BotFather -> ربات -> Serverless -> CLI Access -> Access token` را وارد کنید.)*

### ۳. آپلود بک‌اند، Mini App و زمان‌بندی‌ها (Push)
```cmd
tgcloud push
```
در پایان خروجی `tgcloud push`، تلگرام آدرس Mini App شما را چاپ می‌کند؛ چیزی شبیه:
`https://app123456.tgcloud.ai/`

### ۴. ساخت تمام جداول دیتابیس (Migrate)
```cmd
tgcloud migrate
```
وقتی لیست ۲۰ جدول جدید را نشان داد و تأیید خواست، **`y`** را بزنید تا جداول ساخته شوند.

### ۵. ثبت آدرس Mini App در ربات (اختیاری ولی پیشنهادی)
1. آدرس `https://app123456.tgcloud.ai/` چاپ‌شده در مرحله ۳ را در فایل **`tgcloud/lib/config.js`** داخل `MINIAPP_URL` قرار دهید و یک‌بار دیگر `tgcloud push` بزنید (تا دکمه «باز کردن پنل» در `/start` هم ظاهر شود).
2. در `@BotFather -> ربات -> Bot Settings -> Menu Button` هم همین آدرس را بگذارید تا دکمه پنل همیشه پایین صفحه چت باشد.

### ۶. همگام‌سازی Webhook و تست نهایی
```cmd
tgcloud webhook sync
tgcloud run handlers/message "{ chat: { id: 1 }, from: { id: 1, first_name: "Test" }, text: "/start" }"
```
سپس در تلگرام به رباتت `/start` بفرست و از ساخت فضای جدید، ثبت هزینه، تسویه هوشمند و Mini App لذت ببر!
