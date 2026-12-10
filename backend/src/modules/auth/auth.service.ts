import argon2 from "argon2";
import { prisma } from "../../config/db.js";
import type { LoginInput, RegisterInput } from "./auth.validation.js";
import { issueRegistrationVerificationCode } from "./emailverification.service.js";
import { sendVerificationEmail } from "./email.service.js";
import { safeUserSelect, toPublicUser } from "./auth.types.js";
import { createSession } from "./session.service.js";

export const AUTH_ERRORS = {
    invalidCredentials: "Invalid email or password.",
} as const;

// Used only to keep unknown-email and wrong-password login attempts roughly
// comparable in timing.
const DUMMY_PASSWORD_HASH =
    "$argon2id$v=19$m=65536,t=3,p=4$u7OPLfKAl6G17Im4FzuXNw$8DJTTVMGXfQPHFZRLvuI6mOhr1CToe4xDiz2Y6qY7Tk";

export async function registerUser(input: RegisterInput) {
    const existingUser = await prisma.user.findFirst({
        where: {
            OR: [
                { email: input.email },
                ...(input.phoneNumber ? [{ phoneNumber: input.phoneNumber }] : []),
            ],
        },
        select: {
            email: true,
            phoneNumber: true,
        },
    });

    if (existingUser) {
        if (existingUser.email === input.email) {
            throw new Error("An account with this email already exists.");
        }

        throw new Error("This phone number is already registered.");
    }

    const passwordHash = await argon2.hash(input.password);

    const { user, verificationCode } = await prisma.$transaction(
        async (tx) => {
            const createdUser = await tx.user.create({
                data: {
                    email: input.email,
                    passwordHash,
                    firstName: input.firstName,
                    lastName: input.lastName,
                    ...(input.phoneNumber && {
                        phoneNumber: input.phoneNumber,
                    }),
                },
                select: {
                    id: true,
                    email: true,
                    firstName: true,
                    lastName: true,
                    phoneNumber: true,
                    emailVerifiedAt: true,
                    createdAt: true,
                },
            });

            const { code } = await issueRegistrationVerificationCode(
                createdUser.id,
                tx,
            );

            return {
                user: createdUser,
                verificationCode: code,
            };
        },
    );

    // Delivery happens after commit. The raw code is never returned by the API.
    // In development the email service logs the code (clearly labeled).
    let verificationEmailDelivered = true;
    try {
        await sendVerificationEmail(user.email, verificationCode);
    } catch (error: unknown) {
        verificationEmailDelivered = false;
        // Do not roll back registration; the user can request a new code.
        // Never log the code.
        console.error(
            "[auth] Registration succeeded but verification email delivery failed:",
            error instanceof Error ? "delivery_error" : "unknown_error",
        );
    }

    return { user, verificationEmailDelivered };
}

export async function loginUser(input: LoginInput) {
    const user = await prisma.user.findUnique({
        where: {
            email: input.email,
        },
        select: {
            ...safeUserSelect,
            passwordHash: true,
        },
    });

    if (!user) {
        // Perform a dummy verification so unknown emails and wrong passwords
        // take a comparable amount of time.
        await argon2
            .verify(DUMMY_PASSWORD_HASH, input.password)
            .catch(() => false);

        throw new Error(AUTH_ERRORS.invalidCredentials);
    }

    let passwordValid = false;

    try {
        passwordValid = await argon2.verify(
            user.passwordHash,
            input.password,
        );
    } catch {
        passwordValid = false;
    }

    if (!passwordValid || user.status !== "ACTIVE") {
        throw new Error(AUTH_ERRORS.invalidCredentials);
    }

    const { token, expiresAt } = await createSession(user.id);

    const { passwordHash: _passwordHash, ...safeUser } = user;

    return {
        token,
        expiresAt,
        user: toPublicUser(safeUser),
    };
}
