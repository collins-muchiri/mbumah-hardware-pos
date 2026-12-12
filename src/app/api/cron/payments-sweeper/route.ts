// GET /api/cron/payments-sweeper - expire abandoned M-Pesa STK Push requests.
//
// AUDIT REFERENCE - FINANCIAL_MODULE_AUDIT_REPORT.md (F6 race atlas / Wave 1):
//   An STK Push that is never completed (customer dismissed the prompt, phone
//   offline, wrong PIN) leaves MpesaTransaction rows stuck in 'PENDING' and -
//   for STK-initiated sales - SalesTransaction rows stuck in paymentStatus
//   'PENDING' forever. Safaricom expires the request after ~2 minutes, but
//   the Daraja failure callback can be lost, so nothing closes the loop.
//
// IMPORTANT - stock compensation is NOT done here
// When Daraja DOES deliver the failure callback, /api/payments/mpesa/callback
// already restores stock and posts the failure journal. This sweeper only
// closes rows whose callbacks never arrive (network loss, callback endpoint
// down, lambda frozen before the callback was recorded). It deliberately
// targets only sales still in paymentStatus 'PENDING' so it can never race a
// callback that already flipped the sale to COMPLETED, and every status flip
// re-asserts the old status in its `where` clause (conditional update - see
// R1 in the audit's race atlas) so a late callback always wins.
//
// SCHEDULE NOTE (Vercel Hobby plan): Hobby clamps crons to a daily minimum -
// the hourly "5 * * * *" expression is accepted syntax and degrades
// gracefully (runs once daily at 00:05 UTC on Hobby).
//
// AUTH: same CRON_SECRET gate as /api/cron/outbox (see that file for the
// full rationale).

import { db, runWithoutTenant } from '@/lib/db';
import { withErrorBoundary, systemLog } from '@/lib/logger';
import { LogSeverity, LogComponent } from '@/lib/types';
import { verifyCronSecret } from '@/lib/cron-auth';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// STK Push requests are expired by Safaricom after ~2 minutes; 10 minutes gives the
// Daraja callback generous room to arrive before we consider it lost.
const STALE_AFTER_MINUTES = 10;
// Bounded batch keeps lambda duration predictable; the next hourly run
// picks up anything left over.
const BATCH_LIMIT = 200;


async function paymentsSweeperHandler(...args: unknown[]): Promise<Response> {
  const request = args[0] as Request;
  const denied = await verifyCronSecret(request);
  if (denied) return denied;

  // Cross-tenant by design: the sweeper must see every store's stale rows.
  // runWithoutTenant is the documented escape hatch for org-wide jobs.
  return runWithoutTenant(async () => {
    const cutoff = new Date(Date.now() - STALE_AFTER_MINUTES * 60_000);

    const stale = await db.mpesaTransaction.findMany({
      where: { status: { in: ['PENDING', 'PROCESSING'] }, callbackReceived: false, createdAt: { lt: cutoff } },
      orderBy: { createdAt: 'asc' },
      take: BATCH_LIMIT,
      select: {
        id: true,
        storeId: true,
        checkoutRequestId: true,
        transactionId: true,
        status: true,
        createdAt: true,
      },
    });

    // A stale STK request is not proof of payment failure. Until this job
    // calls Daraja and delegates to the same atomic settlement/compensation
    // service as the callback, it must not cancel the payment, fail the sale,
    // restore stock, or void its journal independently. Retain both PENDING
    // and PROCESSING rows for explicit reconciliation.
    for (const txn of stale) {
      await systemLog({
        action: 'MPESA_STK_REQUIRES_RECONCILIATION',
        component: LogComponent.PAYMENT,
        severity: LogSeverity.WARN,
        message: `Stale ${txn.status} M-Pesa STK Push has no callback; payment, sale, stock, and journal were left unchanged for provider verification and reconciliation.`,
        storeId: txn.storeId,
        metadata: {
          mpesaTransactionId: txn.id,
          checkoutRequestId: txn.checkoutRequestId,
          transactionId: txn.transactionId,
          paymentStatus: txn.status,
          ageMinutes: Math.round((Date.now() - txn.createdAt.getTime()) / 60_000),
        },
      });
    }

    return Response.json({
      success: true,
      result: {
        examined: stale.length,
        cancelled: 0,
        salesFailed: 0,
        retainedForReconciliation: stale.length,
        staleAfterMinutes: STALE_AFTER_MINUTES,
        cutoffIso: cutoff.toISOString(),
      },
    });
  });
}

export const GET = withErrorBoundary(paymentsSweeperHandler, LogComponent.PAYMENT);
