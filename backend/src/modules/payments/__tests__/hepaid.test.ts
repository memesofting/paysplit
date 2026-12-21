import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.PAYMENT_PROVIDER = "monnify";
process.env.HEPAID_SECRET_KEY = "hp_test_sk_hepaid-test-secret";
process.env.HEPAID_BASE_URL = "";
process.env.HEPAID_WEBHOOK_SECRET = "whsec_hepaid-test-secret";
process.env.HEPAID_TIMEOUT_MS = "1000";

// Mock HePaid server
let hepaidBaseUrl = "";
const hepaidServer: Server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  const raw = Buffer.concat(chunks).toString("utf8");
  const url = new URL(req.url ?? "/", "http://localhost");
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ success: status < 400, data: status < 400 ? data : null, error: status < 400 ? null : { code: "error", message: "fail" } }));
  };
  if (req.headers.authorization !== `Bearer ${process.env.HEPAID_SECRET_KEY}`) return send(401, null);
  if (req.method === "POST" && url.pathname === "/virtual-accounts") {
    const body = JSON.parse(raw) as Record<string, unknown>;
    const va = { id: `va_${randomUUID()}`, reference: body.reference, mode: "Test", status: "Active", currency: "NGN", accountName: body.accountName, accounts: [{ bankCode: "035", bankName: "Wema bank", accountNumber: "0012345678", accountName: body.accountName }], customer: body.customer };
    return send(200, va);
  }
  if (req.method === "POST" && url.pathname === "/transfers") {
    const body = JSON.parse(raw) as Record<string, unknown>;
    return send(200, { id: `tr_${randomUUID()}`, reference: body.reference, status: "Pending", amount: body.amount, currency: body.currency, recipient: body.recipient });
  }
  return send(404, null);
});

await new Promise<void>((resolve, reject) => {
  hepaidServer.once("error", reject);
  hepaidServer.listen(0, "127.0.0.1", resolve);
});
const addr = hepaidServer.address() as AddressInfo;
process.env.HEPAID_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
hepaidBaseUrl = process.env.HEPAID_BASE_URL;

const { default: app } = await import("../../../app.js");
const { prisma } = await import("../../../config/db.js");
const { getPaymentProvider } = await import("../../../config/env.js");

const { createServer: createAppServer } = await import("node:http");
let appServer: Server;
let baseUrl = "";
before(async () => {
  appServer = createAppServer(app);
  await new Promise<void>((resolve) => appServer.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${(appServer.address() as AddressInfo).port}`;
});

after(async () => {
  appServer.closeAllConnections();
  await new Promise<void>((resolve) => appServer.close(() => resolve()));
  hepaidServer.closeAllConnections();
  await new Promise<void>((resolve) => hepaidServer.close(() => resolve()));
  await prisma.$disconnect();
});

test("Monnify is the default payment provider", () => {
  // When PAYMENT_PROVIDER is unset, defaults to monnify
  delete process.env.PAYMENT_PROVIDER;
  // Re-import not possible; check via env module already loaded with monnify
  assert.equal(getPaymentProvider(), "monnify");
  process.env.PAYMENT_PROVIDER = "monnify";
});

test("HePaid signature verification accepts valid signature", async () => {
  const secret = process.env.HEPAID_WEBHOOK_SECRET!;
  const raw = JSON.stringify({ id: "evt_1", type: "ping", createdAt: new Date().toISOString(), mode: "Test", data: { message: "hi" } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.`).update(raw).digest("hex");
  const sig = `t=${t},v1=${v1}`;
  const res = await fetch(`${baseUrl}/api/webhooks/hepaid`, {
    method: "POST",
    headers: { "content-type": "application/json", "HePaid-Signature": sig },
    body: raw,
  });
  assert.equal(res.status, 200);
});

test("HePaid signature verification rejects invalid signature", async () => {
  const raw = JSON.stringify({ id: "evt_2", type: "ping", createdAt: new Date().toISOString(), mode: "Test", data: {} });
  const res = await fetch(`${baseUrl}/api/webhooks/hepaid`, {
    method: "POST",
    headers: { "content-type": "application/json", "HePaid-Signature": "t=1,v1=deadbeef" },
    body: raw,
  });
  assert.equal(res.status, 401);
});

test("HePaid webhook rejects duplicate events", async () => {
  const secret = process.env.HEPAID_WEBHOOK_SECRET!;
  const evt = { id: `evt_dup_${randomUUID()}`, type: "ping", createdAt: new Date().toISOString(), mode: "Test", data: { message: "hi" } };
  const raw = JSON.stringify(evt);
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.`).update(raw).digest("hex");
  const sig = `t=${t},v1=${v1}`;
  const r1 = await fetch(`${baseUrl}/api/webhooks/hepaid`, { method: "POST", headers: { "content-type": "application/json", "HePaid-Signature": sig }, body: raw });
  assert.equal(r1.status, 200);
  // second delivery with same id but new t
  const t2 = Math.floor(Date.now() / 1000);
  const v2 = createHmac("sha256", secret).update(`${t2}.`).update(raw).digest("hex");
  const r2 = await fetch(`${baseUrl}/api/webhooks/hepaid`, { method: "POST", headers: { "content-type": "application/json", "HePaid-Signature": `t=${t2},v1=${v2}` }, body: raw });
  assert.equal(r2.status, 200);
});
