import { describe, expect, it } from 'vitest';
import {
  assertDarajaCredentials,
  buildDarajaCallbackUrl,
  getDarajaBaseUrl,
  resolveMpesaEnvironment,
} from '@/lib/mpesa-config';

describe('M-Pesa environment configuration', () => {
  it('defaults to mock only outside production', () => {
    expect(resolveMpesaEnvironment(undefined, 'development')).toBe('mock');
    expect(resolveMpesaEnvironment('', 'test')).toBe('mock');
  });
  it('requires an explicit Daraja mode in production', () => {
    expect(() => resolveMpesaEnvironment(undefined, 'production')).toThrow(/must be explicitly set/);
  });
  it('rejects mock in production and production mode outside production', () => {
    expect(() => resolveMpesaEnvironment('mock', 'production')).toThrow(/not permitted/);
    expect(() => resolveMpesaEnvironment('production', 'development')).toThrow(/requires NODE_ENV/);
  });
  it('uses the explicit selector for endpoint selection', () => {
    expect(getDarajaBaseUrl('sandbox')).toBe('https://sandbox.safaricom.co.ke');
    expect(getDarajaBaseUrl('production')).toBe('https://api.safaricom.co.ke');
    expect(resolveMpesaEnvironment('sandbox', 'production')).toBe('sandbox');
  });
  it('rejects incomplete credentials in real Daraja modes', () => {
    expect(() => assertDarajaCredentials('sandbox', {
      consumerKey: 'key', consumerSecret: '', shortcode: '174379', passkey: 'pass',
    })).toThrow(/consumerSecret/);
    expect(() => assertDarajaCredentials('production', {
      consumerKey: 'key', consumerSecret: 'secret', shortcode: '174379', passkey: 'pass',
    })).not.toThrow();
  });
  it('requires HTTPS and appends a callback token without discarding other query values', () => {
    expect(buildDarajaCallbackUrl(
      'https://pos.example.com/api/payments/mpesa/callback?source=daraja', 'long-random-token',
    )).toBe('https://pos.example.com/api/payments/mpesa/callback?source=daraja&callback_token=long-random-token');
    expect(() => buildDarajaCallbackUrl('http://localhost:3000/callback', 'secret')).toThrow(/must use HTTPS/);
    expect(() => buildDarajaCallbackUrl(undefined, 'secret')).toThrow(/required/);
  });
});
