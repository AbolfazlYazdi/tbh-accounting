// tgcloud/lib/core/money.js

export const CURRENCIES = Object.freeze({
  IRT: { code: 'IRT', minorUnit: 1 },
  IRR: { code: 'IRR', minorUnit: 1 },
  USD: { code: 'USD', minorUnit: 100 },
  EUR: { code: 'EUR', minorUnit: 100 },
});

export function assertSafeAmount(amount, label = 'amount') {
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount)) {
    throw new Error(`INVALID_AMOUNT: ${label} must be a safe integer (received: ${amount})`);
  }
}

export function assertPositiveAmount(amount, label = 'amount') {
  assertSafeAmount(amount, label);
  if (amount <= 0) {
    throw new Error(`INVALID_AMOUNT: ${label} must be greater than zero`);
  }
}

export function convertAmount(amount, rateNumerator, rateDenominator = 1) {
  assertSafeAmount(amount, 'amount');
  assertPositiveAmount(rateNumerator, 'rateNumerator');
  assertPositiveAmount(rateDenominator, 'rateDenominator');

  const bigAmount = BigInt(amount);
  const bigNum = BigInt(rateNumerator);
  const bigDen = BigInt(rateDenominator);

  const product = bigAmount * bigNum;
  const halfDen = bigDen / 2n;

  const rounded =
    product >= 0n
      ? (product + halfDen) / bigDen
      : (product - halfDen) / bigDen;

  const result = Number(rounded);
  assertSafeAmount(result, 'convertedAmount');
  return result;
}
