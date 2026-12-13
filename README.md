# PaySplit

PaySplit is a fintech salary-splitting application for users who receive income into a collection account and want to allocate money to savings or beneficiaries. The repository combines a Next.js frontend with an Express/TypeScript backend, PostgreSQL through Prisma, Didit identity verification, Paystack dedicated virtual accounts, and signature-verified provider webhooks.

The implemented flow currently covers account creation and login, email verification, Didit-hosted KYC, KYC-gated Paystack dedicated-account assignment, and posting confirmed Paystack deposits as double-entry ledger movements. Beneficiary setup, split execution, outgoing transfers, dashboards, statements, notifications, scheduling, reconciliation, and password recovery are not complete.

## Live application

| Resource | Status |
| --- | --- |
| Frontend live URL | https://paysplit-tawny.vercel.app/ |
| Backend/API base URL | https://paysplit-jy5f.onrender.com |
| Demo video URL | Pending |


## Features

### Authentication and account security

- **Implemented and verified:** registration, Argon2 password hashing, login, logout, session lookup, session revocation, active-account checks, credentialed CORS, HTTP-only cookies, and Zod request validation.
- **Missing:** password recovery and account-management flows such as password change and account deactivation from the application.

### Email verification

- **Implemented and verified:** six-digit verification codes, expiry, reuse prevention, resend cooldown, generic resend behavior, and Resend delivery with a development console fallback.
- **Partially implemented:** email delivery requires valid production Resend configuration; in development the service can log plaintext codes.

### KYC

- **Implemented and verified:** authenticated Didit hosted-session creation, normalized status retrieval, signed Didit webhooks, duplicate/stale-event handling, and a verified-email plus verified-KYC financial-operation guard.
- **Not verified end-to-end:** a real Didit sandbox approval because no live provider credential or session is documented by the repository.

### Collection account and payments

- **Implemented and verified locally:** authenticated Paystack customer lookup/create, DVA assignment request, assignment webhooks, successful-charge webhooks, integer-kobo charge validation, and PostgreSQL payment/ledger posting.
- **Partial:** DVA activation depends on Paystack webhooks and is therefore pending until the provider confirms it.
- **Not verified externally:** live Paystack sandbox/DVA behavior requires provider credentials and a reachable webhook endpoint.


## Technology stack

| Area | Technology |
| --- | --- |
| Frontend | Next.js 16.5.0, React 19.3.1, TypeScript 5, Tailwind CSS 4.3.3 |
| Backend | Express 5.3.0, Node.js, TypeScript 7.0.2, ESM |
| Database | PostgreSQL 17 via Docker Compose |
| ORM | Prisma 7.10.1 with `@prisma/adapter-pg` |
| Passwords | Argon2 0.45.2 |
| Sessions | Signed random token stored as SHA-256 in PostgreSQL, HTTP-only cookie |
| Validation | Zod 4.6.7 |
| KYC | Didit hosted identity and liveness flow |
| Payments | Paystack dedicated virtual accounts and webhooks |
| Email | Resend 6.10.0 |
| Frontend package manager | pnpm 12.15.0 |
| Backend package scripts | npm |
| Testing | Node.js test runner through `tsx` |

## Architecture overview

The browser communicates with the Express API over credentialed HTTP requests. Authentication uses an HTTP-only session cookie; the frontend never stores or reads the raw session token. Provider credentials remain in backend environment variables.

```mermaid
flowchart LR
    Browser[Next.js browser UI] -->|credentialed JSON API| API[Express API]
    API --> Auth[Auth module]
    API --> KYC[KYC module]
    API --> Payments[Payment module]
    Auth --> DB[(PostgreSQL)]
    KYC --> DB
    Payments --> DB
    KYC -->|hosted session| Didit[Didit]
    Didit -->|signed webhook| API
    Payments -->|DVA/customer API| Paystack[Paystack sandbox]
    Paystack -->|signed webhook| API
    Auth --> Resend[Resend]
```

Didit and Paystack are isolated behind KYC/payment provider modules and adapters. Wallet/ledger posting is implemented for successful Paystack charges, but split and transfer modules are absent.

## Repository structure

```text
frontend/paysplit/       Next.js application
backend/src/modules/     Auth, KYC, and payment modules
backend/src/integrations/ Didit and Paystack adapters/clients
backend/src/middleware/  Authentication and financial-KYC guards
backend/prisma/          Prisma schemas and migrations
backend/src/generated/   Generated Prisma client
docs/                    Assessment and architecture documentation
```

## Prerequisites

- Node.js compatible with the installed Next.js, TypeScript, and Prisma versions
- pnpm 12.15.0 for the frontend
- npm for backend scripts
- PostgreSQL 17 for local database development
- Docker with Docker Compose for the provided database service
- A valid database URL
- Optional sandbox accounts and credentials for Didit, Paystack, and Resend

## Environment variables

Backend variables are documented in [`backend/.env.example`](backend/.env.example). Do not copy real secrets into documentation.

