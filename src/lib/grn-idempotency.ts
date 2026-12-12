export interface GrnReceiptLineInput {
  itemId: string;
  receivedQty: number;
}

export interface PendingGrnAttempt {
  key: string;
  receivedItems: GrnReceiptLineInput[];
}

export function normalizeGrnReceiptLines(
  lines: readonly GrnReceiptLineInput[],
): GrnReceiptLineInput[] {
  return [...lines]
    .map((line) => ({
      itemId: line.itemId,
      receivedQty: Number(line.receivedQty),
    }))
    .sort((a, b) => a.itemId.localeCompare(b.itemId));
}

export function parsePendingGrnAttempt(raw: string | null): PendingGrnAttempt | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingGrnAttempt>;
    if (
      typeof value.key !== 'string' ||
      !/^[A-Za-z0-9._:-]{16,128}$/.test(value.key) ||
      !Array.isArray(value.receivedItems) ||
      value.receivedItems.length === 0
    ) return null;

    const lines = value.receivedItems as GrnReceiptLineInput[];
    if (lines.some((line) =>
      !line ||
      typeof line.itemId !== 'string' ||
      !line.itemId.trim() ||
      !Number.isFinite(Number(line.receivedQty)) ||
      Number(line.receivedQty) <= 0
    )) return null;

    const normalized = normalizeGrnReceiptLines(lines);
    if (new Set(normalized.map((line) => line.itemId)).size !== normalized.length) return null;
    return { key: value.key, receivedItems: normalized };
  } catch {
    return null;
  }
}

/**
 * Reuse the pending key only for the exact same canonical PO line payload.
 * A changed payload receives a fresh key so the API never sees the same
 * idempotency key attached to a different receipt.
 */
export function buildPendingGrnAttempt(
  existing: PendingGrnAttempt | null,
  receivedItems: readonly GrnReceiptLineInput[],
  createKey: () => string,
): PendingGrnAttempt {
  const normalized = normalizeGrnReceiptLines(receivedItems);
  if (
    existing &&
    JSON.stringify(existing.receivedItems) === JSON.stringify(normalized)
  ) return existing;

  return { key: createKey(), receivedItems: normalized };
}

/** Restore the exact submitted lines, while ignoring stale/deleted PO item IDs. */
export function restorePendingGrnQuantities(
  defaults: Record<string, string>,
  pending: PendingGrnAttempt | null,
  validItemIds: readonly string[],
): Record<string, string> {
  if (!pending) return defaults;
  const valid = new Set(validItemIds);
  const restored = { ...defaults };
  for (const line of pending.receivedItems) {
    if (valid.has(line.itemId)) restored[line.itemId] = String(line.receivedQty);
  }
  return restored;
}
