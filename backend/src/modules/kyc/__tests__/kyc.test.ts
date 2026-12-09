import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Request, Response } from "express";

process.env.NODE_ENV = "test";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.SESSION_COOKIE_NAME = "paysplit_session";
process.env.SESSION_DURATION_DAYS = "7";
process.env.DIDIT_API_KEY = "test-didit-api-key";
process.env.DIDIT_WORKFLOW_ID = "11111111-1111-4111-8111-111111111111";
process.env.DIDIT_WEBHOOK_SECRET = "test-didit-webhook-secret";
delete process.env.DIDIT_WEBHOOK_SECRET_PREVIOUS;
delete process.env.DIDIT_CALLBACK_URL;
delete process.env.COOKIE_SECURE;
delete process.env.COOKIE_SAME_SITE;
delete process.env.COOKIE_DOMAIN;

type CreateRequest = {
  apiKey: string | string[] | undefined;
  body: Record<string, unknown>;
};

let createCallCount = 0;
let decisionStatus = "Approved";
let nextCreateFailure: { status: number; body: Record<string, unknown> } | null =
  null;
let nextCreateDelayMs = 0;
let nextCreateMalformed = false;
const createRequests: CreateRequest[] = [];

const diditMockServer: Server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.from(chunk));
  }

  const rawBody = Buffer.concat(chunks).toString("utf8");
  const requestUrl = new URL(req.url ?? "/", "http://127.0.0.1");

  if (req.method === "POST" && requestUrl.pathname === "/v3/session/") {
    createCallCount += 1;

    let body: Record<string, unknown> = {};

    try {
      body = JSON.parse(rawBody || "{}") as Record<string, unknown>;
    } catch {
      body = {};
    }

    createRequests.push({
      apiKey: req.headers["x-api-key"],
      body,
    });

    if (nextCreateDelayMs > 0) {
      const delayMs = nextCreateDelayMs;
      nextCreateDelayMs = 0;
      await new Promise((resolve) => setTimeout(resolve, delayMs));

      if (res.destroyed) {
        return;
      }
    }

    if (nextCreateMalformed) {
      nextCreateMalformed = false;
      res.writeHead(201, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          session_id: randomUUID(),
          status: "Not Started",
        }),
      );
      return;
    }

    if (nextCreateFailure) {
      const failure = nextCreateFailure;
      nextCreateFailure = null;
      res.writeHead(failure.status, { "content-type": "application/json" });
      res.end(JSON.stringify(failure.body));
      return;
    }

    const sessionId = randomUUID();

    res.writeHead(201, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        session_id: sessionId,
        url: `https://verify.didit.test/session/${sessionId}`,
        status: "Not Started",
        workflow_id: body.workflow_id,
        vendor_data: body.vendor_data,
      }),
    );
    return;
  }

  const decisionMatch = /^\/v3\/session\/([^/]+)\/decision\/$/.exec(
    requestUrl.pathname,
  );

  if (req.method === "GET" && decisionMatch?.[1]) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        session_id: decisionMatch[1],
        status: decisionStatus,
        vendor_data: "mock-vendor",
      }),
    );
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ detail: "Not found" }));
});

await new Promise<void>((resolve, reject) => {
  diditMockServer.once("error", reject);
  diditMockServer.listen(0, "127.0.0.1", () => resolve());
});

const diditAddress = diditMockServer.address();
assert.ok(
  diditAddress && typeof diditAddress === "object",
  "expected mock Didit address",
);
process.env.DIDIT_BASE_URL = `http://127.0.0.1:${
  (diditAddress as AddressInfo).port
}`;

const { default: app } = await import("../../../app.js");
const { prisma } = await import("../../../config/db.js");
const { createSession } = await import("../../auth/session.service.js");
const { getSessionCookieName } = await import("../../../config/env.js");
const { canonicalizeDiditPayload } = await import(
  "../../../integrations/didit/didit.adapter.js"
);
const { requireFinancialKyc } = await import(
  "../../../middleware/requireFinancialKyc.js"
);

const COOKIE_NAME = getSessionCookieName();
const TEST_PREFIX = `kyc.test.${Date.now()}.${Math.random()
  .toString(36)
  .slice(2, 8)}`;
