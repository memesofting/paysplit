"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { ButtonLink } from "@/components/ui/button-link";
import { StatusIndicator } from "@/components/ui/status-indicator";
import { Spinner } from "@/components/ui/spinner";
import { isKycActiveStatus, useKycStatus } from "@/lib/hooks/use-kyc-status";
import type { KycStatus } from "@/lib/api/types";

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
 * KYC result screen. It shows the latest backend status (never a
 * browser-redirect guess) for pending, verified, rejected, failed and
 * expired outcomes.
 */
export function KycResultContent() {
  const { state } = useKycStatus();
  const { user } = useAuth();

  const footer = user ? (
    <>
      Signed in as{" "}
      <span className="font-medium text-ink">{user.email}</span>
    </>
  ) : undefined;

  if (state.phase === "loading") {
    return (
      <AuthShell
        title="Identity verification result"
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
        title="Identity verification result"
        description="Your identity verification result"
        footer={footer}
      >
        <AuthAlert variant="error">{state.message}</AuthAlert>
      </AuthShell>
    );
  }

  const status = state.status;
  const currentStatus: KycStatus = status.status;
  const failureMessage = terminalFailureMessage(currentStatus);

  return (
    <AuthShell
      title="Identity verification result"
      description="The latest backend KYC status."
      footer={footer}
    >
      {currentStatus === "NOT_STARTED" ? (
        <AuthAlert variant="info">
          No identity verification has been started yet.
        </AuthAlert>
      ) : null}

      {isKycActiveStatus(currentStatus) ? (
        <>
          <StatusIndicator tone="pending" pulse showDot>
            {currentStatus}
          </StatusIndicator>
          <AuthAlert variant="info">
            Your identity verification is in progress. Complete the hosted
            verification in the provider tab, then return here to refresh
            the result.
          </AuthAlert>
        </>
      ) : null}

      {currentStatus === "VERIFIED" ? (
        <>
          <AuthAlert variant="success">
            Your identity has been verified.
          </AuthAlert>
          <StatusIndicator tone="success" showDot>
            VERIFIED
          </StatusIndicator>
        </>
      ) : null}

      {failureMessage ? (
        <>
          <AuthAlert variant="error">{failureMessage}</AuthAlert>
          <ButtonLink href="/onboarding/kyc" variant="primary" size="lg" fullWidth>
            Go to identity verification
          </ButtonLink>
        </>
      ) : null}
    </AuthShell>
  );
}
