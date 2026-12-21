import type { Request, Response } from "express";
import { PaystackRequestError } from "../../integrations/paystack/paystack.client.js";
import { HepaidRequestError } from "../../integrations/hepaid/hepaid.client.js";
import { MonnifyRequestError } from "../../integrations/monnify/monnify.adapter.js";
import { prisma } from "../../config/db.js";
import { PaymentServiceError, getVirtualAccount, requestVirtualAccount, listBeneficiaries, createBeneficiary, getBeneficiary, deleteBeneficiary, listSplitRules, createSplitRule, updateSplitRule, deleteSplitRule, getWalletSummary, updateWalletName, listWalletTransactions, listTransactions } from "./payment.service.js";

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
    if (error instanceof HepaidRequestError) {
      res.status(error.statusCode >= 500 ? 502 : 400).json({ status: "error", message: error.message });
      return;
    }
    if (error instanceof MonnifyRequestError) {
      res.status(error.statusCode >= 500 ? 502 : 400).json({ status: "error", code: error.providerCode ?? undefined, message: error.providerMessage ?? error.message });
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
    const userId = req.auth.user.id;
    let account = await getVirtualAccount(userId);

    // Reconciliation: if a KYC-verified user has no collection account,
    // automatically trigger provisioning so existing verified users are covered.
    if (!account) {
      try {
        const latestKyc = await prisma.kYCVerification.findFirst({
          where: { userId },
          orderBy: { createdAt: "desc" },
          select: { status: true },
        });
        if (latestKyc && latestKyc.status === "VERIFIED") {
          await requestVirtualAccount(userId);
          account = await getVirtualAccount(userId);
        }
      } catch (provError: unknown) {
        console.error("Auto-provisioning on retrieval failed:", provError);
        // Fall through to return the current state.
      }
    }

    res.status(200).json({
      status: "success",
      data: { account: account ? { ...account, status: account.status } : { status: "NOT_ASSIGNED" } },
    });
  } catch (error: unknown) {
    console.error("Virtual account retrieval error:", error);
    res.status(500).json({ status: "error", message: "Unable to retrieve virtual account." });
  }
}


export async function listBeneficiariesController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const beneficiaries = await listBeneficiaries(req.auth.user.id);
    res.status(200).json({ status: "success", data: { beneficiaries } });
  } catch (error: unknown) {
    console.error("Beneficiary list error:", error);
    res.status(500).json({ status: "error", message: "Unable to list beneficiaries." });
  }
}

export async function createBeneficiaryController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const beneficiary = await createBeneficiary(req.auth.user.id, {
      accountNumber: String(body.accountNumber ?? ""),
      accountName: String(body.accountName ?? ""),
      bankCode: String(body.bankCode ?? ""),
      bankName: String(body.bankName ?? ""),
      ...(typeof body.currency === "string" ? { currency: body.currency } : {}),
    } as any);
    res.status(201).json({ status: "success", data: { beneficiary } });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) { res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message }); return; }
    console.error("Beneficiary create error:", error);
    res.status(500).json({ status: "error", message: "Unable to create beneficiary." });
  }
}

export async function deleteBeneficiaryController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const result = await deleteBeneficiary(req.auth.user.id, String(req.params.id));
    res.status(200).json({ status: "success", data: result });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) { res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message }); return; }
    console.error("Beneficiary delete error:", error);
    res.status(500).json({ status: "error", message: "Unable to delete beneficiary." });
  }
}

export async function listSplitRulesController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const rules = await listSplitRules(req.auth.user.id);
    res.status(200).json({ status: "success", data: { rules } });
  } catch (error: unknown) {
    console.error("Split rule list error:", error);
    res.status(500).json({ status: "error", message: "Unable to list split rules." });
  }
}

