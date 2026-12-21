import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/db.js";
import { diditProvider } from "../../integrations/didit/didit.adapter.js";
import { requestVirtualAccount } from "../payments/payment.service.js";
import { ProviderRequestError, type NormalizedKycStatus, type ProviderWebhookEvent, type ProviderWebhookHeaders } from "./kyc.provider.js";
import { safeKycStartSelect, safeKycStatusSelect, type SafeKycStart, type SafeKycStatus } from "./kyc.types.js";

const ACTIVE_KYC_STATUSES = ["PENDING", "PROCESSING", "IN_REVIEW"] as const;
const SUPPORTED_WEBHOOK_TYPES = new Set(["status.updated", "data.updated"]);

export class KycAlreadyVerifiedError extends Error {
  constructor() {
    super("KYC is already verified for this user.");
    this.name = "KycAlreadyVerifiedError";
  }
}

export type StartKycVerificationResult = {
  kyc: SafeKycStart;
  created: boolean;
};

export type DiditWebhookResult = {
  outcome: "processed" | "duplicate" | "ignored";
  status: NormalizedKycStatus | null;
  reason: string | null;
};

export type ProcessDiditWebhookInput = {
  rawBody: Buffer;
  headers: ProviderWebhookHeaders;
};

function isActiveStatus(status: string): boolean {
  return (ACTIVE_KYC_STATUSES as readonly string[]).includes(status);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function getLatestKycStatus(userId: string): Promise<SafeKycStatus | null> {
  return prisma.kYCVerification.findFirst({
    where: {
      userId,
    },
    orderBy: {
      createdAt: "desc",
    },
    select: safeKycStatusSelect,
  });
}

export async function startKycVerification(userId: string): Promise<StartKycVerificationResult> {
  const existing = await prisma.kYCVerification.findFirst({
    where: {
      userId,
      provider: "DIDIT",
    },
    orderBy: {
      createdAt: "desc",
    },
    select: safeKycStartSelect,
  });

  if (existing?.status === "VERIFIED") {
    throw new KycAlreadyVerifiedError();
  }

  if (
    existing &&
    isActiveStatus(existing.status) &&
    existing.verificationUrl
  ) {
    return {
      kyc: existing,
      created: false,
    };
  }

  const providerSession = await diditProvider.startKyc({ userId });
  const now = new Date();

  try {
    const created = await prisma.kYCVerification.create({
      data: {
        userId,
        provider: "DIDIT",
        providerReference: providerSession.providerReference,
        providerStatus: providerSession.providerStatus,
        verificationUrl: providerSession.verificationUrl,
        verificationType: "IDENTITY",
        status: providerSession.status,
        submittedAt: now,
      },
      select: safeKycStartSelect,
    });

    return {
      kyc: created,
      created: true,
    };
  } catch (error: unknown) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }

    const existingByReference = await prisma.kYCVerification.findUnique({
      where: {
        provider_providerReference: {
          provider: "DIDIT",
          providerReference: providerSession.providerReference,
        },
      },
      select: {
        ...safeKycStartSelect,
        userId: true,
      },
    });

    if (!existingByReference) {
      throw error;
    }

    if (existingByReference.userId !== userId) {
      throw new ProviderRequestError(
        "The identity provider returned a session owned by another user.",
      );
    }

    const { userId: _ownerId, ...kyc } = existingByReference;
    const updated = await prisma.kYCVerification.update({
      where: {
        id: kyc.id,
      },
      data: {
        providerStatus: providerSession.providerStatus,
        verificationUrl: providerSession.verificationUrl,
      },
      select: safeKycStartSelect,
    });

    return {
      kyc: updated,
      created: false,
    };
  }
}

async function recordWebhookEvent(transaction: Prisma.TransactionClient, event: ProviderWebhookEvent, 
  status: "PROCESSED" | "FAILED",
  failureReason: string | null): Promise<void> {
  await transaction.webhookEvent.create({
    data: {
      provider: "DIDIT",
      providerEventId: event.eventId,
      eventType: event.eventType,
      payload: event.safePayload as Prisma.InputJsonValue,
      status,
      processingAttempts: 1,
      processedAt: new Date(),
      failureReason,
    },
  });
}

