export type HepaidEnvelope<T> = {
  success: boolean;
  data: T | null;
  error: { code?: string; message?: string; details?: unknown } | null;
};

export type HepaidVirtualAccountNumber = {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
};

export type HepaidVirtualAccount = {
  id: string;
  reference: string;
  mode: string;
  status: string;
  currency: string;
  accountName: string;
  accounts?: HepaidVirtualAccountNumber[];
  customer?: { id?: string; email?: string; name?: string; externalId?: string; phone?: string };
  metadata?: Record<string, string> | null;
  failureReason?: string | null;
  productId?: string;
  organizationId?: string;
  createdAt?: string;
  deallocatedAt?: string | null;
};

export type HepaidCustomerInput = {
  email: string;
  name: string;
  externalId: string;
};

export type HepaidCreateVirtualAccountInput = {
  reference: string;
  customer: HepaidCustomerInput;
  accountName: string;
  currency: string;
  metadata?: Record<string, string>;
};

export type HepaidTransferRecipient = {
  bankCode: string;
  bankName?: string;
  accountNumber: string;
  accountName: string;
};

export type HepaidTransfer = {
  id: string;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  fee?: number;
  recipient?: HepaidTransferRecipient;
  failureReason?: string | null;
  createdAt?: string;
  completedAt?: string | null;
};

export type HepaidWebhookPayload = {
  id: string;
  type: string;
  createdAt: string;
  mode: string;
  data: Record<string, unknown>;
};