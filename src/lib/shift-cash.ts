import { toDec, round2 } from '@/lib/utils/financialMath';

/**
 * Physical drawer equation. Cash refunds are stored as negative signed
 * movements, so they are added (not subtracted as an absolute amount).
 */
export function calculateExpectedPhysicalCash(
  startingCash: number,
  salesCash: number,
  cashIn: number,
  cashOut: number,
  signedCashRefund: number,
): number {
  return round2(
    toDec(startingCash)
      .plus(toDec(salesCash))
      .plus(toDec(cashIn))
      .minus(toDec(cashOut))
      .plus(toDec(signedCashRefund)),
  );
}
