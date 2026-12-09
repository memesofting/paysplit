import { createHash, randomBytes } from "node:crypto";

/**
 * Creates a deterministic SHA-256 hash for a token.
 *
 * Only the hash is persisted so that a database leak does not expose
 * usable verification tokens.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Generates a cryptographically secure random token and its SHA-256 hash.
 */
export function generateSecureToken() {
  const token = randomBytes(32).toString("hex");

  return {
    token,
    tokenHash: hashToken(token),
  };
}
