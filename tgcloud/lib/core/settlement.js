// tgcloud/lib/core/settlement.js

export function computeSmartSettlements(memberBalances) {
  const debtors = [];
  const creditors = [];

  for (const [memberId, balance] of Object.entries(memberBalances)) {
    if (balance < 0) {
      debtors.push({ memberId, amount: -balance });
    } else if (balance > 0) {
      creditors.push({ memberId, amount: balance });
    }
  }

  const sortDesc = (a, b) =>
    b.amount !== a.amount ? b.amount - a.amount : a.memberId.localeCompare(b.memberId);

  const transfers = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort(sortDesc);
    creditors.sort(sortDesc);

    const debtor = debtors[0];
    const creditor = creditors[0];
    const transferAmount = Math.min(debtor.amount, creditor.amount);

    transfers.push({
      fromMemberId: debtor.memberId,
      toMemberId: creditor.memberId,
      amount: transferAmount,
    });

    debtor.amount -= transferAmount;
    creditor.amount -= transferAmount;

    if (debtor.amount === 0) debtors.shift();
    if (creditor.amount === 0) creditors.shift();
  }

  return transfers;
}
