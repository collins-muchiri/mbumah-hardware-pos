import { describe, expect, it } from 'vitest';
import {
  calculateBaseQuantity,
  calculateBaseUnitCogs,
  prorateBaseQuantity,
  remainingBaseQuantity,
} from '@/lib/base-unit-cogs';

describe('base-unit costing snapshots', () => {
  it('converts a selling-unit bag quantity to base tonnes', () => {
    const baseQuantity = calculateBaseQuantity(2, 0.05);
    expect(baseQuantity).toBe(0.1);
    expect(calculateBaseUnitCogs(10_000, baseQuantity)).toBe(1_000);
  });

  it('converts feet to metres using the same four-decimal stock precision', () => {
    expect(calculateBaseQuantity(3, 0.3048)).toBe(0.9144);
    expect(calculateBaseUnitCogs(60, calculateBaseQuantity(3, 0.3048))).toBe(54.86);
  });

  it('uses one-to-one conversion when no meaningful factor is configured', () => {
    expect(calculateBaseQuantity(3, 1)).toBe(3);
    expect(calculateBaseQuantity(3, 0)).toBe(3);
  });

  it('prorates the original base-unit snapshot for a partial refund', () => {
    expect(prorateBaseQuantity(0.1, 2, 0.5)).toBe(0.025);
    expect(calculateBaseUnitCogs(10_000, prorateBaseQuantity(0.1, 2, 0.5))).toBe(250);
  });

  it('does not re-read or depend on a later product conversion factor', () => {
    const originalBaseQuantity = calculateBaseQuantity(2, 0.05);
    const refundedBaseQuantity = prorateBaseQuantity(originalBaseQuantity, 2, 1);
    expect(refundedBaseQuantity).toBe(0.05);
    // A later live product factor of 0.04 must not alter this refund snapshot.
  });

  it('uses the residual on the final tranche to eliminate rounding drift', () => {
    const first = prorateBaseQuantity(0.1, 3, 1);
    const second = prorateBaseQuantity(0.1, 3, 1);
    const final = remainingBaseQuantity(0.1, first + second);
    expect(first).toBe(0.0333);
    expect(second).toBe(0.0333);
    expect(final).toBe(0.0334);
    expect(first + second + final).toBe(0.1);
  });

  it('rejects invalid costing inputs', () => {
    expect(() => calculateBaseQuantity(-1, 0.05)).toThrow(/cannot be negative/);
    expect(() => prorateBaseQuantity(1, 0, 1)).toThrow(/greater than zero/);
    expect(() => calculateBaseUnitCogs(-1, 1)).toThrow(/cannot be negative/);
  });
});
