import { calculateFee } from './fee.js';

describe('calculateFee', () => {
  it.each([
    ['the smallest payment, ₦200', 20_000, 10_300],
    ['₦5,000', 500_000, 17_500],
    ['a fee that rounds down', 20_029, 10_300],
    ['a fee that rounds up', 20_034, 10_301],
    ['just below the maximum fee', 12_666_600, 199_999],
    ['the first payment to reach the maximum fee', 12_666_667, 200_000],
    ['the largest payment, ₦10,000,000', 1_000_000_000, 200_000],
  ])('charges the right fee for %s', (_case, amount, fee) => {
    expect(calculateFee(amount)).toBe(fee);
  });
});
