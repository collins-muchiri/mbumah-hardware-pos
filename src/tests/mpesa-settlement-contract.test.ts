import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('M-Pesa STK settlement safety contract', () => {
  it('lets callbacks claim PENDING and PROCESSING transactions through the shared CAS filter', () => {
    const callback = source('src/app/api/payments/mpesa/callback/route.ts');
    const rules = source('src/lib/mpesa-state.ts');

    expect(callback.match(/mpesaCallbackClaimWhere\(mpesaTx\.id\)/g)).toHaveLength(2);
    expect(rules).toContain("['PENDING', 'PROCESSING']");
    expect(rules).toContain('callbackReceived: false');
  });

  it('does not let status polling write a terminal local M-Pesa state', () => {
    const route = source('src/app/api/payments/mpesa/status/[checkoutRequestId]/route.ts');

    expect(route).toContain('status: mpesaTxn.status');
    expect(route).toContain('providerStatus');
    expect(route).not.toMatch(/db\.mpesaTransaction\.update(?:Many)?\s*\(/);
  });

  it('does not treat a provider result code or polling timeout as local settlement', () => {
    const pos = source('src/app/(shell)/tabs/pos-tab.tsx');

    expect(pos).not.toContain("code === '0'");
    expect(pos).not.toContain("(code && code !== '0')");
    expect(pos).toContain("providerStatus === 'COMPLETED'");
    expect(pos).toContain("setMpesaStatus('processing')");
    expect(pos).toContain('do not retry until the transaction is reconciled');
  });

  it('does not auto-fail stale sales without provider verification and compensation', () => {
    const sweeper = source('src/app/api/cron/payments-sweeper/route.ts');

    expect(sweeper).toContain('MPESA_CALLBACK_CLAIMABLE_STATUSES');
    expect(sweeper).toContain('STALE_REQUIRES_RECONCILIATION');
    expect(sweeper).not.toContain("status: 'CANCELLED'");
    expect(sweeper).not.toContain("paymentStatus: 'FAILED'");
    expect(sweeper).not.toContain('salesTransaction.updateMany(');
  });
});
