// GET /api/payments/mpesa/status/[checkoutRequestId]
//
// Checks the status of an M-Pesa STK Push. Two modes:
//
//   1. REAL Daraja - when MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET,
//      MPESA_SHORTCODE and MPESA_PASSKEY env vars are set, the route
//      queries the Daraja STK Push query endpoint to get the live status.
//
//   2. FALLBACK - returns the status stored on the MpesaTransaction row
//      (which is updated by the callback handler when a real callback
//      arrives, or remains at PROCESSING / PENDING otherwise).

import { type NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { withErrorBoundary, systemLog } from '@/lib/logger';
import { LogSeverity, LogComponent } from '@/lib/types';
import { withSessionAuth } from '@/lib/auth';
import { isMpesaTerminalStatus, mapDarajaResultCode } from '@/lib/mpesa-state';
import { assertDarajaCredentials, getDarajaBaseUrl, resolveMpesaEnvironment } from '@/lib/mpesa-environment';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ checkoutRequestId: string }>;
}

function darajaTimestamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

async function fetchDarajaToken(
  consumerKey: string,
  consumerSecret: string,
  baseUrl: string,
): Promise<string> {
  const url = `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`;
  const auth = Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64');
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) {
    throw new Error(`Daraja OAuth failed: ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error('Daraja OAuth returned no access_token.');
  }
  return json.access_token;
}

async function statusHandler(...args: unknown[]): Promise<Response> {
  const _request = args[0] as NextRequest;
  const context = args[1] as RouteContext;
  const checkoutRequestId = (await context.params).checkoutRequestId;

  if (!checkoutRequestId) {
    return Response.json(
      { success: false, error: 'checkoutRequestId is required.' },
      { status: 400 },
    );
  }

  // Look up the local MpesaTransaction row.
  const mpesaTxn = await db.mpesaTransaction.findFirst({
    where: { checkoutRequestId },
  });

  if (!mpesaTxn) {
    return Response.json(
      {
        success: false,
        error: `No M-Pesa transaction found for CheckoutRequestID ${checkoutRequestId}.`,
      },
      { status: 404 },
    );
  }

  // If the local status is already terminal, just return it.
  if (isMpesaTerminalStatus(mpesaTxn.status)) {
    return Response.json({
      success: true,
      data: {
        checkoutRequestId: mpesaTxn.checkoutRequestId,
        merchantRequestId: mpesaTxn.merchantRequestId,
        status: mpesaTxn.status,
        resultCode: mpesaTxn.resultCode || null,
        resultDesc: mpesaTxn.resultDesc || null,
        mpesaReceiptNumber: mpesaTxn.mpesaReceiptNumber || null,
        amount: mpesaTxn.amount,
        phoneNumber: mpesaTxn.phoneNumber,
        source: 'local',
      },
    });
  }

  // The explicit selector, not NODE_ENV, decides whether this request
  // may contact Safaricom. Mock mode never calls a live gateway.
  let environment: ReturnType<typeof resolveMpesaEnvironment>;
  try {
    environment = resolveMpesaEnvironment();
  } catch (error) {
    return Response.json(
      { success: false, error: error instanceof Error ? error.message : 'M-Pesa environment is invalid.' },
      { status: 503 },
    );
  }

  if (environment !== 'mock') {
    const consumerKey = process.env.MPESA_CONSUMER_KEY || '';
    const consumerSecret = process.env.MPESA_CONSUMER_SECRET || '';
    const shortcode = process.env.MPESA_SHORTCODE || '';
    const passkey = process.env.MPESA_PASSKEY || '';

    try {
      assertDarajaCredentials(environment, {
        MPESA_CONSUMER_KEY: Boolean(consumerKey),
        MPESA_CONSUMER_SECRET: Boolean(consumerSecret),
        MPESA_SHORTCODE: Boolean(shortcode),
        MPESA_PASSKEY: Boolean(passkey),
      });
    } catch (error) {
      return Response.json(
        { success: false, error: error instanceof Error ? error.message : 'Daraja credentials are incomplete.' },
        { status: 503 },
      );
    }

    try {
      const baseUrl = getDarajaBaseUrl(environment);
      const token = await fetchDarajaToken(consumerKey, consumerSecret, baseUrl);
      const timestamp = darajaTimestamp(new Date());
      const password = Buffer.from(
        `${shortcode}${passkey}${timestamp}`,
      ).toString('base64');

      const res = await fetch(
        `${baseUrl}/mpesa/stkpushquery/v1/query`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            BusinessShortCode: shortcode,
            Password: password,
            Timestamp: timestamp,
            CheckoutRequestID: checkoutRequestId,
          }),
        },
      );
      const json = (await res.json()) as Record<string, string>;

      const resultCode = json.ResultCode || '';
      const resultDesc = json.ResultDesc || '';
      const providerStatus = mapDarajaResultCode(resultCode);

      // Daraja's query endpoint is observational. It does not settle the local
      // sale, payment or ledger; only a verified callback performs settlement.
      return Response.json({
        success: true,
        data: {
          checkoutRequestId,
          merchantRequestId: mpesaTxn.merchantRequestId,
          status: mpesaTxn.status,
          resultCode: mpesaTxn.resultCode || null,
          resultDesc: mpesaTxn.resultDesc || null,
          providerStatus,
          providerResultCode: resultCode || null,
          providerResultDesc: resultDesc || null,
          mpesaReceiptNumber: mpesaTxn.mpesaReceiptNumber || null,
          amount: mpesaTxn.amount,
          phoneNumber: mpesaTxn.phoneNumber,
          source: 'daraja',
        },
      });
    } catch (error) {
      await systemLog({
        action: 'MPESA_STATUS_QUERY_ERROR',
        component: LogComponent.PAYMENT,
        severity: LogSeverity.WARN,
        message: `Daraja STK query failed for ${checkoutRequestId}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        metadata: { checkoutRequestId, environment },
      });
      // Return the local status below; a query failure never changes settlement.
    }
  }

  // Local fallback - return whatever we have stored.
  return Response.json({
    success: true,
    data: {
      checkoutRequestId,
      merchantRequestId: mpesaTxn.merchantRequestId,
      status: mpesaTxn.status,
      resultCode: mpesaTxn.resultCode || null,
      resultDesc: mpesaTxn.resultDesc || null,
      mpesaReceiptNumber: mpesaTxn.mpesaReceiptNumber || null,
      amount: mpesaTxn.amount,
      phoneNumber: mpesaTxn.phoneNumber,
      source: 'local',
    },
  });
}

export const GET = withErrorBoundary(
  withSessionAuth(statusHandler),
  'MPESA_STK_STATUS',
);
