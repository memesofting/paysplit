export type ApiFieldErrors = Record<string, string>;

export type ApiErrorInit = {
  status: number;
  message: string;
  code?: string;
  fieldErrors?: ApiFieldErrors;
};

/**
 * Normalised error shape for every API call. Components can rely on
 * `status`, `code`, `message` and `fieldErrors` without knowing how the
 * backend or network transport failed.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly fieldErrors?: ApiFieldErrors;

  constructor({ status, message, code, fieldErrors }: ApiErrorInit) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  hasFieldError(field: string): boolean {
    return Boolean(this.fieldErrors?.[field]);
  }
}

export function apiErrorMessageForStatus(status: number): string {
  switch (status) {
    case 400:
      return "Some of the submitted details are invalid.";
    case 401:
      return "Your session has expired. Please sign in again.";
    case 403:
      return "You don't have permission to do that.";
    case 404:
      return "We couldn't find what you were looking for.";
    case 409:
      return "That action conflicts with the current state. Please refresh and try again.";
    case 422:
      return "Some required details are missing.";
    case 429:
      return "Too many requests. Please wait a moment and try again.";
    case 502:
      return "The external provider is temporarily unavailable. Please try again.";
    case 503:
      return "The service is temporarily unavailable. Please try again.";
    default:
      return status >= 500
        ? "The server ran into a problem. Please try again."
        : "Something went wrong. Please try again.";
  }
}
