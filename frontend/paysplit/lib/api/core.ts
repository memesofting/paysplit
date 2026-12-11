import { ApiError, apiErrorMessageForStatus, type ApiFieldErrors } from "./error";
import type { ApiFieldError } from "./types";

const DEFAULT_TIMEOUT_MS = 15_000;

export type ApiRequestOptions = Omit<RequestInit, "body" | "headers"> & {
  /** JSON-serialisable request body. */
  body?: unknown;
  headers?: HeadersInit;
  /** Set to 0 to disable the timeout. */
  timeoutMs?: number;
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getMessage(payload: unknown): string | undefined {
  if (!isRecord(payload)) return undefined;
  return typeof payload.message === "string" && payload.message.trim()
    ? payload.message
    : undefined;
}

function getCode(payload: unknown): string | undefined {
  if (!isRecord(payload)) return undefined;
  return typeof payload.code === "string" && payload.code.trim()
    ? payload.code
    : undefined;
}

function getFieldErrors(payload: unknown): ApiFieldErrors | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.errors)) return undefined;

  const fieldErrors: ApiFieldErrors = {};

  for (const entry of payload.errors as ApiFieldError[]) {
    if (
      entry &&
      typeof entry === "object" &&
      typeof entry.field === "string" &&
      typeof entry.message === "string" &&
      entry.field.trim() &&
      entry.message.trim() &&
      !fieldErrors[entry.field]
    ) {
      fieldErrors[entry.field] = entry.message;
    }
  }

  return Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined;
}

async function readPayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function toApiError(response: Response, payload: unknown): ApiError {
  return new ApiError({
    status: response.status,
    message: getMessage(payload) ?? apiErrorMessageForStatus(response.status),
    code: getCode(payload),
    fieldErrors: getFieldErrors(payload),
  });
}

async function handleResponse<T>(response: Response): Promise<T> {
  const payload = await readPayload(response);
  const isErrorEnvelope =
    isRecord(payload) && payload.status === "error";

  if (!response.ok || isErrorEnvelope) {
    throw toApiError(response, payload);
  }

  if (isRecord(payload) && "data" in payload) {
    return payload.data as T;
  }

  return payload as T;
}

function buildUrl(baseUrl: string, path: string): string {
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Shared request runner for browser and server API clients. Every request
 * sends cookies (`credentials: "include"`), defaults to `no-store`, applies a
 * timeout and normalises backend/network failures into `ApiError`.
 */
export async function apiRequest<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    body,
    headers,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: externalSignal,
    ...requestInit
  } = options;

  const controller = new AbortController();
  let timedOut = false;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const abortFromExternalSignal = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", abortFromExternalSignal, {
        once: true,
      });
    }
  }

  if (timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    const requestHeaders = new Headers(headers);
    requestHeaders.set("Accept", "application/json");

    const hasBody = body !== undefined;
    if (hasBody && !requestHeaders.has("Content-Type")) {
      requestHeaders.set("Content-Type", "application/json");
    }

    const response = await fetch(buildUrl(baseUrl, path), {
      ...requestInit,
      method: requestInit.method ?? (hasBody ? "POST" : "GET"),
      headers: requestHeaders,
      body: hasBody ? JSON.stringify(body) : undefined,
      credentials: "include",
      cache: requestInit.cache ?? "no-store",
      signal: controller.signal,
    });

    return await handleResponse<T>(response);
  } catch (error: unknown) {
    if (error instanceof ApiError) throw error;

    if (timedOut) {
      throw new ApiError({
        status: 0,
        code: "REQUEST_TIMEOUT",
        message: "The request timed out. Please try again.",
      });
    }

    if (controller.signal.aborted) {
      throw new ApiError({
        status: 0,
        code: "REQUEST_ABORTED",
        message: "The request was cancelled.",
      });
    }

    throw new ApiError({
      status: 0,
      code: "NETWORK_ERROR",
      message:
        "We couldn't reach the server. Check your connection and try again.",
    });
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", abortFromExternalSignal);
  }
}

/**
 * Verb-specific request helpers. Every one of them sends credentials
 * (`credentials: "include"`), applies the timeout and normalises failures
 * into `ApiError`.
 */
export async function apiGet<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  return apiRequest<T>(baseUrl, path, { ...options, method: "GET" });
}

export async function apiPost<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  return apiRequest<T>(baseUrl, path, { ...options, method: "POST" });
}

export async function apiPatch<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  return apiRequest<T>(baseUrl, path, { ...options, method: "PATCH" });
}

export async function apiPut<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  return apiRequest<T>(baseUrl, path, { ...options, method: "PUT" });
}

export async function apiDelete<T>(
  baseUrl: string,
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  return apiRequest<T>(baseUrl, path, { ...options, method: "DELETE" });
}
