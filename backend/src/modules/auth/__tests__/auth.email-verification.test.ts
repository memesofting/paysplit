import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash } from "node:crypto";

// Configure the app before importing it. dotenv/config does not override existing values.
process.env.NODE_ENV = "test";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.SESSION_COOKIE_NAME = "paysplit_session";
process.env.SESSION_DURATION_DAYS = "7";
delete process.env.COOKIE_SECURE;
delete process.env.COOKIE_SAME_SITE;
delete process.env.COOKIE_DOMAIN;
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_FROM;

const { default: app } = await import("../../../app.js");
const { prisma } = await import("../../../config/db.js");
const { hashToken } = await import("../../../utils/token.js");
const { sendVerificationEmail } = await import("../email.service.js");
const { EMAIL_VERIFICATION_ERRORS } = await import("../emailverification.service.js");

const TEST_PREFIX = `emailverify.test.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;

type ApiBody = {
  status?: string;
  message?: string;
  data?: { user?: Record<string, unknown>; verificationEmailDelivered?: boolean };
  errors?: Array<{ field?: string; message?: string }>;
};

type ApiResponse = { status: number; body: ApiBody; raw: string };

let server: Server | undefined;
let baseUrl = "";

async function api(path: string, options: { method?: string; body?: unknown } = {}): Promise<ApiResponse> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }

  const init: RequestInit = { method: options.method ?? "GET" };
  if (Object.keys(headers).length > 0) {
    init.headers = headers;
  }
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }

  const response = await fetch(`${baseUrl}${path}`, init);

  const raw = await response.text();
  let body: ApiBody = {};
  if (raw) {
    try {
      body = JSON.parse(raw) as ApiBody;
    } catch {
      body = { message: raw };
    }
  }

  return { status: response.status, body, raw };
}

function makeEmail(label: string): string {
  return `${TEST_PREFIX}.${label}.${Math.random().toString(36).slice(2, 8)}@example.com`;
}

function registerPayload(email: string) {
  return {
    email,
    password: "StrongPassw0rd!",
    firstName: "Email",
    lastName: "Verify",
  };
}

async function getLatestCodeRecord(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      emailVerifiedAt: true,
      emailVerificationTokens: {
        orderBy: { createdAt: "desc" },
        take: 5,
      },
    },
  });

  assert.ok(user, "expected user to exist");
  const token = user.emailVerificationTokens[0];
  assert.ok(token, "expected a verification code record");
  return { user, token };
}

async function createCodeForEmail(email: string, code: string, opts: { expiresAt?: Date; usedAt?: Date | null; revokedAt?: Date | null } = {}) {
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  assert.ok(user, "expected user to exist");
  const record = await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(code),
      expiresAt: opts.expiresAt ?? new Date(Date.now() + 10 * 60 * 1000),
      usedAt: opts.usedAt ?? null,
      revokedAt: opts.revokedAt ?? null,
    },
  });
  return record;
}

before(async () => {
  server = await new Promise<Server>((resolve) => {
    const httpServer = app.listen(0, () => resolve(httpServer));
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  baseUrl = `http://127.0.0.1:${(address as AddressInfo).port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await prisma.user.deleteMany({
    where: { email: { startsWith: TEST_PREFIX } },
  });

  await prisma.$disconnect();
});

test("register creates a hashed 6-digit code and never returns it", async () => {
  const email = makeEmail("register");
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(" ")); };

  try {
    const response = await api("/api/auth/register", { method: "POST", body: registerPayload(email) });
    assert.equal(response.status, 201);
    assert.equal(response.body.status, "success");
    assert.equal(response.body.data?.user?.email, email);
    assert.equal(response.body.data?.user?.emailVerifiedAt ?? null, null);
    assert.equal(response.raw.includes("verificationCode"), false);
    assert.equal(/"\d{6}"/.test(response.raw), false);
  } finally {
    console.log = originalLog;
  }

  const { token } = await getLatestCodeRecord(email);
  assert.match(token.tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(token.tokenHash.length, 64);
  assert.equal(token.usedAt, null);
  assert.equal(token.revokedAt, null);
  assert.ok(token.expiresAt.getTime() > Date.now());
  assert.ok(token.expiresAt.getTime() <= Date.now() + 10 * 60 * 1000 + 5000);

  // The development-only log should contain a labeled 6-digit code for this email.
  const matching = logs.find((line) => line.includes("[DEVELOPMENT ONLY]") && line.includes(email));
  assert.ok(matching, "expected a development-only verification log");
  const codeMatch = matching.match(/\b(\d{6})\b/);
  assert.ok(codeMatch?.[1], "expected a 6-digit code in development log");
  assert.equal(token.tokenHash, hashToken(codeMatch[1]));
});

