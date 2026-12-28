// tgcloud/lib/core/splitter.js
import { assertPositiveAmount, assertSafeAmount } from './money.js';

export const SPLIT_METHODS = Object.freeze({
  EQUAL: 'EQUAL',
  EXACT: 'EXACT',
  PERCENT: 'PERCENT',
  WEIGHT: 'WEIGHT',
  SINGLE: 'SINGLE',
});

function distributeByWeights(totalAmount, items) {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  if (totalWeight <= 0) {
    throw new Error('INVALID_WEIGHTS: Total weight must be greater than zero');
  }

  const bigTotal = BigInt(totalAmount);
  const bigTotalWeight = BigInt(totalWeight);

  const computed = items.map((item) => {
    const numerator = bigTotal * BigInt(item.weight);
    const floorShare = Number(numerator / bigTotalWeight);
    const remainder = numerator % bigTotalWeight;
    return {
      memberId: item.memberId,
      shareInput: item.shareInput,
      amount: floorShare,
      remainder,
    };
  });

  const allocated = computed.reduce((sum, x) => sum + x.amount, 0);
  const leftover = totalAmount - allocated;

  const order = [...computed].sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder > a.remainder ? 1 : -1;
    }
    return a.memberId.localeCompare(b.memberId);
  });

  for (let i = 0; i < leftover; i++) {
    order[i].amount += 1;
  }

  return computed.map(({ memberId, shareInput, amount }) => ({
    memberId,
    shareInput,
    amount,
  }));
}

export function calculateSplits(totalAmount, method, participants) {
  assertPositiveAmount(totalAmount, 'totalAmount');

  if (!Array.isArray(participants) || participants.length === 0) {
    throw new Error('INVALID_PARTICIPANTS: At least one participant is required');
  }

  const uniqueIds = new Set(participants.map((p) => p.memberId));
  if (uniqueIds.size !== participants.length) {
    throw new Error('DUPLICATE_PARTICIPANT: Participants must be unique');
  }

  switch (method) {
    case SPLIT_METHODS.EQUAL: {
      const items = participants.map((p) => ({
        memberId: p.memberId,
        weight: 1,
        shareInput: 1,
      }));
      return distributeByWeights(totalAmount, items);
    }

    case SPLIT_METHODS.SINGLE: {
      if (participants.length !== 1) {
        throw new Error('INVALID_SINGLE_SPLIT: SINGLE split requires exactly 1 participant');
      }
      return [
        {
          memberId: participants[0].memberId,
          shareInput: totalAmount,
          amount: totalAmount,
        },
      ];
    }

    case SPLIT_METHODS.EXACT: {
      let sum = 0;
      const result = participants.map((p) => {
        assertSafeAmount(p.value, `exact share for ${p.memberId}`);
        if (p.value < 0) {
          throw new Error(`INVALID_EXACT_SHARE: Negative share for ${p.memberId}`);
        }
        sum += p.value;
        return {
          memberId: p.memberId,
          shareInput: p.value,
          amount: p.value,
        };
      });
      if (sum !== totalAmount) {
        throw new Error(
          `SPLIT_MISMATCH: Sum of exact shares (${sum}) does not equal totalAmount (${totalAmount})`
        );
      }
      return result;
    }

    case SPLIT_METHODS.PERCENT: {
      let sumBp = 0;
      const items = participants.map((p) => {
        assertSafeAmount(p.value, `percent (bp) for ${p.memberId}`);
        if (p.value < 0) {
          throw new Error(`INVALID_PERCENT: Negative percent for ${p.memberId}`);
        }
        sumBp += p.value;
        return {
          memberId: p.memberId,
          weight: p.value,
          shareInput: p.value,
        };
      });
      if (sumBp !== 10000) {
        throw new Error(
          `PERCENT_MISMATCH: Sum of percentages must equal 10000 bp / 100% (received: ${sumBp})`
        );
      }
      return distributeByWeights(totalAmount, items);
    }

    case SPLIT_METHODS.WEIGHT: {
      const items = participants.map((p) => {
        assertPositiveAmount(p.value, `weight for ${p.memberId}`);
        return {
          memberId: p.memberId,
          weight: p.value,
          shareInput: p.value,
        };
      });
      return distributeByWeights(totalAmount, items);
    }

    default:
      throw new Error(`UNSUPPORTED_SPLIT_METHOD: ${method}`);
  }
}
