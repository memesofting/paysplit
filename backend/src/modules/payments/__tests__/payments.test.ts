import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.PAYMENT_PROVIDER = "paystack";
process.env.PAYSTACK_SECRET_KEY = "sk_test_paystack-test-secret";
process.env.PAYSTACK_TIMEOUT_MS = "1000";

const knownCustomers = new Map<string, string>();
let providerFailureOperation: string | null = null;
let assignRequests = 0;
const providerServer: Server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString("utf8");
  const url = new URL(req.url ?? "/", "http://localhost");
  const operation = req.method === "GET" && url.pathname.startsWith("/customer/")
    ? "customer.retrieve"
    : req.method === "POST" && url.pathname === "/customer"
      ? "customer.create"
      : req.method === "POST" && url.pathname === "/dedicated_account/assign"
        ? "dedicated_account.assign"
        : null;
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (req.headers.authorization !== `Bearer ${process.env.PAYSTACK_SECRET_KEY}`) return send(401, { status: false });
  if (providerFailureOperation === operation) {
    res.writeHead(400, { "content-type": "application/json", "x-request-id": "req_paystack_test_header" });
    res.end(JSON.stringify({
      status: false,
      message: "Validation failed for sample.user@example.com +234 800 123 4567; BVN 12345678901",
      code: "validation_error",
      request_id: "req_paystack_test_body",
    }));
    return;
  }
  if (req.method === "GET" && url.pathname.startsWith("/customer/")) {
    const email = decodeURIComponent(url.pathname.slice("/customer/".length));
    const code = knownCustomers.get(email);
    return code ? send(200, { status: true, data: { customer_code: code, email } }) : send(404, { status: false });
  }
  if (req.method === "POST" && url.pathname === "/customer") {
    const body = JSON.parse(raw) as Record<string, string>;
    const code = `CUS_${randomUUID()}`;
    knownCustomers.set(body.email ?? "", code);
    return send(200, { status: true, data: { customer_code: code, email: body.email } });
  }
  if (req.method === "POST" && url.pathname === "/dedicated_account/assign") {
    assignRequests += 1;
    const body = JSON.parse(raw) as Record<string, string>;
    assert.equal(body.preferred_bank, "test-bank");
    assert.equal(body.country, "NG");
    return send(200, { status: true, message: "Assign in progress", data: {} });
  }
  return send(404, { status: false });
});

await new Promise<void>((resolve, reject) => {
  providerServer.once("error", reject);
  providerServer.listen(0, "127.0.0.1", resolve);
});
const providerAddress = providerServer.address() as AddressInfo;
process.env.PAYSTACK_BASE_URL = `http://127.0.0.1:${providerAddress.port}`;

const { default: app } = await import("../../../app.js");
const { prisma } = await import("../../../config/db.js");
const { createSession } = await import("../../auth/session.service.js");
const { getSessionCookieName } = await import("../../../config/env.js");

const prefix = `payments.test.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
const paystackTestSecret = process.env.PAYSTACK_SECRET_KEY ?? "";
let appServer: Server;
let baseUrl = "";
const cleanupUsers: string[] = [];
const webhookKeys = new Set<string>();

async function user(label: string, options: { verifiedEmail?: boolean; verifiedKyc?: boolean; phone?: string | null } = {}) {
  const email = `${prefix}.${label}.${randomUUID()}@example.com`;
  const created = await prisma.user.create({ data: {
    email, passwordHash: "unused", firstName: "Pay", lastName: label,
    phoneNumber: options.phone === undefined ? `+234${Date.now()}${Math.floor(Math.random() * 1_000_000)}` : options.phone,
    emailVerifiedAt: options.verifiedEmail === false ? null : new Date(),
  }, select: { id: true, email: true } });
  cleanupUsers.push(created.id);
  if (options.verifiedKyc) await prisma.kYCVerification.create({ data: {
    userId: created.id, provider: "DIDIT", providerReference: randomUUID(),
    verificationType: "IDENTITY", status: "VERIFIED", providerStatus: "Approved", verifiedAt: new Date(),
  } });
  const session = await createSession(created.id);
  return { ...created, cookie: `${getSessionCookieName()}=${encodeURIComponent(session.token)}` };
}

async function request(path: string, options: { method?: string; cookie?: string; body?: unknown; raw?: string; signature?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.cookie = options.cookie;
  if (options.raw !== undefined) {
    headers["content-type"] = "application/json";
    if (options.signature !== undefined) headers["x-paystack-signature"] = options.signature;
  } else if (options.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${baseUrl}${path}`, { method: options.method ?? "GET", headers, ...(options.raw !== undefined ? { body: options.raw } : options.body !== undefined ? { body: JSON.stringify(options.body) } : {}) });
  return { status: response.status, body: await response.json() as Record<string, any> };
}