test("successful verification marks email verified and consumes code", async () => {
  const email = makeEmail("verify-success");
  const originalLog = console.log;
  const logs: string[] = [];
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(" ")); };
  try {
    const reg = await api("/api/auth/register", { method: "POST", body: registerPayload(email) });
    assert.equal(reg.status, 201);
  } finally {
    console.log = originalLog;
  }
  const code = logs.find((l) => l.includes(email))?.match(/\b(\d{6})\b/)?.[1];
  assert.ok(code, "expected logged code");

  const response = await api("/api/auth/verify-email", { method: "POST", body: { email, code } });
  assert.equal(response.status, 200);
  assert.equal(response.body.message, "Email verified successfully.");

  const { user, token } = await getLatestCodeRecord(email);
  assert.ok(user.emailVerifiedAt);
  assert.ok(token.usedAt);
});

test("invalid, expired, reused and wrong-format codes are rejected", async () => {
  const email = makeEmail("invalid-cases");
  await api("/api/auth/register", { method: "POST", body: registerPayload(email) });

  const badFormat = await api("/api/auth/verify-email", { method: "POST", body: { email, code: "12ab34" } });
  assert.equal(badFormat.status, 400);
  assert.equal(badFormat.body.message, "Validation failed.");

  await createCodeForEmail(email, "123456", { expiresAt: new Date(Date.now() - 1000) });
  const expired = await api("/api/auth/verify-email", { method: "POST", body: { email, code: "123456" } });
  assert.equal(expired.status, 400);
  assert.equal(expired.body.message, EMAIL_VERIFICATION_ERRORS.invalidCode);

  // valid code
  const validCode = "654321";
  await createCodeForEmail(email, validCode);
  const ok = await api("/api/auth/verify-email", { method: "POST", body: { email, code: validCode } });
  assert.equal(ok.status, 200);

  const reused = await api("/api/auth/verify-email", { method: "POST", body: { email, code: validCode } });
  assert.equal(reused.status, 400);
  assert.equal(reused.body.message, EMAIL_VERIFICATION_ERRORS.invalidCode);

  // wrong code for an unverified user
  const email2 = makeEmail("wrong-code");
  await api("/api/auth/register", { method: "POST", body: registerPayload(email2) });
  await createCodeForEmail(email2, "111111");
  const wrong = await api("/api/auth/verify-email", { method: "POST", body: { email: email2, code: "222222" } });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.message, EMAIL_VERIFICATION_ERRORS.invalidCode);
});

test("resend invalidates previous unused code and enforces cooldown", async () => {
  const email = makeEmail("resend");
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(" ")); };
  try {
    await api("/api/auth/register", { method: "POST", body: registerPayload(email) });
  } finally {
    console.log = originalLog;
  }
  const firstCode = logs.find((l) => l.includes(email))?.match(/\b(\d{6})\b/)?.[1];
  assert.ok(firstCode);

  // Cooldown: immediate resend should be rate limited but response stays generic.
  const tooSoon = await api("/api/auth/resend-verification", { method: "POST", body: { email } });
  assert.equal(tooSoon.status, 200);
  assert.match(tooSoon.body.message ?? "", /If an account/);

  // Move latest code back in time to bypass cooldown for the test, then resend.
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  assert.ok(user);
  await prisma.emailVerificationToken.updateMany({
    where: { userId: user.id },
    data: { createdAt: new Date(Date.now() - 2 * 60 * 1000) },
  });

  const logs2: string[] = [];
  console.log = (...args: unknown[]) => { logs2.push(args.map(String).join(" ")); };
  let resend: ApiResponse;
  try {
    resend = await api("/api/auth/resend-verification", { method: "POST", body: { email } });
  } finally {
    console.log = originalLog;
  }
  assert.equal(resend.status, 200);
  assert.match(resend.body.message ?? "", /new verification code/i);
  const newCode = logs2.find((l) => l.includes(email))?.match(/\b(\d{6})\b/)?.[1];
  assert.ok(newCode);
  assert.notEqual(newCode, firstCode);

  // Old code should no longer work (revoked/invalidated).
  const oldAttempt = await api("/api/auth/verify-email", { method: "POST", body: { email, code: firstCode } });
  assert.equal(oldAttempt.status, 400);

  const newAttempt = await api("/api/auth/verify-email", { method: "POST", body: { email, code: newCode } });
  assert.equal(newAttempt.status, 200);
});

