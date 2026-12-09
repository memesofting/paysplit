import type { Prisma } from "../../generated/prisma/client.js";

/**
 * Safe KYC fields for status responses. Provider session references and raw
 * provider payloads are intentionally excluded.
 */
export const safeKycStatusSelect = {
  id: true,
  status: true,
  provider: true,
  verificationType: true,
  failureReason: true,
  submittedAt: true,
  verifiedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.KYCVerificationSelect;

/**
 * The hosted URL is only returned by the start endpoint, where the browser
 * needs it to launch the verification flow.
 */
export const safeKycStartSelect = {
  ...safeKycStatusSelect,
  verificationUrl: true,
} satisfies Prisma.KYCVerificationSelect;

export type SafeKycStatus = Prisma.KYCVerificationGetPayload<{
  select: typeof safeKycStatusSelect;
}>;

export type SafeKycStart = Prisma.KYCVerificationGetPayload<{
  select: typeof safeKycStartSelect;
}>;
