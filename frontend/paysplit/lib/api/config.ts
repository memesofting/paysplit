const DEFAULT_API_BASE_URL = "http://localhost:4000";

function normaliseBaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();
  const base = (trimmed || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
  // API_ROUTES already include the `/api/...` prefix (and `/health`).
  // Strip a trailing `/api` so an origin configured as
  // `https://host.onrender.com/api` does not become `/api/api/...`.
  return base.replace(/\/api$/i, "");
}

/**
 * Public backend origin. This is not a secret; it is the only API base URL
 * that may be referenced from client components. Private credentials must
 * never use a NEXT_PUBLIC_* variable.
 *
 * Configure via NEXT_PUBLIC_API_BASE_URL (origin only, no trailing `/api`).
 * NEXT_PUBLIC_* values are inlined at build time, so Vercel must be
 * redeployed after changing this variable.
 */
export const API_BASE_URL = normaliseBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);

export const API_ROUTES = {
  health: "/health",
  auth: {
    register: "/api/auth/register",
    login: "/api/auth/login",
    logout: "/api/auth/logout",
    me: "/api/auth/me",
  },
  kyc: {
    start: "/api/kyc/start",
    status: "/api/kyc/status",
  },
  payments: {
    virtualAccount: "/api/payments/virtual-account",
    wallet: "/api/payments/wallet",
    walletTransactions: "/api/payments/wallet/transactions",
    transactions: "/api/payments/transactions",
    beneficiaries: "/api/payments/beneficiaries",
    splitRules: "/api/payments/split-rules",
  },
} as const;
