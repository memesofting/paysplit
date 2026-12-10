import type { Request, Response } from "express";
import { PaystackRequestError } from "../../integrations/paystack/paystack.client.js";
import { PaymentServiceError, getVirtualAccount, requestVirtualAccount } from "./payment.service.js";

export async function requestVirtualAccountController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    res.status(401).json({ status: "error", message: "Authentication required." });
    return;
  }
  try {
    const result = await requestVirtualAccount(req.auth.user.id);
    const account = result.account;
    res.status(account.status === "ACTIVE" ? 200 : 202).json({
      status: "success",
      message: account.status === "ACTIVE" ? "Virtual account is ready." : "Virtual account assignment is pending provider confirmation.",
      data: { account: { accountNumber: account.accountNumber, bankName: account.bankName, accountName: account.accountName, currency: account.currency, status: account.status } },
    });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) {
      res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message });
      return;
    }
    if (error instanceof PaystackRequestError) {
      res.status(error.statusCode >= 500 ? 502 : 400).json({ status: "error", message: error.message });
      return;
    }
    console.error("Virtual account assignment error:", error);
    res.status(500).json({ status: "error", message: "Unable to assign virtual account." });
  }
}

export async function getVirtualAccountController(req: Request, res: Response): Promise<void> {
  if (!req.auth) {
    res.status(401).json({ status: "error", message: "Authentication required." });
    return;
  }
  try {
    const account = await getVirtualAccount(req.auth.user.id);
    res.status(200).json({
      status: "success",
      data: { account: account ? { ...account, status: account.status } : { status: "NOT_ASSIGNED" } },
    });
  } catch (error: unknown) {
    console.error("Virtual account retrieval error:", error);
    res.status(500).json({ status: "error", message: "Unable to retrieve virtual account." });
  }
}
