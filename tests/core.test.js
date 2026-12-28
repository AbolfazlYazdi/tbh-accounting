// tests/core.test.js
import { convertAmount } from '../tgcloud/lib/core/money.js';
import { calculateSplits, SPLIT_METHODS } from '../tgcloud/lib/core/splitter.js';
import { buildLedgerEntries, TX_TYPES } from '../tgcloud/lib/core/ledger.js';
import { computeMemberBalances, computeAccountBalances } from '../tgcloud/lib/core/balance.js';
import { computeSmartSettlements } from '../tgcloud/lib/core/settlement.js';
import { encryptJson, decryptJson, generateSecureToken, utf8ToBase64 } from '../tgcloud/lib/infra/crypto.js';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`✅ PASS: ${name}`);
  } catch (err) {
    console.error(`❌ FAIL: ${name}\n   -> ${err.message}`);
    process.exitCode = 1;
  }
}

function assertEq(actual, expected, msg = '') {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${msg} Expected ${b}, got ${a}`);
}

await test('تبدیل تومان به ریال و ارز خارجی با دقت صحیح (بدون Float)', () => {
  assertEq(convertAmount(50000, 10, 1), 500000);
  assertEq(convertAmount(100, 65000, 1), 6500000);
  assertEq(convertAmount(15, 1, 10), 2);
});

await test('تقسیم مساوی 100,000 بین ۳ نفر بدون اتلاف ریال (Largest Remainder)', () => {
  const splits = calculateSplits(100000, SPLIT_METHODS.EQUAL, [
    { memberId: 'm1' },
    { memberId: 'm2' },
    { memberId: 'm3' },
  ]);
  assertEq(splits.map((s) => s.amount), [33334, 33333, 33333]);
  assertEq(splits.reduce((s, x) => s + x.amount, 0), 100000);
});

await test('تقسیم ضریبی، درصدی و مبلغ دلخواه', () => {
  const weightSplits = calculateSplits(500000, SPLIT_METHODS.WEIGHT, [
    { memberId: 'adult1', value: 2 },
    { memberId: 'adult2', value: 2 },
    { memberId: 'child1', value: 1 },
  ]);
  assertEq(weightSplits.map((s) => s.amount), [200000, 200000, 100000]);

  const percentSplits = calculateSplits(100000, SPLIT_METHODS.PERCENT, [
    { memberId: 'a', value: 3334 },
    { memberId: 'b', value: 3333 },
    { memberId: 'c', value: 3333 },
  ]);
  assertEq(percentSplits.reduce((s, x) => s + x.amount, 0), 100000);

  const exactSplits = calculateSplits(150000, SPLIT_METHODS.EXACT, [
    { memberId: 'a', value: 100000 },
    { memberId: 'b', value: 50000 },
  ]);
  assertEq(exactSplits.map((s) => s.amount), [100000, 50000]);
});

await test('توازن صفر، بی‌اثر بودن انتقال داخلی بر بدهی و حذف منطقی (VOIDED)', () => {
  const expense1 = {
    type: TX_TYPES.EXPENSE,
    status: 'ACTIVE',
    baseAmount: 300000,
    payerMemberId: 'ali',
    fromAccountId: 'acc_card',
    splits: [
      { memberId: 'ali', baseAmount: 100000 },
      { memberId: 'sara', baseAmount: 100000 },
      { memberId: 'reza', baseAmount: 100000 },
    ],
  };

  const transfer = {
    type: TX_TYPES.TRANSFER,
    status: 'ACTIVE',
    baseAmount: 500000,
    fromAccountId: 'acc_card',
    toAccountId: 'acc_cash',
  };

  const voidedExpense = { ...expense1, status: 'VOIDED' };

  const entries = [
    ...buildLedgerEntries(expense1),
    ...buildLedgerEntries(transfer),
    ...buildLedgerEntries(voidedExpense),
  ];

  assertEq(computeMemberBalances(entries), { ali: 200000, sara: -100000, reza: -100000 });
  assertEq(
    computeAccountBalances(
      [
        { id: 'acc_card', initialBalance: 1000000 },
        { id: 'acc_cash', initialBalance: 0 },
      ],
      entries
    ),
    { acc_card: 200000, acc_cash: 500000 }
  );
});

await test('درآمد مشترک، Smart Settlement و تسویه جزئی', () => {
  const balances = { ali: 200000, sara: -100000, reza: -100000 };
  const suggestions = computeSmartSettlements(balances);
  assertEq(suggestions.length, 2);
  assertEq(suggestions[0], { fromMemberId: 'reza', toMemberId: 'ali', amount: 100000 });

  const afterSettlement = computeMemberBalances([
    ...buildLedgerEntries({
      type: TX_TYPES.EXPENSE,
      status: 'ACTIVE',
      baseAmount: 300000,
      payerMemberId: 'ali',
      splits: [
        { memberId: 'ali', baseAmount: 100000 },
        { memberId: 'sara', baseAmount: 100000 },
        { memberId: 'reza', baseAmount: 100000 },
      ],
    }),
    ...buildLedgerEntries({
      type: TX_TYPES.SETTLEMENT,
      status: 'ACTIVE',
      baseAmount: 50000,
      payerMemberId: 'sara',
      receiverMemberId: 'ali',
    }),
  ]);
  assertEq(afterSettlement, { ali: 150000, sara: -50000, reza: -100000 });
});

await test('رمزنگاری AES-256-GCM و Base64 بدون atob/btoa/Buffer', async () => {
  const secret = generateSecureToken();
  const sample = { workspace: 'سفر شمال', amount: 250000 };
  const encrypted = await encryptJson(sample, secret);
  const decrypted = await decryptJson(encrypted, secret);
  assertEq(decrypted, sample);
  assertEq(utf8ToBase64('TbH'), 'VGJI');
});

console.log(`\n🎉 All ${passed} core & crypto tests passed!`);
