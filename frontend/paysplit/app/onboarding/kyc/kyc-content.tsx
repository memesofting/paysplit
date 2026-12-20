"use client";

import { useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent } from "@/components/ui/card";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { Spinner } from "@/components/ui/spinner";
import { kycApi } from "@/lib/api";
import { ApiError } from "@/lib/api/error";
import { isKycActiveStatus, useKycStatus } from "@/lib/hooks/use-kyc-status";
import type { KycStatus } from "@/lib/api/types";

const KYC_FLOW_STEPS = [
  {
    title: "Profile basics",
    description:
      "Phone, residence country and currency or region details are collected in the provider's hosted flow.",
  },
  {
    title: "Identity verification",
    description: "BVN, NIN or international ID capture is handled by the provider.",
  },
  {
    title: "Biometrics / liveness",
    description: "A liveness check or face capture is taken in the provider flow.",
  },
];

function KycFlowSteps() {
  return (
    <ol className="flex flex-col gap-3">
      {KYC_FLOW_STEPS.map((step, index) => (
        <li key={step.title} className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-50 text-sm font-semibold text-action"
          >
            {index + 1}
          </span>
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-ink">{step.title}</span>
            <span className="text-sm leading-5 text-ink-muted">
              {step.description}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}

function terminalFailureMessage(status: KycStatus): string | null {
  if (status === "REJECTED") {
    return "Your identity verification was rejected.";
  }
  if (status === "FAILED") {
    return "Your identity verification failed.";
  }
  if (status === "EXPIRED") {
    return "Your identity verification has expired.";
  }
  return null;
}

/**
 * KYC onboarding screen. The backend is the only source of truth for the
 * verification state: `GET /api/kyc/status` supplies the current status,
 * and `POST /api/kyc/start` is the only way to begin a hosted verification.
 * The user returns to PaySplit and the status is refreshed from the
 * backend; a browser redirect never marks KYC as verified.
 */
export function KycOnboardingContent() {
  const { state, load } = useKycStatus();
  const { user } = useAuth();
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [verificationOpened, setVerificationOpened] = useState(false);

  const footer = user ? (
    <>
      Signed in as{" "}
      <span className="font-medium text-ink">{user.email}</span>
    </>
  ) : undefined;

  async function handleStart() {
    if (isStarting) return;

    setIsStarting(true);
    setStartError(null);

    try {
      const started = await kycApi.start();
      const verificationUrl = started.kyc.verificationUrl ?? null;

      if (!verificationUrl) {
        setStartError(
          "The verification service did not return a hosted verification URL.",
        );
        return;
      }

      // The hosted flow opens in a new tab; PaySplit stays open so the
      // status can be refreshed from the backend when the user returns.
      window.open(verificationUrl, "_blank", "noopener,noreferrer");
      setVerificationOpened(true);
      load();
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setStartError(error.message);
      } else {
        setStartError("We couldn't start the verification. Please try again.");
      }
    } finally {
      setIsStarting(false);
    }
  }

  if (state.phase === "loading") {
    return (
      <AuthShell
        title="Identity verification"
        description="Checking your KYC status…"
        footer={footer}
      >
        <div className="flex items-center justify-center py-8">
          <Spinner size="lg" />
        </div>
      </AuthShell>
    );
  }

  if (state.phase === "error") {
    return (
      <AuthShell
        title="Identity verification"
        description="Your identity verification status could not be checked"
        footer={footer}
      >
        <AuthAlert variant="error">{state.message}</AuthAlert>
        <div className="flex flex-col gap-3">
          <Button size="lg" fullWidth onClick={() => load()}>
            Try again
          </Button>
        </div>
      </AuthShell>
    );
  }

  const status = state.status;
  const currentStatus: KycStatus = status.status;
  const kyc = status.kyc;

  if (currentStatus === "NOT_STARTED") {
    return (
      <AuthShell
        title="Identity verification"
        description="Your account is ready for identity verification."
        footer={footer}
      >
        <KycFlowSteps />
        <Card variant="outline">
          <CardContent className="flex flex-col gap-4 p-6">
            <h2 className="text-base font-semibold text-ink">
              Identity verification has not started
            </h2>
            <p className="text-sm leading-5 text-ink-muted">
              Start the provider-hosted verification to complete your
              profile basics, identity verification and liveness checks.
            </p>
            {startError ? <AuthAlert variant="error">{startError}</AuthAlert> : null}
            <Button
              type="button"
              size="lg"
              fullWidth
              isLoading={isStarting}
              loadingText="Starting verification"
              onClick={() => void handleStart()}
            >
              Start verification
            </Button>
            <p className="text-xs leading-5 text-ink-muted">
              The hosted verification opens in a new tab. PaySplit stays
              open so the status can be refreshed when you return.
            </p>
          </CardContent>
        </Card>
      </AuthShell>
    );
  }

  if (isKycActiveStatus(currentStatus)) {
    return (
      <AuthShell
        title="Identity verification"
        description="Your identity verification is in progress."
        footer={footer}
      >
        <KycFlowSteps />
        <StatusIndicator tone="pending" pulse showDot>
          {currentStatus}
        </StatusIndicator>
        <Card variant="outline">
          <CardContent className="flex flex-col gap-4 p-6">
            <h2 className="text-base font-semibold text-ink">
              Verification in progress ({currentStatus})
            </h2>
            <p className="text-sm leading-5 text-ink-muted">
              Complete the hosted verification in the provider tab, then
              return to this page. The status is refreshed automatically
              while the verification is active.
            </p>
          </CardContent>
        </Card>
        {verificationOpened ? (
          <AuthAlert variant="info">
            The verification was opened in a new tab. Complete it there and
            return to check the status.
          </AuthAlert>
        ) : null}
      </AuthShell>
    );
  }

  if (currentStatus === "VERIFIED") {
    return (
      <AuthShell
        title="Identity verification"
        description="Your identity verification is complete."
        footer={footer}
      >
        <KycFlowSteps />
        <AuthAlert variant="success">
          Your identity has been verified. The backend confirmed the
          verified status.
        </AuthAlert>
        <StatusIndicator tone="success" showDot>
          VERIFIED
        </StatusIndicator>
        <Card variant="outline">
          <CardContent className="flex flex-col gap-4 p-6">
            <h2 className="text-base font-semibold text-ink">
              Identity verification complete
            </h2>
            <p className="text-sm leading-5 text-ink-muted">
              Identity verification is complete. Money-moving features are
              available because the backend confirmed the verified status.
            </p>
          </CardContent>
        </Card>
        <ButtonLink href="/home" size="lg" fullWidth>
          Go to dashboard
        </ButtonLink>
      </AuthShell>
    );
  }

  const failureMessage = terminalFailureMessage(currentStatus);

  return (
    <AuthShell
      title="Identity verification"
      description="Your identity verification could not be completed."
      footer={footer}
    >
      <KycFlowSteps />
      {failureMessage ? <AuthAlert variant="error">{failureMessage}</AuthAlert> : null}
      {kyc?.failureReason ? (
        <p className="text-sm leading-5 text-ink-muted">
          Provider reason: {kyc.failureReason}
        </p>
      ) : null}
      <Button
        type="button"
        size="lg"
        fullWidth
        onClick={() => void handleStart()}
      >
        Start a new verification
      </Button>
      <p className="text-xs leading-5 text-ink-muted">
        Starting again creates a new verification session in the provider.
      </p>
    </AuthShell>
  );
}
