import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export type StatusTone =
  | "success"
  | "warning"
  | "error"
  | "info"
  | "pending"
  | "neutral";

const statusToneClasses: Record<
  StatusTone,
  { pill: string; dot: string }
> = {
  success: {
    pill: "border-success/25 bg-success-soft text-ink-secondary",
    dot: "bg-success",
  },
  warning: {
    pill: "border-warning/30 bg-warning-soft text-ink-secondary",
    dot: "bg-warning",
  },
  error: {
    pill: "border-error/25 bg-error-soft text-ink-secondary",
    dot: "bg-error",
  },
  info: {
    pill: "border-info/25 bg-info-soft text-ink-secondary",
    dot: "bg-info",
  },
  pending: {
    pill: "border-gray-200 bg-gray-50 text-ink-secondary",
    dot: "bg-gray-400",
  },
  neutral: {
    pill: "border-border bg-surface-subtle text-ink-secondary",
    dot: "bg-gray-500",
  },
};

export type StatusIndicatorProps = {
  tone?: StatusTone;
  children: ReactNode;
  size?: "sm" | "md";
  showDot?: boolean;
  pulse?: boolean;
  className?: string;
};

/**
 * A compact status pill. Tone is communicated by a dot and a soft background,
 * while the label stays in a high-contrast ink colour. Always pass the real
 * backend status, never a guessed success state.
 */
export function StatusIndicator({
  tone = "neutral",
  children,
  size = "sm",
  showDot = true,
  pulse = false,
  className,
}: StatusIndicatorProps) {
  const classes = statusToneClasses[tone];

  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-pill border font-medium",
        size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
        classes.pill,
        className,
      )}
    >
      {showDot ? (
        <span className="relative flex size-1.5">
          {pulse ? (
            <span
              className={cn(
                "absolute inline-flex size-full animate-ping rounded-full opacity-60",
                classes.dot,
              )}
            />
          ) : null}
          <span
            className={cn("relative inline-flex size-1.5 rounded-full", classes.dot)}
          />
        </span>
      ) : null}
      {children}
    </span>
  );
}
