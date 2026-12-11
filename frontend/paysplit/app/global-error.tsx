"use client";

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

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest = getErrorDigest(error);

  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-surface px-4 py-16 text-ink">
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
                PaySplit couldn&apos;t start
              </h1>
              <p className="text-sm text-ink-muted">
                A critical error occurred. Reload the page to try again.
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
      </body>
    </html>
  );
}
