import { timingSafeEqual } from 'node:crypto';

export interface MpesaCallbackAuthInput {
  url: string;
  authorizationHeader?: string | null;
  tokenHeader?: string | null;
  nodeEnvironment?: string;
  callbackToken?: string;
  callbackUsername?: string;
  callbackPassword?: string;
  remoteIp?: string | null;
  allowedIps?: string;
  trustedProxy?: boolean;
}
export type MpesaCallbackAuthDecision =
  | { authorized: true }
  | { authorized: false; status: 401 | 403 | 503; reason: string };

function safeEqual(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Production requires a shared token or complete Basic credential pair.
 * An IP allowlist, when configured, is an additional restriction.
 */
export function authorizeMpesaCallback(input: MpesaCallbackAuthInput): MpesaCallbackAuthDecision {
  const hasUsername = Boolean(input.callbackUsername?.trim());
  const hasPassword = Boolean(input.callbackPassword?.trim());
  if (hasUsername !== hasPassword) {
    return { authorized: false, status: 503, reason: 'callback_basic_credentials_incomplete' };
  }

  const token = input.callbackToken?.trim() ?? '';
  const tokenConfigured = Boolean(token);
  const basicConfigured = hasUsername && hasPassword;
  if (input.nodeEnvironment === 'production' && !tokenConfigured && !basicConfigured) {
    return { authorized: false, status: 503, reason: 'callback_authentication_not_configured' };
  }

  if (tokenConfigured || basicConfigured) {
    let tokenFromUrl = '';
    try {
      tokenFromUrl = new URL(input.url).searchParams.get('callback_token') ?? '';
    } catch {
      return { authorized: false, status: 401, reason: 'callback_url_invalid' };
    }
    const tokenValid =
      tokenConfigured &&
      [tokenFromUrl, input.tokenHeader?.trim() ?? ''].some(
        (candidate) => candidate.length > 0 && safeEqual(candidate, token),
      );
    const expectedBasic = basicConfigured
      ? `Basic ${Buffer.from(`${input.callbackUsername}:${input.callbackPassword}`).toString('base64')}`
      : '';
    const basicValid =
      basicConfigured &&
      Boolean(input.authorizationHeader) &&
      safeEqual(input.authorizationHeader ?? '', expectedBasic);
    if (!tokenValid && !basicValid) {
      return { authorized: false, status: 401, reason: 'callback_credentials_invalid' };
    }
  }

  const allowedIps = (input.allowedIps ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  if (allowedIps.length > 0) {
    // Forwarded-IP headers are attacker-controlled unless a known ingress
    // proxy strips inbound copies and writes its own value. Never use them
    // as an authentication signal without this explicit deployment contract.
    if (!input.trustedProxy) {
      return {
        authorized: false,
        status: 503,
        reason: 'callback_ip_allowlist_requires_trusted_proxy',
      };
    }
    const ip = input.remoteIp?.trim() ?? '';
    if (!ip || !allowedIps.includes(ip)) {
      return { authorized: false, status: 403, reason: 'callback_ip_not_allowed' };
    }
  }
  return { authorized: true };
}
