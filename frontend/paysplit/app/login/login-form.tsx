"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { ApiError } from "@/lib/api/error";
import { postAuthDestination } from "@/lib/auth/redirects";
import {
  validateLoginInput,
  type AuthFieldErrors,
} from "@/lib/validation/auth";

/**
 * Sign-in form. The backend sets the HTTP-only session cookie; the browser
 * never receives or stores the raw token.
 */
export function LoginForm({
  nextPath,
  initialEmail,
  justVerified,
}: {
  nextPath: string | null;
  initialEmail: string;
  justVerified: boolean;
}) {
  const router = useRouter();
  const { login, sessionError, refresh } = useAuth();

  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;

    setFormError(null);

    const errors = validateLoginInput({ email, password });
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    setIsSubmitting(true);

    try {
      const user = await login({ email: email.trim(), password });
      router.replace(postAuthDestination(user, nextPath));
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
      title="Welcome back!"
      description="Enter your details, to log in to your account"
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link
            href="/register"
            className="font-medium text-action underline underline-offset-4"
          >
            Create One
          </Link>
        </>
      }
    >
      {justVerified ? (
        <AuthAlert variant="success">
          Your email has been verified. Sign in to continue.
        </AuthAlert>
      ) : null}

      {sessionError ? (
        <AuthAlert variant="warning">
          <span className="flex flex-col gap-1">
            <span>{sessionError}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="self-start font-medium underline underline-offset-4"
            >
              Check my session again
            </button>
          </span>
        </AuthAlert>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <FormField
          id="login-email"
          label="Email"
          error={fieldErrors.email}
          required
        >
          <Input
            id="login-email"
            name="email"
            type="email"
            inputSize="lg"
            autoComplete="email"
            placeholder="Enter your email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </FormField>

        <FormField
          id="login-password"
          label="Password"
          error={fieldErrors.password}
          required
        >
          <PasswordInput
            id="login-password"
            name="password"
            inputSize="lg"
            autoComplete="current-password"
            placeholder="******"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </FormField>

        <div className="-mt-2 flex flex-row justify-between">
          <div>
            <input type="checkbox" id="login-remember" />
            <label htmlFor="login-remember" className="text-sm font-medium pl-2">
              Remember for 30 days
            </label>
          </div>
          <Link
            href="/forgot-password"
            className="text-sm font-medium text-action underline-offset-4 hover:underline"
          >
            Forgot password
          </Link>
        </div>

        {formError ? (
          <AuthAlert variant="error">{formError}</AuthAlert>
        ) : null}

        <Button
          type="submit"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          loadingText="Logging in"
        >
          Confirm
        </Button>
      </form>
    </AuthShell>
  );
}
