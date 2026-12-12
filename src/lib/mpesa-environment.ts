/**
 * Resolve the configured M-Pesa operating environment once for every
 * integration surface. NODE_ENV is not an endpoint selector.
 */
export type MpesaEnvironment = 'mock' | 'sandbox' | 'production';

const ENVIRONMENTS: readonly MpesaEnvironment[] = ['mock', 'sandbox', 'production'];

export function resolveMpesaEnvironment(
  configured = process.env.MPESA_ENVIRONMENT,
  nodeEnvironment = process.env.NODE_ENV,
  appMode = process.env.APP_MODE,
  allowMockInProduction = process.env.MPESA_ALLOW_MOCK_PAYMENTS === 'true',
): MpesaEnvironment {
  const value = configured?.trim().toLowerCase();

  if (!value) {
    if (
      nodeEnvironment === 'production' &&
      appMode !== 'local-offline' &&
      !allowMockInProduction
    ) {
      throw new Error(
        'MPESA_ENVIRONMENT must be explicitly set to mock, sandbox, or production in a production runtime.',
      );
    }
    return 'mock';
  }

  if (!(ENVIRONMENTS as readonly string[]).includes(value)) {
    throw new Error(
      `Invalid MPESA_ENVIRONMENT "${configured}". Expected mock, sandbox, or production.`,
    );
  }

  if (value === 'production' && nodeEnvironment !== 'production') {
    throw new Error(
      'MPESA_ENVIRONMENT=production is not permitted when NODE_ENV is not production.',
    );
  }

  if (
    value === 'mock' &&
    nodeEnvironment === 'production' &&
    appMode !== 'local-offline' &&
    !allowMockInProduction
  ) {
    throw new Error(
      'MPESA_ENVIRONMENT=mock is blocked in a production runtime unless APP_MODE=local-offline or MPESA_ALLOW_MOCK_PAYMENTS=true.',
    );
  }

  return value as MpesaEnvironment;
}

export function getDarajaBaseUrl(environment: MpesaEnvironment): string {
  if (environment === 'mock') {
    throw new Error('Mock mode does not have a Safaricom Daraja endpoint.');
  }
  return environment === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

export function assertDarajaCredentials(
  environment: MpesaEnvironment,
  configuredFields: Record<string, boolean>,
): void {
  if (environment === 'mock') return;

  const missing = Object.entries(configuredFields)
    .filter(([, configured]) => !configured)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `MPESA_ENVIRONMENT=${environment} requires the following Daraja configuration: ${missing.join(', ')}.`,
    );
  }
}
