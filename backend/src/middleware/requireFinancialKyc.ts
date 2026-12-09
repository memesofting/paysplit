import type { NextFunction, Request, Response } from "express";
import { prisma } from "../config/db.js";

const AUTHENTICATION_REQUIRED = "Authentication required.";

/**
 * Reusable guard for money-moving operations. It must be added explicitly to a
 * route; it is never applied globally.
 *
 * Requirements:
 * - authenticated session
 * - verified email address
 * - latest KYC record is VERIFIED
 */
export async function requireFinancialKyc(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.auth) {
      res.status(401).json({
        status: "error",
        message: AUTHENTICATION_REQUIRED,
      });
      return;
    }

    if (!req.auth.user.emailVerified) {
      res.status(403).json({
        status: "error",
        code: "EMAIL_NOT_VERIFIED",
        message: "Verify your email address before performing this operation.",
      });
      return;
    }

    const latestKyc = await prisma.kYCVerification.findFirst({
      where: {
        userId: req.auth.user.id,
      },
      orderBy: {
        createdAt: "desc",
      },
      select: {
        status: true,
      },
    });

    if (!latestKyc || latestKyc.status !== "VERIFIED") {
      res.status(403).json({
        status: "error",
        code: "KYC_VERIFICATION_REQUIRED",
        message: "Complete identity verification before performing this operation.",
      });
      return;
    }

    next();
  } catch (error: unknown) {
    console.error("Financial KYC guard error:", error);

    res.status(500).json({
      status: "error",
      message: "Unable to verify financial operation eligibility.",
    });
  }
}
