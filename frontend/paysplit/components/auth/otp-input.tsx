"use client";

import {
  useRef,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";

import { cn } from "@/lib/utils/cn";

export type OtpInputProps = {
  /** One entry per box: an empty string or a single digit. */
  value: string[];
  onChange: (value: string[]) => void;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  id?: string;
  ariaDescribedBy?: string;
  ariaLabel?: string;
};

function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Six-box verification code input. Supports numeric entry, automatic focus
 * movement, backspace navigation, arrow keys and pasting a full code.
 */
export function OtpInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  invalid = false,
  autoFocus = false,
  id,
  ariaDescribedBy,
  ariaLabel = "Six-digit verification code",
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  const digits = Array.from({ length }, (_, index) => value[index] ?? "");

  function focusBox(index: number) {
    const clamped = Math.max(0, Math.min(length - 1, index));
    const input = inputsRef.current[clamped];

    if (input) {
      input.focus();
      input.select();
    }
  }

  function setDigit(index: number, digit: string) {
    const next = [...digits];
    next[index] = digit.slice(0, 1);
    onChange(next);
  }

  function fillFrom(start: number, incoming: string) {
    const next = [...digits];
    const characters = incoming.slice(0, length - start).split("");

    characters.forEach((character, offset) => {
      next[start + offset] = character;
    });

    onChange(next);

    const nextEmpty = next.findIndex(
      (digit, index) => index >= start && digit === "",
    );

    focusBox(
      nextEmpty === -1 ? Math.min(start + characters.length, length - 1) : nextEmpty,
    );
  }

  function handleChange(index: number, event: ChangeEvent<HTMLInputElement>) {
    const incoming = onlyDigits(event.target.value);

    if (!incoming) {
      setDigit(index, "");
      return;
    }

    if (incoming.length > 1) {
      fillFrom(index, incoming);
      return;
    }

    setDigit(index, incoming);

    if (index < length - 1) {
      focusBox(index + 1);
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    switch (event.key) {
      case "Backspace": {
        event.preventDefault();

        if (digits[index]) {
          setDigit(index, "");
          return;
        }

        if (index > 0) {
          const next = [...digits];
          next[index - 1] = "";
          onChange(next);
          focusBox(index - 1);
        }
        return;
      }
      case "Delete": {
        if (digits[index]) {
          event.preventDefault();
          setDigit(index, "");
        }
        return;
      }
      case "ArrowLeft":
        event.preventDefault();
        focusBox(index - 1);
        return;
      case "ArrowRight":
        event.preventDefault();
        focusBox(index + 1);
        return;
      case "Home":
        event.preventDefault();
        focusBox(0);
        return;
      case "End":
        event.preventDefault();
        focusBox(length - 1);
        return;
      default:
        return;
    }
  }

  function handlePaste(index: number, event: ClipboardEvent<HTMLInputElement>) {
    const pasted = onlyDigits(event.clipboardData.getData("text"));

    if (!pasted) return;

    event.preventDefault();

    const start = pasted.length >= length ? 0 : index;
    fillFrom(start, pasted);
  }

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      aria-describedby={ariaDescribedBy}
      className="grid grid-cols-6 gap-2"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(element) => {
            inputsRef.current[index] = element;
          }}
          id={index === 0 ? id : undefined}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={autoFocus && index === 0}
          disabled={disabled}
          aria-label={`Digit ${index + 1} of ${length}`}
          aria-invalid={invalid || undefined}
          aria-describedby={index === 0 ? ariaDescribedBy : undefined}
          value={digit}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={(event) => handlePaste(index, event)}
          onFocus={(event) => event.currentTarget.select()}
          className={cn(
            "h-12 w-full min-w-0 rounded-lg border bg-surface text-center text-xl font-semibold text-ink shadow-xs transition-colors sm:h-14 sm:text-2xl",
            "focus:outline-none focus:ring-4",
            "disabled:cursor-not-allowed disabled:border-gray-200 disabled:bg-gray-50 disabled:text-gray-400 disabled:shadow-none",
            invalid
              ? "border-error focus:border-error focus:ring-error/20"
              : "border-field-border hover:border-field-border-hover focus:border-action focus:ring-action/20",
          )}
        />
      ))}
    </div>
  );
}