const WORKFLOW_ID = process.env.DIDIT_WORKFLOW_ID ?? "";
const API_KEY = process.env.DIDIT_API_KEY ?? "";
const WEBHOOK_SECRET = process.env.DIDIT_WEBHOOK_SECRET ?? "";
const testEventIds = new Set<string>();

type ApiBody = {
  status?: string;
  message?: string;
  code?: string;
  data?: {
    status?: string;
    isVerified?: boolean;
    kyc?: Record<string, unknown> | null;
  };
  errors?: Array<{
    field?: string;
    message?: string;
  }>;
};

type ApiResponse = {
  status: number;
  body: ApiBody;
};

type TestKycStatus =
  | "PENDING"
  | "PROCESSING"
  | "IN_REVIEW"
  | "VERIFIED"
  | "REJECTED"
  | "EXPIRED"
  | "FAILED";

let server: Server | undefined;
let baseUrl = "";

function epochNow(): number {
  return Math.floor(Date.now() / 1000);
}

async function api(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    rawBody?: string;
    cookie?: string;
    headers?: Record<string, string>;
  } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { ...options.headers };
  const requestInit: RequestInit = {
    method: options.method ?? "GET",
    headers,
  };

  if (options.rawBody !== undefined) {
    if (!headers["content-type"]) {
      headers["content-type"] = "application/json";
    }
    requestInit.body = options.rawBody;
  } else if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    requestInit.body = JSON.stringify(options.body);
  }

  if (options.cookie) {
    headers.cookie = options.cookie;
  }

  const response = await fetch(`${baseUrl}${path}`, requestInit);
  const text = await response.text();
  let body: ApiBody = {};

  if (text) {
    try {
      body = JSON.parse(text) as ApiBody;
    } catch {
      body = { message: text };
    }
  }

  return {
    status: response.status,
    body,
  };
}

async function createTestUser(
  label: string,
  options: { emailVerified?: boolean } = {},
): Promise<{ id: string; email: string; cookie: string }> {
  const email = `${TEST_PREFIX}.${label}.${randomUUID()}@example.com`;
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "unused-in-kyc-tests",
      firstName: "Kyc",
      lastName: label.slice(0, 40),
      emailVerifiedAt: options.emailVerified === false ? null : new Date(),
    },
    select: {
      id: true,
      email: true,
    },
  });
  const { token } = await createSession(user.id);

  return {
    ...user,
    cookie: `${COOKIE_NAME}=${encodeURIComponent(token)}`,
  };
}

async function createKycRecord(
  userId: string,
  status: TestKycStatus = "PENDING",
  options: {
    providerReference?: string;
    lastProviderEventAt?: Date;
  } = {},
): Promise<{
  id: string;
  providerReference: string;
  userId: string;
  status: string;
}> {
  const providerReference = options.providerReference ?? randomUUID();

  return prisma.kYCVerification.create({
    data: {
      userId,
      provider: "DIDIT",
      providerReference,
      verificationType: "IDENTITY",
      status,
      providerStatus:
        status === "VERIFIED"
          ? "Approved"
          : status === "REJECTED"
            ? "Declined"
            : status === "EXPIRED"
              ? "Expired"
              : "In Progress",
      verificationUrl: `https://verify.didit.test/session/${providerReference}`,
      ...(options.lastProviderEventAt
        ? { lastProviderEventAt: options.lastProviderEventAt }
        : {}),
    },
    select: {
      id: true,
      providerReference: true,
      userId: true,
      status: true,
    },
  });
}

function webhookPayload(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    event_id: randomUUID(),
    webhook_type: "status.updated",
    created_at: epochNow(),
    timestamp: epochNow(),
    environment: "sandbox",
    ...overrides,
  };
}

function signedWebhook(
  payload: Record<string, unknown>,
  options: {
    timestampSeconds?: number;
    signatureOverride?: string;
  } = {},
): { rawBody: string; headers: Record<string, string> } {
  const rawBody = JSON.stringify(payload);
  const canonical = canonicalizeDiditPayload(payload);
  const signature =
    options.signatureOverride ??
    createHmac("sha256", WEBHOOK_SECRET).update(canonical).digest("hex");

  return {
    rawBody,
    headers: {
      "content-type": "application/json",
      "x-signature-v2": signature,
      "x-timestamp": String(options.timestampSeconds ?? epochNow()),
    },
  };
}

