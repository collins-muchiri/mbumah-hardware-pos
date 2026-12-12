export type MpesaEnvironment = 'mock' | 'sandbox' | 'production';
export type DarajaEnvironment = Exclude<MpesaEnvironment, 'mock'>;

/** MPESA_ENVIRONMENT is authoritative; production never guesses or mocks. */
export function resolveMpesaEnvironment(
  configured: string | undefined,
  nodeEnvironment: string | undefined,
): MpesaEnvironment {
  const value = (configured ?? '').trim().toLowerCase();
  if (!value) {
    if (nodeEnvironment === 'production') {
      throw new Error('MPESA_ENVIRONMENT must be explicitly set to sandbox or production in a production runtime.');
    }
    return 'mock';
  }
  if (value !== 'mock' && value !== 'sandbox' && value !== 'production') {
    throw new Error('MPESA_ENVIRONMENT must be mock, sandbox, or production.');
  }
  if (nodeEnvironment === 'production' && value === 'mock') {
    throw new Error('MPESA_ENVIRONMENT=mock is not permitted in a production runtime.');
  }
  if (value === 'production' && nodeEnvironment !== 'production') {
    throw new Error('MPESA_ENVIRONMENT=production requires NODE_ENV=production. Use sandbox for non-production runtimes.');
  }
  return value;
}

export function getDarajaBaseUrl(environment: DarajaEnvironment): string {
  return environment === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

export function assertDarajaCredentials(
  environment: DarajaEnvironment,
  credentials: { consumerKey?: string; consumerSecret?: string; shortcode?: string; passkey?: string },
): void {
  const missing = Object.entries(credentials)
    .filter(([, value]) => !value?.trim())
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`M-Pesa ${environment} mode is selected but these credentials are missing: ${missing.join(', ')}.`);
  }
}

/** Daraja callbacks carry a high-entropy shared token in the callback URL. */
export function buildDarajaCallbackUrl(
  rawUrl: string | undefined,
  callbackToken: string | undefined,
): string {
  if (!rawUrl?.trim()) {
    throw new Error('MPESA_CALLBACK_URL is required for sandbox and production Daraja requests.');
  }
  let callbackUrl: URL;
  try {
    callbackUrl = new URL(rawUrl);
  } catch {
    throw new Error('MPESA_CALLBACK_URL must be a valid absolute URL.');
  }
  if (callbackUrl.protocol !== 'https:') {
    throw new Error('MPESA_CALLBACK_URL must use HTTPS for Daraja sandbox and production.');
  }
  if (callbackUrl.hash) {
    throw new Error('MPESA_CALLBACK_URL must not contain a URL fragment.');
  }
  if (callbackToken?.trim()) {
    callbackUrl.searchParams.set('callback_token', callbackToken.trim());
  }
  return callbackUrl.toString();
}