function signedEvent(payload: Record<string, unknown>) {
  const raw = JSON.stringify(payload);
  const signature = createHmac("sha512", paystackTestSecret).update(raw).digest("hex");
  return { raw, signature };
}

async function webhook(payload: Record<string, unknown>) {
  const data = payload.data as Record<string, unknown>;
  const customer = data.customer as Record<string, unknown> | undefined;
  const identifier = payload.event === "charge.success" ? data.reference : data.id ?? customer?.customer_code ?? data.customer_code;
  if (typeof payload.event === "string" && (typeof identifier === "string" || typeof identifier === "number")) webhookKeys.add(`${payload.event}:${identifier}`);
  const signed = signedEvent(payload);
  return request("/api/webhooks/paystack", { method: "POST", raw: signed.raw, signature: signed.signature });
}

before(async () => {
  appServer = createServer(app);
  await new Promise<void>((resolve) => appServer.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
});

after(async () => {
  const accounts = await prisma.collectionAccount.findMany({ where: { userId: { in: cleanupUsers } }, select: { id: true } });
  const accountIds = accounts.map((account) => account.id);
  const payments = await prisma.payment.findMany({ where: { collectionAccountId: { in: accountIds } }, select: { ledgerTransactionId: true } });
  const ledgerIds = payments.flatMap((payment) => payment.ledgerTransactionId ? [payment.ledgerTransactionId] : []);
  await prisma.payment.deleteMany({ where: { collectionAccountId: { in: accountIds } } });
  await prisma.ledgerEntry.deleteMany({ where: { transactionId: { in: ledgerIds } } });
  await prisma.ledgerTransaction.deleteMany({ where: { id: { in: ledgerIds } } });
  await prisma.ledgerAccount.deleteMany({ where: { userId: { in: cleanupUsers } } });
  await prisma.ledgerAccount.deleteMany({ where: { code: "PAYSTACK_CLEARING_NGN" } });
  await prisma.wallet.deleteMany({ where: { userId: { in: cleanupUsers } } });
  await prisma.collectionAccount.deleteMany({ where: { userId: { in: cleanupUsers } } });
  await prisma.webhookEvent.deleteMany({ where: { provider: "PAYSTACK", providerEventId: { in: [...webhookKeys] } } });
  await prisma.kYCVerification.deleteMany({ where: { userId: { in: cleanupUsers } } });
  await prisma.session.deleteMany({ where: { userId: { in: cleanupUsers } } });
  await prisma.user.deleteMany({ where: { id: { in: cleanupUsers } } });
  appServer.closeAllConnections();
  providerServer.closeAllConnections();
  await new Promise<void>((resolve) => appServer.close(() => resolve()));
  await new Promise<void>((resolve) => providerServer.close(() => resolve()));
  await prisma.$disconnect();
});

test("virtual account route enforces authentication, email, and KYC", async () => {
  assert.equal((await request("/api/payments/virtual-account", { method: "POST" })).status, 401);
  const noEmail = await user("noemail", { verifiedEmail: false, verifiedKyc: true });
  assert.equal((await request("/api/payments/virtual-account", { method: "POST", cookie: noEmail.cookie })).status, 403);
  const noKyc = await user("nokyc");
  assert.equal((await request("/api/payments/virtual-account", { method: "POST", cookie: noKyc.cookie })).status, 403);
});

test("verified user gets pending assignment, and an active account is reused", async () => {
  const owner = await user("verified", { verifiedKyc: true });
  const assigned = await request("/api/payments/virtual-account", { method: "POST", cookie: owner.cookie, body: { userId: randomUUID(), email: "attacker@example.com" } });
  assert.equal(assigned.status, 202);
  assert.equal(assigned.body.data.account.status, "PENDING");
  const account = await prisma.collectionAccount.findUniqueOrThrow({ where: { userId: owner.id } });
  assert.ok(account.providerCustomerCode);
  assert.equal(assignRequests, 1);
  const reusedPending = await request("/api/payments/virtual-account", { method: "POST", cookie: owner.cookie });
  assert.equal(reusedPending.status, 202);
  assert.equal(assignRequests, 1);
  const success = await webhook({ event: "dedicatedaccount.assign.success", data: { id: 777, account_number: "0123456789", account_name: "PAY USER", bank: { name: "Test Bank", slug: "test-bank" }, customer: { customer_code: account.providerCustomerCode } } });
  assert.equal(success.status, 200);
  const retrieved = await request("/api/payments/virtual-account", { cookie: owner.cookie });
  assert.equal(retrieved.body.data.account.accountNumber, "0123456789");
  assert.equal(retrieved.body.data.account.status, "ACTIVE");
  const reusedActive = await request("/api/payments/virtual-account", { method: "POST", cookie: owner.cookie });
  assert.equal(reusedActive.status, 200);
  assert.equal(assignRequests, 1);
});

test("missing profile phone and Paystack failures are safe", async () => {
  const missing = await user("missingphone", { verifiedKyc: true, phone: null });
  assert.equal((await request("/api/payments/virtual-account", { method: "POST", cookie: missing.cookie })).status, 422);
  const failure = await user("providerfailure", { verifiedKyc: true });
  providerFailureOperation = "customer.retrieve";
  try {
    assert.equal((await request("/api/payments/virtual-account", { method: "POST", cookie: failure.cookie })).status, 400);
    assert.equal((await prisma.collectionAccount.findUniqueOrThrow({ where: { userId: failure.id } })).status, "FAILED");
  } finally { providerFailureOperation = null; }
});

test("provider failures report the failing operation and sanitized details without changing the frontend error", async () => {
  const operations = ["customer.retrieve", "customer.create", "dedicated_account.assign"] as const;

  for (const operation of operations) {
    const owner = await user(`provider-${operation}`, { verifiedKyc: true });
    const diagnostics: unknown[][] = [];
    const originalConsoleError = console.error;
    console.error = (...args: unknown[]) => { diagnostics.push(args); };
    providerFailureOperation = operation;
    let response: Awaited<ReturnType<typeof request>>;
    try {
      response = await request("/api/payments/virtual-account", { method: "POST", cookie: owner.cookie });
    } finally {
      providerFailureOperation = null;
      console.error = originalConsoleError;
    }

    assert.equal(response.status, 400);
    assert.deepEqual(response.body, { status: "error", message: "Paystack could not complete the request." });
    const diagnostic = diagnostics.find((entry) => entry[0] === "Paystack provider request failed")?.[1] as Record<string, unknown> | undefined;
    assert.ok(diagnostic);
    assert.equal(diagnostic.operation, operation);
    assert.equal(diagnostic.httpStatus, 400);
    assert.equal(diagnostic.providerCode, "validation_error");
    assert.equal(diagnostic.requestId, "req_paystack_test_body");
    assert.equal(diagnostic.providerMessage, "Validation failed for [redacted-email] [redacted-number]; BVN [redacted-number]");
    const diagnosticText = JSON.stringify(diagnostics);
    assert.ok(!diagnosticText.includes("sample.user@example.com"));
    assert.ok(!diagnosticText.includes("+234 800 123 4567"));
    assert.ok(!diagnosticText.includes("12345678901"));
    assert.ok(!diagnosticText.includes(process.env.PAYSTACK_SECRET_KEY ?? ""));
    assert.ok(!diagnosticText.includes(owner.email));
  }
});

test("assignment failure updates status", async () => {
  const owner = await user("assignmentfailure", { verifiedKyc: true });
  await request("/api/payments/virtual-account", { method: "POST", cookie: owner.cookie });
  const account = await prisma.collectionAccount.findUniqueOrThrow({ where: { userId: owner.id } });
  assert.equal((await webhook({ event: "dedicatedaccount.assign.failed", data: { id: 778, customer: { customer_code: account.providerCustomerCode } } })).status, 200);
  assert.equal((await prisma.collectionAccount.findUniqueOrThrow({ where: { id: account.id } })).status, "FAILED");
});

test("legacy signature accepts exact raw bytes and rejects missing, invalid, malformed, or changed signatures", async () => {
  const payload = { event: "customeridentification.success", data: { id: `IDENT_${randomUUID()}` } };
  const raw = ` {\n  "event": "${payload.event}",\n  "data": { "id": "${payload.data.id}" }\n} `;
  webhookKeys.add(`${payload.event}:${payload.data.id}`);
  const signature = createHmac("sha512", paystackTestSecret).update(Buffer.from(raw, "utf8")).digest("hex");

  assert.equal((await request("/api/webhooks/paystack", { method: "POST", raw, signature })).status, 200);
  assert.equal((await request("/api/webhooks/paystack", { method: "POST", raw })).status, 401);
  assert.equal((await request("/api/webhooks/paystack", { method: "POST", raw, signature: "z".repeat(128) })).status, 401);
  assert.equal((await request("/api/webhooks/paystack", { method: "POST", raw, signature: "a".repeat(127) })).status, 401);
  assert.equal((await request("/api/webhooks/paystack", { method: "POST", raw: `${raw} `, signature })).status, 401);

  const malformedRaw = "{";
  const malformedSignature = createHmac("sha512", paystackTestSecret).update(malformedRaw).digest("hex");
  assert.equal((await request("/api/webhooks/paystack", { method: "POST", raw: malformedRaw, signature: malformedSignature })).status, 400);
  assert.equal(await prisma.webhookEvent.count({ where: { provider: "PAYSTACK", providerEventId: `${payload.event}:${payload.data.id}` } }), 1);
});

test("successful charge credits the matching user's ledger once", async () => {
  const owner = await user("paymentowner", { verifiedKyc: true });
  const other = await user("otherowner", { verifiedKyc: true });
  const ownerAccount = await prisma.collectionAccount.create({ data: { userId: owner.id, provider: "PAYSTACK", providerCustomerCode: "CUS_OWNER", accountNumber: "1111111111", status: "ACTIVE" } });
  await prisma.collectionAccount.create({ data: { userId: other.id, provider: "PAYSTACK", providerCustomerCode: "CUS_OTHER", accountNumber: "2222222222", status: "ACTIVE" } });
  const payload = { event: "charge.success", data: { id: 998877, reference: `PAY_${randomUUID()}`, amount: 25400, currency: "NGN", status: "success", paid_at: new Date().toISOString(), customer: { customer_code: "CUS_OWNER" }, dedicated_account: { account_number: "1111111111" } } };
  assert.equal((await webhook(payload)).status, 200);
  assert.equal((await webhook(payload)).status, 200);
  const payment = await prisma.payment.findUniqueOrThrow({
    where: { provider_providerReference: { provider: "PAYSTACK", providerReference: payload.data.reference } },
    include: { ledgerTransaction: { include: { entries: { include: { account: true } } } } },
  });
  assert.equal(payment.collectionAccountId, ownerAccount.id);
  assert.equal(payment.amountKobo, 25400n);
  assert.equal(payment.ledgerTransaction?.entries.length, 2);
  assert.equal(payment.ledgerTransaction?.entries.find((entry) => entry.direction === "CREDIT")?.account.userId, owner.id);
  assert.equal((await request("/api/payments/virtual-account", { cookie: owner.cookie })).body.data.account.accountNumber, "1111111111");
  assert.equal((await request("/api/payments/virtual-account", { cookie: other.cookie })).body.data.account.accountNumber, "2222222222");
  const invalid = { event: "charge.success", data: { ...payload.data, id: 998878, reference: `BAD_${randomUUID()}`, amount: -1 } };
  assert.equal((await webhook(invalid)).status, 400);
  assert.equal(await prisma.payment.count({ where: { providerReference: invalid.data.reference } }), 0);
});
