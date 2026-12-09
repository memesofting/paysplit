import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import argon2 from "argon2";

// Configure the app deterministically before it is imported. dotenv/config is
// loaded by the database module but does not override existing values.
process.env.NODE_ENV = "test";
process.env.FRONTEND_URL = "http://localhost:5173";
process.env.SESSION_COOKIE_NAME = "paysplit_session";
process.env.SESSION_DURATION_DAYS = "7";
delete process.env.COOKIE_SECURE;
delete process.env.COOKIE_SAME_SITE;
delete process.env.COOKIE_DOMAIN;

const { default: app } = await import("../../../app.js");
const { prisma } = await import("../../../config/db.js");
const { hashToken } = await import("../../../utils/token.js");
const { getSessionCookieName, getSessionDurationMs } = await import(
  "../../../config/env.js"
);

const PASSWORD = "StrongPassw0rd!";
const TEST_PREFIX = `login.test.${Date.now()}.${Math.random()
  .toString(36)
  .slice(2, 8)}`;
const COOKIE_NAME = getSessionCookieName();
const SESSION_DURATION_MS = getSessionDurationMs();

const emails = {
  verified: `${TEST_PREFIX}.verified@example.com`,
  unverified: `${TEST_PREFIX}.unverified@example.com`,
  unknown: `${TEST_PREFIX}.unknown@example.com`,
};

type ApiBody = {
  status?: string;
  message?: string;
  data?: {
    user?: Record<string, unknown>;
  };
  errors?: Array<{
    field?: string;
    message?: string;
  }>;
};

type ApiResponse = {
  status: number;
  body: ApiBody;
  setCookie: string | null;
  allowOrigin: string | null;
  allowCredentials: string | null;
};

let server: Server | undefined;
let baseUrl = "";
let verifiedUserId = "";
let testPasswordHash = "";

async function api(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    origin?: string;
  } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }

  if (options.cookie) {
    headers.cookie = options.cookie;
  }

  if (options.origin) {
    headers.origin = options.origin;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    ...(options.body === undefined
      ? {}
      : { body: JSON.stringify(options.body) }),
  });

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
    setCookie: response.headers.get("set-cookie"),
    allowOrigin: response.headers.get("access-control-allow-origin"),
    allowCredentials: response.headers.get("access-control-allow-credentials"),
  };
}

