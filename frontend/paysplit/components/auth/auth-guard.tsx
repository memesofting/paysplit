"use client";

import { useEffect, type ReactNode } from "react";

import { usePathname, useRouter } from "next/navigation";

import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { postAuthDestination } from "@/lib/auth/redirects";

import { useAuth } from "./auth-provider";
import Image from "next/image";

export function AuthLoadingScreen({
  label = "Checking your session…",
}: {
  label?: string;
}) {
  return (
    <main
      aria-busy="true"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-16 text-center"
    >
      {/* <Logo size="md" /> */}
      <Image src="/paysplit logo.png" width={25} height={25} alt="logo"/>
      <Spinner size="lg" />
      <p role="status" className="text-sm text-ink-muted">
        {label}
      </p>
    </main>
  );
}

function AuthSessionError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void | Promise<unknown>;
}) {
  return (
    <main className="flex flex-1 items-center justify-center bg-surface-subtle px-4 py-16 sm:px-6">
      <Card className="w-full max-w-md" variant="elevated">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <Logo size="sm" />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-semibold text-primary-850">
              We couldn&apos;t check your session
            </h1>
            <p className="text-sm text-ink-muted">{message}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button onClick={() => void onRetry()}>Try again</Button>
            <ButtonLink href="/login" variant="outline">
              Go to sign in
            </ButtonLink>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

/**
 * Protects a route that requires a real backend session. If the session is
 * unverified, protected app routes send the user back to the verification
 * step instead of pretending the account is ready.
 */
export function RequireAuth({
  children,
  requireVerified = false,
}: {
  children: ReactNode;
  requireVerified?: boolean;
}) {
  const { status, user, sessionError, refresh } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated" && !sessionError) {
      const next = `${pathname}${window.location.search}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
      return;
    }

    if (
      status === "authenticated" &&
      requireVerified &&
      user &&
      !user.emailVerified
    ) {
      router.replace(`/verify-email?email=${encodeURIComponent(user.email)}`);
    }
  }, [status, user, requireVerified, sessionError, router, pathname]);

  if (status === "loading") {
    return <AuthLoadingScreen label="Checking your session…" />;
  }

  if (status === "unauthenticated") {
    if (sessionError) {
      return <AuthSessionError message={sessionError} onRetry={refresh} />;
    }
    return <AuthLoadingScreen label="Redirecting to sign in…" />;
  }

  if (!user) {
    return <AuthLoadingScreen label="Checking your session…" />;
  }

  if (requireVerified && !user.emailVerified) {
    return <AuthLoadingScreen label="Verify your email to continue…" />;
  }

  return <>{children}</>;
}

/**
 * Public auth pages redirect an already signed-in visitor to the correct next
 * step, while still rendering for signed-out visitors.
 */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated" && user) {
      const params = new URLSearchParams(window.location.search);
      router.replace(postAuthDestination(user, params.get("next")));
    }
  }, [status, user, router]);

  if (status === "loading") {
    return <AuthLoadingScreen label="Checking your session…" />;
  }

  if (status === "authenticated" && user) {
    return <AuthLoadingScreen label="Redirecting…" />;
  }

  return <>{children}</>;
}
