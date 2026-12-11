const DEFAULT_API_BASE_URL = "http://localhost:4000";

function normaliseBaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();
  return (trimmed || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

/**
 * Public backend origin. This is not a secret; it is the only API base URL
 * that may be referenced from client components. Private credentials must
 * never use a NEXT_PUBLIC_* variable.
 */
export const API_BASE_URL = normaliseBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);

export const API_ROUTES = {
  health: "/health",
  auth: {
    register: "/api/auth/register",
    verifyEmail: "/api/auth/verify-email",
    resendVerification: "/api/auth/resend-verification",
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
  },
} as const;
