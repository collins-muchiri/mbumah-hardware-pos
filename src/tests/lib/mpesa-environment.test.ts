import { describe, expect, it } from 'vitest';
import {
  assertDarajaCredentials,
  getDarajaBaseUrl,
  resolveMpesaEnvironment,
} from '@/lib/mpesa-environment';

describe('M-Pesa environment resolution', () => {
  it('uses the explicit selector in every Node runtime', () => {
    expect(resolveMpesaEnvironment('mock', 'production', 'staging', true)).toBe('mock');
    expect(resolveMpesaEnvironment('sandbox', 'production')).toBe('sandbox');
    expect(resolveMpesaEnvironment('production', 'production')).toBe('production');
  });

  it('defaults to mock in development, tests and explicit local-offline mode', () => {
    expect(resolveMpesaEnvironment(undefined, 'development')).toBe('mock');
    expect(resolveMpesaEnvironment(undefined, 'test')).toBe('mock');
    expect(resolveMpesaEnvironment(undefined, 'production', 'local-offline')).toBe('mock');
  });

  it('requires an explicit selector in a normal production runtime', () => {
    expect(() => resolveMpesaEnvironment(undefined, 'production', 'online')).toThrow(/explicitly set/);
  });

  it('blocks mock mode in ordinary production unless an operator explicitly approves it', () => {
    expect(() => resolveMpesaEnvironment('mock', 'production', 'online', false)).toThrow(/blocked in a production runtime/);
    expect(resolveMpesaEnvironment('mock', 'production', 'staging', true)).toBe('mock');
    expect(resolveMpesaEnvironment('mock', 'production', 'local-offline', false)).toBe('mock');
  });

  it('rejects unknown selectors and prevents live endpoint use from development', () => {
    expect(() => resolveMpesaEnvironment('live', 'production')).toThrow(/Invalid MPESA_ENVIRONMENT/);
    expect(() => resolveMpesaEnvironment('production', 'development')).toThrow(/not permitted/);
  });
});

describe('Daraja environment endpoint selection', () => {
  it('selects the correct host from the explicit environment', () => {
    expect(getDarajaBaseUrl('sandbox')).toBe('https://sandbox.safaricom.co.ke');
    expect(getDarajaBaseUrl('production')).toBe('https://api.safaricom.co.ke');
    expect(() => getDarajaBaseUrl('mock')).toThrow(/does not have a Safaricom/);
  });
});

describe('Daraja credential gate', () => {
  it('allows mock mode without gateway credentials', () => {
    expect(() => assertDarajaCredentials('mock', { MPESA_CONSUMER_KEY: false })).not.toThrow();
  });

  it.each(['sandbox', 'production'] as const)('fails closed for incomplete %s credentials', (mode) => {
    expect(() => assertDarajaCredentials(mode, {
      MPESA_CONSUMER_KEY: true,
      MPESA_CONSUMER_SECRET: false,
    })).toThrow(/MPESA_CONSUMER_SECRET/);
  });
});