export async function processDiditWebhook(input: ProcessDiditWebhookInput): Promise<DiditWebhookResult> {
  // Signature verification happens inside the provider adapter before the
  // payload is trusted or any database write is attempted.
  const event = await diditProvider.handleWebhook(input);

  let verifiedUserId: string | null = null;
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const duplicate = await transaction.webhookEvent.findUnique({
        where: {
          provider_providerEventId: {
            provider: "DIDIT",
            providerEventId: event.eventId,
          },
        },
        select: {
          id: true,
        },
      });

      if (duplicate) {
        return {
          outcome: "duplicate" as const,
          status: null,
          reason: "Duplicate webhook event.",
        };
      }

      if (!SUPPORTED_WEBHOOK_TYPES.has(event.eventType)) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Unsupported Didit webhook event type.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Unsupported webhook event type.",
        };
      }

      if (!event.providerReference || !event.providerStatus) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Webhook did not include a session reference and status.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Missing session reference or status.",
        };
      }

      const kyc = await transaction.kYCVerification.findUnique({
        where: {
          provider_providerReference: {
            provider: "DIDIT",
            providerReference: event.providerReference,
          },
        },
        select: {
          id: true,
          userId: true,
          status: true,
          verifiedAt: true,
          lastProviderEventAt: true,
        },
      });

      if (!kyc) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Unknown Didit KYC session.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Unknown KYC session.",
        };
      }

      if (event.vendorData && event.vendorData !== kyc.userId) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Webhook vendor_data did not match the KYC session owner.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Webhook user mismatch.",
        };
      }

      if (
        kyc.lastProviderEventAt &&
        event.providerCreatedAt < kyc.lastProviderEventAt
      ) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Older Didit webhook event ignored.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Older webhook event.",
        };
      }

      if (!event.status) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Unmapped Didit verification status.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Unmapped provider status.",
        };
      }

      const now = new Date();
      const failureReason =
        event.status === "REJECTED"
          ? "Didit declined the verification."
          : event.status === "EXPIRED"
            ? "The Didit verification session expired."
            : event.status === "FAILED"
              ? "Didit reported a failed verification."
              : null;

      const updateData: Prisma.KYCVerificationUpdateInput = {
        status: event.status,
        providerStatus: event.providerStatus,
        lastProviderEventAt: event.providerCreatedAt,
        failureReason,
      };

      const kycBecameVerified =
        event.status === "VERIFIED" && kyc.status !== "VERIFIED";

      if (kycBecameVerified) {
        verifiedUserId = kyc.userId;
      }

      if (event.status === "VERIFIED") {
        updateData.verifiedAt =
          kyc.status === "VERIFIED" ? (kyc.verifiedAt ?? now) : now;
      }

      // Conditional update closes the concurrent-delivery race: if a newer
      // event committed while this transaction was reading, the older event
      // cannot overwrite it.
      const updateResult = await transaction.kYCVerification.updateMany({
        where: {
          id: kyc.id,
          OR: [
            { lastProviderEventAt: null },
            { lastProviderEventAt: { lte: event.providerCreatedAt } },
          ],
        },
        data: updateData,
      });

      if (updateResult.count === 0) {
        await recordWebhookEvent(
          transaction,
          event,
          "PROCESSED",
          "Older Didit webhook event ignored.",
        );

        return {
          outcome: "ignored" as const,
          status: null,
          reason: "Older webhook event.",
        };
      }

      await recordWebhookEvent(transaction, event, "PROCESSED", null);

      return {
        outcome: "processed" as const,
        status: event.status,
        reason: null,
      };
    });

    // Auto-provision collection account after KYC verification succeeds.
    // This runs outside the transaction so provider calls don't lock DB rows.
    if (result.outcome === "processed" && result.status === "VERIFIED") {
      try {
        if (verifiedUserId) {
          await requestVirtualAccount(verifiedUserId);
        }
      } catch (provError) {
        console.error("Auto-provisioning failed after KYC verification:", provError);
        // Do not fail the webhook; provisioning can retry later.
      }
    }

    console.info(
      `Didit webhook ${result.outcome}: event=${event.eventId} type=${event.eventType} status=${event.providerStatus ?? "none"}`,
    );

    return result;
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      console.info(
        `Didit webhook duplicate: event=${event.eventId} type=${event.eventType}`,
      );

      return {
        outcome: "duplicate",
        status: null,
        reason: "Duplicate webhook event.",
      };
    }

    throw error;
  }
}
