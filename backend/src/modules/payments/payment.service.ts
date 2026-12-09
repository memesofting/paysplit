import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/db.js";
import { assignDedicatedAccount, getOrCreatePaystackCustomer } from "../../integrations/paystack/paystack.adapter.js";
import type { PaystackDedicatedAccount } from "../../integrations/paystack/paystack.types.js";

export class PaymentServiceError extends Error {
  constructor(readonly code: string, message: string, readonly statusCode: number) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

function isUniqueError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

export async function requestVirtualAccount(userId: string) {
  const [user, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, firstName: true, lastName: true, phoneNumber: true } }),
    prisma.collectionAccount.findUnique({ where: { userId } }),
  ]);
  if (!user) throw new PaymentServiceError("USER_NOT_FOUND", "User profile was not found.", 404);
  if (!user.firstName.trim() || !user.lastName.trim() || !user.phoneNumber?.trim()) {
    throw new PaymentServiceError("CUSTOMER_DETAILS_REQUIRED", "Paystack requires first name, last name, and phone number for dedicated account assignment. Add the missing profile details before continuing.", 422);
  }
  if (existing?.status === "ACTIVE") return { account: existing, reused: true };
  if (existing?.status === "PENDING") return { account: existing, reused: true };

  const pending = existing
    ? await prisma.collectionAccount.update({ where: { id: existing.id }, data: { status: "PENDING" } })
    : await prisma.collectionAccount.create({ data: { userId, provider: "PAYSTACK", status: "PENDING" } });

  try {
    const customer = pending.providerCustomerCode
      ? { customer_code: pending.providerCustomerCode, email: user.email }
      : await getOrCreatePaystackCustomer({ email: user.email, firstName: user.firstName, lastName: user.lastName, phone: user.phoneNumber });
    await prisma.collectionAccount.update({ where: { id: pending.id }, data: { providerCustomerCode: customer.customer_code } });
    await assignDedicatedAccount({ email: user.email, firstName: user.firstName, lastName: user.lastName, phone: user.phoneNumber });
    // The assign endpoint can return before the DVA exists. Only its webhook activates it.
    const updated = await prisma.collectionAccount.findUniqueOrThrow({ where: { id: pending.id } });
    return { account: updated, reused: false, providerPending: true };
  } catch (error: unknown) {
    await prisma.collectionAccount.update({ where: { id: pending.id }, data: { status: "FAILED" } });
    throw error;
  }
}

export async function getVirtualAccount(userId: string) {
  return prisma.collectionAccount.findUnique({
    where: { userId },
    select: { accountNumber: true, accountName: true, bankName: true, currency: true, status: true },
  });
}

