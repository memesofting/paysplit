# PaySplit architecture

## 1. System overview

PaySplit is currently split between a Next.js browser application and an Express API backed by PostgreSQL. Provider SDKs are not used directly from the frontend; browser requests reach the backend, and provider credentials stay server-side.

```mermaid
flowchart TD
    Browser[Next.js frontend] -->|Credentialed fetch| Express[Express API]
    Express --> Auth[Auth module]
    Express --> Kyc[KYC module]
    Express --> Payments[Payment module]

    Auth --> Prisma[Prisma]
    Kyc --> Prisma
    Payments --> Prisma
    Prisma --> Postgres[(PostgreSQL)]

    Kyc --> DiditAdapter[Didit adapter]
    DiditAdapter --> Didit[Didit hosted API]
    Didit -->|signed webhook| Express

    Payments --> MonnifyAdapter[Monnify adapter]
    MonnifyAdapter --> Monnify[Monnify API]
    Monnify -->|signed webhook| Express

    Payments --> PaystackAdapter[Paystack adapter]
    PaystackAdapter --> Paystack[Paystack API]
    Paystack -->|signed webhook| Express

    Auth --> Resend[Resend email]
```

## 2. Frontend/backend boundary

The frontend owns routing, form UI, React state, public API configuration, loading/error states, and provider-browser redirects. The backend owns identity checks, password verification, sessions, provider credentials, database writes, KYC gating, and webhook processing.

The browser sends `credentials: "include"`; the server sets an HTTP-only session cookie. Provider secrets are not returned by API responses.

## 3. Backend modular structure

- `modules/auth`: registration, login, logout, email verification, sessions
- `modules/kyc`: Didit session/status orchestration and signed webhook processing
- `modules/payments`: reserved account, wallet, beneficiary, split-rule, and transaction APIs
- `integrations/didit`: provider HTTP client and adapter
- `integrations/monnify`: Monnify HTTP client, reserved account adapter, and types
- `integrations/paystack`: Paystack HTTP client, dedicated-account adapter, and signature verification
- `middleware`: authentication and financial KYC guard

## 4. Database architecture

Prisma defines PostgreSQL models in split source files and generated Prisma artifacts. Transactions provide consistency for user registration, KYC webhook updates, and provider charge posting. Unique constraints enforce provider/session, provider/reference, and per-user account keys.

## 5. Authentication flow

```mermaid
sequenceDiagram
    participant Browser
    participant API
    participant DB

    Browser->>API: POST /api/auth/login
    API->>DB: Validate Argon2 password and user status
    API->>DB: Create hashed session record
    API-->>Browser: HTTP-only session cookie + public user
    Browser->>API: GET /api/auth/me with cookie
    API->>DB: Resolve hash to session and user
    API-->>Browser: Public user or 401
```

## 6. Email verification flow

Registration creates a user and stores a hashed six-digit code in a PostgreSQL transaction. Resend creates a new code and revokes previous unused codes. Verification checks expiry/code validity and sets `emailVerifiedAt`.

## 7. KYC flow

```mermaid
sequenceDiagram
    participant Browser
    participant API
    participant Didit
    participant DB

    Browser->>API: POST /api/kyc/start
    API->>Didit: Create hosted workflow
    Didit-->>API: Session/reference and URL
    API->>DB: Store normalized PENDING/PROCESSING state
    API-->>Browser: Safe hosted verification URL
    Didit->>API: Signed status.updated webhook
    API->>DB: Verify signature, deduplicate, update latest state
```

The latest KYC record must be `VERIFIED` before the financial KYC middleware permits reserved account assignment.

## 8. Payment and collection-account flow

```mermaid
sequenceDiagram
    participant Browser
    participant API
    participant Monnify
    participant DB

    Browser->>API: POST /api/payments/virtual-account
    API->>DB: Auth, KYC, profile checks
    API->>Monnify: Create reserved account
    API->>DB: Save PENDING account details
    Monnify->>API: Signed credited webhook
    API->>DB: Post ledger entries
```

The assignment endpoint accepts no user identity or ownership in the request body. It derives the user from the session and database profile.

## 9. Incoming payment webhook flow

A valid provider charge event is checked for:

- successful status
- `NGN`
- positive, safe-integer kobo amount
- provider transaction ID and reference
- matching collection account

The transaction creates a salary-deposit ledger transaction, clearing debit, user-wallet credit, payment record, and webhook record.

## 10. Wallet and ledger flow

Incoming salary deposits have a ledger implementation. The clearing account is an asset; the user wallet is a liability. The debit/credit pair balances to zero.

Wallet balance is computed by summing CREDIT minus DEBIT entries in the user's ledger account. Wallets are created automatically on the first incoming charge.

Split and transfer models exist but no allocation or outgoing-transfer ledger flow is implemented.

## 11. Split allocation and execution

Split rule CRUD is implemented. A `calculateSplitAllocations` function exists for allocation planning. No execution endpoint posts allocations or transfers.

## 12. Scheduling architecture

Not implemented. There is no cron, scheduler, worker, queue, or recurring pay-cycle processor.

## 13. Provider boundaries

KYC providers are represented by a `VerificationProvider` interface and normalized types. The Didit implementation is isolated in the integration and provider adapter. The payment service contains provider-neutral orchestration and provider-specific Monnify/Paystack implementation in adapters. Vendor-specific identifiers are therefore contained from the API and frontend as much as currently possible.

No alternate KYC provider has been implemented.

## 14. Security boundaries

- Browser credentials: HTTP-only cookie
- Provider credentials: server environment variables
- CORS: exact configured frontend origin
- Auth: database session lookup
- Financial operations: explicit email and latest-verified-KYC guard
- Webhooks: exact raw-body signature verification
- API responses: safe public user and provider-neutral errors

## 15. Deployment architecture

No live deployment topology is verified. The intended separate services are:

- Next.js frontend
- Express backend
- Managed/local PostgreSQL
- Didit hosted flow and webhook endpoint
- Monnify API and webhook endpoint
- Resend email delivery

No deployment manifests or public URLs are supplied in the repository.