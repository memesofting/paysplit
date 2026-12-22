# Backend implementation

## 1. Overview

The backend is an Express 5 and TypeScript API. It uses Prisma 7 with PostgreSQL, Argon2 passwords, database-backed sessions, Zod validation, Resend email delivery, Didit KYC, and Monnify reserved account collection. Paystack dedicated virtual accounts remain available as an alternative provider.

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
src/modules/payments/      Reserved account, wallet, beneficiary, split-rule, transaction APIs
src/integrations/didit/    Didit HTTP and webhook adapter
src/integrations/monnify/  Monnify HTTP client, adapter, and types
src/integrations/paystack/ Paystack HTTP client, adapter, and types
src/generated/prisma/      Generated Prisma client
prisma/models/             Split Prisma source models
prisma/migrations/         SQL migrations
```

## 4. Modular architecture

Routes call controllers, which validate input and delegate to services. External providers are isolated in integration clients/adapters. Provider-neutral interfaces are used for KYC.

## 5. API route organization

The app mounts Didit and provider raw webhook routers before `express.json()`, then mounts JSON routes for health, auth, KYC, and payments.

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

Monnify is the primary payment provider for salary collection accounts. The default value of `PAYMENT_PROVIDER` is `monnify`. Paystack remains available by setting `PAYMENT_PROVIDER=paystack`.

Supported routes:

- `POST /api/payments/virtual-account`
- `GET /api/payments/virtual-account`
- `POST /api/webhooks/monnify`
- `POST /api/webhooks/paystack`

The assignment route requires authentication and verified KYC. The service creates or reuses a Monnify reserved account using the user's first name, last name, and email. Activation depends on a valid Monnify webhook. For Paystack, activation depends on a valid `dedicatedaccount.assign.success` webhook.

## 13. Webhook handling

Provider routers receive raw bytes. Monnify uses HMAC-SHA512 signatures; Paystack uses HMAC-SHA512. Didit uses HMAC-SHA256. Verification occurs before JSON processing. Webhook event IDs are unique per provider and duplicate deliveries are acknowledged or ignored.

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

For a valid matched provider charge, the service creates:

- a posted `SALARY_DEPOSIT` transaction
- a provider-specific clearing account (`MONNIFY_CLEARING_NGN` or `PAYSTACK_CLEARING_NGN`)
- a user-specific NGN wallet liability account
- a debit to clearing and equal credit to the wallet account

The entries use kobo and are created in the same Prisma transaction as the payment and webhook record.

## 18. Wallet implementation

Wallets are created automatically on the first incoming charge. The wallet API supports:

- `GET /api/payments/wallet` - wallet summary with balance derived from ledger entries
- `PATCH /api/payments/wallet` - rename wallet
- `GET /api/payments/wallet/transactions` - paginated wallet ledger entries

Wallet balance is computed by summing CREDIT minus DEBIT entries in the user's ledger account.

## 19. Beneficiary implementation

Beneficiary CRUD is implemented:

- `GET /api/payments/beneficiaries` - list beneficiaries
- `POST /api/payments/beneficiaries` - create beneficiary
- `DELETE /api/payments/beneficiaries/:id` - delete beneficiary

Beneficiaries are linked to split rules and transfers. Transfer execution is not implemented.

## 20. Split rules implementation

Split rule CRUD is implemented:

- `GET /api/payments/split-rules` - list rules
- `POST /api/payments/split-rules` - create rule
- `PATCH /api/payments/split-rules/:id` - update rule
- `DELETE /api/payments/split-rules/:id` - delete rule

Supported rule types: `PERCENTAGE` (basis points, 1-10000) and `FIXED` (kobo amount). Destinations: `SAVINGS` (wallet) or `BENEFICIARY`. Percentage allocation validation ensures combined active percentages do not exceed 100%. A `calculateSplitAllocations` function exists for allocation planning but no execution endpoint posts allocations.

## 21. Transaction implementation

Transaction listing is implemented:

- `GET /api/payments/transactions` - list payments for the user's collection account

Returns payment records with provider, reference, amount, status, and timestamps. Only incoming salary deposits are recorded.

## 22. Scheduler and pay cycles

Not implemented. There is no cron, queue, worker, scheduler, or pay-cycle creation/processing route. The `PayCycle` and `SplitExecution` models exist in the schema but no code uses them.

## 23. Idempotency and retries

Implemented for email verification and provider webhook events. Provider/reference constraints prevent duplicate local crediting. Didit webhook events use a provider/event unique key and transaction-level state updates.

There is no general retry worker, transfer retry mechanism, reconciliation loop, or user-facing idempotency middleware despite the `IdempotencyRecord` model.

## 24. Notifications

The `Notification` model exists, but no notification service or API is implemented. Resend sends verification email only.

## 25. Security and authorization

Session authentication is middleware-based. Financial operations explicitly attach the email-and-KYC guard. CORS is restricted to the configured frontend origin. No general rate limiting or authorization role policy is implemented.

## 26. Environment variables

See [`../backend/.env.example`](.env.example). The main groups are database, frontend origin, session cookies, Resend, Didit, and Monnify.

## 27. Migrations

Run:

```bash
cd backend
npx prisma migrate deploy
npx prisma migrate status
```

Existing migrations cover initial models, email verification, sessions, Didit KYC, and failed collection-account status.

## 28. Local setup

```bash
cd backend
npm install
cp .env.example .env
docker compose up -d postgres
npx prisma migrate deploy
npm run dev
```

## 29. Available API endpoints

See the route table in the root README. No Swagger/OpenAPI server is configured.

## 30. Testing

The test suite is:

```bash
cd backend
npm test
```

The verified 49 tests cover auth, email verification, sessions, CORS, Didit webhook/KYC behavior, and provider account/charge behavior.

## 31. Known limitations

- No split execution or transfer implementation
- No scheduler
- No reconciliation or retry worker
- No notification API
- No audit-log workflow
- No rate limiting
- No complete API documentation
- No live provider or deployment verification