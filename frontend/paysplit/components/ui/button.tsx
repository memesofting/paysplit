import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";
import { Spinner } from "./spinner";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "text"
  | "ghost"
  | "destructive"
  | "link";

export type ButtonSize = "sm" | "md" | "lg" | "icon";

const buttonBaseClasses =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-action/40 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:shadow-none";

const buttonVariantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-action text-white shadow-xs hover:bg-action-hover active:bg-action-active disabled:bg-gray-200 disabled:text-gray-400",
  secondary:
    "border border-primary-100 bg-surface text-action shadow-xs hover:bg-primary-50 active:bg-primary-100 disabled:bg-gray-50 disabled:text-gray-400",
  outline:
    "border border-border-strong bg-surface text-ink shadow-xs hover:bg-gray-50 active:bg-gray-100 disabled:bg-gray-50 disabled:text-gray-400",
  text:
    "bg-transparent text-ink hover:bg-gray-100 active:bg-gray-200 disabled:bg-transparent disabled:text-gray-400",
  ghost:
    "bg-transparent text-ink-secondary hover:bg-gray-100 active:bg-gray-200 disabled:bg-transparent disabled:text-gray-400",
  destructive:
    "bg-error text-white shadow-xs hover:bg-error-strong active:bg-brand-red disabled:bg-gray-200 disabled:text-gray-400",
  link: "bg-transparent text-action underline-offset-4 hover:underline disabled:text-gray-400",
};

const buttonSizeClasses: Record<ButtonSize, string> = {
  sm: "h-(--button-height-sm) px-4 text-sm",
  md: "h-(--button-height-md) px-5 text-base",
  lg: "h-(--button-height-lg) px-[18px] text-base",
  icon: "size-12 p-0",
};

export type ButtonStyleOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
};

export function buttonStyles({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(
    buttonBaseClasses,
    buttonVariantClasses[variant],
    buttonSizeClasses[size],
    fullWidth && "w-full",
    className,
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  ButtonStyleOptions & {
    isLoading?: boolean;
    loadingText?: string;
    leftIcon?: ReactNode;
    rightIcon?: ReactNode;
  };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    fullWidth = false,
    className,
    isLoading = false,
    loadingText,
    leftIcon,
    rightIcon,
    disabled,
    type = "button",
    children,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={buttonStyles({ variant, size, fullWidth, className })}
      {...props}
    >
      {isLoading ? <Spinner size="sm" className="text-current" /> : leftIcon}
      <span>{isLoading && loadingText ? loadingText : children}</span>
      {!isLoading ? rightIcon : null}
    </button>
  );
});
