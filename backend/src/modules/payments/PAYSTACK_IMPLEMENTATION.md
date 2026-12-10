# Paystack virtual accounts and payment webhooks

This note explains the Paystack backend implementation in this workspace. The report is intentionally listed in `.gitignore` and is not meant to be committed.

## Scope

The integration creates or reuses a Paystack customer, requests a dedicated virtual account (DVA) for the authenticated PaySplit user, accepts Paystack webhooks, and posts confirmed incoming payments to the existing payment and ledger models. It does not execute split rules or initiate outgoing transfers.

## Request flow

### Assign a virtual account

`POST /api/payments/virtual-account` runs `authenticate` and `requireFinancialKyc` before its controller. The user ID comes from the authenticated session; identity, email, and account ownership supplied in the request body are ignored.

The service checks the authenticated user's database profile and existing `CollectionAccount`. The profile must have a first name, last name, phone number, verified email, and latest KYC state `VERIFIED`. An active account is returned as-is. A pending account is returned without another provider request. Failed or absent accounts can start a new assignment.

For a new or retrying assignment, the service sets the account to `PENDING`, retrieves a customer by the user's email from Paystack or creates one, and saves the Paystack customer code in `CollectionAccount.providerCustomerCode`. It then calls Paystack's `POST /dedicated_account/assign` with the profile details and country `NG`. When the secret key starts with `sk_test_`, it also sends `preferred_bank: "test-bank"`; live requests omit that test-only bank choice.

A successful HTTP response from the assignment endpoint does not activate the account. The account remains `PENDING` until `dedicatedaccount.assign.success` arrives. Provider errors set its status to `FAILED` and are returned without exposing credentials. The existing per-user unique constraint on `CollectionAccount.userId` prevents duplicate local account rows.

### Retrieve a virtual account

`GET /api/payments/virtual-account` requires authentication and selects only the record whose `userId` matches the session. It returns the account number, account name, bank name, currency, and status when assigned, or `NOT_ASSIGNED` if no account exists.

## Provider integration

Provider HTTP calls and response/error handling live in `src/integrations/paystack/`:

- `paystack.client.ts` sends authenticated requests to the configured Paystack base URL, applies the configured timeout, parses provider envelopes, and converts network or provider failures to a safe error type.
- `paystack.adapter.ts` looks up or creates customers, submits DVA assignment requests, and verifies webhook signatures.
- `paystack.types.ts` contains the provider response shapes used by the adapter.

The configured API base URL defaults to `https://api.paystack.co`. The API key is sent only as a server-side Bearer token.

## Webhook handling

`POST /api/webhooks/paystack` is mounted before `express.json()` in `src/app.ts`. Its route uses `express.raw()` so verification receives the original request bytes. Didit's separate raw-body route remains mounted before the JSON parser as well.

The endpoint uses Paystack's legacy `x-paystack-signature` header. After confirming that the value is 128 hexadecimal characters, it computes HMAC-SHA512 over the exact raw request body bytes using `PAYSTACK_SECRET_KEY`. The expected and supplied digest buffers must have equal lengths and are compared with `crypto.timingSafeEqual`. No webhook payload is parsed or trusted before this verification succeeds.

Paystack request failures are logged server-side with the named operation (`customer.retrieve`, `customer.create`, or `dedicated_account.assign`), upstream HTTP status, sanitized provider message, provider error code, and request ID when present. Email, phone, long numeric identifiers, secret-like values, and the exact customer profile values sent in the request are redacted. The raw provider response, request URL, authorization header, and request body are never logged. The controller continues returning the generic provider error to the frontend.

The handler supports:

- `dedicatedaccount.assign.success`: update the matching account with provider details and mark it `ACTIVE`.
- `dedicatedaccount.assign.failed`: mark a non-active matching account `FAILED`.
- `customeridentification.success`: record the authenticated event; this does not activate a DVA.
- `customeridentification.failed`: mark a non-active account for that customer `FAILED`.
- `charge.success`: verify successful status, integer positive amount in NGN, transaction ID, and reference; match a Paystack customer code and/or DVA account number to the local collection account; then post the payment.

Webhook events are stored in the existing `WebhookEvent` model with a stable event key and a reduced payload containing only fields needed for processing. Charge references are the payment idempotency key. The existing unique provider/reference constraints and a single Prisma transaction prevent a retry from creating a second payment or ledger credit. If a charge cannot yet be matched to an account, processing returns a retryable error and does not consume the event key.

## Payment and ledger posting

For a matched successful charge, one database transaction:

1. Ensures the user's `Wallet` exists.
2. Creates a posted `SALARY_DEPOSIT` ledger transaction whose reference is `PAYSTACK:<transaction-reference>`.
3. Creates or reuses the `PAYSTACK_CLEARING_NGN` asset ledger account and a user-specific NGN wallet liability ledger account.
4. Writes a debit to clearing and an equal credit to the user's wallet liability using `BigInt` kobo.
5. Creates a `SUCCESSFUL` `Payment` linked to the collection account and ledger transaction.
6. Stores the webhook event in the same transaction.

