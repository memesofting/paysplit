import type { ReactNode } from "react";

import Image from "next/image";
import { cn } from "@/lib/utils/cn";

export type AuthShellProps = {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

/**
 * Shared auth surface: full-bleed on mobile, a centred card on desktop. This
 * mirrors the supplied Figma auth frames without inventing new visual chrome.
 */
export function AuthShell({
  title,
  description,
  children,
  footer,
  className,
}: AuthShellProps) {
  return (
    <main className="flex flex-1 flex-col bg-surface sm:items-center sm:justify-center sm:bg-surface-subtle sm:px-6 sm:py-12">
      <div className="flex w-full flex-1 flex-col sm:max-w-md sm:flex-none">
        <div
          className={cn(
            "flex flex-1 flex-col gap-6 px-5 py-8 sm:flex-none sm:rounded-2xl sm:border sm:border-border sm:bg-surface sm:p-8 sm:shadow-sm",
            className,
          )}
        >
          <div className="flex flex-col items-center gap-4 text-center">
            <Image src="/paysplit logo-black.png" width={40} height={40} alt="logo"/>
            <div className="flex flex-col gap-1.5">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
                {title}
              </h1>
              {description ? (
                <p className="text-sm leading-6 text-ink-muted">{description}</p>
              ) : null}
            </div>
          </div>

          {children}

          {footer ? (
            <div className="text-center text-sm text-ink-muted">{footer}</div>
          ) : null}
        </div>
      </div>
    </main>
  );
}

export type AuthAlertVariant = "error" | "success" | "info" | "warning";

const alertClasses: Record<AuthAlertVariant, string> = {
  error: "border-error/30 bg-error-soft text-error-strong",
  success: "border-success/30 bg-success-soft text-success-strong",
  info: "border-info/20 bg-info-soft text-info-strong",
  warning: "border-warning/40 bg-warning-soft text-warning-strong",
};

export function AuthAlert({
  variant = "info",
  children,
  className,
}: {
  variant?: AuthAlertVariant;
  children: ReactNode;
  className?: string;
}) {
  const isAlert = variant === "error" || variant === "warning";

  return (
    <div
      role={isAlert ? "alert" : "status"}
      className={cn(
        "rounded-lg border px-3.5 py-3 text-sm leading-5",
        alertClasses[variant],
        className,
      )}
    >
      {children}
    </div>
  );
}
