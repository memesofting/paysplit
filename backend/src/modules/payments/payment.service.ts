import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/db.js";
import { getPaymentProvider } from "../../config/env.js";
import { assignDedicatedAccount, getOrCreatePaystackCustomer } from "../../integrations/paystack/paystack.adapter.js";
import type { PaystackDedicatedAccount } from "../../integrations/paystack/paystack.types.js";
import { createMonnifyReservedAccount } from "../../integrations/monnify/monnify.adapter.js";
import type { MonnifyReservedAccountResponse, MonnifyWebhookPayload, MonnifyTransactionEventData } from "../../integrations/monnify/monnify.types.js";
import { MonnifyRequestError } from "../../integrations/monnify/monnify.adapter.js";
import { createHepaidVirtualAccount } from "../../integrations/hepaid/hepaid.adapter.js";
import type { HepaidWebhookPayload } from "../../integrations/hepaid/hepaid.types.js";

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
  const provider = getPaymentProvider();
  if (provider === "monnify") {
    return requestMonnifyVirtualAccount(userId);
  }
  return requestPaystackVirtualAccount(userId);
}

async function requestPaystackVirtualAccount(userId: string) {
  const latestKyc = await prisma.kYCVerification.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { status: true },
  });
  if (!latestKyc || latestKyc.status !== "VERIFIED") {
    throw new PaymentServiceError(
      "KYC_VERIFICATION_REQUIRED",
      "Complete identity verification before requesting a collection account.",
      403,
    );
  }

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

  let pending;
  try {
    pending = existing
      ? await prisma.collectionAccount.update({ where: { id: existing.id }, data: { status: "PENDING" } })
      : await prisma.collectionAccount.create({ data: { userId, provider: "PAYSTACK", status: "PENDING" } });
  } catch (error: unknown) {
    if (!isUniqueError(error)) {
      throw error;
    }
    const raced = await prisma.collectionAccount.findUnique({ where: { userId } });
    if (!raced) {
      throw error;
    }
    if (raced.status === "ACTIVE" || raced.status === "PENDING") {
      return { account: raced, reused: true };
    }
    pending = await prisma.collectionAccount.update({ where: { id: raced.id }, data: { status: "PENDING" } });
  }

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

async function requestHepaidVirtualAccount(userId: string) {
  const latestKyc = await prisma.kYCVerification.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { status: true },
  });
  if (!latestKyc || latestKyc.status !== "VERIFIED") {
    throw new PaymentServiceError(
      "KYC_VERIFICATION_REQUIRED",
      "Complete identity verification before requesting a collection account.",
      403,
    );
  }

  const [user, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, firstName: true, lastName: true, phoneNumber: true } }),
    prisma.collectionAccount.findUnique({ where: { userId } }),
  ]);
  if (!user) throw new PaymentServiceError("USER_NOT_FOUND", "User profile was not found.", 404);
  if (!user.firstName.trim() || !user.lastName.trim()) {
    throw new PaymentServiceError("CUSTOMER_DETAILS_REQUIRED", "HePaid requires first name and last name for virtual account assignment. Add the missing profile details before continuing.", 422);
  }
  if (existing?.status === "ACTIVE") return { account: existing, reused: true };
  if (existing?.status === "PENDING") return { account: existing, reused: true };

  const pending = existing
    ? await prisma.collectionAccount.update({ where: { id: existing.id }, data: { status: "PENDING", provider: "HEPAID" } })
    : await prisma.collectionAccount.create({ data: { userId, provider: "HEPAID", status: "PENDING" } });

  try {
    const idempotencyKey = (globalThis.crypto?.randomUUID?.() ?? `${userId}-${Date.now()}`);
    const fullName = `${user.firstName} ${user.lastName}`.trim();
    const account = await createHepaidVirtualAccount(
      {
        reference: `paysplit_${userId}`,
        customer: { email: user.email, name: fullName, externalId: userId },
        accountName: fullName,
        currency: "NGN",
        metadata: { userId },
      },
      idempotencyKey,
    );
    const accounts = account.accounts ?? [];
    const first = accounts[0];
    const status = account.status === "Active" ? "ACTIVE" : account.status === "Failed" ? "FAILED" : "PENDING";
    const updated = await prisma.collectionAccount.update({
      where: { id: pending.id },
      data: {
        provider: "HEPAID",
        providerAccountId: account.id,
        accountNumber: first?.accountNumber ?? null,
        accountName: first?.accountName ?? account.accountName ?? null,
        bankName: first?.bankName ?? null,
        bankCode: first?.bankCode ?? null,
        status,
      },
    });
    return { account: updated, reused: false, providerPending: status !== "ACTIVE" };
  } catch (error: unknown) {
    await prisma.collectionAccount.update({ where: { id: pending.id }, data: { status: "FAILED" } });
    throw error;
  }
}

