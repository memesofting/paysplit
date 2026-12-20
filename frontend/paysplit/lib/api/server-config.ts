const DEFAULT_API_BASE_URL = "http://localhost:4000";

function normaliseBaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();
  const base = (trimmed || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
  // API_ROUTES already include the `/api/...` prefix (and `/health`).
  // Strip a trailing `/api` to avoid `/api/api/...` if an origin is
  // configured with the prefix included.
  return base.replace(/\/api$/i, "");
}

/**
 * Server-only backend origin. `API_BASE_URL` is preferred so a private
 * internal address can be used by server-side fetches without exposing it to
 * the browser. Import this module from server code only.
 */
export const SERVER_API_BASE_URL = normaliseBaseUrl(
  process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL,
);
