import { getHepaidConfig, getHepaidTimeoutMs } from "../../config/env.js";
import type { HepaidEnvelope } from "./hepaid.types.js";

export class HepaidRequestError extends Error {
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
    super("HePaid could not complete the request.");
    this.name = "HepaidRequestError";
    this.statusCode = input.statusCode;
    this.operation = input.operation;
    this.providerCode = input.providerCode ?? null;
    this.providerMessage = input.providerMessage ?? null;
  }
}

function sanitizeProviderMessage(value: unknown, sensitiveValues: string[]): string | null {
  if (typeof value !== "string") return null;
  let sanitized = value;
  for (const sensitiveValue of [...sensitiveValues].filter((item) => item.length >= 3).sort((a, b) => b.length - a.length)) {
    const escaped = sensitiveValue.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");
    sanitized = sanitized.replace(new RegExp(escaped, "gi"), "[redacted]");
  }
  return sanitized
    .replace(/[\\w.+-]+@[\\w.-]+\\.[A-Za-z]{2,}/g, "[redacted-email]")
    .replace(/\\+?\\d[\\d\\s().-]{7,}\\d/g, "[redacted-number]")
    .slice(0, 500);
}

export async function hepaidRequest<T>(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  operation = `${method} HePaid endpoint`,
  sensitiveValues: string[] = [],
  idempotencyKey?: string,
): Promise<T> {
  const config = getHepaidConfig();
  const headers: Record<string, string> = {
    authorization: `Bearer ${config.secretKey}`,
    "content-type": "application/json",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(getHepaidTimeoutMs()),
    });
  } catch (error: unknown) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const providerMessage = errorName === "TimeoutError" || errorName === "AbortError"
      ? "HePaid request timed out."
      : "Unable to reach HePaid.";
    throw new HepaidRequestError({ statusCode: 502, operation, providerMessage, providerCode: errorName });
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(await response.text()) as unknown;
  } catch {
    throw new HepaidRequestError({ statusCode: response.status, operation, providerMessage: "HePaid returned a non-JSON response.", providerCode: null });
  }

  const envelope = parsedBody !== null && typeof parsedBody === "object" && !Array.isArray(parsedBody)
    ? parsedBody as HepaidEnvelope<T>
    : null;

  if (!response.ok || !envelope?.success) {
    const code = envelope?.error?.code ?? null;
    const message = sanitizeProviderMessage(envelope?.error?.message ?? null, sensitiveValues);
    throw new HepaidRequestError({ statusCode: response.status, operation, providerCode: code, providerMessage: message });
  }

  if (envelope.data === null) {
    throw new HepaidRequestError({ statusCode: response.status, operation, providerMessage: "HePaid returned no data.", providerCode: null });
  }
  return envelope.data;
}