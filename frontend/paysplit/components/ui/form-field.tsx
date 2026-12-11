import {
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

import { cn } from "@/lib/utils/cn";

export type FormFieldProps = {
  id: string;
  label: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  labelClassName?: string;
  hintClassName?: string;
  errorClassName?: string;
};

export type FormLabelProps = {
  htmlFor: string;
  children: ReactNode;
  required?: boolean;
  disabled?: boolean;
  className?: string;
};

export function FormLabel({
  htmlFor,
  children,
  required = false,
  disabled = false,
  className,
}: FormLabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn(
        "text-sm font-medium",
        disabled ? "text-gray-400" : "text-ink-secondary",
        className,
      )}
    >
      {children}
      {required ? (
        <>
          <span aria-hidden="true" className="ml-0.5 text-error">
            *
          </span>
          <span className="sr-only"> (required)</span>
        </>
      ) : null}
    </label>
  );
}

export function FormHint({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p id={id} className={cn("text-xs text-ink-muted", className)}>
      {children}
    </p>
  );
}

export function FormError({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      id={id}
      role="alert"
      className={cn("text-xs font-medium text-error-strong", className)}
    >
      {children}
    </p>
  );
}

type DescribedControlProps = {
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
  "aria-required"?: boolean;
  required?: boolean;
  disabled?: boolean;
};

/**
 * Wraps a single form control with a label, optional hint and validation
 * message. The child control receives the accessibility wiring automatically,
 * while backend field errors can be passed through `error`.
 */
export function FormField({
  id,
  label,
  children,
  hint,
  error,
  required = false,
  disabled = false,
  className,
  labelClassName,
  hintClassName,
  errorClassName,
}: FormFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const generatedDescribedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  let control = children;

  if (isValidElement(children)) {
    const child = children as ReactElement<DescribedControlProps>;
    const existingDescribedBy =
      typeof child.props["aria-describedby"] === "string"
        ? child.props["aria-describedby"]
        : undefined;

    control = cloneElement(child, {
      "aria-describedby":
        [existingDescribedBy, generatedDescribedBy].filter(Boolean).join(" ") || undefined,
      ...(error ? { "aria-invalid": true } : {}),
      ...(required ? { required: true, "aria-required": true } : {}),
      ...(disabled ? { disabled: true } : {}),
    });
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <FormLabel
        htmlFor={id}
        required={required}
        disabled={disabled}
        className={labelClassName}
      >
        {label}
      </FormLabel>
      {control}
      {hint ? (
        <FormHint id={hintId} className={hintClassName}>
          {hint}
        </FormHint>
      ) : null}
      {error ? (
        <FormError id={errorId} className={errorClassName}>
          {error}
        </FormError>
      ) : null}
    </div>
  );
}
