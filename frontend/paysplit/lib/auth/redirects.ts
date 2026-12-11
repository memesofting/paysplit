import type { PublicUser } from "@/lib/api/types";

/**
 * Only same-origin, absolute paths are accepted as a post-auth destination.
 * This prevents an open redirect through the `next` query parameter.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;

  const trimmed = value.trim();

  if (!trimmed.startsWith("/")) return null;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;

  return trimmed;
}

export function verifyEmailPath(email: string): string {
  return `/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`;
}

export function loginPath(nextPath?: string | null): string {
  const next = safeNextPath(nextPath);

  return next ? `/login?next=${encodeURIComponent(next)}` : "/login";
}

/**
 * Where a signed-in user should land. Email verification always comes first;
 * otherwise the requested path is honoured, falling back to the welcome page.
 */
export function postAuthDestination(
  user: PublicUser,
  nextPath?: string | null,
): string {
  if (!user.emailVerified) {
    return verifyEmailPath(user.email);
  }

  return safeNextPath(nextPath) ?? "/welcome";
}

/** Reads the first value from a Next.js `searchParams` entry. */
export function firstParam(
  value: string | string[] | undefined,
): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