Malformed, unsuccessful, unsupported-currency, or non-positive amount payment payloads are rejected before a credit can be posted. No frontend redirect or browser-provided payment claim participates in this flow.

## Database change

`FinancialAccountStatus` now includes `FAILED` so account assignment can distinguish pending, active, and failed states. The additive migration is `prisma/migrations/20261209130000_add_failed_financial_account_status/migration.sql`; it was applied with `prisma migrate deploy`. No payment, account, ledger, webhook, or idempotency models were duplicated.

## Environment configuration

Set these server-side values:

```env
PAYSTACK_SECRET_KEY=sk_test_...
PAYSTACK_BASE_URL=https://api.paystack.co
PAYSTACK_TIMEOUT_MS=10000
```

`.env.example` contains placeholders; the real secret key must never be sent to the frontend. The same secret key authenticates server-to-server API calls and verifies legacy webhook signatures.

## Customer validation and eligibility

Paystack's customer documentation says first name, last name, and phone are compulsory for DVA customers when the merchant category is financial services, betting, or general service. The service stops before provider calls if those profile fields are missing. Paystack lists BVN and account number as optional DVA assignment inputs; this integration does not collect or persist either. If Paystack applies additional validation to the merchant account and rejects assignment, the local account is marked `FAILED` and the provider error is handled safely. Didit KYC is not treated as a substitute for Paystack validation.

## Example test requests

Run the backend locally on port `4000`. These examples use placeholder credentials and profile values. The user must already have a verified email, `VERIFIED` KYC, and a profile phone number before the assignment request succeeds.

### Log in and request an account

Use curl's cookie jar to retain the HTTP-only session cookie returned by login. The request body for account assignment is intentionally empty; the server reads the identity and contact details from the session and database profile.

```bash
curl -i -c /tmp/paysplit-cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"email":"meme@example.com","password":"12345678abcd@"}' \
  http://localhost:4000/api/auth/login

curl -i -b /tmp/paysplit-cookies.txt \
  -X POST http://localhost:4000/api/payments/virtual-account
```

The assignment request normally returns `202 Accepted` with status `PENDING`. Paystack's assignment webhook must confirm the DVA before the status becomes `ACTIVE`. If assignment is already active, the endpoint returns `200` and reuses it. A missing profile phone returns `422`; a missing session returns `401`; unverified email or KYC returns `403`.

### Retrieve the signed-in user's account

```bash
curl -i -b /tmp/paysplit-cookies.txt \
  http://localhost:4000/api/payments/virtual-account
```

An account response includes `accountNumber`, `accountName`, `bankName`, `currency`, and `status`. With no account, `data.account.status` is `NOT_ASSIGNED`. The endpoint uses the session owner and has no user ID parameter.

### Send a locally signed assignment webhook

For local handler testing, this Node snippet creates an `x-paystack-signature` over the exact raw JSON bytes with a test-only Paystack secret. The customer code must match a pending `CollectionAccount.providerCustomerCode` in the local database. This is a synthetic event; for sandbox verification, let Paystack generate the real webhook.

```js
// Save as /tmp/send-paystack-event.mjs and run from the backend directory.
import "dotenv/config";
import { createHmac } from "node:crypto";

const payload = {
  event: "dedicatedaccount.assign.success",
  data: {
    id: 123456,
    account_number: "0123456789",
    account_name: "PAY USER",
    bank: { name: "Test Bank", slug: "test-bank" },
    customer: { customer_code: "CUS_replace_with_local_customer_code" },
  },
};
const rawBody = JSON.stringify(payload);
const digest = createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
  .update(rawBody)
  .digest("hex");

const response = await fetch("http://localhost:4000/api/webhooks/paystack", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-paystack-signature": digest,
  },
  body: rawBody,
});
console.log(response.status, await response.text());
```

An accepted event returns `200`; the account can then be retrieved with the authenticated GET request above. A stale or invalid signature returns `401`.

### Send a locally signed successful charge

After an active local account exists, use its customer code and account number in the event. Amounts are integer kobo. Repeating the exact event is useful for checking webhook idempotency: both deliveries should be acknowledged, while only one `Payment` and one pair of ledger entries should exist.

Replace the `payload` object in the preceding Node script with this event (keep the same signing and `fetch` code):

```js
const payload = {
  event: "charge.success",
  data: {
    id: 987654321,
    reference: "local-paystack-test-reference-001",
    amount: 250000,
    currency: "NGN",
    status: "success",
    paid_at: new Date().toISOString(),
    customer: { customer_code: "CUS_replace_with_local_customer_code" },
    dedicated_account: { account_number: "0123456789" },
  },
};
```

