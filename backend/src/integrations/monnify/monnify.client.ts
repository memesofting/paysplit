import { getMonnifyConfig, getMonnifyTimeoutMs } from "../../config/env.js";
import type { MonnifyConfig } from "../../config/env.js";

export class MonnifyRequestError extends Error {
  readonly statusCode: number;
  readonly operation: string;
  readonly providerCode: string | null;
  readonly providerMessage: string | null;

  constructor(input: {
    statusCode: number;
    operation: string;
    providerCode?: string | null;
    providerMessage?: string | null;
  }) {
    super("Monnify could not complete the request.");
    this.name = "MonnifyRequestError";
    this.statusCode = input.statusCode;
    this.operation = input.operation;
    this.providerCode = input.providerCode ?? null;
    this.providerMessage = input.providerMessage ?? null;
  }
}

// Token cache
let cachedToken: { accessToken: string; expiresAt: number } | null = null;

export async function monnifyRequest<T>(
  path: string,
  method: "GET" | "POST" | "PUT",
  body?: unknown,
  operation = `${method} Monnify endpoint`,
  sensitiveValues: string[] = [],
  idempotencyKey?: string,
): Promise<T> {
  const config = getMonnifyConfig();
  const token = await getMonnifyAccessToken(config);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(getMonnifyTimeoutMs()),
    });
  } catch (error: unknown) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const providerMessage =
      errorName === "TimeoutError" || errorName === "AbortError"
        ? "Monnify request timed out."
        : "Unable to reach Monnify.";
    throw new MonnifyRequestError({
      statusCode: 502,
      operation,
      providerMessage,
      providerCode: errorName,
    });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(await response.text()) as unknown;
  } catch {
    throw new MonnifyRequestError({
      statusCode: response.status,
      operation,
      providerMessage: "Monnify returned a non-JSON response.",
      providerCode: null,
    });
  }

  const envelope =
    parsedBody !== null && typeof parsedBody === "object" && !Array.isArray(parsedBody)
      ? (parsedBody as MonnifyEnvelope<T>)
      : null;

  if (!response.ok || !envelope?.requestSuccessful) {
    const code = envelope?.responseCode ?? envelope?.providerCode ?? null;
    const message = sanitizeProviderMessage(
      envelope?.responseMessage ?? envelope?.providerMessage ?? envelope?.message ?? null,
      sensitiveValues,
    );
    throw new MonnifyRequestError({
      statusCode: response.status,
      operation,
      providerCode: code,
      providerMessage: message,
    });
  }

  if (envelope.responseBody === null || envelope.responseBody === undefined) {
    throw new MonnifyRequestError({
      statusCode: response.status,
      operation,
      providerMessage: "Monnify returned no data.",
      providerCode: null,
    });
  }
  return envelope.responseBody;
}

function sanitizeProviderMessage(value: unknown, sensitiveValues: string[]): string | null {
  if (typeof value !== "string") return null;
  let sanitized = value;
  for (const sensitiveValue of [...sensitiveValues]
    .filter((item) => item.length >= 3)
    .sort((a, b) => b.length - a.length)) {
    const escaped = sensitiveValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    sanitized = sanitized.replace(new RegExp(escaped, "gi"), "[redacted]");
  }
  return sanitized
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, "[redacted-email]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g, "[redacted-number]")
    .slice(0, 500);
}

async function getMonnifyAccessToken(config: MonnifyConfig): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.accessToken;
  }

  const credentials = Buffer.from(`${config.apiKey}:${config.secretKey}`).toString(
    "base64",
  );

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(getMonnifyTimeoutMs()),
    });
  } catch (error: unknown) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    throw new MonnifyRequestError({
      statusCode: 502,
      operation: "auth.login",
      providerMessage:
        errorName === "TimeoutError" || errorName === "AbortError"
          ? "Monnify auth request timed out."
          : "Unable to reach Monnify.",
      providerCode: errorName,
    });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(await response.text()) as unknown;
  } catch {
    throw new MonnifyRequestError({
      statusCode: response.status,
      operation: "auth.login",
      providerMessage: "Monnify returned a non-JSON response.",
      providerCode: null,
    });
  }

  const envelope =
    parsedBody !== null && typeof parsedBody === "object" && !Array.isArray(parsedBody)
      ? (parsedBody as MonnifyEnvelope<{ accessToken: string; expiresIn: number }>)
      : null;

  if (!response.ok || !envelope?.requestSuccessful) {
    const message = sanitizeProviderMessage(
      envelope?.responseMessage ?? envelope?.providerMessage ?? envelope?.message ?? null,
      [config.apiKey, config.secretKey],
    );
    throw new MonnifyRequestError({
      statusCode: response.status,
      operation: "auth.login",
      providerCode: envelope?.providerCode ?? null,
      providerMessage: message,
    });
  }

  const tokenData = envelope.responseBody;
  if (!tokenData?.accessToken) {
    throw new MonnifyRequestError({
      statusCode: response.status,
      operation: "auth.login",
      providerMessage: "Monnify returned no access token.",
      providerCode: null,
    });
  }

  cachedToken = {
    accessToken: tokenData.accessToken,
    expiresAt: Date.now() + (tokenData.expiresIn ?? 3600) * 1000,
  };

  return cachedToken.accessToken;
}

export interface MonnifyEnvelope<T> {
  requestSuccessful: boolean;
  responseCode?: string | null;
  responseMessage?: string;
  providerCode?: string | null;
  message?: string;
  providerMessage?: string;
  responseBody?: T;
}