type PaystackEvent = { event: string; data: Record<string, unknown> };

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function scalar(value: unknown): string | null {
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function safeEventPayload(event: PaystackEvent): Prisma.InputJsonObject {
  const data = event.data;
  const customer = object(data.customer);
  const dedicated = object(data.dedicated_account);
  return {
    event: event.event,
    reference: scalar(data.reference),
    id: scalar(data.id),
    status: scalar(data.status),
    amount: typeof data.amount === "number" && Number.isSafeInteger(data.amount) ? data.amount : null,
    currency: scalar(data.currency),
    customer_code: scalar(customer?.customer_code),
    account_number: scalar(dedicated?.account_number),
  };
}

function eventIdentifier(event: PaystackEvent): string | null {
  if (event.event === "charge.success") return scalar(event.data.reference);
  const data = event.data;
  const customer = object(data.customer);
  return scalar(data.id) ?? scalar(customer?.customer_code) ?? scalar(data.customer_code);
}

function accountDetails(data: Record<string, unknown>): { accountNumber?: string; accountName?: string; bankName?: string; bankCode?: string; providerAccountId?: string } {
  const bank = object(data.bank);
  const result: ReturnType<typeof accountDetails> = {};
  const accountNumber = scalar(data.account_number);
  const accountName = scalar(data.account_name);
  const bankName = scalar(bank?.name);
  const bankCode = scalar(bank?.slug) ?? scalar(bank?.id);
  const providerAccountId = scalar(data.id);
  if (accountNumber) result.accountNumber = accountNumber;
  if (accountName) result.accountName = accountName;
  if (bankName) result.bankName = bankName;
  if (bankCode) result.bankCode = bankCode;
  if (providerAccountId) result.providerAccountId = providerAccountId;
  return result;
}

export async function processPaystackEvent(event: PaystackEvent): Promise<"processed" | "duplicate" | "ignored"> {
  const identifier = eventIdentifier(event);
  if (!identifier) throw new PaymentServiceError("INVALID_WEBHOOK", "Webhook event has no stable identifier.", 400);
  const providerEventId = `${event.event}:${identifier}`;

  try {
    return await prisma.$transaction(async (tx) => {
      const data = event.data;
      const customer = object(data.customer);
      const customerCode = scalar(customer?.customer_code) ?? scalar(data.customer_code);

      if (event.event === "dedicatedaccount.assign.success") {
        if (!customerCode) throw new PaymentServiceError("INVALID_WEBHOOK", "Assignment event omitted customer reference.", 400);
        const account = await tx.collectionAccount.findFirst({ where: { providerCustomerCode: customerCode } });
        if (account) await tx.collectionAccount.update({ where: { id: account.id }, data: { ...accountDetails(data), status: "ACTIVE" } });
      } else if (event.event === "dedicatedaccount.assign.failed" || event.event === "customeridentification.failed") {
        if (customerCode) await tx.collectionAccount.updateMany({ where: { providerCustomerCode: customerCode, status: { not: "ACTIVE" } }, data: { status: "FAILED" } });
      } else if (event.event === "charge.success") {
        if (data.status !== "success") throw new PaymentServiceError("INVALID_PAYMENT", "Payment status was not successful.", 400);
        const reference = scalar(data.reference);
        const rawAmount = data.amount;
        const currency = scalar(data.currency);
        const providerTransactionId = scalar(data.id);
        if (!reference || !providerTransactionId || typeof rawAmount !== "number" || !Number.isSafeInteger(rawAmount) || rawAmount <= 0 || currency !== "NGN") {
          throw new PaymentServiceError("INVALID_PAYMENT", "Payment amount, currency, reference, or transaction ID is invalid.", 400);
        }
        const dedicated = object(data.dedicated_account);
        const accountNumber = scalar(dedicated?.account_number);
        const account = await tx.collectionAccount.findFirst({
          where: {
            provider: "PAYSTACK",
            ...(customerCode ? { providerCustomerCode: customerCode } : {}),
            ...(accountNumber ? { accountNumber } : {}),
          },
        });
        if (!account || (!customerCode && !accountNumber)) {
          throw new PaymentServiceError("ACCOUNT_NOT_FOUND", "Payment could not be matched to a PaySplit virtual account.", 503);
        }
        const duplicate = await tx.payment.findFirst({ where: { provider: "PAYSTACK", providerReference: reference } });
        if (duplicate) return "duplicate";

        const amountKobo = BigInt(rawAmount);
        await tx.wallet.upsert({
          where: { userId: account.userId },
          create: { userId: account.userId, currency: "NGN", status: "ACTIVE" },
          update: {},
        });
        const ledgerTransaction = await tx.ledgerTransaction.create({ data: {
          reference: `PAYSTACK:${reference}`,
          type: "SALARY_DEPOSIT",
          status: "POSTED",
          description: "Incoming Paystack virtual account payment",
          currency: "NGN",
          postedAt: new Date(),
        } });
        const clearing = await tx.ledgerAccount.upsert({
          where: { code: "PAYSTACK_CLEARING_NGN" },
          create: { code: "PAYSTACK_CLEARING_NGN", ledgerName: "Paystack Clearing NGN", type: "ASSET", currency: "NGN" },
          update: {},
        });
        const walletLedger = await tx.ledgerAccount.upsert({
          where: { code: `USER_WALLET_NGN:${account.userId}` },
          create: { code: `USER_WALLET_NGN:${account.userId}`, ledgerName: "User Wallet NGN", type: "LIABILITY", currency: "NGN", userId: account.userId },
          update: {},
        });
        await tx.ledgerEntry.createMany({ data: [
          { transactionId: ledgerTransaction.id, accountId: clearing.id, amountKobo, direction: "DEBIT", description: "Paystack settlement receivable" },
          { transactionId: ledgerTransaction.id, accountId: walletLedger.id, amountKobo, direction: "CREDIT", description: "User wallet credit" },
        ] });
        await tx.payment.create({ data: {
          collectionAccountId: account.id,
          provider: "PAYSTACK",
          providerReference: reference,
          providerTransactionId,
          amountKobo,
          currency: "NGN",
          status: "SUCCESSFUL",
          ledgerTransactionId: ledgerTransaction.id,
          paidAt: typeof data.paid_at === "string" ? new Date(data.paid_at) : new Date(),
        } });
      } else if (event.event === "customeridentification.success") {
        // Recorded for audit; account assignment still requires its own success event.
      }

      await tx.webhookEvent.create({ data: {
        provider: "PAYSTACK",
        providerEventId,
        eventType: event.event,
        payload: safeEventPayload(event),
        status: "PROCESSED",
        processingAttempts: 1,
        processedAt: new Date(),
      } });
      return ["dedicatedaccount.assign.success", "dedicatedaccount.assign.failed", "customeridentification.success", "customeridentification.failed", "charge.success"].includes(event.event) ? "processed" : "ignored";
    });
  } catch (error: unknown) {
    if (isUniqueError(error)) return "duplicate";
    throw error;
  }
}