This synthetic event tests local processing only. Do not use a locally generated event to represent a real payment; production credits must come from a valid Paystack webhook.

## Postman JSON requests

Create a Postman environment with these variables:

| Variable | Example value |
| --- | --- |
| `baseUrl` | `http://localhost:4000` |
| `email` | `verified.user@example.com` |
| `password` | A test user's password |
| `paystackTestSecretKey` | Test-only `sk_test_...` key used by the local backend |
| `paystackCustomerCode` | Customer code for a local pending/active account |
| `accountNumber` | Account number saved on the local collection account |

Send the login request first. Postman keeps the session cookie for the same host in its cookie jar.

### Login

- Method: `POST`
- URL: `{{baseUrl}}/api/auth/login`
- Header: `Content-Type: application/json`
- Body: **raw**, **JSON**

```json
{
  "email": "{{email}}",
  "password": "{{password}}"
}
```

### Request or retrieve a virtual account

For assignment, use `POST {{baseUrl}}/api/payments/virtual-account`. Keep the session cookie set by login and select **Body → raw → JSON**:

```json
{}
```

The request does not accept user identity or account ownership. It comes from the authenticated session. For retrieval, use `GET {{baseUrl}}/api/payments/virtual-account` with the same cookie; no request body is needed.

### Sign webhook JSON in Postman

For each local synthetic webhook request below:

1. Set method to `POST` and URL to `{{baseUrl}}/api/webhooks/paystack`.
2. Add `Content-Type: application/json`.
3. Choose **Body → raw → JSON** and paste the event JSON exactly.
4. In the request's **Pre-request Script**, add this script. It signs Postman's raw JSON body and sets `x-paystack-signature`.

```javascript
const secret = pm.environment.get("paystackTestSecretKey");
if (!secret || !secret.startsWith("sk_test_")) {
  throw new Error("Set paystackTestSecretKey to a test-only Paystack secret key");
}

const rawBody = pm.request.body.raw;
const digest = CryptoJS.HmacSHA512(rawBody, secret)
  .toString(CryptoJS.enc.Hex);
pm.request.headers.upsert({
  key: "x-paystack-signature",
  value: digest,
});
```

### Assignment success event

Send this to make a local account ACTIVE. Replace the customer code with the value stored on the matching local `CollectionAccount`. The account details below are test data.

```json
{
  "event": "dedicatedaccount.assign.success",
  "data": {
    "id": 123456,
    "account_number": "0123456789",
    "account_name": "PAY USER",
    "bank": {
      "name": "Test Bank",
      "slug": "test-bank"
    },
    "customer": {
      "customer_code": "{{paystackCustomerCode}}"
    }
  }
}
```

To test assignment failure instead, use this event JSON with the same signing script:

```json
{
  "event": "dedicatedaccount.assign.failed",
  "data": {
    "id": 123457,
    "customer": {
      "customer_code": "{{paystackCustomerCode}}"
    }
  }
}
```

### Successful incoming payment event

Send the event twice with the same `reference` to exercise idempotency. Use a customer code and account number that belong to the same local collection account. `amount` is an integer number of kobo.

```json
{
  "event": "charge.success",
  "data": {
    "id": 987654321,
    "reference": "local-postman-payment-001",
    "amount": 250000,
    "currency": "NGN",
    "status": "success",
    "paid_at": "2026-12-09T12:00:00.000Z",
    "customer": {
      "customer_code": "{{paystackCustomerCode}}"
    },
    "dedicated_account": {
      "account_number": "{{accountNumber}}"
    }
  }
}
```

Both valid deliveries should return `200`, but the database should contain only one payment and one pair of ledger entries for `local-postman-payment-001`. Change the reference and transaction ID for a new test payment. These Postman events are locally signed simulations; actual sandbox verification must use the real Paystack-generated webhook.

## Tests and remaining sandbox steps

Automated payment tests use a local mock HTTP server and cover authentication/KYC gating, existing and pending account reuse, missing phone, provider errors at all three provider operations, diagnostic redaction, assignment state webhooks, malformed and invalid signatures, exact raw-body signature matching, payment idempotency, ledger ownership, and account retrieval scoped to the current user. They do not replace the real Paystack adapter.

The latest TypeScript check passed. The latest full test run passed all 41 tests, including the existing Didit webhook tests and Paystack payment tests. These tests use a test-only Paystack key and do not make live Paystack calls.

In Paystack's dashboard, configure the webhook URL as:

```text
https://<public-api-host>/api/webhooks/paystack
```

Subscribe to the assignment, customer identification, and `charge.success` events. For sandbox verification, use test credentials, confirm DVA functionality is enabled for the Paystack integration, expose the API through a publicly reachable HTTPS URL, and complete an actual test assignment and incoming transfer. The application listens on port `4000`; a public URL or HTTPS tunnel is required because Paystack cannot deliver webhooks to `localhost` directly.
