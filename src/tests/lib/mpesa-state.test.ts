import { describe, expect, it } from 'vitest';
import {
  isMpesaTerminalStatus,
  mapDarajaResultCode,
  mpesaCallbackClaimWhere,
  MPESA_CALLBACK_CLAIMABLE_STATUSES,
} from '@/lib/mpesa-state';

describe('M-Pesa STK settlement state rules', () => {
  it('allows the callback to claim both the pre-initiation and active Daraja states', () => {
    expect(MPESA_CALLBACK_CLAIMABLE_STATUSES).toEqual(['PENDING', 'PROCESSING']);
    expect(mpesaCallbackClaimWhere('mpesa_1')).toEqual({
      id: 'mpesa_1',
      status: { in: ['PENDING', 'PROCESSING'] },
      callbackReceived: false,
    });
  });

  it.each(['COMPLETED', 'FAILED', 'CANCELLED'])('recognises %s as terminal', (status) => {
    expect(isMpesaTerminalStatus(status)).toBe(true);
  });

  it.each(['PENDING', 'PROCESSING', 'RECONCILIATION'])(
    'does not treat %s as terminal',
    (status) => {
      expect(isMpesaTerminalStatus(status)).toBe(false);
    },
  );

  it('maps Daraja query outcomes as provider observations, not local transitions', () => {
    expect(mapDarajaResultCode('0')).toBe('COMPLETED');
    expect(mapDarajaResultCode('1032')).toBe('CANCELLED');
    expect(mapDarajaResultCode('1037')).toBe('CANCELLED');
    expect(mapDarajaResultCode('1')).toBe('FAILED');
    expect(mapDarajaResultCode('')).toBe('PROCESSING');
  });
});
