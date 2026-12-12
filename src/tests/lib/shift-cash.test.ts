import { describe, expect, it } from 'vitest';
import { calculateShiftCashTotals } from '@/lib/shift-cash';

describe('shift physical-cash reconciliation', () => {
  it('subtracts signed cash refunds and does not count mobile-money tender', () => {
    const result = calculateShiftCashTotals(5_000, {
      SALE: 1_000,
      CASH_IN: 500,
      CASH_OUT: 200,
      REFUND: -250,
      MPESA: 2_000,
    });

    expect(result).toEqual({
      salesCash: 1_000,
      cashIn: 500,
      cashOut: 200,
      refundCash: -250,
      expectedCash: 6_050,
    });
  });

  it('supports a sale and cash refund without other drawer movements', () => {
    expect(calculateShiftCashTotals(5_000, {
      SALE: 1_000,
      REFUND: -250,
    }).expectedCash).toBe(5_750);
  });

  it('rounds the expected till balance to two decimal places', () => {
    expect(calculateShiftCashTotals('100.00', {
      SALE: '12.345',
      CASH_IN: 0,
      CASH_OUT: 0,
      REFUND: '-2.345',
    }).expectedCash).toBe(110);
  });

  it('returns the opening float when the shift has no drawer movements', () => {
    expect(calculateShiftCashTotals(4_500, {}).expectedCash).toBe(4_500);
  });
});
