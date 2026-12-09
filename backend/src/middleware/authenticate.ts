import type { NextFunction, Request, Response } from "express";
import { getSessionTokenFromRequest } from "../modules/auth/session.cookie.js";
import { findAuthenticatedSession } from "../modules/auth/session.service.js";

const AUTHENTICATION_REQUIRED = "Authentication required.";

/**
 * Resolves the session cookie to a database-backed session and attaches the
 * authenticated user to the request.
 *
 * The frontend never supplies the user identity; it is always derived from a
 * valid server-side session.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = getSessionTokenFromRequest(req);

    if (!token) {
      res.status(401).json({
        status: "error",
        message: AUTHENTICATION_REQUIRED,
      });
      return;
    }

    const session = await findAuthenticatedSession(token);

    if (!session) {
      res.status(401).json({
        status: "error",
        message: AUTHENTICATION_REQUIRED,
      });
      return;
    }

    req.auth = {
      sessionId: session.sessionId,
      user: session.user,
    };

    next();
  } catch (error: unknown) {
    // Never log the cookie/token value.
    console.error("Authentication error:", error);

    res.status(500).json({
      status: "error",
      message: "An unexpected error occurred while authenticating.",
    });
  }
}
