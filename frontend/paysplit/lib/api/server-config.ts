const DEFAULT_API_BASE_URL = "http://localhost:4000";

function normaliseBaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();
  return (trimmed || DEFAULT_API_BASE_URL).replace(/\/+$/, "");
}

/**
 * Server-only backend origin. `API_BASE_URL` is preferred so a private
 * internal address can be used by server-side fetches without exposing it to
 * the browser. Import this module from server code only.
 */
export const SERVER_API_BASE_URL = normaliseBaseUrl(
  process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL,
);
