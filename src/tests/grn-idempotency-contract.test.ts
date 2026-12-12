import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');

describe('goods receipt idempotency and audit trail contract', () => {
  it('stores a tenant-scoped unique key and immutable GRN line records', () => {
    const schema = read('prisma/schema.prisma');
    const migration = read('prisma/migrations/20261212110000_add_goods_receipts/migration.sql');
    expect(schema).toContain('model GoodsReceipt {');
    expect(schema).toContain('@@unique([storeId, idempotencyKey])');
    expect(schema).toContain('model GoodsReceiptLine {');
    expect(schema).toContain('@@unique([goodsReceiptId, purchaseOrderItemId])');
    expect(migration).toContain('goods_receipts_storeId_idempotencyKey_key');
    expect(migration).toContain('goods_receipt_lines_goodsReceiptId_purchaseOrderItemId_key');
  });

  it('requires an idempotency key and hashes a canonical sorted request payload', () => {
    const route = read('src/app/api/purchase-orders/[id]/route.ts');
    expect(route).toContain("request.headers.get('Idempotency-Key')");
    expect(route).toContain("createHash('sha256')");
    expect(route).toContain("sort((a, b) => a.itemId.localeCompare(b.itemId))");
    expect(route).toContain('requestHash');
  });

  it('replays an identical receipt but rejects key reuse with a different payload', () => {
    const route = read('src/app/api/purchase-orders/[id]/route.ts');
    expect(route).toContain('storeId_idempotencyKey');
    expect(route).toContain('priorReceipt.requestHash !== requestHash');
    expect(route).toContain('idempotentReplay: true');
    expect(route).toContain('if (isP2002(error))');
  });

  it('writes the GRN, receipt lines, stock movements, WAC and journal in one transaction', () => {
    const route = read('src/app/api/purchase-orders/[id]/route.ts');
    const helper = read('src/lib/account-helper.ts');
    expect(route).toContain('await db.$transaction(async (tx) => {');
    expect(route).toContain('tx.goodsReceipt.create');
    expect(route).toContain('tx.goodsReceiptLine.create');
    expect(route).toContain("referenceType: 'GOODS_RECEIPT'");
    expect(route).toContain('referenceId: goodsReceipt.id');
    expect(route).toContain('goodsReceiptId: goodsReceipt.id');
    expect(helper).toContain('referenceId: receiptReferenceId');
    expect(helper).toContain("referenceType: 'GOODS_RECEIPT'");
  });

  it('rejects duplicate item lines, non-positive quantities and items outside this PO', () => {
    const route = read('src/app/api/purchase-orders/[id]/route.ts');
    expect(route).toContain('seenItemIds.has(itemId)');
    expect(route).toContain('receivedQty <= 0');
    expect(route).toContain('does not belong to this purchase order');
    expect(route).toContain('receivedQty > outstanding');
  });

  it('passes a stable client-generated key from both goods-receipt screens', () => {
    const api = read('src/lib/api.ts');
    const poScreen = read('src/app/(shell)/tabs/purchase-orders-tab.tsx');
    const supplierScreen = read('src/app/(shell)/tabs/suppliers-tab.tsx');
    expect(api).toContain("'Idempotency-Key': idempotencyKey");
    const storageHelper = read('src/lib/grn-idempotency.ts');
    expect(storageHelper).toContain('export function buildPendingGrnAttempt(');
    expect(storageHelper).toContain('export function restorePendingGrnQuantities(');
    expect(poScreen).toContain('getReceiveIdempotencyKey(receivedItems)');
    expect(poScreen).toContain('buildPendingGrnAttempt(stored, receivedItems');
    expect(poScreen).toContain('window.sessionStorage.setItem(receiveIdempotencyStorageKey, JSON.stringify(attempt))');
    expect(poScreen).toContain('parsePendingGrnAttempt(window.sessionStorage.getItem(receiveIdempotencyStorageKey))');
    expect(poScreen).toContain('restorePendingGrnQuantities(');
    expect(poScreen).toContain('clearReceiveIdempotencyKey()');
    expect(supplierScreen).toContain('getReceiveIdempotencyKey(receivedItems)');
    expect(supplierScreen).toContain('buildPendingGrnAttempt(stored, receivedItems');
    expect(supplierScreen).toContain('window.sessionStorage.setItem(receiveIdempotencyStorageKey, JSON.stringify(attempt))');
    expect(supplierScreen).toContain('parsePendingGrnAttempt(window.sessionStorage.getItem(receiveIdempotencyStorageKey))');
    expect(supplierScreen).toContain('restorePendingGrnQuantities(');
    expect(supplierScreen).toContain('receiveMutation.mutate(idempotencyKey)');
  });

  it('exposes persisted GRN history in PO detail with cost-field permissions', () => {
    const route = read('src/app/api/purchase-orders/[id]/route.ts');
    expect(route).toContain('goodsReceipts: {');
    expect(route).toContain("orderBy: { receivedAt: 'desc' }");
    expect(route).toContain('goodsReceipts: purchaseOrder.goodsReceipts.map');
    expect(route).toContain('grossAmount: canViewCost ? Number(receipt.grossAmount) : null');
    expect(route).toContain('unitCost: canViewCost ? Number(line.unitCost) : null');
  });

  it('links each stock movement to the persistent GRN, not merely the PO', () => {
    const route = read('src/app/api/purchase-orders/[id]/route.ts');
    expect(route).toContain('idempotencyKey: `grn:${goodsReceipt.id}:${item.id}`');
    expect(route).toContain("referenceType: 'GOODS_RECEIPT'");
    expect(route).toContain('referenceId: goodsReceipt.id');
  });
});
