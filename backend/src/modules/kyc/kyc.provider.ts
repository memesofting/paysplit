export const KYC_STATUSES = [
  "PENDING",
  "PROCESSING",
  "IN_REVIEW",
  "VERIFIED",
  "REJECTED",
  "EXPIRED",
  "FAILED",
] as const;

export type NormalizedKycStatus = (typeof KYC_STATUSES)[number];

export type StartKycInput = {
  userId: string;
  callbackUrl?: string;
};

export type StartKycResult = {
  providerReference: string;
  verificationUrl: string;
  providerStatus: string;
  status: NormalizedKycStatus;
};

export type ProviderStatusResult = {
  providerReference: string;
  providerStatus: string;
  status: NormalizedKycStatus;
  vendorData: string | undefined;
};

export type ProviderWebhookHeaders = {
  signatureV2: string | undefined;
  signatureV2Previous: string | undefined;
  signature: string | undefined;
  signaturePrevious: string | undefined;
  timestamp: string | undefined;
};

export type ProviderWebhookEvent = {
  eventId: string;
  eventType: string;
  providerReference: string | undefined;
  vendorData: string | undefined;
  providerStatus: string | undefined;
  status: NormalizedKycStatus | null;
  providerCreatedAt: Date;
  safePayload: Record<string, unknown>;
};

export type ProviderRequestErrorOptions = {
  statusCode?: number;
  code?: string;
  requestId?: string;
  cause?: unknown;
};

/**
 * Normalized upstream error. Provider response bodies are deliberately not
 * included because they may contain identity data.
 */
export class ProviderRequestError extends Error {
  readonly statusCode: number | undefined;
  readonly code: string | undefined;
  readonly requestId: string | undefined;

  constructor(message: string, options: ProviderRequestErrorOptions = {}) {
    super(
      message,
      options.cause === undefined ? undefined : { cause: options.cause },
    );
    this.name = "ProviderRequestError";
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.requestId = options.requestId;
  }
}

export type WebhookProviderErrorKind =
  | "invalid_signature"
  | "invalid_payload";

export class WebhookProviderError extends Error {
  readonly kind: WebhookProviderErrorKind;

  constructor(kind: WebhookProviderErrorKind, message: string) {
    super(message);
    this.name = "WebhookProviderError";
    this.kind = kind;
  }
}

/**
 * Small provider-agnostic verification interface. Didit-specific HTTP,
 * signature verification and payload mapping stay in the integration layer.
 */
export interface VerificationProvider {
  startKyc(input: StartKycInput): Promise<StartKycResult>;
  getStatus(providerReference: string): Promise<ProviderStatusResult>;
  handleWebhook(input: {
    rawBody: Buffer;
    headers: ProviderWebhookHeaders;
  }): Promise<ProviderWebhookEvent>;
}