async function sendWebhook(
  payload: Record<string, unknown>,
  options: {
    timestampSeconds?: number;
    signatureOverride?: string;
  } = {},
): Promise<ApiResponse> {
  if (typeof payload.event_id === "string") {
    testEventIds.add(payload.event_id);
  }

  const signed = signedWebhook(payload, options);

  return api("/api/webhooks/didit", {
    method: "POST",
    rawBody: signed.rawBody,
    headers: signed.headers,
  });
}

function mockResponse(): {
  statusCode: number;
  body: unknown;
  status: (code: number) => unknown;
  json: (body: unknown) => unknown;
} {
  return {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

before(async () => {
  server = await new Promise<Server>((resolve) => {
    const httpServer = app.listen(0, () => resolve(httpServer));
  });

  const address = server.address();
  assert.ok(address && typeof address === "object", "expected server address");
  baseUrl = `http://127.0.0.1:${(address as AddressInfo).port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server?.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await new Promise<void>((resolve, reject) => {
    diditMockServer.close((error) => (error ? reject(error) : resolve()));
  });

  await prisma.kYCVerification.deleteMany({
    where: {
      user: {
        email: {
          startsWith: TEST_PREFIX,
        },
      },
    },
  });

  if (testEventIds.size > 0) {
    await prisma.webhookEvent.deleteMany({
      where: {
        providerEventId: {
          in: [...testEventIds],
        },
      },
    });
  }

  await prisma.user.deleteMany({
    where: {
      email: {
        startsWith: TEST_PREFIX,
      },
    },
  });

  await prisma.$disconnect();
});

test("requires authentication for start and status", async () => {
  const startResponse = await api("/api/kyc/start", { method: "POST" });
  assert.equal(startResponse.status, 401);

  const statusResponse = await api("/api/kyc/status");
  assert.equal(statusResponse.status, 401);
});

test("returns NOT_STARTED when the user has no KYC record", async () => {
  const user = await createTestUser("not-started");

  const response = await api("/api/kyc/status", {
    cookie: user.cookie,
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.data?.status, "NOT_STARTED");
  assert.equal(response.body.data?.isVerified, false);
  assert.equal(response.body.data?.kyc, null);
});

test("starts a Didit session, returns a safe reference and reuses it while active", async () => {
  const user = await createTestUser("start");
  const callsBefore = createCallCount;

  const response = await api("/api/kyc/start", {
    method: "POST",
    cookie: user.cookie,
  });

  assert.equal(response.status, 201);
  assert.equal(response.body.status, "success");

  const kyc = response.body.data?.kyc;
  assert.ok(kyc, "expected KYC data");
  assert.equal(kyc.status, "PENDING");
  assert.equal(kyc.provider, "DIDIT");
  assert.equal(kyc.verificationType, "IDENTITY");
  assert.equal(typeof kyc.id, "string");
  assert.equal(typeof kyc.verificationUrl, "string");
  assert.match(String(kyc.verificationUrl), /^https:\/\/verify\.didit\.test\//);
  assert.equal("providerReference" in kyc, false);
  assert.equal("sessionId" in kyc, false);
  assert.equal("session_id" in kyc, false);
  assert.equal("userId" in kyc, false);

  const serialized = JSON.stringify(response.body);
  assert.equal(serialized.includes(WEBHOOK_SECRET), false);
  assert.equal(serialized.includes(API_KEY), false);

  assert.equal(createCallCount, callsBefore + 1);
  const createRequest = createRequests.at(-1);
  assert.ok(createRequest, "expected a Didit create-session request");
  assert.equal(createRequest.apiKey, API_KEY);
  assert.equal(createRequest.body.workflow_id, WORKFLOW_ID);
  assert.equal(createRequest.body.vendor_data, user.id);

  const stored = await prisma.kYCVerification.findFirst({
    where: {
      userId: user.id,
    },
    select: {
      id: true,
      providerReference: true,
      userId: true,
    },
  });
  assert.ok(stored, "expected a stored KYC record");
  assert.equal(stored.userId, user.id);

  const secondResponse = await api("/api/kyc/start", {
    method: "POST",
    cookie: user.cookie,
  });

  assert.equal(secondResponse.status, 200);
  assert.equal(secondResponse.body.data?.kyc?.id, kyc.id);
  assert.equal(
    secondResponse.body.data?.kyc?.verificationUrl,
    kyc.verificationUrl,
  );
  assert.equal(createCallCount, callsBefore + 1);
});

test("never accepts a user identifier from the request body", async () => {
  const user = await createTestUser("body-user");
  const otherUser = await createTestUser("other-user");
  const callsBefore = createCallCount;

  const response = await api("/api/kyc/start", {
    method: "POST",
    cookie: user.cookie,
    body: {
      userId: otherUser.id,
    },
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Validation failed.");
  assert.equal(createCallCount, callsBefore);
});

test("maps Didit provider failures to a safe 502 response", async () => {
  const user = await createTestUser("provider-error");
  nextCreateFailure = {
    status: 400,
    body: {
      code: "invalid_workflow",
      request_id: "req_test_provider_error",
    },
  };

  const response = await api("/api/kyc/start", {
    method: "POST",
    cookie: user.cookie,
  });

  assert.equal(response.status, 502);
  assert.equal(response.body.code, "KYC_PROVIDER_ERROR");
  assert.equal(JSON.stringify(response.body).includes("invalid_workflow"), false);

  const stored = await prisma.kYCVerification.findFirst({
    where: {
      userId: user.id,
    },
    select: {
      id: true,
    },
  });
  assert.equal(stored, null);
});

test("maps malformed Didit session responses to a safe 502 response", async () => {
  const user = await createTestUser("malformed-provider");
  nextCreateMalformed = true;

  const response = await api("/api/kyc/start", {
    method: "POST",
    cookie: user.cookie,
  });

  assert.equal(response.status, 502);
  assert.equal(response.body.code, "KYC_PROVIDER_ERROR");

  const stored = await prisma.kYCVerification.findFirst({
    where: {
      userId: user.id,
    },
    select: {
      id: true,
    },
  });
  assert.equal(stored, null);
});

test("maps Didit request timeouts to a safe 502 response", async () => {
  const user = await createTestUser("timeout-provider");
  nextCreateDelayMs = 300;
  process.env.DIDIT_TIMEOUT_MS = "50";

  try {
    const response = await api("/api/kyc/start", {
      method: "POST",
      cookie: user.cookie,
    });

    assert.equal(response.status, 502);
    assert.equal(response.body.code, "KYC_PROVIDER_ERROR");
  } finally {
    delete process.env.DIDIT_TIMEOUT_MS;
    nextCreateDelayMs = 0;
  }

  const stored = await prisma.kYCVerification.findFirst({
    where: {
      userId: user.id,
    },
    select: {
      id: true,
    },
  });
  assert.equal(stored, null);
});

test("only returns the authenticated user's KYC status", async () => {
  const firstUser = await createTestUser("isolation-one");
  const secondUser = await createTestUser("isolation-two");
  const firstKyc = await createKycRecord(firstUser.id, "PROCESSING");
  const secondKyc = await createKycRecord(secondUser.id, "IN_REVIEW");

  const firstResponse = await api("/api/kyc/status", {
    cookie: firstUser.cookie,
  });
  const secondResponse = await api("/api/kyc/status", {
    cookie: secondUser.cookie,
  });

  assert.equal(firstResponse.body.data?.kyc?.id, firstKyc.id);
  assert.equal(secondResponse.body.data?.kyc?.id, secondKyc.id);
  assert.notEqual(firstResponse.body.data?.kyc?.id, secondKyc.id);
  assert.equal("providerReference" in (firstResponse.body.data?.kyc ?? {}), false);
});

test("verifies KYC only from a valid Approved webhook and is idempotent", async () => {
  const user = await createTestUser("approved");
  const kyc = await createKycRecord(user.id, "PROCESSING");
  const payload = webhookPayload({
    session_id: kyc.providerReference,
    status: "Approved",
    vendor_data: user.id,
  });

  const response = await sendWebhook(payload);

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "success");

  const beforeDuplicate = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
      verifiedAt: true,
    },
  });
  assert.equal(beforeDuplicate.status, "VERIFIED");
  assert.ok(beforeDuplicate.verifiedAt);

  const duplicateResponse = await sendWebhook(payload);
  assert.equal(duplicateResponse.status, 200);

  const events = await prisma.webhookEvent.findMany({
    where: {
      providerEventId: payload.event_id as string,
    },
    select: {
      id: true,
      provider: true,
      payload: true,
      status: true,
    },
  });
  assert.equal(events.length, 1);
  assert.equal(events[0]?.provider, "DIDIT");
  assert.equal(events[0]?.status, "PROCESSED");
  assert.equal("decision" in (events[0]?.payload as object), false);
  assert.equal("documents" in (events[0]?.payload as object), false);

  const statusResponse = await api("/api/kyc/status", {
    cookie: user.cookie,
  });
  assert.equal(statusResponse.body.data?.status, "VERIFIED");
  assert.equal(statusResponse.body.data?.isVerified, true);
  assert.equal(
    "providerReference" in (statusResponse.body.data?.kyc ?? {}),
    false,
  );

  const startResponse = await api("/api/kyc/start", {
    method: "POST",
    cookie: user.cookie,
  });
  assert.equal(startResponse.status, 409);
  assert.equal(startResponse.body.code, "KYC_ALREADY_VERIFIED");
});

test("verifies X-Signature-V2 over sorted, compact, Unicode-preserving JSON", async () => {
  const user = await createTestUser("canonical");
  const kyc = await createKycRecord(user.id, "PROCESSING");
  const now = epochNow();
  const eventId = randomUUID();
  const payload = {
    z: 1,
    event_id: eventId,
    webhook_type: "status.updated",
    created_at: now,
    timestamp: now,
    session_id: kyc.providerReference,
    status: "Approved",
    vendor_data: user.id,
    note: "José",
  };
  testEventIds.add(eventId);

  // Constructed independently of the adapter's canonicalizer to verify key
  // ordering and unescaped Unicode handling.
  const canonical = JSON.stringify({
    created_at: now,
    event_id: eventId,
    note: "José",
    session_id: kyc.providerReference,
    status: "Approved",
    timestamp: now,
    vendor_data: user.id,
    webhook_type: "status.updated",
    z: 1,
  });
  const signature = createHmac("sha256", WEBHOOK_SECRET)
    .update(canonical, "utf8")
    .digest("hex");

  const response = await api("/api/webhooks/didit", {
    method: "POST",
    rawBody: JSON.stringify(payload),
    headers: {
      "content-type": "application/json",
      "x-signature-v2": signature,
      "x-timestamp": String(now),
    },
  });

  assert.equal(response.status, 200);

  const stored = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
    },
  });
  assert.equal(stored.status, "VERIFIED");
});

test("rejects invalid signatures before processing", async () => {
  const user = await createTestUser("bad-signature");
  const kyc = await createKycRecord(user.id, "PROCESSING");
  const payload = webhookPayload({
    session_id: kyc.providerReference,
    status: "Approved",
    vendor_data: user.id,
  });

  const response = await sendWebhook(payload, {
    signatureOverride: "0".repeat(64),
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Invalid webhook signature.");

  const stored = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
    },
  });
  assert.equal(stored.status, "PROCESSING");

  const event = await prisma.webhookEvent.findFirst({
    where: {
      providerEventId: payload.event_id as string,
    },
    select: {
      id: true,
    },
  });
  assert.equal(event, null);
});

test("rejects stale webhook timestamps", async () => {
  const user = await createTestUser("stale-timestamp");
  const kyc = await createKycRecord(user.id, "PROCESSING");
  const payload = webhookPayload({
    session_id: kyc.providerReference,
    status: "Approved",
    vendor_data: user.id,
  });

  const response = await sendWebhook(payload, {
    timestampSeconds: epochNow() - 301,
  });

  assert.equal(response.status, 401);

  const stored = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
    },
  });
  assert.equal(stored.status, "PROCESSING");
});

test("rejects malformed signed webhook payloads", async () => {
  const payload = webhookPayload({
    webhook_type: "status.updated",
  });

  const response = await sendWebhook(payload);

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Invalid webhook payload.");
});

test("acknowledges unknown sessions without changing KYC", async () => {
  const payload = webhookPayload({
    session_id: randomUUID(),
    status: "Approved",
    vendor_data: randomUUID(),
  });

  const response = await sendWebhook(payload);
  assert.equal(response.status, 200);

  const event = await prisma.webhookEvent.findFirst({
    where: {
      providerEventId: payload.event_id as string,
    },
    select: {
      failureReason: true,
      status: true,
    },
  });
  assert.ok(event);
  assert.equal(event.status, "PROCESSED");
  assert.match(event.failureReason ?? "", /Unknown Didit KYC session/);
});

test("ignores webhook events whose vendor_data does not match the KYC owner", async () => {
  const user = await createTestUser("vendor-mismatch");
  const otherUser = await createTestUser("vendor-other");
  const kyc = await createKycRecord(user.id, "PROCESSING");
  const payload = webhookPayload({
    session_id: kyc.providerReference,
    status: "Approved",
    vendor_data: otherUser.id,
  });

  const response = await sendWebhook(payload);
  assert.equal(response.status, 200);

  const stored = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
    },
  });
  assert.equal(stored.status, "PROCESSING");
});

test("ignores older webhook events so newer state is never overwritten", async () => {
  const user = await createTestUser("old-event");
  const kyc = await createKycRecord(user.id, "PROCESSING", {
    lastProviderEventAt: new Date(epochNow() * 1000),
  });
  const payload = webhookPayload({
    session_id: kyc.providerReference,
    status: "Approved",
    vendor_data: user.id,
    created_at: epochNow() - 60,
  });

  const response = await sendWebhook(payload);
  assert.equal(response.status, 200);

  const stored = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
    },
  });
  assert.equal(stored.status, "PROCESSING");
});

test("maps In Review, Declined and Expired webhooks safely", async () => {
  const inReviewUser = await createTestUser("in-review");
  const declinedUser = await createTestUser("declined");
  const expiredUser = await createTestUser("expired");
  const inReviewKyc = await createKycRecord(inReviewUser.id, "PROCESSING");
  const declinedKyc = await createKycRecord(declinedUser.id, "PROCESSING");
  const expiredKyc = await createKycRecord(expiredUser.id, "PROCESSING");

  const responses = await Promise.all([
    sendWebhook(
      webhookPayload({
        session_id: inReviewKyc.providerReference,
        status: "In Review",
        vendor_data: inReviewUser.id,
      }),
    ),
    sendWebhook(
      webhookPayload({
        session_id: declinedKyc.providerReference,
        status: "Declined",
        vendor_data: declinedUser.id,
      }),
    ),
    sendWebhook(
      webhookPayload({
        session_id: expiredKyc.providerReference,
        status: "Expired",
        vendor_data: expiredUser.id,
      }),
    ),
  ]);

  assert.deepEqual(
    responses.map((response) => response.status),
    [200, 200, 200],
  );

  const records = await prisma.kYCVerification.findMany({
    where: {
      id: {
        in: [inReviewKyc.id, declinedKyc.id, expiredKyc.id],
      },
    },
    select: {
      id: true,
      status: true,
      verifiedAt: true,
      failureReason: true,
    },
  });

  const byId = new Map(records.map((record) => [record.id, record]));
  assert.equal(byId.get(inReviewKyc.id)?.status, "IN_REVIEW");
  assert.equal(byId.get(inReviewKyc.id)?.verifiedAt, null);
  assert.equal(byId.get(declinedKyc.id)?.status, "REJECTED");
  assert.match(byId.get(declinedKyc.id)?.failureReason ?? "", /declined/i);
  assert.equal(byId.get(expiredKyc.id)?.status, "EXPIRED");
  assert.match(byId.get(expiredKyc.id)?.failureReason ?? "", /expired/i);
});

test("does not grant verification for an unmapped provider status", async () => {
  const user = await createTestUser("unmapped");
  const kyc = await createKycRecord(user.id, "PROCESSING");
  const payload = webhookPayload({
    session_id: kyc.providerReference,
    status: "Some Future Didit Status",
    vendor_data: user.id,
  });

  const response = await sendWebhook(payload);
  assert.equal(response.status, 200);

  const stored = await prisma.kYCVerification.findUniqueOrThrow({
    where: {
      id: kyc.id,
    },
    select: {
      status: true,
      verifiedAt: true,
    },
  });
  assert.equal(stored.status, "PROCESSING");
  assert.equal(stored.verifiedAt, null);

  const event = await prisma.webhookEvent.findFirst({
    where: {
      providerEventId: payload.event_id as string,
    },
    select: {
      failureReason: true,
    },
  });
  assert.match(event?.failureReason ?? "", /Unmapped Didit verification status/);
});

test("acknowledges unsupported webhook types without changing KYC", async () => {
  const payload = webhookPayload({
    webhook_type: "entity.updated",
  });

  const response = await sendWebhook(payload);
  assert.equal(response.status, 200);

  const event = await prisma.webhookEvent.findFirst({
    where: {
      providerEventId: payload.event_id as string,
    },
    select: {
      failureReason: true,
    },
  });
  assert.match(event?.failureReason ?? "", /Unsupported Didit webhook event type/);
});

test("financial guard requires a session, verified email and VERIFIED KYC", async () => {
  const verifiedUser = await createTestUser("guard-verified");
  const unverifiedEmailUser = await createTestUser("guard-email", {
    emailVerified: false,
  });
  const pendingKycUser = await createTestUser("guard-pending");

  await createKycRecord(verifiedUser.id, "VERIFIED");
  await createKycRecord(unverifiedEmailUser.id, "VERIFIED");
  await createKycRecord(pendingKycUser.id, "PROCESSING");

  const noAuthResponse = mockResponse();
  let noAuthNext = false;
  await requireFinancialKyc(
    {} as Request,
    noAuthResponse as unknown as Response,
    () => {
      noAuthNext = true;
    },
  );
  assert.equal(noAuthNext, false);
  assert.equal(noAuthResponse.statusCode, 401);

  const unverifiedEmailResponse = mockResponse();
  let unverifiedEmailNext = false;
  await requireFinancialKyc(
    {
      auth: {
        sessionId: "test-session",
        user: {
          id: unverifiedEmailUser.id,
          emailVerified: false,
        },
      },
    } as unknown as Request,
    unverifiedEmailResponse as unknown as Response,
    () => {
      unverifiedEmailNext = true;
    },
  );
  assert.equal(unverifiedEmailNext, false);
  assert.equal(unverifiedEmailResponse.statusCode, 403);
  assert.equal(
    (unverifiedEmailResponse.body as { code?: string }).code,
    "EMAIL_NOT_VERIFIED",
  );

  const pendingKycResponse = mockResponse();
  let pendingKycNext = false;
  await requireFinancialKyc(
    {
      auth: {
        sessionId: "test-session",
        user: {
          id: pendingKycUser.id,
          emailVerified: true,
        },
      },
    } as unknown as Request,
    pendingKycResponse as unknown as Response,
    () => {
      pendingKycNext = true;
    },
  );
  assert.equal(pendingKycNext, false);
  assert.equal(pendingKycResponse.statusCode, 403);
  assert.equal(
    (pendingKycResponse.body as { code?: string }).code,
    "KYC_VERIFICATION_REQUIRED",
  );

  const verifiedResponse = mockResponse();
  let verifiedNext = false;
  await requireFinancialKyc(
    {
      auth: {
        sessionId: "test-session",
        user: {
          id: verifiedUser.id,
          emailVerified: true,
        },
      },
    } as unknown as Request,
    verifiedResponse as unknown as Response,
    () => {
      verifiedNext = true;
    },
  );
  assert.equal(verifiedNext, true);
  assert.equal(verifiedResponse.statusCode, 200);
});
