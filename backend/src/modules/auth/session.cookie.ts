import type { CookieOptions, Request } from "express";
import { getSessionCookieName } from "../../config/env.js";

type SameSiteOption = "lax" | "strict" | "none";

function parseSameSite(value: string | undefined): SameSiteOption {
  const normalized = value?.trim().toLowerCase();

  if (normalized === "strict" || normalized === "none" || normalized === "lax") {
    return normalized;
  }

  return "lax";
}

function getBaseCookieOptions(): CookieOptions {
  const options: CookieOptions = {
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" ||
      process.env.COOKIE_SECURE === "true",
    sameSite: parseSameSite(process.env.COOKIE_SAME_SITE),
    path: "/",
  };

  const domain = process.env.COOKIE_DOMAIN?.trim();

  if (domain) {
    options.domain = domain;
  }

  return options;
}

/**
 * Options used when setting the session cookie.
 */
export function getSessionCookieOptions(maxAgeMs: number): CookieOptions {
  return {
    ...getBaseCookieOptions(),
    maxAge: maxAgeMs,
  };
}

/**
 * Options used when clearing the session cookie. They must match the options
 * used when the cookie was set.
 */
export function getSessionCookieClearOptions(): CookieOptions {
  return getBaseCookieOptions();
}

/**
 * Reads a single cookie value without adding a cookie-parser dependency.
 */
export function getCookieValue(
  cookieHeader: string | undefined,
  name: string,
): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }

  for (const segment of cookieHeader.split(";")) {
    const separatorIndex = segment.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = segment.slice(0, separatorIndex).trim();

    if (key !== name) {
      continue;
    }

    const rawValue = segment.slice(separatorIndex + 1).trim();

    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return undefined;
}

export function getSessionTokenFromRequest(req: Request): string | undefined {
  return getCookieValue(req.headers.cookie, getSessionCookieName());
}
