import { cn } from "@/lib/utils/cn";
import Image from "next/image";

type LogoSize = "sm" | "md" | "lg";
type LogoTone = "default" | "inverse";

const logoSizeClasses: Record<LogoSize, { mark: string; wordmark: string }> = {
  sm: { mark: "size-6", wordmark: "text-sm" },
  md: { mark: "size-[30px]", wordmark: "text-base" },
  lg: { mark: "size-9", wordmark: "text-xl" },
};

export type LogoProps = {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
  showWordmark?: boolean;
  size?: LogoSize;
  tone?: LogoTone;
};

/**
 * PaySplit wordmark and the circular mark used in the supplied Figma brand
 * component. The mark is drawn with currentColor so it works on light and
 * inverse surfaces.
 */
export function Logo({
  className,
  markClassName,
  wordmarkClassName,
  showWordmark = true,
  size = "md",
  tone = "default",
}: LogoProps) {
  const classes = logoSizeClasses[size];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2.5",
        tone === "inverse" ? "text-white" : "text-ink",
        className,
      )}
      role={showWordmark ? undefined : "img"}
      aria-label={showWordmark ? undefined : "PaySplit"}
    >
      {/* <span
        aria-hidden="true"
        className={cn("inline-flex shrink-0 items-center justify-center", classes.mark, markClassName)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={cn(
            "size-full",
            tone === "inverse" ? "text-primary-100" : "text-action",
          )}
        >
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
          <path
            d="M5.5 18.5 18.5 5.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </span> */}
      <Image src="/paysplit-logo-blue.png" alt="PaySplit logo" width={32} height={32} />
      {showWordmark ? (
        <span
          className={cn(
            "font-sans font-semibold tracking-[-0.01em]",
            classes.wordmark,
            tone === "inverse" ? "text-white" : "text-primary-850",
            wordmarkClassName,
          )}
        >
          PaySplit
        </span>
      ) : null}
    </span>
  );
}
