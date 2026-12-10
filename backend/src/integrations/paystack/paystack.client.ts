import { getPaystackConfig, getPaystackTimeoutMs } from "../../config/env.js";
import type { PaystackEnvelope } from "./paystack.types.js";

export class PaystackRequestError extends Error {
  readonly statusCode: number;
  readonly operation: string;
  readonly providerMessage: string | null;
  readonly providerCode: string | null;
  readonly requestId: string | null;

  constructor(input: {
    statusCode: number;
    operation: string;
    providerMessage?: string | null;
    providerCode?: string | null;
    requestId?: string | null;
  }) {
    super("Paystack could not complete the request.");
    this.name = "PaystackRequestError";
    this.statusCode = input.statusCode;
    this.operation = input.operation;
    this.providerMessage = input.providerMessage ?? null;
    this.providerCode = input.providerCode ?? null;
    this.requestId = input.requestId ?? null;
  }
}

type PaystackErrorPayload = {
  message?: unknown;
  code?: unknown;
  request_id?: unknown;
  requestId?: unknown;
  meta?: unknown;
};

function safeIdentifier(value: unknown): string | null {
  return typeof value === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value) ? value : null;
}

function safeProviderCode(value: unknown): string | null {
  return typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_.:-]{0,79}$/.test(value) ? value : null;
}

function safeRequestId(value: unknown): string | null {
  const identifier = safeIdentifier(value);
  return identifier && !/^\d{10,}$/.test(identifier) ? identifier : null;
}

function sanitizeProviderMessage(value: unknown, sensitiveValues: string[]): string | null {
  if (typeof value !== "string") return null;
  let sanitized = value;
  for (const sensitiveValue of [...sensitiveValues].filter((item) => item.length >= 3).sort((a, b) => b.length - a.length)) {
    const escaped = sensitiveValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    sanitized = sanitized.replace(new RegExp(escaped, "gi"), "[redacted]");
  }
  return sanitized
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[redacted-number]")
    .replace(/\b(?:sk|pk)_(?:test|live)_[a-zA-Z0-9_-]+\b/g, "[redacted-key]")
    .replace(/\bwhsec_[a-zA-Z0-9_-]+\b/g, "[redacted-secret]")
    .slice(0, 500);
}

function providerErrorDetails(
  payload: unknown,
  response: Response,
  sensitiveValues: string[],
): Pick<PaystackRequestError, "providerMessage" | "providerCode" | "requestId"> {
  const parsed = payload !== null && typeof payload === "object" && !Array.isArray(payload)
    ? payload as PaystackErrorPayload
    : {};
  const meta = parsed.meta !== null && typeof parsed.meta === "object" && !Array.isArray(parsed.meta)
    ? parsed.meta as Record<string, unknown>
    : {};
  return {
    providerMessage: sanitizeProviderMessage(parsed.message, sensitiveValues),
    providerCode: safeProviderCode(parsed.code),
    requestId:
      safeRequestId(parsed.request_id) ??
      safeRequestId(parsed.requestId) ??
      safeRequestId(meta.request_id) ??
      safeRequestId(response.headers.get("x-request-id")) ??
      safeRequestId(response.headers.get("x-paystack-request-id")) ??
      safeRequestId(response.headers.get("request-id")),
  };
}

function logProviderFailure(input: {
  operation: string;
  httpStatus: number | null;
  providerMessage: string | null;
  providerCode: string | null;
  requestId: string | null;
}): void {
  console.error("Paystack provider request failed", input);
}

export async function paystackRequest<T>(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  operation = `${method} Paystack endpoint`,
  sensitiveValues: string[] = [],
): Promise<T> {
  const config = getPaystackConfig();
  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${config.secretKey}`,
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(getPaystackTimeoutMs()),
    });
  } catch (error: unknown) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const providerMessage = errorName === "TimeoutError" || errorName === "AbortError"
      ? "Paystack request timed out."
      : "Unable to reach Paystack.";
    logProviderFailure({ operation, httpStatus: null, providerMessage, providerCode: errorName, requestId: null });
    throw new PaystackRequestError({ statusCode: 502, operation, providerMessage, providerCode: errorName });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(await response.text()) as unknown;
  } catch {
    const details = providerErrorDetails(null, response, sensitiveValues);
    const providerMessage = response.ok ? "Paystack returned an invalid response." : "Paystack returned a non-JSON error response.";
    if (!(operation === "customer.retrieve" && response.status === 404)) {
      logProviderFailure({ operation, httpStatus: response.status, providerMessage, providerCode: null, requestId: details.requestId });
    }
    throw new PaystackRequestError({ statusCode: response.status, operation, ...details, providerMessage });
  }

  const envelope = parsedBody !== null && typeof parsedBody === "object" && !Array.isArray(parsedBody)
    ? parsedBody as PaystackEnvelope<T> & PaystackErrorPayload
    : null;
  if (!response.ok || envelope?.status !== true) {
    const details = providerErrorDetails(envelope, response, sensitiveValues);
    if (!(operation === "customer.retrieve" && response.status === 404)) {
      logProviderFailure({ operation, httpStatus: response.status, ...details });
    }
    throw new PaystackRequestError({ statusCode: response.status, operation, ...details });
  }
  return envelope.data;
}
