import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash } from "node:crypto";

// Configure the app before importing it. dotenv/config does not override existing values.
process.env.NODE_ENV = "development";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.SESSION_COOKIE_NAME = "paysplit_session";
process.env.SESSION_DURATION_DAYS = "7";
delete process.env.COOKIE_SECURE;
delete process.env.COOKIE_SAME_SITE;
delete process.env.COOKIE_DOMAIN;
delete process.env.RESEND_API_KEY;
delete process.env.RESEND_FROM_EMAIL;
delete process.env.SMTP_HOST;
delete process.env.SMTP_PORT;
delete process.env.SMTP_SECURE;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
delete process.env.EMAIL_FROM;

// Mock the nodemailer module before any code under test imports it.
type SmtpTransportOptions = {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string };
};

type SmtpMailOptions = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
};

const smtpMock = {
  transportOptions: [] as SmtpTransportOptions[],
  mailCalls: [] as SmtpMailOptions[],
  failNextSend: false,
};

mock.module("nodemailer", {
  exports: {
    createTransport: (options: SmtpTransportOptions) => {
      smtpMock.transportOptions.push(options);
      return {
        sendMail: async (mail: SmtpMailOptions) => {
          smtpMock.mailCalls.push(mail);
          if (smtpMock.failNextSend) {
            smtpMock.failNextSend = false;
            throw new Error("Simulated SMTP failure");
          }
          return { messageId: "mock-smtp-message-id" };
        },
      };
    },
  },
});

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
  const matching = logs.find((line) => line.includes("[PaySplit] Email verification code") && line.includes(email));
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


// SMTP environment helpers used by the email delivery tests below.
const SMTP_ENV_VALUES = {
  SMTP_HOST: "smtp.zeptomail.com",
  SMTP_PORT: "465",
  SMTP_SECURE: "true",
  SMTP_USER: "zepto_user",
  SMTP_PASS: "zepto_pass",
  EMAIL_FROM: "PaySplit <no-reply@example.com>",
};

function setSmtpEnv(overrides: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(SMTP_ENV_VALUES)) {
    process.env[key] = overrides[key] ?? value;
  }
}

function clearSmtpEnv() {
  for (const key of Object.keys(SMTP_ENV_VALUES)) {
    delete process.env[key];
  }
}

test("registration still succeeds when SMTP delivery fails and does not return the code", async () => {
  smtpMock.transportOptions = [];
  smtpMock.mailCalls = [];
  setSmtpEnv();
  smtpMock.failNextSend = true;
  const email = makeEmail("reg-delivery-fail");
  let response: ApiResponse;
  try {
    response = await api("/api/auth/register", { method: "POST", body: registerPayload(email) });
  } finally {
    clearSmtpEnv();
    smtpMock.failNextSend = false;
  }

  assert.equal(response.status, 201);
  assert.equal(response.body.data?.user?.email, email);
  assert.equal(response.body.data?.verificationEmailDelivered, false);
  // Delivery failed, so the API must not claim the email was sent.
  assert.match(response.body.message ?? "", /could not send the verification code/i);
  assert.equal(response.raw.includes("123456"), false);
  const { token } = await getLatestCodeRecord(email);
  assert.ok(token);
  assert.equal(token.usedAt, null);
  // SMTP was attempted with the configured transport settings.
  assert.equal(smtpMock.transportOptions.length, 1);
  assert.equal(smtpMock.transportOptions[0]?.host, "smtp.zeptomail.com");
  assert.equal(smtpMock.transportOptions[0]?.port, 465);
  assert.equal(smtpMock.transportOptions[0]?.secure, true);
  assert.equal(smtpMock.transportOptions[0]?.auth?.user, "zepto_user");
  assert.equal(smtpMock.transportOptions[0]?.auth?.pass, "zepto_pass");
});

