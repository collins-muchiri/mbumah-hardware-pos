import { describe, expect, it } from 'vitest';
import {
  buildPendingGrnAttempt,
  normalizeGrnReceiptLines,
  parsePendingGrnAttempt,
  restorePendingGrnQuantities,
} from '@/lib/grn-idempotency';

describe('pending GRN retry identity', () => {
  it('canonicalizes item order so the same payload is stable', () => {
    expect(normalizeGrnReceiptLines([
      { itemId: 'b', receivedQty: 2 },
      { itemId: 'a', receivedQty: 1 },
    ])).toEqual([
      { itemId: 'a', receivedQty: 1 },
      { itemId: 'b', receivedQty: 2 },
    ]);
  });

  it('reuses the same key for an identical payload', () => {
    const existing = {
      key: 'grn-retry-key-000001',
      receivedItems: [{ itemId: 'a', receivedQty: 3 }],
    };
    const next = buildPendingGrnAttempt(
      existing,
      [{ itemId: 'a', receivedQty: 3 }],
      () => 'unexpected-new-key-000001',
    );
    expect(next).toEqual(existing);
  });

  it('creates a new key when quantities or items change', () => {
    const existing = {
      key: 'grn-retry-key-000001',
      receivedItems: [{ itemId: 'a', receivedQty: 3 }],
    };
    const next = buildPendingGrnAttempt(
      existing,
      [{ itemId: 'a', receivedQty: 2 }],
      () => 'grn-retry-key-000002',
    );
    expect(next).toEqual({
      key: 'grn-retry-key-000002',
      receivedItems: [{ itemId: 'a', receivedQty: 2 }],
    });
  });

  it('parses only valid persisted attempts and rejects malformed or duplicate lines', () => {
    expect(parsePendingGrnAttempt(JSON.stringify({
      key: 'grn-retry-key-000001',
      receivedItems: [{ itemId: 'a', receivedQty: 1 }],
    }))).toEqual({
      key: 'grn-retry-key-000001',
      receivedItems: [{ itemId: 'a', receivedQty: 1 }],
    });
    expect(parsePendingGrnAttempt('{broken')).toBeNull();
    expect(parsePendingGrnAttempt(JSON.stringify({
      key: 'short',
      receivedItems: [{ itemId: 'a', receivedQty: 1 }],
    }))).toBeNull();
    expect(parsePendingGrnAttempt(JSON.stringify({
      key: 'grn-retry-key-000001',
      receivedItems: [
        { itemId: 'a', receivedQty: 1 },
        { itemId: 'a', receivedQty: 2 },
      ],
    }))).toBeNull();
  });

  it('restores exact quantities after reopening while ignoring unknown PO item IDs', () => {
    expect(restorePendingGrnQuantities(
      { a: '9', b: '5' },
      {
        key: 'grn-retry-key-000001',
        receivedItems: [
          { itemId: 'a', receivedQty: 2 },
          { itemId: 'removed-line', receivedQty: 4 },
        ],
      },
      ['a', 'b'],
    )).toEqual({ a: '2', b: '5' });
  });
});