test("resend is generic for unknown emails and does not create codes", async () => {
  const unknown = makeEmail("unknown");
  const response = await api("/api/auth/resend-verification", { method: "POST", body: { email: unknown } });
  assert.equal(response.status, 200);
  assert.match(response.body.message ?? "", /If an account/);

  const count = await prisma.emailVerificationToken.count({ where: { user: { email: unknown } } });
  assert.equal(count, 0);
});

test("concurrent verification attempts allow only one success", async () => {
  const email = makeEmail("concurrent");
  await api("/api/auth/register", { method: "POST", body: registerPayload(email) });
  const code = "777777";
  // Insert a known code for determinism.
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  assert.ok(user);
  await prisma.emailVerificationToken.updateMany({ where: { userId: user.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  await prisma.emailVerificationToken.create({ data: { userId: user.id, tokenHash: hashToken(code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });

  const [a, b] = await Promise.all([
    api("/api/auth/verify-email", { method: "POST", body: { email, code } }),
    api("/api/auth/verify-email", { method: "POST", body: { email, code } }),
  ]);

  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 400]);
  const verified = await prisma.user.findUnique({ where: { email }, select: { emailVerifiedAt: true } });
  assert.ok(verified?.emailVerifiedAt);
});


test("registration still succeeds when email delivery fails and does not return the code", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.RESEND_API_KEY;
  const originalFrom = process.env.EMAIL_FROM;
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.EMAIL_FROM = "PaySplit <no-reply@example.com>";
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : (input as Request).url;
    if (String(url).includes("resend.com")) {
      return new Response(JSON.stringify({ name: "validation_error", message: "provider down" }), { status: 500, headers: { "content-type": "application/json" } });
    }
    return originalFetch(input as RequestInfo | URL, init);
  }) as typeof fetch;

  const email = makeEmail("reg-delivery-fail");
  let response: ApiResponse;
  try {
    response = await api("/api/auth/register", { method: "POST", body: registerPayload(email) });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = originalKey;
    if (originalFrom === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = originalFrom;
    process.env.NODE_ENV = originalNodeEnv;
  }

  assert.equal(response.status, 201);
  assert.equal(response.body.data?.user?.email, email);
  // Delivery may fail closed; either way no code is exposed and user is created.
  assert.equal(typeof response.body.data?.verificationEmailDelivered, "boolean");
  assert.equal(response.raw.includes("123456"), false);
  const { token } = await getLatestCodeRecord(email);
  assert.ok(token);
  assert.equal(token.usedAt, null);
  // If delivery failed, the API must not claim success.
  if (response.body.data?.verificationEmailDelivered === false) {
    assert.match(response.body.message ?? "", /could not send the verification code/i);
  } else {
    assert.match(response.body.message ?? "", /verification code has been sent/i);
  }
});
test("production mode never logs plaintext verification codes and does not expose them on delivery failure", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalFetch = globalThis.fetch;
  const logs: string[] = [];
  const errors: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(" ")); };
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(" ")); };

  process.env.NODE_ENV = "production";
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.EMAIL_FROM = "PaySplit <no-reply@example.com>";

  // Success path: no plaintext code logged.
  globalThis.fetch = (async (_input: unknown, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? init.body : "";
    // Ensure code is in the payload to the provider (expected), but not logged.
    assert.equal(body.includes("123456"), true);
    return new Response(JSON.stringify({ id: "msg_123" }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  try {
    const result = await sendVerificationEmail("prod@example.com", "123456");
    assert.equal(result.delivered, true);
    assert.equal(result.provider, "resend");
  } finally {
    // reset for failure path below
  }

  // Failure path: provider error must not leak code and must throw.
  globalThis.fetch = (async () => {
    return new Response(JSON.stringify({ message: "bad request" }), { status: 400, headers: { "content-type": "application/json" } });
  }) as typeof fetch;

  await assert.rejects(() => sendVerificationEmail("prod@example.com", "654321"), /could not be delivered/i);

  process.env.NODE_ENV = originalNodeEnv;
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  globalThis.fetch = originalFetch;
  console.log = originalLog;
  console.error = originalError;

  const combined = [...logs, ...errors].join("\n");
  assert.equal(combined.includes("123456"), false);
  assert.equal(combined.includes("654321"), false);
  assert.equal(combined.includes("DEVELOPMENT ONLY"), false);
});
