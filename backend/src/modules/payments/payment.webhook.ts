import express, { Router, type Request, type Response } from "express";
import { verifyPaystackSignature } from "../../integrations/paystack/paystack.adapter.js";
import { PaymentServiceError, processPaystackEvent } from "./payment.service.js";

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

const paystackWebhookRouter = Router();
paystackWebhookRouter.post("/", express.raw({ type: ["application/json", "application/*+json"], limit: "5mb" }), paystackWebhookController);

export default paystackWebhookRouter;
