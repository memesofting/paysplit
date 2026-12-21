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

  // Check DB first for existing account
  const existingAccount = await prisma.collectionAccount.findUnique({
    where: { userId: input.userId },
  });
  if (existingAccount && (existingAccount.status === "ACTIVE" || existingAccount.status === "PENDING") && existingAccount.provider === "MONNIFY" && existingAccount.accountNumber) {
    const account: MonnifyReservedAccountResponse = {
      accountReference: existingAccount.providerAccountId ?? accountReference,
      accountName: existingAccount.accountName ?? `${input.userFirstName} ${input.userLastName}`,
      currencyCode: existingAccount.currency ?? "NGN",
      customerEmail: input.userEmail,
      customerName: `${input.userFirstName} ${input.userLastName}`,
      status: existingAccount.status ?? "ACTIVE",
      accounts: existingAccount.accountNumber
        ? [{
            bankCode: existingAccount.bankCode ?? "",
            bankName: existingAccount.bankName ?? "",
            accountNumber: existingAccount.accountNumber,
            accountName: existingAccount.accountName ?? `${input.userFirstName} ${input.userLastName}`,
          }]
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
    // If Monnify reports an existing account for this customer, try to recover
    // it by our deterministic reference before failing.
    if (error instanceof MonnifyRequestError) {
      const message = error.providerMessage ?? "";
      if (message.toLowerCase().includes("cannot reserve more than 1") || error.providerCode === "R42") {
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
          // Fall through to rethrow the original error.
        }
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


