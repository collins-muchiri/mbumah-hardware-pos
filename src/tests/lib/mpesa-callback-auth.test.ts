import { describe, expect, it } from 'vitest';
import { authorizeMpesaCallback } from '@/lib/mpesa-callback-auth';

const base = { url: 'https://pos.example.com/api/payments/mpesa/callback', nodeEnvironment: 'production' };

describe('M-Pesa callback authentication', () => {
  it('accepts a configured token in the callback URL or ingress header', () => {
    expect(authorizeMpesaCallback({
      ...base, url: `${base.url}?callback_token=secret-token`, callbackToken: 'secret-token',
    })).toEqual({ authorized: true });
    expect(authorizeMpesaCallback({
      ...base, callbackToken: 'secret-token', tokenHeader: 'secret-token',
    })).toEqual({ authorized: true });
  });
  it('accepts a complete Basic credential pair', () => {
    expect(authorizeMpesaCallback({
      ...base,
      callbackUsername: 'daraja',
      callbackPassword: 'strong-password',
      authorizationHeader: `Basic ${Buffer.from('daraja:strong-password').toString('base64')}`,
    })).toEqual({ authorized: true });
  });
  it('fails closed when production authentication is absent', () => {
    expect(authorizeMpesaCallback(base)).toEqual({
      authorized: false, status: 503, reason: 'callback_authentication_not_configured',
    });
  });
  it('rejects missing credentials and partial Basic configuration', () => {
    expect(authorizeMpesaCallback({ ...base, callbackToken: 'secret-token' }))
      .toMatchObject({ authorized: false, status: 401 });
    expect(authorizeMpesaCallback({ ...base, callbackUsername: 'daraja' }))
      .toMatchObject({ authorized: false, status: 503 });
  });
  it('refuses forwarded-IP allowlisting unless a trusted proxy is explicitly enabled', () => {
    expect(authorizeMpesaCallback({
      ...base,
      callbackToken: 'secret-token',
      url: `${base.url}?callback_token=secret-token`,
      allowedIps: '203.0.113.10,203.0.113.11',
      remoteIp: '203.0.113.10',
    })).toMatchObject({
      authorized: false,
      status: 503,
      reason: 'callback_ip_allowlist_requires_trusted_proxy',
    });
  });
  it('applies the IP allowlist when the trusted ingress proxy is enabled', () => {
    expect(authorizeMpesaCallback({
      ...base,
      callbackToken: 'secret-token',
      url: `${base.url}?callback_token=secret-token`,
      allowedIps: '203.0.113.10,203.0.113.11',
      remoteIp: '198.51.100.7',
      trustedProxy: true,
    })).toMatchObject({ authorized: false, status: 403 });
    expect(authorizeMpesaCallback({
      ...base,
      callbackToken: 'secret-token',
      url: `${base.url}?callback_token=secret-token`,
      allowedIps: '203.0.113.10,203.0.113.11',
      remoteIp: '203.0.113.10',
      trustedProxy: true,
    })).toEqual({ authorized: true });
  });
});
