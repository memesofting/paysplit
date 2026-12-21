export type MonnifyReservedAccountRequest = {
  accountReference: string;
  accountName: string;
  currencyCode: string;
  contractCode: string;
  customerEmail: string;
  customerName: string;
  bvn?: string;
  nin?: string;
  getAllAvailableBanks?: boolean;
  preferredBanks?: string[];
  incomeSplitConfig?: MonnifyIncomeSplitConfig[];
  allowedPaymentSources?: MonnifyAllowedPaymentSource[];
  restrictPaymentSource?: boolean;
  metadata?: Record<string, string>;
};

export type MonnifyIncomeSplitConfig = {
  subAccountCode: string;
  feePercentage?: number;
  splitPercentage?: number;
  splitAmount?: number;
  feeBearer?: boolean;
};

export type MonnifyAllowedPaymentSource = {
  accountNumber?: string;
  accountName?: string;
  bankCode?: string;
};

export type MonnifyReservedAccountResponse = {
  accountReference: string;
  accountName: string;
  currencyCode: string;
  customerEmail: string;
  customerName: string;
  accounts: Array<{
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  }>;
  collectionChannel?: string;
  reservationReference?: string;
  reservedAccountType?: string;
  status: string;
  createdOn?: string;
  contractCode?: string;
  incomeSplitConfig?: MonnifyIncomeSplitConfig[];
  restrictPaymentSource?: boolean;
};

export type MonnifyWebhookPayload = {
  eventType: string;
  eventData: MonnifyTransactionEventData;
};

export type MonnifyTransactionEventData = {
  transactionReference: string;
  paymentReference: string;
  amountPaid: number;
  totalPayable: number;
  settlementAmount: number;
  paidOn: string;
  paymentStatus: string;
  paymentDescription?: string;
  paymentMethod?: string;
  currency: string;
  bankCode?: string;
  bankName?: string;
  destinationAccountNumber?: string;
  destinationAccountName?: string;
  destinationBankName?: string;
  product?: {
    type: string;
    reference: string;
  };
  customer?: {
    email?: string;
    name?: string;
  };
  transactionHash?: string;
};

export type MonnifySubAccount = {
  subAccountCode: string;
  accountNumber: string;
  accountName: string;
  bankCode: string;
  bankName: string;
  currencyCode: string;
  splitPercentage?: number;
  splitAmount?: number;
};
