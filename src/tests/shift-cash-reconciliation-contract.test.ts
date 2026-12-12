import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('shift cash drawer reconciliation contract', () => {
  it('links a new shift opening movement to that shift', () => {
    expect(source('src/app/api/shifts/route.ts')).toContain('shiftId: newShift.id');
  });

  it('uses shift ID and cashier-scoped legacy fallback in Z-read and X-read', () => {
    for (const path of [
      'src/app/api/shifts/[id]/end/route.ts',
      'src/app/api/shifts/[id]/xread/route.ts',
    ]) {
      const route = source(path);
      expect(route).toContain('{ shiftId: shift.id }');
      expect(route).toContain('{ shiftId: null, userId: shift.userId }');
      expect(route).toContain("action: { in: ['SALE', 'CASH_IN', 'CASH_OUT', 'REFUND'] }");
      expect(route).toContain("startsWith: 'M-Pesa payment received'");
    }
  });

  it('does not write M-Pesa receipts into the physical cash drawer', () => {
    const callback = source('src/app/api/payments/mpesa/callback/route.ts');
    expect(callback).not.toContain('cashDrawerLog.create');
  });

  it('keeps new cash movements shift-linked', () => {
    const checkout = source('src/app/api/transactions/route.ts');
    const refunds = source('src/lib/sale-refund-service.ts');
    expect(checkout).toContain('findActiveCashierShiftId');
    expect(refunds).toContain('findActiveCashierShiftId');
  });
});
