// GET /api/cron/payments-sweeper - identify abandoned M-Pesa STK Push requests.
//
// Settlement and compensation are owned by the callback transaction. An age
// timeout is not proof that Safaricom did not collect payment: cancelling a
// PROCESSING row here can race a late success callback and leave stock, sale
// state and the journal inconsistent. This job therefore flags stale linked
// sales for reconciliation, without changing payment/sale status or stock.
//
// AUTH: same CRON_SECRET gate as /api/cron/outbox.

import { db, runWithoutTenant } from '@/lib/db';
import { withErrorBoundary, systemLog } from '@/lib/logger';
import { LogSeverity, LogComponent } from '@/lib/types';
import { verifyCronSecret } from '@/lib/cron-auth';
import { MPESA_CALLBACK_CLAIMABLE_STATUSES } from '@/lib/mpesa-state';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const STALE_AFTER_MINUTES = 10;
const BATCH_LIMIT = 200;
const STALE_MARKER = 'STALE_REQUIRES_RECONCILIATION:';

async function paymentsSweeperHandler(...args: unknown[]): Promise<Response> {
  const request = args[0] as Request;
  const denied = await verifyCronSecret(request);
  if (denied) return denied;

  return runWithoutTenant(async () => {
    const cutoff = new Date(Date.now() - STALE_AFTER_MINUTES * 60_000);
    const stale = await db.mpesaTransaction.findMany({
      where: {
        status: { in: [...MPESA_CALLBACK_CLAIMABLE_STATUSES] },
        callbackReceived: false,
        createdAt: { lt: cutoff },
      },
      orderBy: { createdAt: 'asc' },
      take: BATCH_LIMIT,
      select: {
        id: true,
        storeId: true,
        checkoutRequestId: true,
        transactionId: true,
        resultDesc: true,
        createdAt: true,
      },
    });

    // This sweeper owns STK sale requests only, not B2C payroll rows.
    const saleIds = stale
      .map((txn) => txn.transactionId)
      .filter((id): id is string => Boolean(id));
    const pendingSales = saleIds.length
      ? await db.salesTransaction.findMany({
          where: { id: { in: saleIds }, paymentStatus: 'PENDING' },
          select: { id: true },
        })
      : [];
    const pendingSaleIds = new Set(pendingSales.map((sale) => sale.id));
    const reviewCandidates = stale.filter(
      (txn) =>
        Boolean(txn.transactionId) &&
        pendingSaleIds.has(txn.transactionId as string) &&
        !txn.resultDesc?.startsWith(STALE_MARKER),
    );

    let flaggedForReconciliation = 0;
    for (const txn of reviewCandidates) {
      // This guarded annotation cannot win over a callback: the callback
      // atomically sets callbackReceived=true and a terminal status.
      const flagged = await db.mpesaTransaction.updateMany({
        where: {
          id: txn.id,
          status: { in: [...MPESA_CALLBACK_CLAIMABLE_STATUSES] },
          callbackReceived: false,
        },
        data: {
          resultDesc:
            `${STALE_MARKER} older than ${STALE_AFTER_MINUTES} minutes; verify with Daraja and reconcile before changing stock, sale or journal state.`,
        },
      });
      if (flagged.count === 0) continue;
      flaggedForReconciliation += 1;

      await systemLog({
        action: 'MPESA_STALE_REQUIRES_RECONCILIATION',
        component: LogComponent.PAYMENT,
        severity: LogSeverity.ERROR,
        message:
          `Stale M-Pesa STK Push requires provider verification and reconciliation; no automatic cancellation was applied.`,
        storeId: txn.storeId,
        metadata: {
          mpesaTransactionId: txn.id,
          checkoutRequestId: txn.checkoutRequestId,
          transactionId: txn.transactionId,
          ageMinutes: Math.round((Date.now() - txn.createdAt.getTime()) / 60_000),
        },
      });
    }

    return Response.json({
      success: true,
      result: {
        examined: stale.length,
        flaggedForReconciliation,
        automaticallyCancelled: 0,
        staleAfterMinutes: STALE_AFTER_MINUTES,
        cutoffIso: cutoff.toISOString(),
      },
    });
  });
}

export const GET = withErrorBoundary(paymentsSweeperHandler, LogComponent.PAYMENT);
