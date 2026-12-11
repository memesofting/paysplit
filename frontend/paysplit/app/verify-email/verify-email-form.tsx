"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthLoadingScreen } from "@/components/auth/auth-guard";
import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { OtpInput } from "@/components/auth/otp-input";
import { Button } from "@/components/ui/button";
import { FormError, FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { authApi } from "@/lib/api";
import { ApiError } from "@/lib/api/error";
import {
  validateEmail,
  validateVerificationCode,
  type AuthFieldErrors,
} from "@/lib/validation/auth";

const CODE_LENGTH = 6;

function emptyCode(): string[] {
  return Array.from({ length: CODE_LENGTH }, () => "");
}

function formatCooldown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

export function VerifyEmailForm({
  initialEmail,
  delivery,
}: {
  initialEmail: string;
  delivery: "sent" | "failed" | null;
}) {
  const router = useRouter();
  const { status, user, refresh } = useAuth();
  const { toast } = useToast();

  const [email, setEmail] = useState(initialEmail);
  const [emailDraft, setEmailDraft] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [codeDigits, setCodeDigits] = useState<string[]>(emptyCode);
  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isContinuing, setIsContinuing] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [codeRequested, setCodeRequested] = useState(delivery === "sent");
  // The backend starts its resend cooldown when registration issues the code,
  // even if delivery failed, so the client waits the same window either way.
  const [cooldown, setCooldown] = useState(delivery ? 60 : 0);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  const sessionEmail =
    status === "authenticated" ? user?.email ?? "" : "";
  const activeEmail = sessionEmail || email;
  const codeIsComplete = codeDigits.every((digit) => /^\d$/.test(digit));

  useEffect(() => {
    if (cooldown <= 0) return;

    const timer = setTimeout(
      () => setCooldown((current) => Math.max(0, current - 1)),
      1000,
    );

    return () => clearTimeout(timer);
  }, [cooldown]);

  // Someone who is already verified does not need this page. A successful
  // verification in this session sets `completed`, which keeps the success
  // panel visible instead of redirecting immediately.
  useEffect(() => {
    if (!completed && status === "authenticated" && user?.emailVerified) {
      router.replace("/welcome");
    }
  }, [completed, status, user, router]);

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isVerifying || completed) return;

    const code = codeDigits.join("");
    const codeError = validateVerificationCode(code);

    if (codeError) {
      setFieldErrors({ code: codeError });
      return;
    }

    if (!activeEmail) {
      setFormError("Enter the email address you registered with.");
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsVerifying(true);

    try {
      await authApi.verifyEmail({
        email: activeEmail.trim().toLowerCase(),
        code,
      });

      setCompleted(true);
      setResendNotice(null);
      toast({
        title: "Email verified",
        description: "Your email address is now confirmed.",
        variant: "success",
      });

      if (status === "authenticated") {
        void refresh();
      }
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
      setIsVerifying(false);
    }
  }

  async function handleResend() {
    if (cooldown > 0 || isResending || isVerifying || !activeEmail) return;

    setIsResending(true);
    setFormError(null);
    setResendNotice(null);

    try {
      await authApi.resendVerification({
        email: activeEmail.trim().toLowerCase(),
      });

      setCooldown(60);
      setCodeRequested(true);
      setResendNotice(
        "If an account exists for that email and isn't verified yet, a new code is on its way.",
      );
      toast({
        title: "Verification code requested",
        description:
          "If the account still needs verification, a new code has been sent.",
        variant: "success",
      });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("We couldn't reach the server. Please try again.");
      }
    } finally {
      setIsResending(false);
    }
  }

  async function handleEmailRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSendingCode) return;

    const nextEmail = emailDraft.trim().toLowerCase();
    const validationError = validateEmail(nextEmail);

    setEmailError(validationError);

    if (validationError) return;

    setIsSendingCode(true);
    setFormError(null);
    setResendNotice(null);

    try {
      await authApi.resendVerification({ email: nextEmail });

      setEmail(nextEmail);
      setEmailDraft(nextEmail);
      setCooldown(60);
      setCodeRequested(true);
      setResendNotice(
        "If an account exists for that email and isn't verified yet, a new code is on its way.",
      );
      toast({
        title: "Verification code requested",
        description:
          "If the account still needs verification, a new code has been sent.",
        variant: "success",
      });
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("We couldn't reach the server. Please try again.");
      }
    } finally {
      setIsSendingCode(false);
    }
  }

  function handleChangeEmail() {
    setEmail("");
    setEmailDraft(activeEmail);
    setCodeDigits(emptyCode());
    setFieldErrors({});
    setFormError(null);
    setResendNotice(null);
    setCodeRequested(false);
    setCooldown(0);
  }

  async function handleContinue() {
    if (isContinuing) return;

    if (status === "authenticated") {
      setIsContinuing(true);

      try {
        const refreshed = await refresh();

        if (refreshed?.emailVerified) {
          router.replace("/welcome");
          return;
        }

        router.replace(
          `/login?verified=1&email=${encodeURIComponent(activeEmail)}`,
        );
      } finally {
        setIsContinuing(false);
      }

      return;
    }

    router.replace(`/login?verified=1&email=${encodeURIComponent(activeEmail)}`);
  }

  if (!activeEmail && status === "loading") {
    return <AuthLoadingScreen label="Checking your session…" />;
  }

  if (completed) {
    return (
      <AuthShell
        title="Email verified"
        description="Your email address is confirmed."
        footer={
          status === "authenticated" ? undefined : (
            <Link
              href="/login"
              className="font-medium text-action underline-offset-4 hover:underline"
            >
              Back to login
            </Link>
          )
        }
      >
        <AuthAlert variant="success">
          {status === "authenticated"
            ? "Your email is verified. Continue to see your next onboarding steps."
            : "You can now sign in and continue setting up your PaySplit account."}
        </AuthAlert>

        <Button
          size="lg"
          fullWidth
          onClick={() => void handleContinue()}
          isLoading={isContinuing}
          loadingText="Continuing"
        >
          {status === "authenticated"
            ? "Continue to your account"
            : "Continue to sign in"}
        </Button>
      </AuthShell>
    );
  }

  if (!activeEmail) {
    return (
      <AuthShell
        title="Check Your Email"
        description="Enter the email address you registered with and we'll send a six-digit verification code."
        footer={
          <>
            Already verified?{" "}
            <Link
              href="/login"
              className="font-medium text-action underline-offset-4 hover:underline"
            >
              Log in
            </Link>
          </>
        }
      >
        {formError ? <AuthAlert variant="error">{formError}</AuthAlert> : null}
        {resendNotice ? (
          <AuthAlert variant="info">{resendNotice}</AuthAlert>
        ) : null}

        <form
          onSubmit={handleEmailRequest}
          noValidate
          className="flex flex-col gap-5"
        >
          <FormField
            id="verify-email-address"
            label="Email Address"
            error={emailError}
            required
          >
            <Input
              id="verify-email-address"
              name="email"
              type="email"
              inputSize="lg"
              autoComplete="email"
              placeholder="e.g John@gmail.com"
              value={emailDraft}
              onChange={(event) => setEmailDraft(event.target.value)}
            />
          </FormField>

          <Button
            type="submit"
            size="lg"
            fullWidth
            isLoading={isSendingCode}
            loadingText="Sending code"
          >
            Send Code
          </Button>
        </form>
      </AuthShell>
    );
  }

  const deliveryFailed = delivery === "failed" && !codeRequested;

  const description = deliveryFailed
    ? `We couldn't deliver a code to ${activeEmail}.`
    : codeRequested || delivery === "sent"
      ? `We sent a six-digit code to ${activeEmail}.`
      : `Enter the six-digit code sent to ${activeEmail}.`;

  return (
    <AuthShell
      title="Check Your Email"
      description={description}
      footer={
        status === "authenticated" ? undefined : (
          <>
            Already verified?{" "}
            <Link
              href="/login"
              className="font-medium text-action underline-offset-4 hover:underline"
            >
              Log in
            </Link>
          </>
        )
      }
    >
      {deliveryFailed ? (
        <AuthAlert variant="warning">
          Your account was created, but we couldn&apos;t send the verification
          email. Request a new code below.
        </AuthAlert>
      ) : null}

      {resendNotice ? <AuthAlert variant="info">{resendNotice}</AuthAlert> : null}

      {formError ? <AuthAlert variant="error">{formError}</AuthAlert> : null}

      <form onSubmit={handleVerify} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-ink-secondary">
            Verification code
          </span>
          <OtpInput
            value={codeDigits}
            onChange={(next) => {
              setCodeDigits(next);
              setFieldErrors((current) => ({ ...current, code: "" }));
              setFormError(null);
            }}
            invalid={Boolean(fieldErrors.code)}
            disabled={isVerifying}
            ariaDescribedBy={
              fieldErrors.code ? "verify-code-error" : undefined
            }
            autoFocus
          />
          {fieldErrors.code ? (
            <FormError id="verify-code-error">{fieldErrors.code}</FormError>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          fullWidth
          isLoading={isVerifying}
          loadingText="Verifying"
          disabled={!codeIsComplete || isVerifying}
        >
          Verify Email
        </Button>
      </form>

      <div className="flex flex-col items-center gap-2 text-center text-sm text-ink-muted">
        {cooldown > 0 ? (
          <span>
            Didn&apos;t get a code? Resend in {formatCooldown(cooldown)}
          </span>
        ) : (
          <span>
            Didn&apos;t get a code?{" "}
            <button
              type="button"
              onClick={() => void handleResend()}
              disabled={isResending || isVerifying}
              className="font-medium text-action underline-offset-4 hover:underline disabled:text-gray-400"
            >
              {isResending ? "Sending code…" : "Click to resend"}
            </button>
          </span>
        )}

        {status !== "authenticated" ? (
          <button
            type="button"
            onClick={handleChangeEmail}
            className="text-xs font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            Use a different email
          </button>
        ) : null}
      </div>
    </AuthShell>
  );
}
