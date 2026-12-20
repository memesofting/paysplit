import type {
  LoginInput,
  RegisterInput,
} from "@/lib/api/types";

/**
 * Client-side validation for the auth inputs. The rules mirror the backend
 * zod schemas (backend/src/modules/auth/auth.validation.ts) so forms can
 * reject impossible input before a request is sent; the backend remains
 * the source of truth.
 */

export type AuthFieldErrors = Record<string, string>;

export function validateEmail(value: string): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
    return "Please provide a valid email address";
  }
  return null;
}

export function validatePassword(
  value: string,
  options?: { minLength?: number },
): string | null {
  if (!value) {
    return "Password is required";
  }
  if (options?.minLength !== undefined && value.length < options.minLength) {
    return `Password must contain at least ${options.minLength} characters`;
  }
  if (value.length > 128) {
    return "Password cannot exceed 128 characters";
  }
  return null;
}

export function validateName(value: string): string | null {
  const name = value.trim();
  if (!name) {
    return "This field is required";
  }
  if (name.length > 50) {
    return "This field cannot exceed 50 characters";
  }
  return null;
}

export function validatePhone(value: string): string | null {
  const phone = value.trim();
  if (phone.length < 7) {
    return "Phone number is too short";
  }
  if (phone.length > 20) {
    return "Phone number is too long";
  }
  return null;
}

export function validateRegisterInput(input: RegisterInput): AuthFieldErrors {
  const errors: AuthFieldErrors = {};

  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }
  const passwordError = validatePassword(input.password, { minLength: 12 });
  if (passwordError) {
    errors.password = passwordError;
  }
  const firstNameError = validateName(input.firstName);
  if (firstNameError) {
    errors.firstName = firstNameError;
  }
  const lastNameError = validateName(input.lastName);
  if (lastNameError) {
    errors.lastName = lastNameError;
  }
  if (input.phoneNumber !== undefined) {
    const phoneError = validatePhone(input.phoneNumber);
    if (phoneError) {
      errors.phoneNumber = phoneError;
    }
  }

  return errors;
}

export function validateLoginInput(input: LoginInput): AuthFieldErrors {
  const errors: AuthFieldErrors = {};

  const emailError = validateEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }
  const passwordError = validatePassword(input.password);
  if (passwordError) {
    errors.password = passwordError;
  }

  return errors;
}
