import { cookies } from "next/headers";

import { API_ROUTES } from "./config";
import { apiRequest, type ApiRequestOptions } from "./core";
import { ApiError } from "./error";
import { SERVER_API_BASE_URL } from "./server-config";
import type { AuthResponse, PublicUser } from "./types";

/**
 * Server-side API request. The HTTP-only session cookie is read from the
 * incoming request and forwarded to the backend; it is never logged or sent
 * to the browser.
 */
export async function serverApiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString();
  const headers = new Headers(options.headers);

  if (cookieHeader) {
    headers.set("cookie", cookieHeader);
  }

  return apiRequest<T>(SERVER_API_BASE_URL, path, {
    ...options,
    headers,
    cache: "no-store",
  });
}

/**
 * Resolve the current user from the backend session. Returns null only for a
 * genuine unauthenticated response; transport and server errors are rethrown
 * so route boundaries can surface an honest failure state.
 */
export async function getServerSessionUser(): Promise<PublicUser | null> {
  try {
    const data = await serverApiRequest<AuthResponse>(API_ROUTES.auth.me);
    return data.user;
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }

    throw error;
  }
}
