import { cn } from "@/lib/utils/cn";

type SpinnerSize = "sm" | "md" | "lg";

const spinnerSizeClasses: Record<SpinnerSize, string> = {
  sm: "size-4",
  md: "size-6",
  lg: "size-8",
};

export type SpinnerProps = {
  size?: SpinnerSize;
  className?: string;
  /** Provide a visible-to-screen-readers label when the spinner stands alone. */
  label?: string;
};

export function Spinner({ size = "md", className, label }: SpinnerProps) {
  return (
    <span
      className={cn("inline-flex items-center justify-center text-action", className)}
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className={cn("animate-spin", spinnerSizeClasses[size])}
        aria-hidden="true"
      >
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeWidth="3"
          opacity="0.2"
        />
        <path
          d="M21 12a9 9 0 0 0-9-9"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("block animate-pulse rounded-md bg-gray-100", className)}
    />
  );
}
