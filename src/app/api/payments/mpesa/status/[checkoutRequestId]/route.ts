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
import { assertDarajaCredentials, getDarajaBaseUrl, resolveMpesaEnvironment } from '@/lib/mpesa-config';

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
  isProduction: boolean,
): Promise<string> {
  const baseUrl = getDarajaBaseUrl(isProduction ? 'production' : 'sandbox');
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
  const terminalStatuses = ['COMPLETED', 'FAILED', 'CANCELLED'];
  if (terminalStatuses.includes(mpesaTxn.status)) {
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

  // Try Daraja live query if configured.
  const consumerKey = process.env.MPESA_CONSUMER_KEY;
  const consumerSecret = process.env.MPESA_CONSUMER_SECRET;
  const shortcode = process.env.MPESA_SHORTCODE;
  const passkey = process.env.MPESA_PASSKEY;
  const environment = resolveMpesaEnvironment(process.env.MPESA_ENVIRONMENT, process.env.NODE_ENV);
  const isProduction = environment === 'production';

  if (environment !== 'mock') {
    try {
      assertDarajaCredentials(environment, { consumerKey, consumerSecret, shortcode, passkey });
      const token = await fetchDarajaToken(
        consumerKey!,
        consumerSecret!,
        isProduction,
      );
      const baseUrl = getDarajaBaseUrl(environment);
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
      let providerStatus: 'PROCESSING' | 'COMPLETED' | 'CANCELLED' | 'FAILED' = 'PROCESSING';

      // A query response is reconciliation evidence, not the settlement event.
      // It lacks the callback's receipt and amount metadata and must not
      // independently complete a sale or run failure compensation.
      if (resultCode === '0') providerStatus = 'COMPLETED';
      else if (resultCode === '1032' || resultCode === '1037') providerStatus = 'CANCELLED';
      else if (resultCode) providerStatus = 'FAILED';

      if (resultCode || resultDesc) {
        await db.mpesaTransaction.update({
          where: { id: mpesaTxn.id },
          data: { resultCode: resultCode || null, resultDesc: resultDesc || null },
        });
      }
      if (providerStatus !== 'PROCESSING') {
        await systemLog({
          action: 'MPESA_STATUS_QUERY_REQUIRES_CALLBACK',
          component: LogComponent.PAYMENT,
          severity: LogSeverity.WARN,
          message: `Daraja query reported ${providerStatus} for ${checkoutRequestId}; callback settlement/compensation remains authoritative.`,
          storeId: mpesaTxn.storeId,
          metadata: { checkoutRequestId, providerStatus, resultCode },
        });
      }

      return Response.json({
        success: true,
        data: {
          checkoutRequestId,
          merchantRequestId: mpesaTxn.merchantRequestId,
          status: mpesaTxn.status,
          providerStatus,
          resultCode: resultCode || null,
          resultDesc: resultDesc || null,
          mpesaReceiptNumber: mpesaTxn.mpesaReceiptNumber || null,
          amount: mpesaTxn.amount,
          phoneNumber: mpesaTxn.phoneNumber,
          source: 'daraja-query-unsettled',
        },
      });
    } catch (error) {
      await systemLog({
        action: 'MPESA_STATUS_QUERY_ERROR',
        component: LogComponent.PAYMENT,
        severity: LogSeverity.WARN,
        message: `Daraja STK query failed for ${checkoutRequestId}: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
        metadata: { checkoutRequestId },
      });
      // fall through to local-only response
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
