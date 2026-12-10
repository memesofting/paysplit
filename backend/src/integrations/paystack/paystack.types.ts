export type PaystackCustomer = {
  customer_code: string;
  email: string;
};

export type PaystackDedicatedAccount = {
  id?: number | string;
  account_number?: string;
  account_name?: string;
  bank?: { name?: string; slug?: string; id?: number };
  currency?: string;
  active?: boolean;
  assigned?: boolean;
  customer?: { customer_code?: string; email?: string };
};

export type PaystackEnvelope<T> = {
  status: boolean;
  message?: string;
  data: T;
};

export type PaystackWebhookPayload = {
  event: string;
  data: Record<string, unknown>;
};
