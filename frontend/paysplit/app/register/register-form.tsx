"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { authApi } from "@/lib/api";
import { ApiError } from "@/lib/api/error";
import type { RegisterInput } from "@/lib/api/types";
import {
  validateRegisterInput,
  type AuthFieldErrors,
} from "@/lib/validation/auth";

/**
 * Create-account form. Registration creates the account and sends a
 * verification code; it does not create a session. The user is taken to the
 * six-digit verification step with an honest delivery result.
 */
export function RegisterForm() {
  const router = useRouter();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    setFormError(null);

    const trimmedPhone = phoneNumber.trim();

    const input: RegisterInput = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      password,
      phoneNumber: trimmedPhone ? trimmedPhone : undefined,
    };

    const errors = validateRegisterInput(input);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await authApi.register(input);
      const delivery = result.verificationEmailDelivered ? "sent" : "failed";

      router.replace(
        `/verify-email?email=${encodeURIComponent(result.user.email)}&delivery=${delivery}`,
      );
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        if (error.fieldErrors && Object.keys(error.fieldErrors).length > 0) {
          setFieldErrors(error.fieldErrors);
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError("We couldn't reach the server. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create Account"
      description="Enter your email to create account"
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-action underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <div className="flex flex-row gap-5">
          <FormField
            id="register-first-name"
            label="First Name"
            error={fieldErrors.firstName}
            required
          >
            <Input
              id="register-first-name"
              name="firstName"
              type="text"
              inputSize="lg"
              autoComplete="given-name"
              placeholder="Enter first name"
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </FormField>

          <FormField
            id="register-last-name"
            label="Last Name"
            error={fieldErrors.lastName}
            required
          >
            <Input
              id="register-last-name"
              name="lastName"
              type="text"
              inputSize="lg"
              autoComplete="family-name"
              placeholder="Enter last name"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </FormField>
        </div>

        <FormField
          id="register-email"
          label="Email Address"
          error={fieldErrors.email}
          required
        >
          <Input
            id="register-email"
            name="email"
            type="email"
            inputSize="lg"
            autoComplete="email"
            placeholder="John@gmail.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>

        <FormField
          id="register-password"
          label="Password"
          hint="Use at least 12 characters."
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            id="register-password"
            name="password"
            inputSize="lg"
            autoComplete="new-password"
            placeholder="At least 12 characters"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>

        <FormField
          id="register-phone"
          label={
            <>
              Phone Number{" "}
              <span className="font-normal text-ink-muted">(optional)</span>
            </>
          }
          error={fieldErrors.phoneNumber}
        >
          <Input
            id="register-phone"
            name="phoneNumber"
            type="tel"
            inputSize="lg"
            autoComplete="tel"
            placeholder="+234 800 000 0000"
            value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)}
          />
        </FormField>

        {formError ? <AuthAlert variant="error">{formError}</AuthAlert> : null}

        <Button
          type="submit"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          loadingText="Creating account"
        >
          Confirm
        </Button>
      </form>
    </AuthShell>
  );
}
