import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('M-Pesa environment selector integration contract', () => {
  it('uses the same explicit resolver for STK initiation', () => {
    const stk = source('src/lib/mpesa-daraja.ts');
    expect(stk).toContain('resolveMpesaEnvironment()');
    expect(stk).toContain('assertDarajaCredentials(environment');
    expect(stk).toContain('getDarajaBaseUrl(environment)');
    expect(stk).not.toContain("process.env.NODE_ENV === 'production'");
    expect(stk).toContain('issue a simulated push or mark this sale failed automatically');
    expect(stk).toContain('throw error;');
  });

  it('uses the same selector for STK status queries and leaves mock mode local', () => {
    const status = source('src/app/api/payments/mpesa/status/[checkoutRequestId]/route.ts');
    expect(status).toContain('resolveMpesaEnvironment()');
    expect(status).toContain("if (environment !== 'mock')");
    expect(status).toContain('getDarajaBaseUrl(environment)');
    expect(status).not.toContain("process.env.NODE_ENV === 'production'");
  });

  it('uses the same selector for B2C initiation and status re-query', () => {
    const b2c = source('src/lib/mpesa-b2c.ts');
    expect(b2c.match(/resolveMpesaEnvironment\(/g)?.length).toBe(2);
    expect(b2c).toContain('assertDarajaCredentials(environment');
    expect(b2c).toContain('getDarajaBaseUrl(environment)');
    expect(b2c).not.toContain("process.env.NODE_ENV === 'production'");
  });

  it('requires a production environment selector and protects the callback token gate', () => {
    const resolver = source('src/lib/mpesa-environment.ts');
    const callback = source('src/app/api/payments/mpesa/callback/route.ts');
    expect(resolver).toContain('MPESA_ENVIRONMENT must be explicitly set');
    expect(resolver).toContain('MPESA_ALLOW_MOCK_PAYMENTS=true');
    expect(callback).toContain('resolveMpesaEnvironment()');
    expect(callback).toContain('environment !== \'mock\'');
    expect(callback).not.toContain('hasDarajaCredentials');
  });

  it('applies the explicit environment selection to payroll disbursement gating', () => {
    const payroll = source('src/lib/hr/payroll/disbursement-service.ts');
    expect(payroll).toContain('mpesaEnvironment = resolveMpesaEnvironment(');
    expect(payroll).toContain('assertDarajaCredentials(mpesaEnvironment');
    expect(payroll).toContain('const mock = mpesaEnvironment === \'mock\'');
  });

  it('sets local deployment templates to mock and requires explicit production compose configuration', () => {
    expect(source('.env.local-offline.example')).toContain('MPESA_ENVIRONMENT=mock');
    expect(source('deploy/laptop/.env.laptop.example')).toContain('MPESA_ENVIRONMENT=mock');
    expect(source('deploy/nodocker/.env.nodocker.example')).toContain('MPESA_ENVIRONMENT=mock');
    expect(source('docker-compose.laptop.yml')).toContain('MPESA_ENVIRONMENT: ${MPESA_ENVIRONMENT:-mock}');
    expect(source('docker-compose.prod.yml')).toContain('MPESA_ENVIRONMENT: ${MPESA_ENVIRONMENT:?');
  });
});
