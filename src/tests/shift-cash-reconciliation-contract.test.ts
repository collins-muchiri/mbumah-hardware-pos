import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('shift-scoped physical cash audit contract', () => {
  it('uses exact shift identity and includes signed refunds in the closeout query', () => {
    const end = read('src/app/api/shifts/[id]/end/route.ts');
    const xread = read('src/app/api/shifts/[id]/xread/route.ts');
    expect(end).toContain('shiftId,');
    expect(end).toContain("action: { in: ['SALE', 'CASH_IN', 'CASH_OUT', 'REFUND'] }");
    expect(end).toContain('cashReconciliationStatus');
    expect(xread).toContain('shiftId: shift.id');
    expect(xread).toContain('refundCash: totals.refundCash');
    expect(xread).toContain('unassignedMovementCount');
  });

  it('adds signed refunds and subtracts cash-out from expected till cash', () => {
    const helper = read('src/lib/shift-cash.ts');
    expect(helper).toContain('.minus(cashOutDec)');
    expect(helper).toContain('.plus(refundCashDec)');
    expect(helper).toContain("actionAmount('REFUND')");
    expect(helper).not.toContain("actionAmount('MPESA')");
  });

  it('associates opening float, cash sales, and refund logs with the cashier shift', () => {
    const open = read('src/app/api/shifts/route.ts');
    const checkout = read('src/app/api/transactions/route.ts');
    const refunds = read('src/lib/sale-refund-service.ts');
    expect(open).toContain('shiftId: newShift.id');
    expect(checkout).toContain('shiftId: cashShiftId');
    expect(refunds).toContain('getActiveShiftId(tx, original.storeId, params.actorUserId)');
    expect(refunds).toContain("action: 'REFUND'");
  });

  it('does not record M-Pesa callback settlements as physical cash sales', () => {
    const callback = read('src/app/api/payments/mpesa/callback/route.ts');
    expect(callback).not.toContain('cashDrawerLog.create');
    expect(callback).toContain('tx.payment.updateMany');
    expect(callback).toContain('tx.journalEntry.update');
  });

  it('links additional cash inflows and outflows to the operator shift', () => {
    const cashDrawer = read('src/app/api/cash-drawer/route.ts');
    const debt = read('src/app/api/debt/route.ts');
    const expenses = read('src/app/api/expenses/route.ts');
    const giftCards = read('src/app/api/gift-cards/route.ts');
    const rentals = read('src/app/api/rentals/route.ts');
    const rentalReturns = read('src/app/api/rentals/[id]/return/route.ts');
    const instalments = read('src/app/api/debt-payment-plans/[id]/installments/[installmentId]/pay/route.ts');

    for (const source of [cashDrawer, debt, expenses, giftCards, rentals, rentalReturns, instalments]) {
      expect(source).toContain('shiftId: cashShiftId');
    }
  });

  it('leaves historical drawer rows unassigned rather than backfilling overlapping time windows', () => {
    const schema = read('prisma/schema.prisma');
    const migration = read('prisma/migrations/20261212100000_add_cash_drawer_shift_id/migration.sql');
    expect(schema).toContain('shiftId   String?');
    expect(migration).toContain('ADD COLUMN "shiftId" TEXT');
    expect(migration).toContain('Existing rows are deliberately left NULL');
    expect(migration).not.toContain('UPDATE "cash_drawer_logs"');
  });
});
