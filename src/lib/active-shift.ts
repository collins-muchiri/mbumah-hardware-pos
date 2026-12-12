import type { Prisma } from '@prisma/client';

type ShiftLookupClient = Pick<Prisma.TransactionClient, 'shift'>;

/**
 * Return the caller's active shift ID for a store-scoped physical cash
 * movement. A missing active shift is preserved as null for legacy workflows;
 * shift reports will only include those legacy rows for the same cashier.
 */
export async function findActiveCashierShiftId(
  client: ShiftLookupClient,
  storeId: string,
  userId: string,
): Promise<string | null> {
  if (!storeId || !userId || userId === 'system') return null;

  const shift = await client.shift.findFirst({
    where: {
      storeId,
      userId,
      status: 'ACTIVE',
      endedAt: null,
    },
    select: { id: true },
    orderBy: { startedAt: 'desc' },
  });

  return shift?.id ?? null;
}

/**
 * Exclude legacy M-Pesa callback movements from physical till balances.
 * Source records remain immutable and visible for audit.
 */
export function physicalCashDrawerWhere(storeId: string) {
  return {
    storeId,
    AND: [
      {
        OR: [
          { notes: null },
          { NOT: { notes: { startsWith: 'M-Pesa payment received' } } },
        ],
      },
    ],
  };
}
