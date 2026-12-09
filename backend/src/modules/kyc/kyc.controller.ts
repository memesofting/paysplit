import type { Request, Response } from "express";
import { ZodError } from "zod";
import {
  ProviderRequestError,
} from "./kyc.provider.js";
import {
  getLatestKycStatus,
  KycAlreadyVerifiedError,
  startKycVerification,
} from "./kyc.service.js";
import { startKycSchema } from "./kyc.validation.js";

const AUTHENTICATION_REQUIRED = "Authentication required.";
const START_PROVIDER_ERROR =
  "Unable to start identity verification at this time.";

function sendValidationError(res: Response, error: ZodError): void {
  res.status(400).json({
    status: "error",
    message: "Validation failed.",
    errors: error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  });
}

export async function startKycController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    if (!req.auth) {
      res.status(401).json({
        status: "error",
        message: AUTHENTICATION_REQUIRED,
      });
      return;
    }

    // Only an empty body is accepted. User identity always comes from the
    // server-side session, never from client input.
    startKycSchema.parse(req.body ?? {});

    const result = await startKycVerification(req.auth.user.id);

    res.status(result.created ? 201 : 200).json({
      status: "success",
      message: result.created
        ? "Identity verification session created."
        : "An active identity verification session already exists.",
      data: {
        kyc: result.kyc,
      },
    });
  } catch (error: unknown) {
    if (error instanceof ZodError) {
      sendValidationError(res, error);
      return;
    }

    if (error instanceof KycAlreadyVerifiedError) {
      res.status(409).json({
        status: "error",
        code: "KYC_ALREADY_VERIFIED",
        message: error.message,
      });
      return;
    }

    if (error instanceof ProviderRequestError) {
      // Never include provider response bodies or credentials in logs.
      console.error("Didit start KYC error:", {
        statusCode: error.statusCode,
        code: error.code,
        requestId: error.requestId,
        message: error.message,
      });

      res.status(502).json({
        status: "error",
        code: "KYC_PROVIDER_ERROR",
        message: START_PROVIDER_ERROR,
      });
      return;
    }

    console.error("Start KYC error:", error);

    res.status(500).json({
      status: "error",
      message: "An unexpected error occurred while starting identity verification.",
    });
  }
}

export async function getKycStatusController(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    if (!req.auth) {
      res.status(401).json({
        status: "error",
        message: AUTHENTICATION_REQUIRED,
      });
      return;
    }

    const kyc = await getLatestKycStatus(req.auth.user.id);

    if (!kyc) {
      res.status(200).json({
        status: "success",
        data: {
          status: "NOT_STARTED",
          isVerified: false,
          kyc: null,
        },
      });
      return;
    }

    res.status(200).json({
      status: "success",
      data: {
        status: kyc.status,
        isVerified: kyc.status === "VERIFIED",
        kyc,
      },
    });
  } catch (error: unknown) {
    console.error("Get KYC status error:", error);

    res.status(500).json({
      status: "error",
      message: "An unexpected error occurred while retrieving KYC status.",
    });
  }
}
