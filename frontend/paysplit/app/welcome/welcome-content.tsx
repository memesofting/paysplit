"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { useKycStatus } from "@/lib/hooks/use-kyc-status";
import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError } from "@/lib/api/error";

const NEXT_STEPS = [
  {
    title: "Profile & Identity Verification",
    description:
      "Biometric liveliness",
    badge: "Next stage",
  },
  {
    title: "Setup Checklist",
    description:
      "Income, wallets, and rules",
    badge: "After verification",
  },
];

/**
 * Account-creation success screen. It reports only what the backend has
 * actually confirmed: the account exists and the email address is verified.
 * KYC and setup have not been started, so they are shown as upcoming steps.
 */
export function WelcomeContent() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const { state: kycState, load } = useKycStatus();
  const isKycVerified = kycState.phase === "ready" && kycState.status.isVerified;

  async function handleLogout() {
    if (isLoggingOut) return;

    setIsLoggingOut(true);
    setError(null);

    try {
      await logout();
      router.replace("/login");
    } catch (logoutError: unknown) {
      setError(
        logoutError instanceof ApiError
          ? logoutError.message
          : "We couldn't sign you out. Please try again.",
      );
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <AuthShell
      title={`Welcome to PaySplit, ${user.firstName}`}
      description="Your account and security credentials are confirmed. Let's personalise your profile and set up your salary partitions in under 3 minutes."
      footer={
        <>
          Signed in as{" "}
          <span className="font-medium text-ink">{user.email}</span>
        </>
      }
    >
      <AuthAlert variant="success">
        Your account is ready.
      </AuthAlert>

      {error ? <AuthAlert variant="error">{error}</AuthAlert> : null}

      <ol className="flex flex-col gap-3">
        {NEXT_STEPS.map((step, index) => (
          <li key={step.title}>
            <Card variant="outline">
              <CardContent className="flex items-start gap-3 p-4">
                <span
                  aria-hidden="true"
                  className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-sm font-semibold text-action"
                >
                  {index + 1}
                </span>
                <div className="flex  flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-ink">
                      {step.title}
                    </h2>
                    <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                      {step.badge}
                    </span>
                  </div>
                  <p className="text-sm leading-5 text-ink-muted">
                    {step.description}
                  </p>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>

      {!isKycVerified && (
        <AuthAlert variant="info">
          Identity verification and the setup checklist are the next onboarding
          stage. Nothing has been submitted yet, and no identity check has been
          started.
        </AuthAlert>
      )}

      {!isKycVerified && (
        <div className="flex flex-row flex-wrap gap-3">
          <ButtonLink href="/onboarding/kyc" size="lg" fullWidth>
            Continue to KYC
          </ButtonLink>
        </div>
      )}

      <div className="flex flex-row flex-wrap gap-3">
        <ButtonLink href="/home" size="lg" fullWidth>
          Go to dashboard
        </ButtonLink>
        <Button
          type="button"
          size="lg"
          variant="outline"
          fullWidth
          onClick={() => void handleLogout()}
          isLoading={isLoggingOut}
          loadingText="Signing out"
        >
          Log out
        </Button>
      </div>
    </AuthShell>
  );
}
