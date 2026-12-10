import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/db.js";
import { generateVerificationCode, hashToken } from "../../utils/token.js";
import { sendVerificationEmail } from "./email.service.js";

const CODE_EXPIRY_MINUTES = 10;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;

export const EMAIL_VERIFICATION_ERRORS = {
  invalidCode: "Invalid or expired verification code.",
  cooldown: "Please wait before requesting another verification code.",
  deliveryFailed: "Verification email could not be delivered. Please try again.",
} as const;

type IssueCodeResult = {
  delivered: boolean;
};

async function countRecentCodes(userId: string, client: Prisma.TransactionClient | typeof prisma): Promise<number> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  return client.emailVerificationToken.count({
    where: {
      userId,
      createdAt: {
        gte: since,
      },
    },
  });
}

async function getLatestCodeCreatedAt(userId: string, client: Prisma.TransactionClient | typeof prisma): Promise<Date | null> {
  const latest = await client.emailVerificationToken.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  return latest?.createdAt ?? null;
}

/**
 * Issues a new six-digit verification code for a user.
 *
 * Only the SHA-256 hash is stored. Previous unused codes are invalidated.
 * The raw code is returned only for delivery.
 */
export async function createEmailVerificationCode(userId: string, client?: Prisma.TransactionClient) {
  const { code, codeHash } = generateVerificationCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CODE_EXPIRY_MINUTES * 60 * 1000);

  const persist = async (tx: Prisma.TransactionClient) => {
    // Serialize code issuance per user to prevent concurrent resend races.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;

    // Enforce resend cooldown / basic rate limit.
    const latestCreatedAt = await getLatestCodeCreatedAt(userId, tx);
    if (latestCreatedAt && now.getTime() - latestCreatedAt.getTime() < RESEND_COOLDOWN_SECONDS * 1000) {
      throw new Error(EMAIL_VERIFICATION_ERRORS.cooldown);
    }

    const recentCount = await countRecentCodes(userId, tx);
    if (recentCount >= MAX_CODES_PER_HOUR) {
      throw new Error(EMAIL_VERIFICATION_ERRORS.cooldown);
    }

    // Invalidate previous unused codes for this user.
    await tx.emailVerificationToken.updateMany({
      where: {
        userId,
        usedAt: null,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId,
        tokenHash: codeHash,
        expiresAt,
      },
    });
  };

  if (client) {
    await persist(client);
  } else {
    await prisma.$transaction(persist);
  }

  return {
    code,
    expiresAt,
  };
}

/**
 * Verifies an email using the user's email address and a six-digit code.
 *
 * The code is hashed before lookup. Consumption is atomic and single-use.
 */
export async function verifyEmailCode(email: string, code: string): Promise<void> {
  const codeHash = hashToken(code);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { email },
      select: { id: true, emailVerifiedAt: true },
    });

    // Generic failure to avoid leaking account existence/state.
    if (!user || user.emailVerifiedAt) {
      throw new Error(EMAIL_VERIFICATION_ERRORS.invalidCode);
    }

    const consumed = await tx.emailVerificationToken.updateManyAndReturn({
      where: {
        userId: user.id,
        tokenHash: codeHash,
        usedAt: null,
        revokedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        usedAt: now,
      },
      select: {
        id: true,
      },
    });

    if (consumed.length !== 1) {
      throw new Error(EMAIL_VERIFICATION_ERRORS.invalidCode);
    }

    await tx.user.updateMany({
      where: {
        id: user.id,
        emailVerifiedAt: null,
      },
      data: {
        emailVerifiedAt: now,
      },
    });
  });
}

/**
 * Issues and delivers a fresh verification code for an eligible unverified account.
 *
 * Returns silently for unknown/already-verified accounts to avoid enumeration.
 * Throws on cooldown/rate limit and on delivery failure.
 */
export async function resendEmailVerification(email: string): Promise<IssueCodeResult> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerifiedAt: true },
  });

  // Avoid revealing whether an arbitrary email has an account.
  if (!user || user.emailVerifiedAt) {
    return { delivered: false };
  }

  let code: string;
  try {
    ({ code } = await createEmailVerificationCode(user.id));
  } catch (error: unknown) {
    if (error instanceof Error && error.message === EMAIL_VERIFICATION_ERRORS.cooldown) {
      throw error;
    }
    throw error;
  }

  try {
    await sendVerificationEmail(user.email, code);
    return { delivered: true };
  } catch (error: unknown) {
    // Delivery failed. Revoke the just-issued unused code so it cannot be used.
    // Cooldown/rate-limit records remain, which also prevents provider spam.
    await prisma.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        tokenHash: hashToken(code),
        usedAt: null,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
    throw new Error(EMAIL_VERIFICATION_ERRORS.deliveryFailed);
  }
}

/**
 * Issues and delivers a code during registration. The code is created inside the
 * provided transaction so user+code creation is atomic. Delivery happens after
 * commit by the caller; this helper only creates the code.
 */
export async function issueRegistrationVerificationCode(userId: string, tx: Prisma.TransactionClient) {
  // Bypass cooldown/rate limit for the initial code by inserting directly.
  const { code, codeHash } = generateVerificationCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CODE_EXPIRY_MINUTES * 60 * 1000);

  await tx.emailVerificationToken.updateMany({
    where: {
      userId,
      usedAt: null,
      revokedAt: null,
    },
    data: {
      revokedAt: now,
    },
  });

  await tx.emailVerificationToken.create({
    data: {
      userId,
      tokenHash: codeHash,
      expiresAt,
    },
  });

  return { code, expiresAt };
}
