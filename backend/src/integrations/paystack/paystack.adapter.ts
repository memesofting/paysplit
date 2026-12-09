import { createHmac, timingSafeEqual } from "node:crypto";
import { getPaystackConfig } from "../../config/env.js";
import { PaystackRequestError, paystackRequest } from "./paystack.client.js";
import type { PaystackCustomer, PaystackDedicatedAccount } from "./paystack.types.js";

export type PaystackCustomerInput = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
};

export async function getOrCreatePaystackCustomer(input: PaystackCustomerInput): Promise<PaystackCustomer> {
  try {
    return await paystackRequest<PaystackCustomer>(
      `/customer/${encodeURIComponent(input.email)}`,
      "GET",
      undefined,
      "customer.retrieve",
      [input.email, input.firstName, input.lastName, input.phone],
    );
  } catch (error: unknown) {
    if (!(error instanceof PaystackRequestError) || error.statusCode !== 404) throw error;
  }

  return paystackRequest<PaystackCustomer>("/customer", "POST", {
    email: input.email,
    first_name: input.firstName,
    last_name: input.lastName,
    phone: input.phone,
  }, "customer.create", [input.email, input.firstName, input.lastName, input.phone]);
}

export function assignDedicatedAccount(input: PaystackCustomerInput): Promise<PaystackDedicatedAccount> {
  const config = getPaystackConfig();
  return paystackRequest<PaystackDedicatedAccount>("/dedicated_account/assign", "POST", {
    email: input.email,
    first_name: input.firstName,
    last_name: input.lastName,
    phone: input.phone,
    country: "NG",
    ...(config.secretKey.startsWith("sk_test_") ? { preferred_bank: "test-bank" } : {}),
  }, "dedicated_account.assign", [input.email, input.firstName, input.lastName, input.phone]);
}

/** Verifies Paystack's legacy HMAC-SHA512 signature over the exact raw body. */
export function verifyPaystackSignature(rawBody: Buffer, signature: string | undefined): boolean {
  if (!Buffer.isBuffer(rawBody) || !signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const config = getPaystackConfig();
  const expectedSignature = createHmac("sha512", config.secretKey).update(rawBody).digest("hex");
  const expected = Buffer.from(expectedSignature, "hex");
  const supplied = Buffer.from(signature, "hex");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
