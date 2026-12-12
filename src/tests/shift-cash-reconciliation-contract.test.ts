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

  it('keeps new physical cash movements linked to the active cashier shift', () => {
    const paths = [
      'src/app/api/transactions/route.ts',
      'src/lib/sale-refund-service.ts',
      'src/app/api/debt/route.ts',
      'src/app/api/expenses/route.ts',
      'src/app/api/gift-cards/route.ts',
      'src/app/api/rentals/route.ts',
      'src/app/api/rentals/[id]/return/route.ts',
      'src/app/api/debt-payment-plans/[id]/installments/[installmentId]/pay/route.ts',
      'src/app/api/cash-drawer/route.ts',
    ];
    for (const path of paths) {
      expect(source(path)).toContain('findActiveCashierShiftId');
    }
  });

  it('keeps legacy M-Pesa-as-cash rows out of running physical drawer balances without deleting history', () => {
    const helper = source('src/lib/active-shift.ts');
    expect(helper).toContain("startsWith: 'M-Pesa payment received'");
    expect(helper).toContain('{ notes: null }');
    const drawer = source('src/app/api/cash-drawer/route.ts');
    expect(drawer).toContain('physicalCashDrawerWhere(storeId)');
  });

  it('records signed cash refunds as an outflow in the cash-drawer summary', () => {
    const drawer = source('src/app/api/cash-drawer/route.ts');
    expect(drawer).toContain("e.action === 'REFUND'");
    expect(drawer).toContain('toDec(e.amount).abs()');
  });
});
