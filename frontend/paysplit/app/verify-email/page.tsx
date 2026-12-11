import { Suspense } from "react";

import { AuthLoadingScreen } from "@/components/auth/auth-guard";

import { VerifyEmailGate } from "./verify-email-gate";

export const metadata = {
  title: "Verify your email",
};

export default function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<AuthLoadingScreen label="Loading verification…" />}>
      <VerifyEmailGate searchParams={searchParams} />
    </Suspense>
  );
}
