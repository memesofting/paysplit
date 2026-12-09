import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/db.js";
import { getSessionDurationMs } from "../../config/env.js";
import { generateSecureToken, hashToken } from "../../utils/token.js";
import {
  safeUserSelect,
  toPublicUser,
  type PublicUser,
} from "./auth.types.js";

export type AuthenticatedSession = {
  sessionId: string;
  user: PublicUser;
};

/**
 * Creates a database-backed session. Only the SHA-256 hash of the session
 * token is persisted; the raw token is returned once for the cookie.
 */
export async function createSession(
  userId: string,
  client?: Prisma.TransactionClient,
) {
  const { token, tokenHash } = generateSecureToken();
  const expiresAt = new Date(Date.now() + getSessionDurationMs());

  const data = {
    userId,
    tokenHash,
    expiresAt,
  };

  if (client) {
    await client.session.create({ data });
  } else {
    await prisma.session.create({ data });
  }

  return {
    token,
    expiresAt,
  };
}

/**
 * Resolves a raw session token to an authenticated user.
 *
 * A session is only valid when it exists, is not revoked and has not expired.
 */
export async function findAuthenticatedSession(
  token: string,
): Promise<AuthenticatedSession | null> {
  const tokenHash = hashToken(token);
  const now = new Date();

  const session = await prisma.session.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: {
        gt: now,
      },
      user: {
        status: "ACTIVE",
      },
    },
    select: {
      id: true,
      user: {
        select: safeUserSelect,
      },
    },
  });

  if (!session) {
    return null;
  }

  return {
    sessionId: session.id,
    user: toPublicUser(session.user),
  };
}

/**
 * Revokes a session. Returns true when an active session was revoked.
 */
export async function revokeSession(sessionId: string): Promise<boolean> {
  const result = await prisma.session.updateMany({
    where: {
      id: sessionId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  return result.count === 1;
}
