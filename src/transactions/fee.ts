const FLAT_FEE = 10_000; // ₦100
const MAX_FEE = 200_000; // ₦2,000

// 1.5% + ₦100, up to ₦2,000. All amounts are in kobo.
export const calculateFee = (amount: number): number =>
  Math.min(Math.round((amount * 15) / 1000) + FLAT_FEE, MAX_FEE);