test("production mode never logs plaintext verification codes and does not expose them on delivery failure", async () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const logs: string[] = [];
  const errors: string[] = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(" ")); };
  console.error = (...args: unknown[]) => { errors.push(args.map(String).join(" ")); };

  process.env.NODE_ENV = "production";
  setSmtpEnv();

  try {
    // Success path: no plaintext code logged.
    const result = await sendVerificationEmail("prod@example.com", "123456");
    assert.equal(result.delivered, true);
    assert.equal(result.provider, "smtp");
    assert.equal(result.messageId, "mock-smtp-message-id");

    // The email content carries the code for the SMTP transport, not for logs.
    const mail = smtpMock.mailCalls[smtpMock.mailCalls.length - 1];
    assert.ok(mail);
    assert.equal(mail.from, "PaySplit <no-reply@example.com>");
    assert.deepEqual(mail.to, ["prod@example.com"]);
    assert.ok(mail.text.includes("123456"));
    assert.ok(mail.html.includes("123456"));

    // Failure path: delivery error must not leak the code and must throw.
    smtpMock.failNextSend = true;
    await assert.rejects(
      () => sendVerificationEmail("prod@example.com", "654321"),
      /Verification email could not be delivered\./,
    );
  } finally {
    process.env.NODE_ENV = originalNodeEnv;
    clearSmtpEnv();
    console.log = originalLog;
    console.error = originalError;
  }

  const combined = [...logs, ...errors].join("\n");
  assert.equal(combined.includes("123456"), false);
  assert.equal(combined.includes("654321"), false);
  assert.equal(combined.includes("[PaySplit] Email verification code"), false);
});

test("SMTP transport sends the verification code with the verified sender and correct recipient", async () => {
  setSmtpEnv();
  const to = makeEmail("smtp-success");
  const result = await sendVerificationEmail(to, "123456");

  assert.equal(result.delivered, true);
  assert.equal(result.provider, "smtp");
  assert.equal(result.messageId, "mock-smtp-message-id");

  const lastTransport = smtpMock.transportOptions[smtpMock.transportOptions.length - 1];
  assert.ok(lastTransport);
  assert.equal(lastTransport.host, "smtp.zeptomail.com");
  assert.equal(lastTransport.port, 465);
  assert.equal(lastTransport.secure, true);
  assert.equal(lastTransport.auth.user, "zepto_user");
  assert.equal(lastTransport.auth.pass, "zepto_pass");

  const lastMail = smtpMock.mailCalls[smtpMock.mailCalls.length - 1];
  assert.ok(lastMail);
  assert.equal(lastMail.from, "PaySplit <no-reply@example.com>");
  assert.deepEqual(lastMail.to, [to]);
  assert.equal(lastMail.subject, "Your PaySplit verification code");
  assert.ok(lastMail.text.includes("Your verification code is: 123456"));
  assert.ok(lastMail.text.includes("This code expires in 10 minutes."));
  assert.ok(lastMail.html.includes("123456"));

  clearSmtpEnv();
});

test("SMTP delivery failure rejects and does not report the email as delivered", async () => {
  setSmtpEnv();
  smtpMock.failNextSend = true;
  await assert.rejects(
    () => sendVerificationEmail("user@example.com", "123456"),
    /Verification email could not be delivered\./,
  );
  clearSmtpEnv();
  smtpMock.failNextSend = false;
});

test("port 587 without SMTP_SECURE uses STARTTLS (secure=false)", async () => {
  setSmtpEnv({ SMTP_PORT: "587" });
  delete process.env.SMTP_SECURE;
  const result = await sendVerificationEmail("user@example.com", "123456");
  assert.equal(result.delivered, true);
  const lastTransport = smtpMock.transportOptions[smtpMock.transportOptions.length - 1];
  assert.ok(lastTransport);
  assert.equal(lastTransport.port, 587);
  assert.equal(lastTransport.secure, false);
  clearSmtpEnv();
});

test("missing SMTP configuration in production reports a configuration error", async () => {
  clearSmtpEnv();
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    await assert.rejects(
      () => sendVerificationEmail("user@example.com", "123456"),
      /SMTP configuration is missing/,
    );
  } finally {
    process.env.NODE_ENV = originalNodeEnv;
  }
});

test("missing SMTP configuration in development falls back to console", async () => {
  clearSmtpEnv();
  const logs: string[] = [];
  const originalLog = console.log;
  console.log = (...args: unknown[]) => { logs.push(args.map(String).join(" ")); };
  try {
    const result = await sendVerificationEmail("dev@example.com", "654321");
    assert.equal(result.delivered, true);
    assert.equal(result.provider, "console");
    assert.equal(result.messageId, undefined);
    const matching = logs.find((l) => l.includes("dev@example.com") && l.includes("[PaySplit] Email verification code"));
    assert.ok(matching, "expected a development-only verification log");
    assert.match(matching, /\b(654321)\b/);
  } finally {
    console.log = originalLog;
  }
});
