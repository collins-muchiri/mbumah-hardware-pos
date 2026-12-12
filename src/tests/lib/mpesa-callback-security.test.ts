import { describe, expect, it } from 'vitest';
import {
  buildMpesaCallbackUrl,
  validateSuccessfulMpesaCallback,
  verifyMpesaCallbackToken,
} from '@/lib/mpesa-callback-security';

const token = 'a'.repeat(64);

describe('M-Pesa callback authentication', () => {
  it('requires a callback token in production', () => {
    expect(verifyMpesaCallbackToken(undefined, null, true)).toBe('misconfigured');
    expect(verifyMpesaCallbackToken('short', 'short', true)).toBe('misconfigured');
  });

  it('allows tokenless local mock mode only outside production', () => {
    expect(verifyMpesaCallbackToken(undefined, null, false)).toBe('not-configured');
  });

  it('validates the token using an exact constant-time comparison', () => {
    expect(verifyMpesaCallbackToken(token, token, true)).toBe('valid');
    expect(verifyMpesaCallbackToken(token, null, true)).toBe('invalid');
    expect(verifyMpesaCallbackToken(token, 'b'.repeat(64), true)).toBe('invalid');
    expect(verifyMpesaCallbackToken(token, 'short', true)).toBe('invalid');
  });
});

describe('M-Pesa callback URL', () => {
  it('appends the callback token without discarding existing query parameters', () => {
    const result = new URL(buildMpesaCallbackUrl('https://pos.example/callback?source=stk', token));
    expect(result.searchParams.get('source')).toBe('stk');
    expect(result.searchParams.get('callbackToken')).toBe(token);
  });

  it('rejects non-HTTPS callback URLs and short tokens', () => {
    expect(() => buildMpesaCallbackUrl('http://localhost/callback', token)).toThrow(/HTTPS/);
    expect(() => buildMpesaCallbackUrl('https://user:pass@pos.example/callback', token)).toThrow(/Basic Authorization/);
    expect(() => buildMpesaCallbackUrl('https://pos.example/callback', 'short')).toThrow(/32 characters/);
  });
});

describe('M-Pesa success callback correlation', () => {
  const expected = {
    amount: 1250,
    phoneNumber: '254712345678',
    merchantRequestId: 'merchant-123',
  };
  const received = {
    amount: 1250,
    mpesaReceiptNumber: 'NLJ7RT61SV',
    phoneNumber: '254712345678',
    merchantRequestId: 'merchant-123',
  };

  it('accepts a complete callback matching the stored amount, phone and merchant request', () => {
    expect(validateSuccessfulMpesaCallback(expected, received)).toEqual({ valid: true });
  });

  it.each([
    [{ ...received, amount: 0 }, 'received_amount_missing_or_invalid'],
    [{ ...received, amount: 1251 }, 'amount_mismatch'],
    [{ ...received, mpesaReceiptNumber: '' }, 'receipt_missing_or_invalid'],
    [{ ...received, phoneNumber: '' }, 'callback_phone_missing_or_invalid'],
    [{ ...received, phoneNumber: '254700000000' }, 'phone_mismatch'],
    [{ ...received, merchantRequestId: '' }, 'merchant_request_id_missing'],
    [{ ...received, merchantRequestId: 'other' }, 'merchant_request_id_mismatch'],
  ] as const)('routes invalid callback metadata to reconciliation', (payload, reason) => {
    expect(validateSuccessfulMpesaCallback(expected, payload)).toEqual({ valid: false, reason });
  });

  it('rejects a missing stored MerchantRequestID', () => {
    expect(
      validateSuccessfulMpesaCallback({ ...expected, merchantRequestId: null }, received),
    ).toEqual({ valid: false, reason: 'stored_merchant_request_id_missing' });
  });

  it('normalises a Kenyan local phone format before comparing it', () => {
    expect(
      validateSuccessfulMpesaCallback(expected, { ...received, phoneNumber: '0712345678' }),
    ).toEqual({ valid: true });
  });
});
