import { monnifyRequest, MonnifyRequestError } from "./monnify.client.js";
import type { MonnifyReservedAccountRequest } from "./monnify.types.js";
import type { MonnifyReservedAccountResponse } from "./monnify.types.js";
import type { MonnifyIncomeSplitConfig } from "./monnify.types.js";
import type { MonnifySubAccount } from "./monnify.types.js";
import { getMonnifyConfig } from "../../config/env.js";
import { prisma } from "../../config/db.js";

export { MonnifyRequestError } from "./monnify.client.js";

export async function createMonnifyReservedAccount(input: {
  userId: string;
  userEmail: string;
  userFirstName: string;
  userLastName: string;
  bvn?: string;
  nin?: string;
}): Promise<{
  account: MonnifyReservedAccountResponse;
  reused: boolean;
}> {
  const accountReference = `paysplit_${input.userId}`;

  // Check DB first for existing account with valid account details.
  const existingAccount = await prisma.collectionAccount.findUnique({
    where: { userId: input.userId },
  });
  if (
    existingAccount &&
    (existingAccount.status === "ACTIVE" || existingAccount.status === "PENDING") &&
    existingAccount.provider === "MONNIFY" &&
    existingAccount.accountNumber
  ) {
    const account: MonnifyReservedAccountResponse = {
      accountReference: existingAccount.providerAccountId ?? accountReference,
      accountName: existingAccount.accountName ?? `${input.userFirstName} ${input.userLastName}`,
      currencyCode: existingAccount.currency ?? "NGN",
      customerEmail: input.userEmail,
      customerName: `${input.userFirstName} ${input.userLastName}`,
      status: existingAccount.status ?? "ACTIVE",
      accounts: existingAccount.accountNumber
        ? [
            {
              bankCode: existingAccount.bankCode ?? "",
              bankName: existingAccount.bankName ?? "",
              accountNumber: existingAccount.accountNumber,
              accountName: existingAccount.accountName ?? `${input.userFirstName} ${input.userLastName}`,
            },
          ]
        : [],
    };
    return { account, reused: true };
  }

  // Try to reuse an existing Monnify account under our deterministic reference
  // before attempting creation (handles orphaned/partially persisted accounts).
  try {
    const existing = await monnifyRequest<MonnifyReservedAccountResponse>(
      `/api/v2/bank-transfer/reserved-accounts/${encodeURIComponent(accountReference)}`,
      "GET",
      undefined,
      "reserved_accounts.get",
      [input.userEmail],
    );
    if (existing && Array.isArray(existing.accounts) && existing.accounts.length > 0) {
      return { account: existing, reused: true };
    }
  } catch {
    // Not found or unavailable; proceed to creation.
  }

  const config = getMonnifyConfig();

  const requestBody: MonnifyReservedAccountRequest = {
    accountReference,
    accountName: `${input.userFirstName} ${input.userLastName}`,
    currencyCode: "NGN",
    contractCode: config.contractCode,
    customerEmail: input.userEmail,
    customerName: `${input.userFirstName} ${input.userLastName}`,
    ...(input.bvn ? { bvn: input.bvn } : {}),
    ...(input.nin ? { nin: input.nin } : {}),
    getAllAvailableBanks: true,
    metadata: { userId: input.userId },
  };

  try {
    const response = await monnifyRequest<MonnifyReservedAccountResponse>(
      "/api/v2/bank-transfer/reserved-accounts",
      "POST",
      requestBody,
      "reserved_accounts.create",
      [input.userEmail, input.userFirstName, input.userLastName],
    );

    const account: MonnifyReservedAccountResponse = response;
    return { account, reused: false };
  } catch (error: unknown) {
    // If Monnify reports an existing account for this customer (R42), try to
    // recover it before failing. First try our deterministic reference, then
    // fall back to any account already persisted in the database.
    if (error instanceof MonnifyRequestError) {
      const message = error.providerMessage ?? "";
      if (
        message.toLowerCase().includes("cannot reserve more than 1") ||
        error.providerCode === "R42"
      ) {
        // Attempt recovery by deterministic reference.
        try {
          const recovered = await monnifyRequest<MonnifyReservedAccountResponse>(
            `/api/v2/bank-transfer/reserved-accounts/${encodeURIComponent(accountReference)}`,
            "GET",
            undefined,
            "reserved_accounts.get",
            [input.userEmail],
          );
          if (recovered && Array.isArray(recovered.accounts) && recovered.accounts.length > 0) {
            return { account: recovered, reused: true };
          }
        } catch {
          // Recovery by reference failed; fall through to DB check.
        }

        // Fall back to any account already persisted in the database, even if
        // it was marked FAILED/PENDING, so we can reuse its details when
        // Monnify still holds the account.
        if (existingAccount && existingAccount.provider === "MONNIFY" && existingAccount.accountNumber) {
          const account: MonnifyReservedAccountResponse = {
            accountReference: existingAccount.providerAccountId ?? accountReference,
            accountName: existingAccount.accountName ?? `${input.userFirstName} ${input.userLastName}`,
            currencyCode: existingAccount.currency ?? "NGN",
            customerEmail: input.userEmail,
            customerName: `${input.userFirstName} ${input.userLastName}`,
            status: existingAccount.status ?? "ACTIVE",
            accounts: existingAccount.accountNumber
              ? [
                  {
                    bankCode: existingAccount.bankCode ?? "",
                    bankName: existingAccount.bankName ?? "",
                    accountNumber: existingAccount.accountNumber,
                    accountName: existingAccount.accountName ?? `${input.userFirstName} ${input.userLastName}`,
                  },
                ]
              : [],
          };
          return { account, reused: true };
        }

        // If we cannot recover the account, rethrow the original error so the
        // caller can inform the user (Monnify limits to 1 account per customer).
        throw error;
      }
      throw error;
    }
    throw new MonnifyRequestError({
      statusCode: 502,
      operation: "reserved_accounts.create",
      providerMessage: error instanceof Error ? error.message : "Monnify request failed.",
      providerCode: "monnify_provider_error",
    });
  }
}

export async function updateMonnifyIncomeSplitConfig(
  accountReference: string,
  splitConfigs: MonnifyIncomeSplitConfig[],
): Promise<void> {
  await monnifyRequest<void>(
    `/api/v2/reserved-accounts/${accountReference}/income-split-config`,
    "PUT",
    { incomeSplitConfig: splitConfigs },
    "reserved_accounts.update_income_split_config",
  );
}

export async function retrieveMonnifySubAccount(subAccountCode: string): Promise<MonnifySubAccount> {
  const response = await monnifyRequest<MonnifySubAccount>(
    `/subaccounts/${subAccountCode}`,
    "GET",
    undefined,
    "subaccounts.retrieve",
  );
  return response;
}
