import type { Prisma } from '@prisma/client';

/**
 * Resolve the current operator's open cash shift. Drawer movements remain
 * append-only; when there is no open shift they are left unassigned and
 * surfaced by shift closeout rather than guessed into another cashier's shift.
 */
export async function getActiveShiftId(
  client: Pick<Prisma.TransactionClient, 'shift'>,
  storeId: string,
  userId: string,
): Promise<string | null> {
  if (!storeId || !userId) return null;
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
