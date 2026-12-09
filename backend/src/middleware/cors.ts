import type { NextFunction, Request, Response } from "express";
import { getFrontendUrl } from "../config/env.js";

const ALLOWED_METHODS = "GET,POST,PUT,PATCH,DELETE,OPTIONS";
const ALLOWED_HEADERS = "Content-Type,Authorization";

function getAllowedOrigin(): string {
  const configuredUrl = getFrontendUrl();

  try {
    return new URL(configuredUrl).origin;
  } catch {
    return configuredUrl;
  }
}

/**
 * Minimal credentialed CORS implementation restricted to the configured
 * frontend origin. Wildcard origins are intentionally never used.
 */
export function corsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const origin = req.headers.origin;

  if (!origin) {
    next();
    return;
  }

  if (origin !== getAllowedOrigin()) {
    if (req.method === "OPTIONS") {
      res.status(403).json({
        status: "error",
        message: "Origin is not allowed.",
      });
      return;
    }

    next();
    return;
  }

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.vary("Origin");

  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS);
    res.setHeader("Access-Control-Allow-Headers", ALLOWED_HEADERS);
    res.setHeader("Access-Control-Max-Age", "600");
    res.status(204).end();
    return;
  }

  next();
}
