import { Suspense } from "react";

import { AuthLoadingScreen } from "@/components/auth/auth-guard";

import { LoginGate } from "./login-gate";

export const metadata = {
  title: "Login",
};

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<AuthLoadingScreen label="Loading sign in…" />}>
      <LoginGate searchParams={searchParams} />
    </Suspense>
  );
}