async function requestMonnifyVirtualAccount(userId: string) {
  const latestKyc = await prisma.kYCVerification.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { status: true },
  });
  if (!latestKyc || latestKyc.status !== "VERIFIED") {
    throw new PaymentServiceError(
      "KYC_VERIFICATION_REQUIRED",
      "Complete identity verification before requesting a collection account.",
      403,
    );
  }

  const [user, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, firstName: true, lastName: true, phoneNumber: true } }),
    prisma.collectionAccount.findUnique({ where: { userId } }),
  ]);
  if (!user) throw new PaymentServiceError("USER_NOT_FOUND", "User profile was not found.", 404);
  if (!user.firstName.trim() || !user.lastName.trim()) {
    throw new PaymentServiceError("CUSTOMER_DETAILS_REQUIRED", "Monnify requires first name and last name for reserved account assignment. Add the missing profile details before continuing.", 422);
  }
  if (existing?.status === "ACTIVE" && existing.accountNumber) return { account: existing, reused: true };
  if (existing?.status === "PENDING" && existing.accountNumber) return { account: existing, reused: true };

  // If an existing FAILED record has no account details, reuse it for retry.
  // Do not clear its fields (they are already null/empty).
  let pending;
  try {
    if (existing?.status === "FAILED" && existing.provider === "MONNIFY" && !existing.accountNumber) {
      pending = await prisma.collectionAccount.update({ where: { id: existing.id }, data: { status: "PENDING" } });
    } else {
      pending = existing
        ? await prisma.collectionAccount.update({ where: { id: existing.id }, data: { status: "PENDING", provider: "MONNIFY", accountNumber: null, accountName: null, bankName: null, bankCode: null } })
        : await prisma.collectionAccount.create({ data: { userId, provider: "MONNIFY", status: "PENDING" } });
    }
  } catch (error: unknown) {
    if (!isUniqueError(error)) {
      throw error;
    }
    const raced = await prisma.collectionAccount.findUnique({ where: { userId } });
    if (!raced) {
      throw error;
    }
    if (raced.status === "ACTIVE" || raced.status === "PENDING") {
      return { account: raced, reused: true };
    }
    // Reuse the record for retry by setting status to PENDING.
    pending = await prisma.collectionAccount.update({ where: { id: raced.id }, data: { status: "PENDING" } });
  }

  try {
    const result = await createMonnifyReservedAccount({
      userId,
      userEmail: user.email,
      userFirstName: user.firstName,
      userLastName: user.lastName,
    });
    const account = result.account;
    const firstAccount = Array.isArray(account.accounts) && account.accounts.length > 0 ? account.accounts[0] : null;
    const status = account.status?.toLowerCase() === "active" ? "ACTIVE" : "PENDING";
    const updated = await prisma.collectionAccount.update({
      where: { id: pending.id },
      data: {
        provider: "MONNIFY",
        providerAccountId: account.accountReference,
        providerCustomerCode: null,
        accountNumber: firstAccount?.accountNumber ?? null,
        accountName: firstAccount?.accountName ?? account.accountName ?? null,
        bankName: firstAccount?.bankName ?? null,
        bankCode: firstAccount?.bankCode ?? null,
        status,
      },
    });
    return { account: updated, reused: false, providerPending: status !== "ACTIVE" };
  } catch (error: unknown) {
    await prisma.collectionAccount.update({ where: { id: pending.id }, data: { status: "FAILED" } });
    if (process.env.NODE_ENV === "development" && error instanceof MonnifyRequestError) {
      console.error("Monnify provisioning failed:", {
        operation: error.operation,
        statusCode: error.statusCode,
        providerCode: error.providerCode,
        providerMessage: error.providerMessage,
      });
    }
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

export async function processHepaidEvent(event: HepaidWebhookPayload): Promise<"processed" | "duplicate" | "ignored"> {
  if (!event || typeof event.id !== "string" || typeof event.type !== "string") {
    throw new PaymentServiceError("INVALID_WEBHOOK", "Webhook event is malformed.", 400);
  }
  const providerEventId = event.id;

  const existingEvent = await prisma.webhookEvent.findUnique({
    where: { provider_providerEventId: { provider: "HEPAID", providerEventId } },
  });
  if (existingEvent) return "duplicate";

  if (event.type === "virtual_account.credited") {
    const data = event.data ?? {};
    const transaction = (data.transaction ?? {}) as Record<string, unknown>;
    const virtualAccount = (data.virtualAccount ?? {}) as Record<string, unknown>;
    const reference = typeof transaction.reference === "string" ? transaction.reference : null;
    const rawAmount = transaction.amountPaid ?? transaction.amount;
    const currency = typeof transaction.currency === "string" ? transaction.currency : null;
    const providerTransactionId = typeof transaction.id === "string" ? transaction.id : null;
    const status = typeof transaction.status === "string" ? transaction.status : null;
    const virtualAccountId = typeof virtualAccount.id === "string" ? virtualAccount.id : null;
    const accounts = Array.isArray(virtualAccount.accounts) ? virtualAccount.accounts as Array<Record<string, unknown>> : [];
    const accountNumber = typeof accounts[0]?.accountNumber === "string" ? accounts[0].accountNumber : null;

    if (status !== "Succeeded") throw new PaymentServiceError("INVALID_PAYMENT", "Payment status was not successful.", 400);
    if (!reference || !providerTransactionId || typeof rawAmount !== "number" || !Number.isSafeInteger(rawAmount) || rawAmount <= 0 || currency !== "NGN") {
      throw new PaymentServiceError("INVALID_PAYMENT", "Payment amount, currency, reference, or transaction ID is invalid.", 400);
    }
    if (!virtualAccountId && !accountNumber) {
      throw new PaymentServiceError("ACCOUNT_NOT_FOUND", "Payment could not be matched to a PaySplit virtual account.", 400);
    }

    const duplicatePayment = await prisma.payment.findFirst({ where: { provider: "HEPAID", providerReference: reference } });
    if (duplicatePayment) {
      await prisma.webhookEvent.create({ data: { provider: "HEPAID", providerEventId, eventType: event.type, payload: event as unknown as Prisma.InputJsonObject, status: "PROCESSED", processingAttempts: 1, processedAt: new Date() } });
      return "duplicate";
    }

    const account = await prisma.collectionAccount.findFirst({
      where: {
        provider: "HEPAID",
        ...(virtualAccountId ? { providerAccountId: virtualAccountId } : {}),
        ...(accountNumber ? { accountNumber } : {}),
      },
    });
    if (!account) {
      throw new PaymentServiceError("ACCOUNT_NOT_FOUND", "Payment could not be matched to a PaySplit virtual account.", 503);
    }

    const amountKobo = BigInt(rawAmount);
    await prisma.$transaction(async (tx) => {
      await tx.wallet.upsert({ where: { userId: account.userId }, create: { userId: account.userId, currency: "NGN", status: "ACTIVE" }, update: {} });
      const ledgerTransaction = await tx.ledgerTransaction.create({ data: { reference: `HEPAID:${reference}`, type: "SALARY_DEPOSIT", status: "POSTED", description: "Incoming HePaid virtual account payment", currency: "NGN", postedAt: new Date() } });
      const clearing = await tx.ledgerAccount.upsert({ where: { code: "HEPAID_CLEARING_NGN" }, create: { code: "HEPAID_CLEARING_NGN", ledgerName: "HePaid Clearing NGN", type: "ASSET", currency: "NGN" }, update: {} });
      const walletLedger = await tx.ledgerAccount.upsert({ where: { code: `USER_WALLET_NGN:${account.userId}` }, create: { code: `USER_WALLET_NGN:${account.userId}`, ledgerName: "User Wallet NGN", type: "LIABILITY", currency: "NGN", userId: account.userId }, update: {} });
      await tx.ledgerEntry.createMany({ data: [
        { transactionId: ledgerTransaction.id, accountId: clearing.id, amountKobo, direction: "DEBIT", description: "HePaid settlement receivable" },
        { transactionId: ledgerTransaction.id, accountId: walletLedger.id, amountKobo, direction: "CREDIT", description: "User wallet credit" },
      ] });
      await tx.payment.create({ data: { collectionAccountId: account.id, provider: "HEPAID", providerReference: reference, providerTransactionId, amountKobo, currency: "NGN", status: "SUCCESSFUL", ledgerTransactionId: ledgerTransaction.id, paidAt: typeof transaction.paidAt === "string" ? new Date(transaction.paidAt) : new Date() } });
      await tx.webhookEvent.create({ data: { provider: "HEPAID", providerEventId, eventType: event.type, payload: event as unknown as Prisma.InputJsonObject, status: "PROCESSED", processingAttempts: 1, processedAt: new Date() } });
    });
    return "processed";
  }

  await prisma.webhookEvent.create({ data: { provider: "HEPAID", providerEventId, eventType: event.type, payload: event as unknown as Prisma.InputJsonObject, status: "PROCESSED", processingAttempts: 1, processedAt: new Date() } });
      return "ignored";
}

export async function processMonnifyEvent(payload: MonnifyWebhookPayload): Promise<"processed" | "duplicate" | "ignored"> {
  const eventData = payload.eventData as MonnifyTransactionEventData;

  // Check for duplicate via transaction reference
  const existingPayment = await prisma.payment.findFirst({
    where: { providerReference: eventData.transactionReference },
  });
  if (existingPayment) return "duplicate";

  // Match the reserved account to the user. Try paymentReference first, then transactionReference.
  let collectionAccount = await prisma.collectionAccount.findFirst({
    where: { provider: "MONNIFY", providerAccountId: eventData.paymentReference },
  });
  if (!collectionAccount && eventData.transactionReference) {
    collectionAccount = await prisma.collectionAccount.findFirst({
      where: { provider: "MONNIFY", providerAccountId: eventData.transactionReference },
    });
  }
  // Also try matching by account number from destinationAccountInformation if available.
  const destinationAccountNumber = eventData.destinationAccountNumber ?? undefined;
  if (!collectionAccount && destinationAccountNumber) {
    collectionAccount = await prisma.collectionAccount.findFirst({
      where: { provider: "MONNIFY", accountNumber: destinationAccountNumber },
    });
  }
  if (!collectionAccount) {
    throw new PaymentServiceError(
      "ACCOUNT_NOT_FOUND",
      "Payment could not be matched to a PaySplit Monnify reserved account.",
      503,
    );
  }

  const userId = collectionAccount.userId;

  // Verify payment status is successful
  if (eventData.paymentStatus !== "SUCCESSFUL") {
    throw new PaymentServiceError(
      "INVALID_PAYMENT",
      "Payment status was not successful.",
      400,
    );
  }

  // amountPaid is already in kobo (minor units) per Monnify.
  const amountKobo = BigInt(eventData.amountPaid);

  // Check for existing ledger entry
  const existingLedger = await prisma.ledgerTransaction.findFirst({
    where: { reference: `MONNIFY:${eventData.transactionReference}` },
  });
  if (existingLedger) return "duplicate";

  await prisma.$transaction(async (tx) => {
    // Ensure wallet exists
    await tx.wallet.upsert({
      where: { userId: userId },
      create: { userId: userId, currency: "NGN", status: "ACTIVE" },
      update: {},
    });

    const ledgerTransaction = await tx.ledgerTransaction.create({
      data: {
        reference: `MONNIFY:${eventData.transactionReference}`,
        type: "SALARY_DEPOSIT",
        status: "POSTED",
        description: "Incoming Monnify reserved account payment",
        currency: "NGN",
        postedAt: new Date(),
      },
    });

    const clearing = await tx.ledgerAccount.upsert({
      where: { code: "MONNIFY_CLEARING_NGN" },
      create: { code: "MONNIFY_CLEARING_NGN", ledgerName: "Monnify Clearing NGN", type: "ASSET", currency: "NGN" },
      update: {},
    });

    const walletLedger = await tx.ledgerAccount.upsert({
      where: { code: `USER_WALLET_NGN:${userId}` },
      create: { code: `USER_WALLET_NGN:${userId}`, ledgerName: "User Wallet NGN", type: "LIABILITY", currency: "NGN", userId },
      update: {},
    });

    await tx.ledgerEntry.createMany({ data: [
      { transactionId: ledgerTransaction.id, accountId: clearing.id, amountKobo, direction: "DEBIT", description: "Monnify settlement receivable" },
      { transactionId: ledgerTransaction.id, accountId: walletLedger.id, amountKobo, direction: "CREDIT", description: "User wallet credit" },
    ] });

    await tx.payment.create({
      data: {
        collectionAccountId: collectionAccount.id,
        provider: "MONNIFY",
        providerReference: eventData.transactionReference,
        amountKobo,
        currency: "NGN",
        status: "SUCCESSFUL",
        ledgerTransactionId: ledgerTransaction.id,
        paidAt: typeof eventData.paidOn === "string" ? new Date(eventData.paidOn) : new Date(),
      },
    });

    await tx.webhookEvent.create({
      data: {
        provider: "MONNIFY",
        providerEventId: eventData.transactionReference,
        eventType: payload.eventType,
        payload: {} as unknown as Prisma.InputJsonObject,
        status: "PROCESSED",
        processingAttempts: 1,
        processedAt: new Date(),
      },
    });
  });

  return "processed";
}

// ---------- Beneficiary management ----------

export async function listBeneficiaries(userId: string) {
  return prisma.beneficiary.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
}

export async function createBeneficiary(userId: string, input: {
  accountNumber: string;
  accountName: string;
  bankCode: string;
  bankName: string;
  currency?: string;
}) {
  if (!input.accountNumber.trim() || !input.accountName.trim() || !input.bankCode.trim() || !input.bankName.trim()) {
    throw new PaymentServiceError("INVALID_BENEFICIARY", "Bank details are required.", 400);
  }
  return prisma.beneficiary.create({
    data: {
      userId,
      accountNumber: input.accountNumber.trim(),
      accountName: input.accountName.trim(),
      bankCode: input.bankCode.trim(),
      bankName: input.bankName.trim(),
      currency: (input.currency as "NGN") ?? "NGN",
      provider: getPaymentProvider() === "monnify" ? "MONNIFY" : "PAYSTACK",
      status: "ACTIVE",
    },
  });
}

export async function getBeneficiary(userId: string, id: string) {
  const beneficiary = await prisma.beneficiary.findUnique({ where: { id } });
  if (!beneficiary || beneficiary.userId !== userId) throw new PaymentServiceError("NOT_FOUND", "Beneficiary not found.", 404);
  return beneficiary;
}

export async function deleteBeneficiary(userId: string, id: string) {
  const beneficiary = await prisma.beneficiary.findUnique({ where: { id } });
  if (!beneficiary || beneficiary.userId !== userId) throw new PaymentServiceError("NOT_FOUND", "Beneficiary not found.", 404);
  await prisma.beneficiary.delete({ where: { id } });
  return { deleted: true };
}

// ---------- Split rules ----------

export async function listSplitRules(userId: string) {
  return prisma.splitRule.findMany({ where: { userId }, orderBy: { priority: "asc" }, include: { beneficiary: true } });
}

export async function createSplitRule(userId: string, input: {
  name: string;
  type: "PERCENTAGE" | "FIXED";
  destination: "SAVINGS" | "BENEFICIARY";
  amountKobo?: string | null;
  percentageBasisPoints?: number | null;
  beneficiaryId?: string | null;
  priority?: number;
  isActive?: boolean;
}) {
  if (!input.name.trim()) throw new PaymentServiceError("INVALID_SPLIT_RULE", "Rule name is required.", 400);
  if (input.type === "PERCENTAGE") {
    if (typeof input.percentageBasisPoints !== "number" || input.percentageBasisPoints <= 0 || input.percentageBasisPoints > 10000) {
      throw new PaymentServiceError("INVALID_SPLIT_RULE", "Percentage must be between 0.01% and 100%.", 400);
    }
  } else {
    if (!input.amountKobo || BigInt(input.amountKobo) <= 0n) {
      throw new PaymentServiceError("INVALID_SPLIT_RULE", "Fixed amount must be positive.", 400);
    }
  }
  if (input.destination === "BENEFICIARY") {
    if (!input.beneficiaryId) throw new PaymentServiceError("INVALID_SPLIT_RULE", "Beneficiary is required for beneficiary destination.", 400);
    const beneficiary = await prisma.beneficiary.findUnique({ where: { id: input.beneficiaryId } });
    if (!beneficiary || beneficiary.userId !== userId) throw new PaymentServiceError("INVALID_SPLIT_RULE", "Beneficiary not found.", 400);
  }
  if (input.type === "PERCENTAGE" && (input.isActive ?? true)) {
    const existingTotal = await validatePercentageAllocation(userId);
    if (existingTotal + (input.percentageBasisPoints ?? 0) > 10000) {
      throw new PaymentServiceError("INVALID_SPLIT_RULE", "Combined percentage allocations cannot exceed 100%.", 400);
    }
  }
  return prisma.splitRule.create({
    data: {
      userId,
      name: input.name.trim(),
      type: input.type,
      destination: input.destination,
      amountKobo: input.amountKobo ? BigInt(input.amountKobo) : null,
      percentageBasisPoints: input.percentageBasisPoints ?? null,
      beneficiaryId: input.beneficiaryId ?? null,
      priority: input.priority ?? 0,
      isActive: input.isActive ?? true,
    },
  });
}

export async function updateSplitRule(userId: string, id: string, input: Partial<{
  name: string;
  type: "PERCENTAGE" | "FIXED";
  destination: "SAVINGS" | "BENEFICIARY";
  amountKobo: string | null;
  percentageBasisPoints: number | null;
  beneficiaryId: string | null;
  priority: number;
  isActive: boolean;
}>) {
  const existing = await prisma.splitRule.findUnique({ where: { id } });
  if (!existing || existing.userId !== userId) throw new PaymentServiceError("NOT_FOUND", "Split rule not found.", 404);

  const nextType = input.type ?? existing.type;
  const nextActive = input.isActive ?? existing.isActive;
  const nextPercentage = input.percentageBasisPoints !== undefined ? input.percentageBasisPoints : existing.percentageBasisPoints;
  if (nextType === "PERCENTAGE" && nextActive) {
    const existingTotal = await validatePercentageAllocation(userId, id);
    if (existingTotal + (nextPercentage ?? 0) > 10000) {
      throw new PaymentServiceError("INVALID_SPLIT_RULE", "Combined percentage allocations cannot exceed 100%.", 400);
    }
  }
  if (nextType === "PERCENTAGE") {
    if (typeof nextPercentage !== "number" || nextPercentage <= 0 || nextPercentage > 10000) {
      throw new PaymentServiceError("INVALID_SPLIT_RULE", "Percentage must be between 0.01% and 100%.", 400);
    }
  }
  if (nextType === "FIXED") {
    const nextAmount = input.amountKobo !== undefined ? input.amountKobo : (existing.amountKobo?.toString() ?? null);
    if (!nextAmount || BigInt(nextAmount) <= 0n) {
      throw new PaymentServiceError("INVALID_SPLIT_RULE", "Fixed amount must be positive.", 400);
    }
  }
  if (input.destination === "BENEFICIARY" || (existing.destination === "BENEFICIARY" && input.destination === undefined)) {
    const bid = input.beneficiaryId !== undefined ? input.beneficiaryId : existing.beneficiaryId;
    if (bid) {
      const beneficiary = await prisma.beneficiary.findUnique({ where: { id: bid } });
      if (!beneficiary || beneficiary.userId !== userId) throw new PaymentServiceError("INVALID_SPLIT_RULE", "Beneficiary not found.", 400);
    }
  }
  return prisma.splitRule.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.type !== undefined ? { type: input.type } : {}),
      ...(input.destination !== undefined ? { destination: input.destination } : {}),
      ...(input.amountKobo !== undefined ? { amountKobo: input.amountKobo ? BigInt(input.amountKobo) : null } : {}),
      ...(input.percentageBasisPoints !== undefined ? { percentageBasisPoints: input.percentageBasisPoints } : {}),
      ...(input.beneficiaryId !== undefined ? { beneficiaryId: input.beneficiaryId } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

export async function deleteSplitRule(userId: string, id: string) {
  const existing = await prisma.splitRule.findUnique({ where: { id } });
  if (!existing || existing.userId !== userId) throw new PaymentServiceError("NOT_FOUND", "Split rule not found.", 404);
  await prisma.splitRule.delete({ where: { id } });
  return { deleted: true };
}


// ---------- Split calculation & execution ----------

export type SplitAllocationPlan = {
  ruleId: string;
  ruleName: string;
  type: "PERCENTAGE" | "FIXED";
  destination: "SAVINGS" | "BENEFICIARY";
  beneficiaryId: string | null;
  amountKobo: bigint;
};

export function calculateSplitAllocations(
  rules: Array<{ id: string; name: string; type: string; destination: string; amountKobo: bigint | null; percentageBasisPoints: number | null; beneficiaryId: string | null; isActive: boolean }>,
  totalAmountKobo: bigint,
): { plans: SplitAllocationPlan[]; allocatedTotal: bigint; unallocated: bigint } {
  const active = rules.filter((r) => r.isActive);
  const plans: SplitAllocationPlan[] = [];
  let allocated = 0n;
  for (const rule of active) {
    if (allocated >= totalAmountKobo) break;
    let amount = 0n;
    if (rule.type === "PERCENTAGE") {
      if (typeof rule.percentageBasisPoints !== "number") continue;
      amount = (totalAmountKobo * BigInt(rule.percentageBasisPoints)) / 10000n;
    } else {
      if (rule.amountKobo === null) continue;
      amount = rule.amountKobo;
    }
    if (amount <= 0n) continue;
    const remaining = totalAmountKobo - allocated;
    if (amount > remaining) amount = remaining;
    allocated += amount;
    plans.push({
      ruleId: rule.id,
      ruleName: rule.name,
      type: rule.type as "PERCENTAGE" | "FIXED",
      destination: rule.destination as "SAVINGS" | "BENEFICIARY",
      beneficiaryId: rule.beneficiaryId,
      amountKobo: amount,
    });
  }
  return { plans, allocatedTotal: allocated, unallocated: totalAmountKobo - allocated };
}

// ---------- Wallet management ----------

export async function getOrCreateWallet(userId: string) {
  return prisma.wallet.upsert({
    where: { userId },
    create: { userId, currency: "NGN", status: "ACTIVE" },
    update: {},
  });
}

export async function getWalletSummary(userId: string) {
  const wallet = await getOrCreateWallet(userId);
  const ledgerAccount = await prisma.ledgerAccount.findUnique({ where: { code: `USER_WALLET_NGN:${userId}` } });
  let balanceKobo = 0n;
  if (ledgerAccount) {
    const entries = await prisma.ledgerEntry.findMany({ where: { accountId: ledgerAccount.id } });
    for (const entry of entries) {
      if (entry.direction === "CREDIT") balanceKobo += entry.amountKobo;
      else balanceKobo -= entry.amountKobo;
    }
  }
  return { wallet, balanceKobo: balanceKobo.toString() };
}

export async function updateWalletName(userId: string, name: string) {
  if (!name.trim()) throw new PaymentServiceError("INVALID_WALLET", "Wallet name is required.", 400);
  const wallet = await getOrCreateWallet(userId);
  return prisma.wallet.update({ where: { id: wallet.id }, data: { walletName: name.trim() } });
}

export async function listWalletTransactions(userId: string, limit = 50, offset = 0) {
  const ledgerAccount = await prisma.ledgerAccount.findUnique({ where: { code: `USER_WALLET_NGN:${userId}` } });
  if (!ledgerAccount) return { transactions: [], total: 0 };
  const [entries, total] = await Promise.all([
    prisma.ledgerEntry.findMany({
      where: { accountId: ledgerAccount.id },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
      include: { transaction: true },
    }),
    prisma.ledgerEntry.count({ where: { accountId: ledgerAccount.id } }),
  ]);
  return {
    transactions: entries.map((e) => ({
      id: e.id,
      transactionId: e.transactionId,
      reference: e.transaction.reference,
      type: e.transaction.type,
      status: e.transaction.status,
      amountKobo: e.amountKobo.toString(),
      direction: e.direction,
      description: e.description,
      createdAt: e.createdAt,
    })),
    total,
  };
}

// ---------- Transactions ----------

export async function listTransactions(userId: string, limit = 50, offset = 0) {
  const account = await prisma.collectionAccount.findUnique({ where: { userId } });
  if (!account) return { transactions: [], total: 0 };
  const [payments, total] = await Promise.all([
    prisma.payment.findMany({
      where: { collectionAccountId: account.id },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.payment.count({ where: { collectionAccountId: account.id } }),
  ]);
  return {
    transactions: payments.map((p) => ({
      id: p.id,
      provider: p.provider,
      providerReference: p.providerReference,
      amountKobo: p.amountKobo.toString(),
      status: p.status,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
    })),
    total,
  };
}

// ---------- Split rule validation enhancement ----------

export async function validatePercentageAllocation(userId: string, excludeId?: string) {
  const rules = await prisma.splitRule.findMany({ where: { userId, isActive: true, type: "PERCENTAGE" } });
  let total = 0;
  for (const r of rules) {
    if (excludeId && r.id === excludeId) continue;
    total += r.percentageBasisPoints ?? 0;
  }
  return total;
}
