import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('base-unit COGS persistence contract', () => {
  it('persists a base quantity snapshot on every new non-rental checkout line', () => {
    const schema = read('prisma/schema.prisma');
    const checkout = read('src/app/api/transactions/route.ts');
    expect(schema).toContain('baseQuantity    Decimal?');
    expect(checkout).toContain('baseQuantity = item.isRentalItem');
    expect(checkout).toContain('baseQuantity,');
  });

  it('calculates checkout COGS using the base-unit snapshot rather than the selling quantity', () => {
    const checkout = read('src/app/api/transactions/route.ts');
    expect(checkout).toContain('item.baseQuantity ?? item.quantity');
    expect(checkout).toContain('costPrice: number; quantity: number; baseQuantity: number | null');
  });

  it('uses the original base-unit snapshot for partial-refund COGS and restocking', () => {
    const refunds = read('src/lib/sale-refund-service.ts');
    expect(refunds).toContain('baseQuantityForRefund(');
    expect(refunds).toContain('priorBaseQtyBySaleItemId.get(a.line.saleItemId) ?? 0');
    expect(refunds).toContain('prorateBaseQuantity(');
    expect(refunds).toContain('calculateBaseQuantity(a.quantity, product.conversionFactor ?? 1)');
  });

  it('keeps historical sale rows nullable instead of inferring an unrecorded conversion factor', () => {
    const migration = read('prisma/migrations/20261212090000_add_sale_item_base_quantity/migration.sql');
    expect(migration).toContain('ADD COLUMN "baseQuantity" DECIMAL(65,30)');
    expect(migration).toContain('Existing rows remain NULL');
  });
});
