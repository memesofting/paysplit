const DEFAULT_FRONTEND_URL = "http://localhost:5173";
const DEFAULT_SESSION_DURATION_DAYS = 7;
const DEFAULT_SESSION_COOKIE_NAME = "paysplit_session";
const DEFAULT_DIDIT_BASE_URL = "https://verification.didit.me";
const DEFAULT_DIDIT_TIMEOUT_MS = 10_000;
const DEFAULT_PAYSTACK_BASE_URL = "https://api.paystack.co";
const DEFAULT_PAYSTACK_TIMEOUT_MS = 10_000;

// Email delivery (Resend). Optional in development if you only use console fallback.
export function getResendApiKey(): string | undefined {
  const value = process.env.RESEND_API_KEY?.trim();
  return value || undefined;
}

export function getEmailFromAddress(): string | undefined {
  const value = process.env.EMAIL_FROM?.trim();
  return value || undefined;
}

export type DiditConfig = {
  apiKey: string;
  workflowId: string;
  webhookSecret: string;
  webhookSecretPrevious?: string;
  baseUrl: string;
  callbackUrl?: string;
};

export type PaystackConfig = {
  secretKey: string;
  baseUrl: string;
};

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`${name} environment variable is not set.`);
  }

  return value;
}

function normalizeUrl(name: string, value: string): string {
  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${name} must use http or https.`);
  }

  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
    throw new Error(`${name} must use https in production.`);
  }

  return value.replace(/\/+$/, "");
}

function parsePositiveNumber(
  value: string | undefined,
  fallback: number,
): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

/**
 * Returns the configured frontend origin without a trailing slash.
 */
export function getFrontendUrl(): string {
  const configuredUrl = process.env.FRONTEND_URL?.trim();

  if (configuredUrl) {
    return configuredUrl.replace(/\/+$/, "");
  }

  return DEFAULT_FRONTEND_URL;
}

/**
 * Session lifetime in milliseconds. Defaults to 7 days.
 */
export function getSessionDurationMs(): number {
  const days = parsePositiveNumber(
    process.env.SESSION_DURATION_DAYS,
    DEFAULT_SESSION_DURATION_DAYS,
  );

  return Math.floor(days * 24 * 60 * 60 * 1000);
}

export function getSessionCookieName(): string {
  const configuredName = process.env.SESSION_COOKIE_NAME?.trim();

  return configuredName || DEFAULT_SESSION_COOKIE_NAME;
}

export function getDiditTimeoutMs(): number {
  return Math.floor(
    parsePositiveNumber(
      process.env.DIDIT_TIMEOUT_MS,
      DEFAULT_DIDIT_TIMEOUT_MS,
    ),
  );
}

export function getPaystackTimeoutMs(): number {
  return Math.floor(parsePositiveNumber(process.env.PAYSTACK_TIMEOUT_MS, DEFAULT_PAYSTACK_TIMEOUT_MS));
}

export function getPaystackConfig(): PaystackConfig {
  return {
    secretKey: requireEnv("PAYSTACK_SECRET_KEY"),
    baseUrl: normalizeUrl("PAYSTACK_BASE_URL", process.env.PAYSTACK_BASE_URL?.trim() || DEFAULT_PAYSTACK_BASE_URL),
  };
}

/**
 * Returns the server-side Didit configuration. Secrets are never logged or
 * returned to clients.
 */
export function getDiditConfig(): DiditConfig {
  const config: DiditConfig = {
    apiKey: requireEnv("DIDIT_API_KEY"),
    workflowId: requireEnv("DIDIT_WORKFLOW_ID"),
    webhookSecret: requireEnv("DIDIT_WEBHOOK_SECRET"),
    baseUrl: normalizeUrl(
      "DIDIT_BASE_URL",
      process.env.DIDIT_BASE_URL?.trim() || DEFAULT_DIDIT_BASE_URL,
    ),
  };

  const previousSecret = process.env.DIDIT_WEBHOOK_SECRET_PREVIOUS?.trim();

  if (previousSecret) {
    config.webhookSecretPrevious = previousSecret;
  }

  const callbackUrl = process.env.DIDIT_CALLBACK_URL?.trim();

  if (callbackUrl) {
    config.callbackUrl = normalizeUrl("DIDIT_CALLBACK_URL", callbackUrl);
  }

  return config;
}
