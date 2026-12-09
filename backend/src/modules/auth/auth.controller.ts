import type { Request, Response } from "express";
import { Prisma } from "../../generated/prisma/client.js";
import { ZodError } from "zod";
import { loginSchema, registerSchema, resendVerificationSchema, verifyEmailSchema } from "./auth.validation.js";
import { AUTH_ERRORS, loginUser, registerUser } from "./auth.service.js";
import { EMAIL_VERIFICATION_ERRORS, resendEmailVerification, verifyEmail } from "./emailverification.service.js";
import { revokeSession } from "./session.service.js";
import { getSessionCookieClearOptions, getSessionCookieOptions } from "./session.cookie.js";
import { getSessionCookieName } from "../../config/env.js";

function sendValidationError(res: Response, error: ZodError): void {
    res.status(400).json({
        status: "error",
        message: "Validation failed.",
        errors: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
        })),
    });
}

export async function registerController(req: Request, res: Response): Promise<void> {
    try {
        // Validate the incoming request body.
        const validatedData = registerSchema.parse(req.body);

        // Register the user.
        const user = await registerUser(validatedData);

        // Return the newly created user. The raw verification token is never
        // included in the response.
        res.status(201).json({
            status: "success",
            message: "Account created successfully.",
            data: {
                user,
            },
        });
    } catch (error: unknown) {
        // Handle Zod validation errors.
        if (error instanceof ZodError) {
            sendValidationError(res, error);
            return;
        }

        // Handle duplicate database records.
        if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
        ) {
            res.status(409).json({
                status: "error",
                message: "An account with these details already exists.",
            });
            return;
        }

        // Handle expected registration errors.
        if (error instanceof Error) {
            if (
                error.message === "An account with this email already exists." ||
                error.message === "This phone number is already registered."
            ) {
                res.status(409).json({
                    status: "error",
                    message: error.message,
                });
                return;
            }
        }

        // Handle unexpected errors.
        console.error("Registration error:", error);

        res.status(500).json({
            status: "error",
            message: "An unexpected error occurred while creating your account.",
        });
    }
}

export async function verifyEmailController(req: Request, res: Response): Promise<void> {
    try {
        const { token } = verifyEmailSchema.parse(req.body);

        await verifyEmail(token);

        res.status(200).json({
            status: "success",
            message: "Email verified successfully.",
        });
    } catch (error: unknown) {
        if (error instanceof ZodError) {
            sendValidationError(res, error);
            return;
        }

        if (
            error instanceof Error &&
            error.message === EMAIL_VERIFICATION_ERRORS.invalidToken
        ) {
            res.status(400).json({
                status: "error",
                message: error.message,
            });
            return;
        }

        console.error("Email verification error:", error);

        res.status(500).json({
            status: "error",
            message: "An unexpected error occurred while verifying your email.",
        });
    }
}

export async function resendVerificationController(req: Request, res: Response): Promise<void> {
    try {
        const { email } = resendVerificationSchema.parse(req.body);

        await resendEmailVerification(email);

        res.status(200).json({
            status: "success",
            message:
                "If an account with that email exists and is not yet verified, a new verification email has been sent.",
        });
    } catch (error: unknown) {
        if (error instanceof ZodError) {
            sendValidationError(res, error);
            return;
        }

        if (
            error instanceof Error &&
            error.message === EMAIL_VERIFICATION_ERRORS.alreadyVerified
        ) {
            res.status(400).json({
                status: "error",
                message: error.message,
            });
            return;
        }

        console.error("Resend verification error:", error);

        res.status(500).json({
            status: "error",
            message:
                "An unexpected error occurred while resending the verification email.",
        });
    }
}

export async function loginController(req: Request, res: Response): Promise<void> {
    try {
        const validatedData = loginSchema.parse(req.body);

        const { user, token, expiresAt } = await loginUser(validatedData);

        const maxAge = Math.max(0, expiresAt.getTime() - Date.now());

        // The raw session token is delivered only through the HTTP-only
        // cookie and is never included in the JSON response.
        res.cookie(
            getSessionCookieName(),
            token,
            getSessionCookieOptions(maxAge),
        );

        res.status(200).json({
            status: "success",
            message: "Login successful.",
            data: {
                user,
            },
        });
    } catch (error: unknown) {
        if (error instanceof ZodError) {
            sendValidationError(res, error);
            return;
        }

        if (
            error instanceof Error &&
            error.message === AUTH_ERRORS.invalidCredentials
        ) {
            res.status(401).json({
                status: "error",
                message: error.message,
            });
            return;
        }

        console.error("Login error:", error);

        res.status(500).json({
            status: "error",
            message: "An unexpected error occurred while logging in.",
        });
    }
}

export async function meController(req: Request, res: Response): Promise<void> {
    const auth = req.auth;

    if (!auth) {
        res.status(401).json({
            status: "error",
            message: "Authentication required.",
        });
        return;
    }

    res.status(200).json({
        status: "success",
        data: {
            user: auth.user,
        },
    });
}

export async function logoutController(req: Request, res: Response): Promise<void> {
    try {
        const auth = req.auth;

        if (!auth) {
            res.status(401).json({
                status: "error",
                message: "Authentication required.",
            });
            return;
        }

        await revokeSession(auth.sessionId);

        res.clearCookie(
            getSessionCookieName(),
            getSessionCookieClearOptions(),
        );

        res.status(200).json({
            status: "success",
            message: "Logged out successfully.",
        });
    } catch (error: unknown) {
        console.error("Logout error:", error);

        res.status(500).json({
            status: "error",
            message: "An unexpected error occurred while logging out.",
        });
    }
}
