import express, { Router, type Request, type Response } from "express";
import { WebhookProviderError } from "./kyc.provider.js";
import { processDiditWebhook } from "./kyc.service.js";

const INVALID_SIGNATURE = "Invalid webhook signature.";
const INVALID_PAYLOAD = "Invalid webhook payload.";

export async function diditWebhookController(
  req: Request,
  res: Response,
): Promise<void> {
  if (!Buffer.isBuffer(req.body)) {
    res.status(400).json({
      status: "error",
      message: INVALID_PAYLOAD,
    });
    return;
  }

  try {
    await processDiditWebhook({
      rawBody: req.body,
      headers: {
        signatureV2: req.get("X-Signature-V2"),
        signatureV2Previous: req.get("X-Signature-V2-Previous"),
        signature: req.get("X-Signature"),
        signaturePrevious: req.get("X-Signature-Previous"),
        timestamp: req.get("X-Timestamp"),
      },
    });

    // Didit retries any non-2xx response. Duplicate, ignored, stale and
    // unmapped-but-authenticated events are all acknowledged safely.
    res.status(200).json({
      status: "success",
    });
  } catch (error: unknown) {
    if (error instanceof WebhookProviderError) {
      if (error.kind === "invalid_signature") {
        console.warn("Didit webhook rejected: signature verification failed.");
      } else {
        console.warn("Didit webhook rejected: payload validation failed.");
      }

      res.status(error.kind === "invalid_signature" ? 401 : 400).json({
        status: "error",
        message:
          error.kind === "invalid_signature"
            ? INVALID_SIGNATURE
            : INVALID_PAYLOAD,
      });
      return;
    }

    console.error("Didit webhook processing error:", error);

    res.status(500).json({
      status: "error",
      message: "Unable to process webhook.",
    });
  }
}

const diditWebhookRouter = Router();

diditWebhookRouter.post(
  "/",
  express.raw({
    type: ["application/json", "application/*+json"],
    limit: "5mb",
  }),
  diditWebhookController,
);

export default diditWebhookRouter;
