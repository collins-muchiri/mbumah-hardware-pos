/**
 * Shared M-Pesa STK state rules.
 *
 * PENDING is the pre-initiation state. initiateStkPush changes it to
 * PROCESSING while Safaricom owns the prompt. Both states may receive the
 * first callback; terminal states may not be re-claimed.
 */
export const MPESA_CALLBACK_CLAIMABLE_STATUSES = ['PENDING', 'PROCESSING'] as const;

const MPESA_TERMINAL_STATUSES = ['COMPLETED', 'FAILED', 'CANCELLED'] as const;

export function isMpesaTerminalStatus(status: string): boolean {
  return (MPESA_TERMINAL_STATUSES as readonly string[]).includes(status);
}

/** Prisma-compatible compare-and-set filter shared by success and failure paths. */
export function mpesaCallbackClaimWhere(id: string) {
  return {
    id,
    status: { in: [...MPESA_CALLBACK_CLAIMABLE_STATUSES] },
    callbackReceived: false,
  };
}

/** Map a provider query result without changing the local settlement state. */
export function mapDarajaResultCode(resultCode: string): string {
  if (!resultCode) return 'PROCESSING';
  if (resultCode === '0') return 'COMPLETED';
  if (resultCode === '1032' || resultCode === '1037') return 'CANCELLED';
  return 'FAILED';
}
