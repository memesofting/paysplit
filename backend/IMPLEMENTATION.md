# Backend implementation

## 1. Overview

The backend is an Express 5 and TypeScript API. It uses Prisma 7 with PostgreSQL, Argon2 passwords, database-backed sessions, Zod validation, Resend email delivery, Didit KYC, and Paystack payment webhooks.

## 2. Framework and stack

- Express `5.3.0`
- Node.js ESM
- TypeScript `7.0.2`
- Prisma `7.10.1`
- PostgreSQL 17
- `pg` 8.23.1
- Argon2 `0.45.2`
- Zod `4.6.7`
- Resend `6.10.0`
- `tsx` test runner

## 3. Directory structure

```text
src/app.ts                 Express app and route mounting
src/server.ts              HTTP server startup
src/config/                Database and environment configuration
src/middleware/            Session auth and financial-KYC guard
src/modules/auth/          Registration, login, email verification, sessions
src/modules/kyc/           KYC provider boundary, routes, webhooks
src/modules/payments/      DVA and Paystack charge processing
src/integrations/didit/    Didit HTTP and webhook adapter
src/integrations/paystack/ Paystack HTTP and webhook adapter
src/generated/prisma/      Generated Prisma client
prisma/models/             Split Prisma source models
prisma/migrations/         SQL migrations
```

## 4. Modular architecture

Routes call controllers, which validate input and delegate to services. External providers are isolated in integration clients/adapters. Provider-neutral interfaces are used for KYC.

## 5. API route organization

The app mounts Didit and Paystack raw webhook routers before `express.json()`, then mounts JSON routes for health, auth, KYC, and payments.

## 6. Controllers and services

Controllers normalize validation and provider errors into JSON envelopes. Auth, KYC, and payment services own database and provider orchestration.

## 7. Request validation

Zod schemas validate auth requests. KYC and webhook payload validation protect provider-specific processing. CORS rejects unauthorized configured origins.

## 8. Error handling

Controllers return status/error JSON, field errors for Zod failures, and generic provider errors. Provider request details are sanitized and not returned to clients.

## 9. Authentication and sessions

- Registration stores an Argon2 password hash.
- Login uses Argon2 verification and rejects inactive accounts.
- A random session token is stored by hash in `Session`; the raw token is placed only in an HTTP-only cookie.
- `/me` reads the session from the cookie and returns safe public user fields.
- Logout revokes the session and clears the cookie.
- Unknown-email and wrong-password timing is made approximately similar with a dummy Argon2 verification.

Cookie options include HTTP-only, configurable Secure/SameSite/domain, and path `/`.

## 10. Email verification

Registration creates a six-digit code with expiry and stores only its hash. Verification marks the user and consumes the code. Resend invalidates previous codes and applies cooldown. Delivery uses Resend in production; development can log verification codes only outside production.

## 11. KYC integration

Didit is implemented behind a `VerificationProvider` interface. The adapter starts hosted verification sessions, normalizes statuses, verifies webhook signatures, and validates provider payloads.

Supported routes:

- `POST /api/kyc/start`
- `GET /api/kyc/status`
- `POST /api/webhooks/didit`

Only approved webhook status can set the normalized state to `VERIFIED`. Browser redirects do not verify identity.

## 12. Payment integration

Paystack is integrated through provider-independent usage in the payment service, with provider-specific implementation isolated in `src/integrations/paystack`.

Supported routes:

- `POST /api/payments/virtual-account`
- `GET /api/payments/virtual-account`
- `POST /api/webhooks/paystack`

The assignment route requires authentication, a verified email, and verified KYC. The service creates/reuses a Paystack customer and requests a dedicated NGN virtual account. Activation depends on a valid `dedicatedaccount.assign.success` webhook.

## 13. Webhook handling

Both provider routers receive raw bytes. Didit uses HMAC-SHA256 signatures and timestamp tolerances; Paystack uses HMAC-SHA512. Verification occurs before JSON processing. Webhook event IDs are unique per provider and duplicate deliveries are acknowledged or ignored.

## 14. Database architecture

PostgreSQL is provided through Docker Compose. Prisma is split across model files and generates a client at `src/generated/prisma`. Migrations are stored under `prisma/migrations`.

## 15. Important models

- `User`, `Session`, `EmailVerificationToken`
- `KYCVerification`
- `CollectionAccount`, `Wallet`, `Beneficiary`
- `Payment`, `Transfer`, `TransferAttempt`
- `LedgerAccount`, `LedgerTransaction`, `LedgerEntry`
- `SplitRule`, `PayCycle`, `SplitExecution`, `SplitAllocation`
- `WebhookEvent`, `IdempotencyRecord`, `Notification`, `AuditLog`

## 16. Financial representation

Currency is currently `NGN`. Money in payment, transfer, split, and ledger fields uses `BigInt` kobo values. The incoming-charge implementation validates positive, safe integers and rejects other currencies.

## 17. Ledger implementation

For a valid matched Paystack charge, the service creates:

- a posted `SALARY_DEPOSIT` transaction
- a `PAYSTACK_CLEARING_NGN` asset account
- a user-specific NGN wallet liability account
- a debit to clearing and equal credit to the wallet account

The entries use kobo and are created in the same Prisma transaction as the payment and webhook record.

## 18. Wallet and beneficiary implementation

The Prisma models exist. Incoming charges create a wallet if it is missing. Beneficiary CRUD and activation are not implemented.

## 19. Split rules

The schema supports fixed and percentage rules, destinations, priorities, beneficiary links, snapshots, allocations, and pay-cycle status. No service or route implements rule CRUD, allocation, or execution.

## 20. Allocation and execution logic

Not implemented. The database captures intended structures, but no code calculates percentages, fixed allocations, rounding, remaining balances, or execution totals.

## 21. Scheduler and pay cycles

Not implemented. There is no cron, queue, worker, scheduler, or pay-cycle creation/processing route.

## 22. Idempotency and retries

Implemented for email verification and provider webhook events. Paystack charge references and provider/reference constraints prevent duplicate local crediting. Didit webhook events use a provider/event unique key and transaction-level state updates.

There is no general retry worker, transfer retry mechanism, reconciliation loop, or user-facing idempotency middleware despite the `IdempotencyRecord` model.

## 23. Notifications

The `Notification` model exists, but no notification service or API is implemented. Resend sends verification email only.

## 24. Security and authorization

Session authentication is middleware-based. Financial operations explicitly attach the email-and-KYC guard. CORS is restricted to the configured frontend origin. No general rate limiting or authorization role policy is implemented.

## 25. Environment variables

See [`../backend/.env.example`](.env.example). The main groups are database, frontend origin, session cookies, Resend, Didit, and Paystack.

## 26. Migrations

Run:

```bash
cd backend
npx prisma migrate deploy
npx prisma migrate status
```

Existing migrations cover initial models, email verification, sessions, Didit KYC, and failed collection-account status.

## 27. Local setup

```bash
cd backend
npm install
cp .env.example .env
docker compose up -d postgres
npx prisma migrate deploy
npm run dev
```

## 28. Available API endpoints

See the route table in the root README. No Swagger/OpenAPI server is configured.

## 29. Testing

The test suite is:

```bash
cd backend
npm test
```

The verified 49 tests cover auth, email verification, sessions, CORS, Didit webhook/KYC behavior, and Paystack account/charge behavior.

## 30. Known limitations

- No split or transfer implementation
- No scheduler
- No reconciliation or retry worker
- No beneficiary or wallet API
- No notification API
- No audit-log workflow
- No rate limiting
- No complete API documentation
- No live provider or deployment verification
