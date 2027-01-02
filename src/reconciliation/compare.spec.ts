import { compare } from './compare.js';

describe('compare', () => {
  const matching = {
    ourPaid: 500_000,
    providerPaid: 500_000,
    ledgerPaid: 500_000,
    ourRefunded: 0,
    providerRefunded: 0,
    ledgerRefunded: 0,
  };
  const refunded = {
    ...matching,
    ourRefunded: 200_000,
    providerRefunded: 200_000,
    ledgerRefunded: 200_000,
  };

  it.each([
    ['a payment', matching, 'MATCHED'],
    ['a refunded payment', refunded, 'MATCHED'],
    ['no provider record', { ...matching, providerPaid: 0 }, 'UNMATCHED'],
    ['no ledger entries', { ...matching, ledgerPaid: 0 }, 'UNMATCHED'],
    ['only a provider record', { ...matching, ourPaid: 0 }, 'UNMATCHED'],
    ['a missing refund', { ...refunded, providerRefunded: 0 }, 'UNMATCHED'],
    [
      'a different payment amount',
      { ...matching, providerPaid: 499_999 },
      'AMOUNT_MISMATCH',
    ],
    [
      'a different refund amount',
      { ...refunded, ledgerRefunded: 100_000 },
      'AMOUNT_MISMATCH',
    ],
  ])('compares %s', (_, totals, result) => {
    expect(compare(totals)).toBe(result);
  });
});
