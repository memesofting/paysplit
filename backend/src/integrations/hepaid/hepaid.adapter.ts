import { createHmac, timingSafeEqual } from "node:crypto";
import { getHepaidConfig } from "../../config/env.js";
import { hepaidRequest } from "./hepaid.client.js";
import type { HepaidCreateVirtualAccountInput, HepaidVirtualAccount } from "./hepaid.types.js";

export async function createHepaidVirtualAccount(
  input: HepaidCreateVirtualAccountInput,
  idempotencyKey: string,
): Promise<HepaidVirtualAccount> {
  return hepaidRequest<HepaidVirtualAccount>(
    "/virtual-accounts",
    "POST",
    {
      reference: input.reference,
      customer: input.customer,
      accountName: input.accountName,
      currency: input.currency,
      metadata: input.metadata,
    },
    "virtual_account.create",
    [input.customer.email, input.customer.name],
    idempotencyKey,
  );
}

export function verifyHepaidSignature(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
  if (!Buffer.isBuffer(rawBody) || !signature) return false;
  const parts = Object.fromEntries(
    signature.split(",").map((part) => {
      const idx = part.indexOf("=");
      return idx >= 0 ? [part.slice(0, idx), part.slice(idx + 1)] : [part, ""];
    }),
  );
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1 || !/^\d+$/.test(t)) return false;
  const expected = createHmac("sha256", secret).update(`${t}.`).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const suppliedBuf = Buffer.from(v1, "hex");
  if (expectedBuf.length !== suppliedBuf.length) return false;
  if (!timingSafeEqual(expectedBuf, suppliedBuf)) return false;
  const now = Math.floor(Date.now() / 1000);
  return Math.abs(now - Number(t)) <= 300;
}

export function getHepaidWebhookSecret(): string {
  return getHepaidConfig().webhookSecret;
}

export type HepaidTransferInput = {
  reference: string;
  amount: number;
  currency: string;
  recipient: { bankCode: string; bankName?: string | null; accountNumber: string; accountName: string };
  narration: string;
  metadata?: Record<string, string>;
};

export async function createHepaidTransfer(input: HepaidTransferInput, idempotencyKey: string) {
  return hepaidRequest<Record<string, unknown>>(
    "/transfers",
    "POST",
    {
      reference: input.reference,
      amount: input.amount,
      currency: input.currency,
      recipient: input.recipient,
      narration: input.narration,
      metadata: input.metadata,
    },
    "transfer.create",
    [],
    idempotencyKey,
  );
}