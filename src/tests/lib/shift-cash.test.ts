import { describe, expect, it } from 'vitest';
import { calculateExpectedPhysicalCash } from '@/lib/shift-cash';

describe('physical shift cash reconciliation', () => {
  it('subtracts a signed cash refund from the expected till balance', () => {
    expect(calculateExpectedPhysicalCash(5000, 1000, 0, 0, -250)).toBe(5750);
  });

  it('includes cash receipts and cash outs without counting electronic tender', () => {
    expect(calculateExpectedPhysicalCash(5000, 1000, 300, 100, 0)).toBe(6200);
  });

  it('handles no movements and decimal precision', () => {
    expect(calculateExpectedPhysicalCash(100, 0.1, 0, 0, -0.05)).toBe(100.05);
  });
});
