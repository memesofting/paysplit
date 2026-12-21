import express, { Router, type Request, type Response } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { verifyPaystackSignature } from "../../integrations/paystack/paystack.adapter.js";
import { getHepaidConfig, getMonnifyConfig, getMonnifyEnv } from "../../config/env.js";
import { PaymentServiceError, processPaystackEvent, processHepaidEvent, processMonnifyEvent } from "./payment.service.js";
import type { HepaidWebhookPayload } from "../../integrations/hepaid/hepaid.types.js";
import type { MonnifyWebhookPayload } from "../../integrations/monnify/monnify.types.js";

export async function paystackWebhookController(req: Request, res: Response): Promise<void> {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }

  const signature = req.get("x-paystack-signature");
  if (!verifyPaystackSignature(req.body, signature)) {
    res.status(401).json({ status: "error", message: "Invalid webhook signature." });
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(req.body.toString("utf8")) as unknown;
  } catch {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }
  const event = payload as Record<string, unknown>;
  if (typeof event.event !== "string" || event.data === null || typeof event.data !== "object" || Array.isArray(event.data)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }

  try {
    await processPaystackEvent({ event: event.event, data: event.data as Record<string, unknown> });
    res.status(200).json({ status: "success" });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) {
      const retryable = error.statusCode >= 500;
      res.status(retryable ? 503 : error.statusCode).json({ status: "error", message: error.message });
      return;
    }
    console.error("Paystack webhook processing error:", error);
    res.status(500).json({ status: "error", message: "Unable to process webhook." });
  }
}

function verifyHepaidSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!Buffer.isBuffer(rawBody) || !signature) return false;
  const parts = Object.fromEntries(
    signature.split(",").map((part) => {
      const idx = part.indexOf("=");
      return idx >= 0 ? [part.slice(0, idx), part.slice(idx + 1)] : [part, ""];
    }),
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1 || !/^\d+$/.test(t)) return false;
  const config = getHepaidConfig();
  const expected = createHmac("sha256", config.webhookSecret).update(`${t}.`).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const suppliedBuf = Buffer.from(v1, "hex");
  if (expectedBuf.length !== suppliedBuf.length) return false;
  if (!timingSafeEqual(expectedBuf, suppliedBuf)) return false;
  const now = Math.floor(Date.now() / 1000);
  return Math.abs(now - Number(t)) <= 300;
}

export async function hepaidWebhookController(req: Request, res: Response): Promise<void> {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }

  const signature = req.get("HePaid-Signature");
  if (!verifyHepaidSignature(req.body, signature)) {
    res.status(401).json({ status: "error", message: "Invalid webhook signature." });
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(req.body.toString("utf8")) as unknown;
  } catch {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }
  const event = payload as Record<string, unknown>;
  if (typeof event.type !== "string" || event.data === null || typeof event.data !== "object" || Array.isArray(event.data)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }

  try {
    await processHepaidEvent(event as HepaidWebhookPayload);
    res.status(200).json({ status: "success" });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) {
      const retryable = error.statusCode >= 500;
      res.status(retryable ? 503 : error.statusCode).json({ status: "error", message: error.message });
      return;
    }
    console.error("HePaid webhook processing error:", error);
    res.status(500).json({ status: "error", message: "Unable to process webhook." });
  }
}

function verifyMonnifySignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!Buffer.isBuffer(rawBody) || !signature) return false;
  const config = getMonnifyConfig();
  // Monnify's official docs: HMAC-SHA512 of the raw request body, keyed with the client secret key.
  // MONNIFY_WEBHOOK_SECRET is also accepted (it should match MONNIFY_SECRET_KEY per Monnify docs).
  const keys = [config.webhookSecret, config.secretKey].filter((k) => k.length > 0);
  for (const key of keys) {
    const expected = createHmac("sha512", key).update(rawBody).digest("hex");
    const expectedBuf = Buffer.from(expected, "hex");
    const suppliedBuf = Buffer.from(signature, "hex");
    if (expectedBuf.length === suppliedBuf.length && timingSafeEqual(expectedBuf, suppliedBuf)) {
      return true;
    }
  }
  return false;
}

export async function monnifyWebhookController(req: Request, res: Response): Promise<void> {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }

  const signature = req.get("monnify-signature") ?? req.get("x-monnify-signature");
  const isSandbox = getMonnifyEnv() === "sandbox";
  // Monnify sandbox notifications do not include a signature header.
  // Only production notifications are signed; skip verification in sandbox.
  if (!isSandbox) {
    if (!verifyMonnifySignature(req.body, signature)) {
      res.status(401).json({ status: "error", message: "Invalid webhook signature." });
      return;
    }
  }

  let payload: unknown;
  try {
    payload = JSON.parse(req.body.toString("utf8")) as unknown;
  } catch {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }
  const event = payload as Record<string, unknown>;
  if (typeof event.eventType !== "string" || event.eventData === null || typeof event.eventData !== "object" || Array.isArray(event.eventData)) {
    res.status(400).json({ status: "error", message: "Invalid webhook payload." });
    return;
  }

  try {
    await processMonnifyEvent(event as MonnifyWebhookPayload);
    res.status(200).json({ status: "success" });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) {
      const retryable = error.statusCode >= 500;
      res.status(retryable ? 503 : error.statusCode).json({ status: "error", message: error.message });
      return;
    }
    console.error("Monnify webhook processing error:", error);
    res.status(500).json({ status: "error", message: "Unable to process webhook." });
  }
}

const paystackWebhookRouter = Router();
paystackWebhookRouter.post("/", express.raw({ type: ["application/json", "application/*+json"], limit: "5mb" }), paystackWebhookController);

const hepaidWebhookRouter = Router();
hepaidWebhookRouter.post("/", express.raw({ type: ["application/json", "application/*+json"], limit: "5mb" }), hepaidWebhookController);

const monnifyWebhookRouter = Router();
monnifyWebhookRouter.post("/", express.raw({ type: ["application/json", "application/*+json"], limit: "5mb" }), monnifyWebhookController);

export { hepaidWebhookRouter };
export default paystackWebhookRouter;
export { monnifyWebhookRouter };
