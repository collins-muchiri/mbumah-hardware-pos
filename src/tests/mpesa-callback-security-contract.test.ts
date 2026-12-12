import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('M-Pesa callback security route contract', () => {
  it('authenticates the callback URL before processing the body or querying a payment', () => {
    const route = source('src/app/api/payments/mpesa/callback/route.ts');
    const auth = route.indexOf('await authorizeCallback(request)');
    const parse = route.indexOf('await readJsonBody');
    const lookup = route.indexOf('db.mpesaTransaction.findFirst');
    expect(auth).toBeGreaterThan(-1);
    expect(auth).toBeLessThan(parse);
    expect(parse).toBeLessThan(lookup);
    expect(route).toContain('verifyMpesaCallbackToken');
  });

  it('rejects production callbacks when the callback token is missing or invalid', () => {
    const route = source('src/app/api/payments/mpesa/callback/route.ts');
    expect(route).toContain("verdict === 'misconfigured'");
    expect(route).toContain("verdict === 'invalid'");
    expect(route).toContain('callbackToken');
  });

  it('does not let missing amount bypass success validation or settle without receipt/phone', () => {
    const route = source('src/app/api/payments/mpesa/callback/route.ts');
    expect(route).toContain('validateSuccessfulMpesaCallback');
    expect(route).toContain('CALLBACK_VALIDATION_REQUIRES_RECONCILIATION');
    expect(route).toContain('callbackReceived: false');
  });

  it('does not fall back to mock payments in production when Daraja config is incomplete', () => {
    const daraja = source('src/lib/mpesa-daraja.ts');
    expect(daraja).toContain("if (environment !== 'mock')");
    expect(daraja).toContain('assertDarajaCredentials(environment');
    expect(daraja).toContain('throw error;');
  });

  it('redacts callback bearer tokens from mock logs and debug responses', () => {
    const mock = source('docker/mpesa-mock/server.js');
    expect(mock).toContain('function redactCallbackUrl');
    expect(mock).toContain("url.searchParams.set('callbackToken', '[REDACTED]')");
    expect(mock).toContain('redactCallbackUrl(request.callBackURL)');
    expect(mock).not.toContain('console.log(`Callback sent to ${request.callBackURL}');
  });
});
