# Configuration

All configuration is managed through environment variables. Copy `.env.example` to `.env` and fill in the values for your environment:

```bash
cp .env.example .env
```

## Core variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | `file:./db/custom.db` | Prisma connection string (SQLite or PostgreSQL) |
| `NEXTAUTH_SECRET` | Yes | None | NextAuth.js secret (generate with `openssl rand -base64 32`) |
| `NEXTAUTH_URL` | Yes | `http://localhost:3000` | Full URL of your deployed app |
| `JWT_SECRET` | Yes | None | Legacy JWT secret |
| `NEXT_PUBLIC_APP_URL` | Yes | `http://localhost:3000` | Public app URL |
| `NEXT_PUBLIC_CURRENCY` | No | `KES` | Currency code for display |

For serverless PostgreSQL providers, also set `DIRECT_DATABASE_URL` (or `DIRECT_URL`) to the unpooled connection string used by migrations. See [Deployment](deployment.md).

## M-Pesa Daraja API

| Variable | Required | Description |
|----------|----------|-------------|
| `MPESA_CONSUMER_KEY` | Yes | Daraja app consumer key |
| `MPESA_CONSUMER_SECRET` | Yes | Daraja app consumer secret |
| `MPESA_PASSKEY` | Yes | Lipa Na M-Pesa passkey |
| `MPESA_SHORTCODE` | No | Business shortcode (default: `174379`) |
| `MPESA_ENVIRONMENT` | No | `mock` locally; `sandbox` or `production` for Daraja |
| `MPESA_CALLBACK_URL` | Required for real Daraja modes | Public HTTPS callback URL for STK Push |
| `MPESA_CALLBACK_TOKEN` | Required in production unless Basic credentials are configured | High-entropy shared callback token appended as `callback_token` |
| `MPESA_CALLBACK_USERNAME` / `MPESA_CALLBACK_PASSWORD` | Alternative | Complete Basic pair, but only when a trusted ingress proxy injects the `Authorization` header |
| `MPESA_CALLBACK_IPS` | Optional | Additional comma-separated source-IP restriction; requires `MPESA_CALLBACK_TRUST_PROXY=true` and an ingress proxy that overwrites forwarded IP headers |
| `MPESA_CALLBACK_TRUST_PROXY` | Optional | Explicitly trust forwarded client IP only when the deployed ingress proxy strips inbound values and writes its own |

`MPESA_ENVIRONMENT` is authoritative for endpoint selection. A production runtime must explicitly select `sandbox` or `production`; `mock` is rejected. Daraja modes require all four API credentials and an HTTPS callback URL. A real Daraja failure never falls back to a simulated payment. Production callbacks fail closed unless a shared token or complete Basic credential pair is configured. Use `MPESA_CALLBACK_TOKEN` for direct Daraja callbacks; the Basic pair works only when a trusted ingress proxy injects the `Authorization` header. Redact `callback_token` from proxy/CDN access logs and observability traces. A configured IP allowlist is an additional restriction. For local development and callback testing, see [Troubleshooting and FAQ](troubleshooting-and-faq.md).

## Optional services

| Variable | Description |
|----------|-------------|
| `RESEND_API_KEY` | Resend email API key |
| `TWILIO_ACCOUNT_SID` | Twilio SMS account SID |
| `TWILIO_AUTH_TOKEN` | Twilio auth token |
| `TWILIO_PHONE_NUMBER` | Twilio phone number |
| `REDIS_URL` | Redis URL for production caching |

## Self-hosting extras

These variables apply to the Docker Compose deployment described in [Deployment](deployment.md):

| Variable | Required | Description |
|----------|----------|-------------|
| `POSTGRES_USER` | Yes | PostgreSQL username |
| `POSTGRES_PASSWORD` | Yes | PostgreSQL password; always change from the default |
| `POSTGRES_DB` | No | Database name (default: `mbumah_pos`) |
| `SEED_DATABASE` | No | Set to `true` on first run to seed the database |
| `HTTP_PORT` / `HTTPS_PORT` | No | Nginx listen ports when 80/443 are already in use (for example `8080` / `8443`) |

## Validation behavior

`src/lib/env.ts` runs Zod validation at boot (runtime, not build time). A misconfigured secret (for example `NEXTAUTH_SECRET` too short or a malformed `DATABASE_URL`) throws a descriptive `EnvValidationError` listing every gap. The `SKIP_ENV_VALIDATION=1` flag is used only inside the `vercel-build` script so `next build` can collect page data without runtime secrets; it is never set at runtime.
