import Decimal from 'decimal.js';
import { toDec, round2 } from '@/lib/utils/financialMath';

type CashAmount = number | string | Decimal | null | undefined;

export interface ShiftCashTotals {
  salesCash: number;
  cashIn: number;
  cashOut: number;
  /** Signed amount: refunds are negative cash movements. */
  refundCash: number;
  expectedCash: number;
}

/**
 * Calculate physical cash only. REFUND is stored as a negative signed amount,
 * so it is added. M-Pesa and other non-cash tenders are intentionally ignored.
 */
export function calculateShiftCashTotals(
  startingCash: CashAmount,
  actions: Record<string, CashAmount>,
): ShiftCashTotals {
  const actionAmount = (action: string) => toDec(actions[action] ?? 0);
  const salesCashDec = actionAmount('SALE');
  const cashInDec = actionAmount('CASH_IN');
  const cashOutDec = actionAmount('CASH_OUT');
  const refundCashDec = actionAmount('REFUND');

  const expectedCash = toDec(startingCash ?? 0)
    .plus(salesCashDec)
    .plus(cashInDec)
    .minus(cashOutDec)
    .plus(refundCashDec);

  return {
    salesCash: round2(salesCashDec),
    cashIn: round2(cashInDec),
    cashOut: round2(cashOutDec),
    refundCash: round2(refundCashDec),
    expectedCash: round2(expectedCash),
  };
}