| Variable | Application | Required | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend | Yes | PostgreSQL connection |
| `PORT` | Backend | No | API port, defaults to `3000` |
| `NODE_ENV` | Backend | No | Runtime mode |
| `FRONTEND_URL` | Backend | Yes for CORS | Exact browser origin |
| `SESSION_DURATION_DAYS` | Backend | No | Session lifetime, default 7 days |
| `SESSION_COOKIE_NAME` | Backend | No | Session cookie name |
| `COOKIE_SECURE` | Backend | No | Force Secure cookie |
| `COOKIE_SAME_SITE` | Backend | No | `lax`, `strict`, or `none` |
| `COOKIE_DOMAIN` | Backend | No | Optional cookie domain |
| `RESEND_API_KEY` | Backend | Production email delivery | Resend API key |
| `EMAIL_FROM` | Backend | Production email delivery | Sender address |
| `DIDIT_API_KEY` | Backend | KYC | Didit API key |
| `DIDIT_WORKFLOW_ID` | Backend | KYC | Hosted workflow UUID |
| `DIDIT_WEBHOOK_SECRET` | Backend | KYC webhooks | Destination signing secret |
| `DIDIT_WEBHOOK_SECRET_PREVIOUS` | Backend | No | Previous Didit webhook secret |
| `DIDIT_BASE_URL` | Backend | No | Didit API base URL |
| `DIDIT_TIMEOUT_MS` | Backend | No | Didit timeout |
| `DIDIT_CALLBACK_URL` | Backend | No | Hosted-flow callback |
| `PAYSTACK_SECRET_KEY` | Backend | Payment integration | Paystack secret |
| `PAYSTACK_BASE_URL` | Backend | No | Paystack API base URL |
| `PAYSTACK_TIMEOUT_MS` | Backend | No | Paystack timeout |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend browser | No | Public API base URL |
| `API_BASE_URL` | Frontend server | No | Server-side API override |

## Local setup and installation

### Backend

```bash
cd backend
npm install
cp .env.example .env
docker compose up -d postgres
npx prisma migrate deploy
npm run dev
```

The backend default port is `3000`; the checked-in environment example uses `4000`. Set `PORT=4000` consistently with the frontend API configuration.

Backend scripts:

```bash
npm run dev
npm run build
npm start
npm run typecheck
npm test
```

### Frontend

```bash
cd frontend/paysplit
pnpm install
cp .env.example .env.local
pnpm dev
```

Frontend scripts:

```bash
pnpm dev
pnpm build
pnpm start
pnpm lint
```

The Next.js default development URL is `http://localhost:3000`.

## API overview

| Method | Path | Authentication | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Backend health response |
| `POST` | `/api/auth/register` | No | Create an account |
| `POST` | `/api/auth/verify-email` | No | Verify a six-digit email code |
| `POST` | `/api/auth/resend-verification` | No | Resend an email code |
| `POST` | `/api/auth/login` | No | Create a session cookie |
| `POST` | `/api/auth/logout` | Yes | Revoke the session |
| `GET` | `/api/auth/me` | Yes | Return the current public user |
| `POST` | `/api/kyc/start` | Yes | Start Didit hosted KYC |
| `GET` | `/api/kyc/status` | Yes | Read current normalized KYC status |
| `POST` | `/api/payments/virtual-account` | Yes + verified email + KYC | Assign a Paystack DVA |
| `GET` | `/api/payments/virtual-account` | Yes | Retrieve the user's collection account |
| `POST` | `/api/webhooks/didit` | Signed webhook | Process Didit events |
| `POST` | `/api/webhooks/paystack` | Signed webhook | Process Paystack events |

See [`backend/IMPLEMENTATION.md`](backend/IMPLEMENTATION.md) for details.

## Security

Implemented protections include Argon2 password hashing, HTTP-only session cookies, database session revocation, active-user checks, CORS restricted to a configured origin, Zod validation, and provider signature verification. The financial KYC guard requires a verified email and latest verified Didit state. Paystack charges use integer kobo and exact-reference deduplication. Didit and Paystack webhook payloads are processed only after signature verification.

No application-wide rate limiting or general audit logging workflow is implemented. Password-reset secrets, provider credentials, and the raw session token are not exposed to the browser.

## Testing

- Backend: Node test runner via `tsx`
- Backend test command: `npm test`
- Backend verified result: 49 tests passed, 0 failed
- Backend typecheck: `npm run typecheck` passed
- Frontend lint: `pnpm lint` completed with 0 errors and 3 existing unused-import warnings
- Frontend build was not reported in this documentation pass

## Deployment

Both applications must be built and hosted separately, with PostgreSQL and provider webhook URLs reachable by Didit and Paystack.

## Additional documentation

- [Frontend implementation](frontend/IMPLEMENTATION.md)
- [Backend implementation](backend/IMPLEMENTATION.md)
- [Tool choices](docs/TOOL_CHOICES.md)
- [Architecture](docs/ARCHITECTURE.md)
