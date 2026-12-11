"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function getErrorDigest(error: unknown): string | null {
  if (
    error &&
    typeof error === "object" &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string"
  ) {
    return (error as { digest: string }).digest;
  }

  return null;
}

export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = getErrorDigest(error);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
      <Card className="w-full max-w-md" variant="elevated">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-error-soft text-error-strong">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-6"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7.5v5M12 16h.01" />
            </svg>
          </div>

          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-semibold text-primary-850">
              Something went wrong
            </h1>
            <p className="text-sm text-ink-muted">
              We couldn&apos;t load this page. Please try again. If the problem
              continues, contact support.
            </p>
          </div>

          {digest ? (
            <p className="rounded-md bg-surface-subtle px-3 py-1.5 font-mono text-xs text-ink-muted">
              Reference: {digest}
            </p>
          ) : null}

          <Button onClick={() => retry()}>Try again</Button>
        </CardContent>
      </Card>
    </main>
  );
}
