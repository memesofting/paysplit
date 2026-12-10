import { createHash, randomBytes, randomInt } from "node:crypto";

/**
 * Creates a deterministic SHA-256 hash for a token/code.
 *
 * Only the hash is persisted so that a database leak does not expose
 * usable verification secrets.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Generates a cryptographically secure random token and its SHA-256 hash.
 * Used for session tokens and other opaque secrets.
 */
export function generateSecureToken() {
  const token = randomBytes(32).toString("hex");

  return {
    token,
    tokenHash: hashToken(token),
  };
}

/**
 * Generates a cryptographically secure six-digit numeric verification code.
 * The code is returned once for delivery; only its SHA-256 hash should be stored.
 */
export function generateVerificationCode() {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");

  return {
    code,
    codeHash: hashToken(code),
  };
}