function login(email: string, password: string): Promise<ApiResponse> {
  return api("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

function extractSessionToken(setCookie: string | null): string {
  assert.ok(setCookie, "expected a session Set-Cookie header");

  const cookiePair = setCookie.split(";")[0];
  assert.ok(cookiePair, "expected a cookie pair");

  const separatorIndex = cookiePair.indexOf("=");
  assert.notEqual(separatorIndex, -1, "expected cookie value separator");
  assert.equal(cookiePair.slice(0, separatorIndex), COOKIE_NAME);

  return decodeURIComponent(cookiePair.slice(separatorIndex + 1));
}

function sessionCookie(token: string): string {
  return `${COOKIE_NAME}=${token}`;
}

function getUser(body: ApiBody): Record<string, unknown> {
  const user = body.data?.user;
  assert.ok(user, "expected user data in response");
  return user;
}

before(async () => {
  testPasswordHash = await argon2.hash(PASSWORD);
  const passwordHash = testPasswordHash;

  const verifiedUser = await prisma.user.create({
    data: {
      email: emails.verified,
      passwordHash,
      firstName: "Verified",
      lastName: "User",
      emailVerifiedAt: new Date(),
    },
    select: {
      id: true,
    },
  });

  verifiedUserId = verifiedUser.id;

  await prisma.user.create({
    data: {
      email: emails.unverified,
      passwordHash,
      firstName: "Unverified",
      lastName: "User",
      emailVerifiedAt: null,
    },
  });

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

  await prisma.user.deleteMany({
    where: {
      email: {
        startsWith: TEST_PREFIX,
      },
    },
  });

  await prisma.$disconnect();
});

test("rejects missing login credentials", async () => {
  const response = await api("/api/auth/login", {
    method: "POST",
    body: {},
  });

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Validation failed.");
});

test("rejects an unknown email with a generic error", async () => {
  const response = await login(emails.unknown, PASSWORD);

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Invalid email or password.");
  assert.equal(response.setCookie, null);
});

test("rejects an incorrect password with a generic error", async () => {
  const response = await login(emails.verified, "WrongPassword123!");

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Invalid email or password.");
  assert.equal(response.setCookie, null);
});

test("logs in a verified user, creates a session and sets a safe cookie", async () => {
  const response = await login(emails.verified, PASSWORD);

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "success");

  const user = getUser(response.body);
  assert.equal(user.email, emails.verified);
  assert.equal(user.emailVerified, true);
  assert.equal(typeof user.emailVerifiedAt, "string");
  assert.equal("passwordHash" in user, false);
  assert.equal("tokenHash" in user, false);

  assert.ok(response.setCookie);
  assert.match(response.setCookie, /HttpOnly/i);
  assert.match(response.setCookie, /SameSite=Lax/i);
  assert.match(response.setCookie, /Path=\//i);
  assert.doesNotMatch(response.setCookie, /Secure/i);

  const maxAgeMatch = /Max-Age=(\d+)/i.exec(response.setCookie);
  assert.ok(maxAgeMatch?.[1], "expected a Max-Age cookie attribute");

  const maxAgeSeconds = Number(maxAgeMatch[1]);
  const expectedMaxAgeSeconds = Math.floor(SESSION_DURATION_MS / 1000);

  assert.ok(maxAgeSeconds <= expectedMaxAgeSeconds);
  assert.ok(maxAgeSeconds >= expectedMaxAgeSeconds - 2);

  const token = extractSessionToken(response.setCookie);
  assert.equal(JSON.stringify(response.body).includes(token), false);

  const session = await prisma.session.findFirst({
    where: {
      userId: verifiedUserId,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  assert.ok(session, "expected a session to be created");
  assert.equal(session.tokenHash, hashToken(token));
  assert.equal(session.revokedAt, null);
  assert.ok(
    Math.abs(session.expiresAt.getTime() - (Date.now() + SESSION_DURATION_MS)) <
      5_000,
  );
});

test("returns the authenticated user from /me", async () => {
  const loginResponse = await login(emails.verified, PASSWORD);
  const token = extractSessionToken(loginResponse.setCookie);

  const response = await api("/api/auth/me", {
    cookie: sessionCookie(token),
  });

  assert.equal(response.status, 200);

  const user = getUser(response.body);
  assert.equal(user.id, verifiedUserId);
  assert.equal(user.email, emails.verified);
  assert.equal(user.emailVerified, true);
  assert.equal("passwordHash" in user, false);
  assert.equal("tokenHash" in user, false);
  assert.equal(JSON.stringify(response.body).includes(token), false);
});

test("rejects /me without a session cookie", async () => {
  const response = await api("/api/auth/me");

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("rejects /me with an invalid session token", async () => {
  const invalidToken = "a".repeat(64);

  const response = await api("/api/auth/me", {
    cookie: sessionCookie(invalidToken),
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("rejects an expired session", async () => {
  const loginResponse = await login(emails.verified, PASSWORD);
  const token = extractSessionToken(loginResponse.setCookie);

  await prisma.session.updateMany({
    where: {
      tokenHash: hashToken(token),
    },
    data: {
      expiresAt: new Date(Date.now() - 1_000),
    },
  });

  const response = await api("/api/auth/me", {
    cookie: sessionCookie(token),
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("rejects a revoked session", async () => {
  const loginResponse = await login(emails.verified, PASSWORD);
  const token = extractSessionToken(loginResponse.setCookie);

  await prisma.session.updateMany({
    where: {
      tokenHash: hashToken(token),
    },
    data: {
      revokedAt: new Date(),
    },
  });

  const response = await api("/api/auth/me", {
    cookie: sessionCookie(token),
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("rejects a session after the account is suspended", async () => {
  const email = `${TEST_PREFIX}.suspended@example.com`;

  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: testPasswordHash,
      firstName: "Suspended",
      lastName: "User",
      emailVerifiedAt: new Date(),
    },
    select: {
      id: true,
    },
  });

  const loginResponse = await login(email, PASSWORD);
  const token = extractSessionToken(loginResponse.setCookie);

  await prisma.user.update({
    where: {
      id: user.id,
    },
    data: {
      status: "SUSPENDED",
    },
  });

  const response = await api("/api/auth/me", {
    cookie: sessionCookie(token),
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("logs out, revokes the session, clears the cookie and blocks reuse", async () => {
  const loginResponse = await login(emails.verified, PASSWORD);
  const token = extractSessionToken(loginResponse.setCookie);
  const cookie = sessionCookie(token);

  const logoutResponse = await api("/api/auth/logout", {
    method: "POST",
    cookie,
  });

  assert.equal(logoutResponse.status, 200);
  assert.equal(logoutResponse.body.message, "Logged out successfully.");

  assert.ok(logoutResponse.setCookie);
  assert.match(logoutResponse.setCookie, /Expires=Thu, 01 Jan 1970/i);
  assert.match(logoutResponse.setCookie, /HttpOnly/i);
  assert.match(logoutResponse.setCookie, /SameSite=Lax/i);
  assert.match(logoutResponse.setCookie, /Path=\//i);

  const session = await prisma.session.findUnique({
    where: {
      tokenHash: hashToken(token),
    },
    select: {
      revokedAt: true,
    },
  });

  assert.ok(session, "expected the session to exist");
  assert.ok(session.revokedAt instanceof Date);

  const meResponse = await api("/api/auth/me", {
    cookie,
  });

  assert.equal(meResponse.status, 401);
  assert.equal(meResponse.body.message, "Authentication required.");
});

test("requires authentication for logout", async () => {
  const response = await api("/api/auth/logout", {
    method: "POST",
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Authentication required.");
});

test("allows login for an unverified email and reports verification status", async () => {
  const response = await login(emails.unverified, PASSWORD);

  assert.equal(response.status, 200);

  const user = getUser(response.body);
  assert.equal(user.email, emails.unverified);
  assert.equal(user.emailVerified, false);
  assert.equal(user.emailVerifiedAt, null);

  const token = extractSessionToken(response.setCookie);

  const meResponse = await api("/api/auth/me", {
    cookie: sessionCookie(token),
  });

  assert.equal(meResponse.status, 200);
  assert.equal(getUser(meResponse.body).emailVerified, false);
});

test("allows credentialed CORS only for the configured frontend origin", async () => {
  const allowed = await api("/api/auth/login", {
    method: "OPTIONS",
    origin: "http://localhost:5173",
  });

  assert.equal(allowed.status, 204);
  assert.equal(allowed.allowOrigin, "http://localhost:5173");
  assert.equal(allowed.allowCredentials, "true");
  assert.notEqual(allowed.allowOrigin, "*");

  const blocked = await api("/api/auth/login", {
    method: "OPTIONS",
    origin: "http://evil.example.com",
  });

  assert.equal(blocked.status, 403);
  assert.equal(blocked.allowOrigin, null);
});
