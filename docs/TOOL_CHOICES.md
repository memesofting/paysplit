# Tool choices

## 1. Frontend framework

**Selected:** Next.js 16.5.0 with React 19.3.1.

**Use:** App Router pages, landing UI, authentication and KYC onboarding.

**Evidence:** `frontend/paysplit/package.json` and `frontend/paysplit/app`.

**Trade-off:** Next.js and React provide routing and server/client boundaries, but no dashboard or financial workflow UI has been implemented. Tailwind CSS is used for styling.

## 2. Backend framework

**Selected:** Express 5.3.0 with Node.js and TypeScript.

**Use:** HTTP routes, middleware, controllers, services, raw webhooks, CORS, and JSON APIs.

**Evidence:** `backend/package.json` and `backend/src/app.ts`.

**Trade-off:** Express is lightweight and directly exposes raw-body webhook handling. The repository does not include framework-level API documentation or queue infrastructure.

## 3. Programming languages

**Selected:** TypeScript for frontend and backend.

**Use:** Shared application typing, API data types, provider adapters, validation, and React components.

**Trade-off:** TypeScript improves maintainability but the test and build tools do not replace runtime provider verification.

## 4. Database

**Selected:** PostgreSQL 17.

**Use:** Users, sessions, KYC records, collection accounts, payments, ledger entries, split models, webhooks, notifications, and audit structures.

**Evidence:** `backend/docker-compose.yml` and Prisma migrations.

**Trade-off:** PostgreSQL supports transactions and constraints needed for financial consistency. Docker setup is local-only and no hosted database is configured.

## 5. ORM

**Selected:** Prisma 7.10.1 with the PostgreSQL driver adapter.

**Use:** Typed database access and migration management.

**Trade-off:** Prisma model generation provides type safety, but no migration deployment automation or hosted database configuration is checked in.

## 6. Authentication/session approach

**Selected:** Argon2 password hashing and database-backed random sessions stored as hash values in HTTP-only cookies.

**Use:** Registration, login, logout, `/me`, session revocation, and financial-route authentication.

**Evidence:** `backend/src/modules/auth` and `backend/src/middleware/authenticate.ts`.

**Trade-off:** Database-backed sessions support revocation and 7-day expiry. They require PostgreSQL on every session check. The implementation does not use OAuth or external identity.

## 7. KYC provider and sandbox

**Selected:** Didit hosted verification.

**Use:** Hosted identity/liveness workflow, signed status webhooks, normalized KYC status, and financial-operation gating.

**Evidence:** `backend/src/integrations/didit`, `backend/src/modules/kyc`, and KYC tests.

**Trade-off:** Didit is isolated behind a provider interface and adapters. A real sandbox environment has not been verified without live credentials. Unknown provider statuses never grant verification.

## 8. Payment provider and sandbox

**Selected:** Monnify.

**Use:** Customer creation, reserved-account assignment, signed payment webhooks, and NGN sandbox deposits. Paystack remains available as an alternative provider via `PAYMENT_PROVIDER=paystack`.

**Evidence:** `backend/src/integrations/monnify`, `backend/src/modules/payments`, and payment tests.

**Trade-off:** The adapter uses sandbox base URL by default. The repository does not prove an external sandbox reserved account or live webhook was accepted. Outgoing transfers are not implemented.

## 9. Email delivery provider

**Selected:** Resend.

**Use:** Registration/email-verification code delivery.

**Evidence:** `backend/src/modules/auth/email.service.ts`.

**Trade-off:** Production requires `RESEND_API_KEY` and `EMAIL_FROM`. Development may log codes only for testing. No password-reset email workflow exists.

## 10. Hosting and deployment

**Selected:** No hosting platform is configured.

**Use:** The Docker Compose file provides only a local PostgreSQL service.

**Trade-off:** No frontend, backend, database, or public webhook deployment is verified. Hosting would require provider-visible HTTPS endpoints and environment configuration.

## 11. Testing tools

**Selected:** Node.js test runner with `tsx`.

**Use:** Backend unit/integration-style tests for auth, email, KYC, Monnify, webhooks, and CORS.

**Evidence:** `backend/package.json` test script and `src/modules/**/__tests__`.

**Trade-off:** The verified suite uses local mock provider servers and test databases. It does not verify real provider sandbox behavior or end-to-end browser deployment.

## 12. API documentation

**Selected:** Repository Markdown documentation.

**Use:** Route descriptions and implementation reports.

**Trade-off:** No Swagger/OpenAPI or generated API documentation is configured.

## 13. Development tools

**Selected:** Docker Compose, Prisma CLI, ESLint, pnpm, npm, and `tsx`.

**Use:** Local database, migrations, linting, package scripts, and TypeScript execution.

**Trade-off:** Some tools generate files during normal use, but this documentation pass did not run generators or modify application code.