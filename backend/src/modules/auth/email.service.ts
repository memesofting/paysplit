import { getFrontendUrl } from "../../config/env.js";

const VERIFICATION_PATH = "/verify-email";

/**
 * Builds the URL that the frontend uses to collect the token and call the
 * verification endpoint.
 */
export function buildEmailVerificationUrl(token: string): string {
  return `${getFrontendUrl()}${VERIFICATION_PATH}?token=${encodeURIComponent(token)}`;
}

/**
 * Delivers a verification email.
 *
 * No email provider is configured yet. During local development the
 * verification URL is printed to the server console. When a real provider is
 * added, replace the development branch below with the provider call and keep
 * the rest of the flow unchanged.
 */
export async function sendVerificationEmail(
  to: string,
  token: string,
): Promise<void> {
  try {
    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[email-verification] Verification link for ${to}: ${buildEmailVerificationUrl(token)}`,
      );
      return;
    }

    // TODO: Integrate the production email provider here.
    // Never log the verification URL or token in production.
    console.warn(
      "[email-verification] Email provider is not configured; verification email was not sent.",
    );
  } catch (error: unknown) {
    // Email delivery failures must not invalidate a successful registration or
    // leave the caller without a response.
    console.error(
      "[email-verification] Failed to send verification email:",
      error instanceof Error ? error.message : "Unknown error",
    );
  }
}
