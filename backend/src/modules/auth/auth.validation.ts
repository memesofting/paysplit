import { z } from "zod";

export const registerSchema = z.object({
    email: z.string().trim().email("Please provide a valid email address").transform((email) => email.toLowerCase()),
    password: z.string().min(12, "Password must contain at least 12 characters").max(128, "Password cannot exceed 128 characters"),

    firstName: z.string().trim().min(1, "First name is required").max(50, "First name cannot exceed 50 characters"),

    lastName: z.string().trim().min(1, "Last name is required").max(50, "Last name cannot exceed 50 characters"),

    phoneNumber: z.string().trim().min(7, "Phone number is too short").max(20, "Phone number is too long").optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
    email: z.string().trim().email("Please provide a valid email address").transform((email) => email.toLowerCase()),
    password: z.string().min(1, "Password is required").max(128, "Password cannot exceed 128 characters"),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const verifyEmailSchema = z.object({
    email: z.string().trim().email("Please provide a valid email address").transform((email) => email.toLowerCase()),
    code: z.string().trim().regex(/^\d{6}$/, "Verification code must be a six-digit code"),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;

export const resendVerificationSchema = z.object({
    email: z.string().trim().email("Please provide a valid email address").transform((email) => email.toLowerCase()),
});

export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
