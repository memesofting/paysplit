"use client";

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils/cn";

export type InputSize = "sm" | "md" | "lg";
export type InputStatus = "default" | "success" | "warning" | "error" | "info";

export const inputBaseClasses =
  "w-full rounded-md border bg-surface text-ink shadow-xs transition-colors placeholder:text-gray-500 focus-visible:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-50 disabled:text-gray-400 disabled:shadow-none aria-invalid:border-error aria-invalid:focus:ring-error/20";

export const inputSizeClasses: Record<InputSize, string> = {
  sm: "h-(--input-height-sm) px-3 text-sm",
  md: "h-(--input-height-md) px-3.5 text-base",
  lg: "h-(--input-height-lg) px-3.5 text-base",
};

export const inputStatusClasses: Record<InputStatus, string> = {
  default:
    "border-field-border hover:border-field-border-hover focus:border-action focus:ring-action/20",
  success: "border-success focus:border-success focus:ring-success/25",
  warning: "border-warning focus:border-warning focus:ring-warning/25",
  error: "border-error focus:border-error focus:ring-error/20",
  info: "border-info focus:border-info focus:ring-info/20",
};

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  inputSize?: InputSize;
  status?: InputStatus;
  invalid?: boolean;
  startAdornment?: ReactNode;
  endAdornment?: ReactNode;
  containerClassName?: string;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    inputSize = "lg",
    status = "default",
    invalid,
    startAdornment,
    endAdornment,
    className,
    containerClassName,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const isInvalid = invalid ?? status === "error";

  return (
    <div className={cn("relative w-full", containerClassName)}>
      {startAdornment ? (
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-gray-500">
          {startAdornment}
        </span>
      ) : null}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={isInvalid || undefined}
        className={cn(
          inputBaseClasses,
          inputSizeClasses[inputSize],
          inputStatusClasses[status],
          startAdornment ? "pl-10" : undefined,
          endAdornment ? "pr-11" : undefined,
          className,
        )}
        {...props}
      />
      {endAdornment ? (
        <span className="absolute inset-y-0 right-1.5 flex items-center">
          {endAdornment}
        </span>
      ) : null}
    </div>
  );
});
