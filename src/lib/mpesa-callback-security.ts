import { timingSafeEqual } from 'node:crypto';

export type CallbackTokenVerdict = 'valid' | 'invalid' | 'not-configured' | 'misconfigured';

/**
 * Daraja's callback URL is the only credential-bearing value the STK push
 * request lets this application bind to its callback delivery. Use a random
 * per-environment bearer token and never log the query string.
 */
export function verifyMpesaCallbackToken(
  expectedToken: string | undefined,
  suppliedToken: string | null,
  requireToken: boolean,
): CallbackTokenVerdict {
  if (!requireToken && !expectedToken) return 'not-configured';
  if (!requireToken && expectedToken && !suppliedToken) return 'not-configured';
  if (!expectedToken) return 'misconfigured';
  if (expectedToken.length < 32) return 'misconfigured';
  if (!suppliedToken) return 'invalid';

  const expected = Buffer.from(expectedToken, 'utf8');
  const supplied = Buffer.from(suppliedToken, 'utf8');
  if (expected.length !== supplied.length) return 'invalid';
  return timingSafeEqual(expected, supplied) ? 'valid' : 'invalid';
}

/** Build the per-request STK callback URL with its bearer token. */
export function buildMpesaCallbackUrl(baseUrl: string, token: string): string {
  if (!token || token.length < 32) {
    throw new Error('MPESA_CALLBACK_TOKEN must contain at least 32 characters for live Daraja callbacks.');
  }
  if (!baseUrl) {
    throw new Error('MPESA_CALLBACK_URL is required for Daraja STK Push.');
  }

  let callbackUrl: URL;
  try {
    callbackUrl = new URL(baseUrl);
  } catch {
    throw new Error('MPESA_CALLBACK_URL must be an absolute HTTPS URL.');
  }
  if (callbackUrl.protocol !== 'https:') {
    throw new Error('MPESA_CALLBACK_URL must use HTTPS for Daraja callbacks.');
  }
  if (callbackUrl.username || callbackUrl.password) {
    throw new Error('MPESA_CALLBACK_URL must not contain embedded Basic Authorization credentials.');
  }

  callbackUrl.searchParams.set('callbackToken', token);
  return callbackUrl.toString();
}

export interface ExpectedMpesaCallbackPayment {
  amount: unknown;
  phoneNumber: string | null;
  merchantRequestId: string | null;
}

export interface ReceivedMpesaCallbackPayment {
  amount: number;
  mpesaReceiptNumber: string;
  phoneNumber: string;
  merchantRequestId: string;
}

export type MpesaCallbackValidationReason =
  | 'expected_amount_invalid'
  | 'received_amount_missing_or_invalid'
  | 'amount_mismatch'
  | 'receipt_missing_or_invalid'
  | 'stored_phone_missing'
  | 'callback_phone_missing_or_invalid'
  | 'phone_mismatch'
  | 'stored_merchant_request_id_missing'
  | 'merchant_request_id_missing'
  | 'merchant_request_id_mismatch';

export type MpesaCallbackValidation =
  | { valid: true }
  | { valid: false; reason: MpesaCallbackValidationReason };

function normaliseKenyanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254')) return digits;
  if (digits.startsWith('0')) return `254${digits.slice(1)}`;
  if (digits.length === 9) return `254${digits}`;
  return digits;
}

/**
 * Validate the metadata that makes a successful STK callback safe to settle.
 * A missing field is a reconciliation case, never an implicit match.
 */
export function validateSuccessfulMpesaCallback(
  expected: ExpectedMpesaCallbackPayment,
  received: ReceivedMpesaCallbackPayment,
): MpesaCallbackValidation {
  const expectedAmount = Number(expected.amount);
  if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
    return { valid: false, reason: 'expected_amount_invalid' };
  }

  if (!Number.isFinite(received.amount) || received.amount <= 0) {
    return { valid: false, reason: 'received_amount_missing_or_invalid' };
  }
  if (Math.abs(received.amount - expectedAmount) > 0.01) {
    return { valid: false, reason: 'amount_mismatch' };
  }

  const receipt = String(received.mpesaReceiptNumber || '').trim();
  if (!/^[A-Za-z0-9]{6,20}$/.test(receipt)) {
    return { valid: false, reason: 'receipt_missing_or_invalid' };
  }

  const expectedPhone = expected.phoneNumber
    ? normaliseKenyanPhone(expected.phoneNumber)
    : '';
  if (!/^254\d{9}$/.test(expectedPhone)) {
    return { valid: false, reason: 'stored_phone_missing' };
  }

  const callbackPhone = normaliseKenyanPhone(String(received.phoneNumber || ''));
  if (!/^254\d{9}$/.test(callbackPhone)) {
    return { valid: false, reason: 'callback_phone_missing_or_invalid' };
  }
  if (callbackPhone !== expectedPhone) {
    return { valid: false, reason: 'phone_mismatch' };
  }

  if (!expected.merchantRequestId) {
    return { valid: false, reason: 'stored_merchant_request_id_missing' };
  }
  if (!received.merchantRequestId) {
    return { valid: false, reason: 'merchant_request_id_missing' };
  }
  if (received.merchantRequestId !== expected.merchantRequestId) {
    return { valid: false, reason: 'merchant_request_id_mismatch' };
  }

  return { valid: true };
}
