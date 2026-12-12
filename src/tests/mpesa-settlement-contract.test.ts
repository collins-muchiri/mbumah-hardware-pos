import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(path, 'utf8');
const CALLBACK = read('src/app/api/payments/mpesa/callback/route.ts');
const INITIATION = read('src/lib/mpesa-daraja.ts');
const STATUS_QUERY = read('src/app/api/payments/mpesa/status/[checkoutRequestId]/route.ts');
const SWEEPER = read('src/app/api/cron/payments-sweeper/route.ts');

describe('M-Pesa settlement lifecycle source contracts', () => {
  it('the callback atomically claims both pre-initiation PENDING and initiated PROCESSING rows', () => {
    expect(CALLBACK.split("status: { in: ['PENDING', 'PROCESSING'] }").length - 1).toBe(2);
    expect(CALLBACK).toContain('callbackReceived: false');
  });

  it('STK initiation finds an in-flight PROCESSING row and guards its writes against a completed callback', () => {
    expect(INITIATION).toContain("status: { in: ['PENDING', 'PROCESSING'] }, callbackReceived: false");
    expect(INITIATION.split('mpesaTransaction.updateMany').length - 1).toBe(3);
  });

  it('successful callbacks require a finite positive amount and a receipt number', () => {
    expect(CALLBACK).toContain('Number.isFinite(received) && received > 0');
    expect(CALLBACK).toContain('Boolean(data.mpesaReceiptNumber.trim())');
    expect(CALLBACK).toContain('MPESA_CALLBACK_RECONCILIATION_REQUIRED');
  });

  it('late successful callbacks after expiry are quarantined rather than auto-settled', () => {
    expect(CALLBACK).toContain('MPESA_LATE_SUCCESS_REQUIRES_RECONCILIATION');
    expect(CALLBACK).toContain('LATE_CALLBACK_REQUIRES_RECONCILIATION');
  });

  it('late failed callbacks after sweeper cancellation can still reach guarded compensation', () => {
    expect(CALLBACK).toContain("status: { in: ['PENDING', 'PROCESSING', 'CANCELLED'] }, callbackReceived: false");
    expect(CALLBACK).toContain("movementType: 'ADJUSTMENT'");
  });

  it('the status query reports provider state but does not complete or fail the local payment', () => {
    expect(STATUS_QUERY).toContain("source: 'daraja-query-unsettled'");
    expect(STATUS_QUERY).toContain('status: mpesaTxn.status');
    expect(STATUS_QUERY).not.toContain('status: nextStatus');
  });

  it('the stale-payment sweeper retains records for reconciliation instead of partially failing sales', () => {
    expect(SWEEPER).toContain("status: { in: ['PENDING', 'PROCESSING'] }");
    expect(SWEEPER).toContain('MPESA_STK_REQUIRES_RECONCILIATION');
    expect(SWEEPER).not.toContain('salesTransaction.updateMany');
    expect(SWEEPER).not.toContain("status: 'CANCELLED'");
  });
});
