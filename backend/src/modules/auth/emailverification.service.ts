import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/db.js";
import { generateSecureToken, hashToken } from "../../utils/token.js";
import { sendVerificationEmail } from "./email.service.js";

const TOKEN_EXPIRY_MINUTES = 30;

export const EMAIL_VERIFICATION_ERRORS = {
    invalidToken: "Invalid or expired verification token.",
    alreadyVerified: "This email address is already verified.",
} as const;

/**
 * Creates a new email verification token for a user.
 *
 * The raw token is returned exactly once for delivery. Only its SHA-256 hash
 * is stored. Any previous unused token is revoked in the same transaction.
 *
 * When called from an existing transaction, pass the transaction client so
 * token creation participates in that transaction.
 */
export async function createEmailVerificationToken(
    userId: string,
    client?: Prisma.TransactionClient,
) {
    const { token, tokenHash } = generateSecureToken();
    const now = new Date();
    const expiresAt = new Date(
        now.getTime() + TOKEN_EXPIRY_MINUTES * 60 * 1000,
    );

    const persistToken = async (tx: Prisma.TransactionClient) => {
        // Revoke all previous unused tokens for this user.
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

        // Store only the hash of the new token.
        await tx.emailVerificationToken.create({
            data: {
                userId,
                tokenHash,
                expiresAt,
            },
        });
    };

    if (client) {
        await persistToken(client);
    } else {
        await prisma.$transaction(persistToken);
    }

    // Return the original token for delivery to the user.
    return {
        token,
        expiresAt,
    };
}

/**
 * Verifies an email address using a raw verification token.
 *
 * Consuming the token and marking the user as verified happen in a single
 * transaction. The conditional update guarantees that expired, revoked, or
 * already-used tokens update zero rows and are therefore rejected.
 */
export async function verifyEmail(token: string): Promise<void> {
    const tokenHash = hashToken(token);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
        const consumedTokens = await tx.emailVerificationToken.updateManyAndReturn({
            where: {
                tokenHash,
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
                userId: true,
            },
        });

        const consumedToken = consumedTokens[0];

        if (consumedTokens.length !== 1 || !consumedToken) {
            throw new Error(EMAIL_VERIFICATION_ERRORS.invalidToken);
        }

        // Preserve the original verification time if the user was already
        // verified by a concurrent request.
        await tx.user.updateMany({
            where: {
                id: consumedToken.userId,
                emailVerifiedAt: null,
            },
            data: {
                emailVerifiedAt: now,
            },
        });
    });
}

/**
 * Issues a fresh verification token for an unverified account and sends it.
 *
 * Unknown email addresses are ignored so the endpoint does not reveal whether
 * an account exists.
 */
export async function resendEmailVerification(email: string): Promise<void> {
    const user = await prisma.user.findUnique({
        where: {
            email,
        },
        select: {
            id: true,
            email: true,
            emailVerifiedAt: true,
        },
    });

    if (!user) {
        return;
    }

    if (user.emailVerifiedAt) {
        throw new Error(EMAIL_VERIFICATION_ERRORS.alreadyVerified);
    }

    const { token } = await createEmailVerificationToken(user.id);

    await sendVerificationEmail(user.email, token);
}
