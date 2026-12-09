import { createHmac, timingSafeEqual } from "node:crypto";
import { getDiditConfig } from "../../config/env.js";
import {
  ProviderRequestError,
  WebhookProviderError,
  type NormalizedKycStatus,
  type ProviderStatusResult,
  type ProviderWebhookEvent,
  type StartKycInput,
  type StartKycResult,
  type VerificationProvider,
} from "../../modules/kyc/kyc.provider.js";
import { diditWebhookSchema } from "../../modules/kyc/kyc.validation.js";
import { createDiditSession, getDiditDecision } from "./didit.client.js";

const DIDIT_WEBHOOK_TOLERANCE_SECONDS = 300;

function shortenFloats(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(shortenFloats);
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        shortenFloats(item),
      ]),
    );
  }

  if (
    typeof value === "number" &&
    !Number.isInteger(value) &&
    value % 1 === 0
  ) {
    return Math.trunc(value);
  }

  return value;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }

  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const result: Record<string, unknown> = Object.create(null);

    for (const key of Object.keys(source).sort()) {
      result[key] = sortKeys(source[key]);
    }

    return result;
  }

  return value;
}

/**
 * Didit's X-Signature-V2 signs compact JSON with recursively sorted keys and
 * whole-valued floats serialized as integers.
 */
export function canonicalizeDiditPayload(payload: unknown): string {
  return JSON.stringify(sortKeys(shortenFloats(payload)));
}

/**
 * Maps Didit's documented verification statuses onto PaySplit's normalized KYC
 * states. Unknown statuses deliberately return null so they can never grant
 * verification.
 */
export function normalizeDiditStatus(providerStatus: string): NormalizedKycStatus | null {
  switch (providerStatus.trim().toLowerCase()) {
    case "not started":
      return "PENDING";
    case "in progress":
    case "resubmitted":
    case "awaiting user":
      return "PROCESSING";
    case "in review":
      return "IN_REVIEW";
    case "approved":
      return "VERIFIED";
    case "declined":
      return "REJECTED";
    case "expired":
    case "kyc expired":
    case "abandoned":
      return "EXPIRED";
    default:
      return null;
  }
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

function constantTimeHexEqual(expected: string, supplied: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(supplied)) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected, "hex");
  const suppliedBuffer = Buffer.from(supplied, "hex");

  return (
    expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer)
  );
}

function isValidTimestamp(timestampHeader: string | undefined): boolean {
  if (!timestampHeader || !/^\d+$/.test(timestampHeader)) {
    return false;
  }

  const timestamp = Number(timestampHeader);

  if (!Number.isSafeInteger(timestamp)) {
    return false;
  }

  const now = Math.floor(Date.now() / 1000);

  return Math.abs(now - timestamp) <= DIDIT_WEBHOOK_TOLERANCE_SECONDS;
}

function verifyDiditSignature(
  payload: unknown,
  rawBody: Buffer,
  headers: {
    signatureV2: string | undefined;
    signatureV2Previous: string | undefined;
    signature: string | undefined;
    signaturePrevious: string | undefined;
    timestamp: string | undefined;
  },
): boolean {
  if (!isValidTimestamp(headers.timestamp)) {
    return false;
  }

  const config = getDiditConfig();
  const canonical = canonicalizeDiditPayload(payload);
  const rawText = rawBody.toString("utf8");

  if (
    headers.signatureV2 &&
    constantTimeHexEqual(
      sign(config.webhookSecret, canonical),
      headers.signatureV2,
    )
  ) {
    return true;
  }

  if (
    config.webhookSecretPrevious &&
    headers.signatureV2Previous &&
    constantTimeHexEqual(
      sign(config.webhookSecretPrevious, canonical),
      headers.signatureV2Previous,
    )
  ) {
    return true;
  }

  if (
    headers.signature &&
    constantTimeHexEqual(sign(config.webhookSecret, rawText), headers.signature)
  ) {
    return true;
  }

  if (
    config.webhookSecretPrevious &&
    headers.signaturePrevious &&
    constantTimeHexEqual(
      sign(config.webhookSecretPrevious, rawText),
      headers.signaturePrevious,
    )
  ) {
    return true;
  }

  return false;
}

function assertProviderUrl(value: string): string {
  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new ProviderRequestError(
      "The identity provider returned an invalid verification URL.",
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ProviderRequestError(
      "The identity provider returned an unsupported verification URL.",
    );
  }

  return value;
}

export const diditProvider: VerificationProvider = {
  async startKyc(input: StartKycInput): Promise<StartKycResult> {
    const config = getDiditConfig();
    const callbackUrl = input.callbackUrl ?? config.callbackUrl;
    const response = await createDiditSession({
      workflowId: config.workflowId,
      vendorData: input.userId,
      callbackUrl,
    });

    if (
      typeof response.session_id !== "string" ||
      response.session_id.length === 0 ||
      typeof response.url !== "string" ||
      response.url.length === 0 ||
      typeof response.status !== "string"
    ) {
      throw new ProviderRequestError(
        "The identity provider returned an incomplete session response.",
      );
    }

    return {
      providerReference: response.session_id,
      verificationUrl: assertProviderUrl(response.url),
      providerStatus: response.status,
      status: normalizeDiditStatus(response.status) ?? "PENDING",
    };
  },

  async getStatus(providerReference: string): Promise<ProviderStatusResult> {
    const decision = await getDiditDecision(providerReference);

    if (typeof decision.status !== "string") {
      throw new ProviderRequestError(
        "The identity provider returned an incomplete decision response.",
      );
    }

    return {
      providerReference,
      providerStatus: decision.status,
      status: normalizeDiditStatus(decision.status) ?? "FAILED",
      vendorData:
        typeof decision.vendor_data === "string"
          ? decision.vendor_data
          : undefined,
    };
  },

  async handleWebhook({
    rawBody,
    headers,
  }: {
    rawBody: Buffer;
    headers: {
      signatureV2: string | undefined;
      signatureV2Previous: string | undefined;
      signature: string | undefined;
      signaturePrevious: string | undefined;
      timestamp: string | undefined;
    };
  }): Promise<ProviderWebhookEvent> {
    let parsedPayload: unknown;

    try {
      parsedPayload = JSON.parse(rawBody.toString("utf8")) as unknown;
    } catch {
      throw new WebhookProviderError(
        "invalid_payload",
        "Didit webhook body is not valid JSON.",
      );
    }

    if (!verifyDiditSignature(parsedPayload, rawBody, headers)) {
      throw new WebhookProviderError(
        "invalid_signature",
        "Didit webhook signature verification failed.",
      );
    }

    const validation = diditWebhookSchema.safeParse(parsedPayload);

    if (!validation.success) {
      throw new WebhookProviderError(
        "invalid_payload",
        "Didit webhook payload failed validation.",
      );
    }

    const payload = validation.data;
    const providerStatus = payload.status;
    const status = providerStatus
      ? normalizeDiditStatus(providerStatus)
      : null;

    return {
      eventId: payload.event_id,
      eventType: payload.webhook_type,
      providerReference: payload.session_id,
      vendorData: payload.vendor_data,
      providerStatus,
      status,
      providerCreatedAt: new Date(payload.created_at * 1000),
      safePayload: {
        event_id: payload.event_id,
        webhook_type: payload.webhook_type,
        created_at: payload.created_at,
        session_id: payload.session_id ?? null,
        status: payload.status ?? null,
        vendor_data: payload.vendor_data ?? null,
        environment: payload.environment ?? null,
      },
    };
  },
};
