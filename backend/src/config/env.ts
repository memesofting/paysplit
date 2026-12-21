const DEFAULT_FRONTEND_URL = "http://localhost:5173";
const DEFAULT_SESSION_DURATION_DAYS = 7;
const DEFAULT_SESSION_COOKIE_NAME = "paysplit_session";
const DEFAULT_DIDIT_BASE_URL = "https://verification.didit.me";
const DEFAULT_DIDIT_TIMEOUT_MS = 10_000;
const DEFAULT_PAYSTACK_BASE_URL = "https://api.paystack.co";
const DEFAULT_PAYSTACK_TIMEOUT_MS = 10_000;
const DEFAULT_MONNIFY_BASE_URL = "https://sandbox.monnify.com";
const DEFAULT_MONNIFY_TIMEOUT_MS = 10_000;

export type SmtpConfig = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
};

/**
 * Reads the ZeptoMail SMTP configuration from the environment.
 * Returns null when any required value is missing.
 * Never exposes credentials in error messages or logs.
 */
export function getSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.EMAIL_FROM?.trim();

  if (!host || !user || !pass || !from) {
    return null;
  }

  let port = 465;
  const portValue = process.env.SMTP_PORT?.trim();
  if (portValue) {
    const parsed = Number(portValue);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
      return null;
    }
    port = parsed;
  }

  // Port 465 implies SSL. Other ports (e.g. 587) rely on STARTTLS.
  let secure = port === 465;
  const secureValue = process.env.SMTP_SECURE?.trim().toLowerCase();
  if (secureValue === "true") {
    secure = true;
  } else if (secureValue === "false") {
    secure = false;
  }

  return { host, port, secure, user, pass, from };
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

export type HepaidConfig = {
  secretKey: string;
  baseUrl: string;
  webhookSecret: string;
};

export type MonnifyConfig = {
  apiKey: string;
  secretKey: string;
  contractCode: string;
  baseUrl: string;
  webhookSecret: string;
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
 * Returns the server-side HePaid configuration. Secrets are never logged or
 * returned to clients.
 */
export function getHepaidConfig(): HepaidConfig {
  return {
    secretKey: requireEnv("HEPAID_SECRET_KEY"),
    baseUrl: normalizeUrl("HEPAID_BASE_URL", process.env.HEPAID_BASE_URL?.trim() || "https://hepaid-be-dev-14573850302.europe-west1.run.app/v1"),
    webhookSecret: requireEnv("HEPAID_WEBHOOK_SECRET"),
  };
}

export function getHepaidTimeoutMs(): number {
  return Math.floor(parsePositiveNumber(process.env.HEPAID_TIMEOUT_MS, 10000));
}

/**
 * Returns the configured payment provider. Defaults to "monnify".
 * Supported values: "monnify", "paystack".
 */
export function getPaymentProvider(): "monnify" | "paystack" {
  const value = process.env.PAYMENT_PROVIDER?.trim().toLowerCase();
  return value === "paystack" ? "paystack" : "monnify";
}

export function getMonnifyEnv(): "production" | "sandbox" {
  const value = process.env.MONNIFY_ENV?.trim().toLowerCase();
  return value === "production" ? "production" : "sandbox";
}

/**
 * Returns the server-side Monnify configuration. Secrets are never logged or
 * returned to clients.
 */
export function getMonnifyConfig(): MonnifyConfig {
  return {
    apiKey: requireEnv("MONNIFY_API_KEY"),
    secretKey: requireEnv("MONNIFY_SECRET_KEY"),
    contractCode: requireEnv("MONNIFY_CONTRACT_CODE"),
    baseUrl: normalizeUrl("MONNIFY_BASE_URL", process.env.MONNIFY_BASE_URL?.trim() || DEFAULT_MONNIFY_BASE_URL),
    webhookSecret: process.env.MONNIFY_WEBHOOK_SECRET?.trim() || process.env.MONNIFY_SECRET_KEY?.trim() || "",
  };
}

export function getMonnifyTimeoutMs(): number {
  return Math.floor(parsePositiveNumber(process.env.MONNIFY_TIMEOUT_MS, DEFAULT_MONNIFY_TIMEOUT_MS));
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