export async function createSplitRuleController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rule = await createSplitRule(req.auth.user.id, {
      name: String(body.name ?? ""),
      type: (body.type === "FIXED" ? "FIXED" : "PERCENTAGE"),
      destination: (body.destination === "BENEFICIARY" ? "BENEFICIARY" : "SAVINGS"),
      amountKobo: body.amountKobo != null ? String(body.amountKobo) : null,
      percentageBasisPoints: typeof body.percentageBasisPoints === "number" ? body.percentageBasisPoints : null,
      beneficiaryId: typeof body.beneficiaryId === "string" ? body.beneficiaryId : null,
      ...(typeof body.priority === "number" ? { priority: body.priority } : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
    } as any);
    res.status(201).json({ status: "success", data: { rule } });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) { res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message }); return; }
    console.error("Split rule create error:", error);
    res.status(500).json({ status: "error", message: "Unable to create split rule." });
  }
}

export async function updateSplitRuleController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rule = await updateSplitRule(req.auth.user.id, String(req.params.id), {
      ...(typeof body.name === "string" ? { name: body.name } : {}),
      ...(body.type === "FIXED" || body.type === "PERCENTAGE" ? { type: body.type } : {}),
      ...(body.destination === "SAVINGS" || body.destination === "BENEFICIARY" ? { destination: body.destination } : {}),
      ...(body.amountKobo === null ? { amountKobo: null } : (body.amountKobo != null ? { amountKobo: String(body.amountKobo) } : {})),
      ...(body.percentageBasisPoints === null ? { percentageBasisPoints: null } : (typeof body.percentageBasisPoints === "number" ? { percentageBasisPoints: body.percentageBasisPoints } : {})),
      ...(body.beneficiaryId === null ? { beneficiaryId: null } : (typeof body.beneficiaryId === "string" ? { beneficiaryId: body.beneficiaryId } : {})),
      ...(typeof body.priority === "number" ? { priority: body.priority } : {}),
      ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
    } as any);
    res.status(200).json({ status: "success", data: { rule } });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) { res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message }); return; }
    console.error("Split rule update error:", error);
    res.status(500).json({ status: "error", message: "Unable to update split rule." });
  }
}

export async function deleteSplitRuleController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const result = await deleteSplitRule(req.auth.user.id, String(req.params.id));
    res.status(200).json({ status: "success", data: result });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) { res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message }); return; }
    console.error("Split rule delete error:", error);
    res.status(500).json({ status: "error", message: "Unable to delete split rule." });
  }
}

// ---------- Wallets ----------

export async function getWalletController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const data = await getWalletSummary(req.auth.user.id);
    res.status(200).json({ status: "success", data });
  } catch (error: unknown) {
    console.error("Wallet get error:", error);
    res.status(500).json({ status: "error", message: "Unable to load wallet." });
  }
}

export async function updateWalletController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const wallet = await updateWalletName(req.auth.user.id, String(body.name ?? ""));
    res.status(200).json({ status: "success", data: { wallet } });
  } catch (error: unknown) {
    if (error instanceof PaymentServiceError) { res.status(error.statusCode).json({ status: "error", code: error.code, message: error.message }); return; }
    console.error("Wallet update error:", error);
    res.status(500).json({ status: "error", message: "Unable to update wallet." });
  }
}

export async function listWalletTransactionsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const data = await listWalletTransactions(req.auth.user.id);
    res.status(200).json({ status: "success", data });
  } catch (error: unknown) {
    console.error("Wallet transactions error:", error);
    res.status(500).json({ status: "error", message: "Unable to load wallet transactions." });
  }
}

// ---------- Transactions ----------

export async function listTransactionsController(req: Request, res: Response): Promise<void> {
  if (!req.auth) { res.status(401).json({ status: "error", message: "Authentication required." }); return; }
  try {
    const data = await listTransactions(req.auth.user.id);
    res.status(200).json({ status: "success", data });
  } catch (error: unknown) {
    console.error("Transactions list error:", error);
    res.status(500).json({ status: "error", message: "Unable to load transactions." });
  }
}
