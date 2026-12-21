export type ApiFieldError = {
  field: string;
  message: string;
};

export type ApiSuccessEnvelope<T> = {
  status: "success";
  message?: string;
  data: T;
};

export type ApiErrorEnvelope = {
  status: "error";
  message: string;
  code?: string;
  errors?: ApiFieldError[];
};

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

/* Auth -------------------------------------------------------------------- */

export type UserRole = "USER" | "ADMIN";
export type UserStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED";

export type PublicUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber: string | null;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  emailVerified: boolean;
};

export type RegisteredUser = Pick<
  PublicUser,
  | "id"
  | "email"
  | "firstName"
  | "lastName"
  | "phoneNumber"
  | "emailVerifiedAt"
  | "createdAt"
>;

export type RegisterInput = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
};

export type RegisterResponse = {
  user: RegisteredUser;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type AuthResponse = {
  user: PublicUser;
};

/* KYC --------------------------------------------------------------------- */

export type KycVerificationStatus =
  | "PENDING"
  | "PROCESSING"
  | "IN_REVIEW"
  | "VERIFIED"
  | "REJECTED"
  | "EXPIRED"
  | "FAILED";

export type KycProvider = "PAYSTACK" | "MONNIFY" | "DIDIT";
export type KycVerificationType = "BVN" | "NIN" | "LIVENESS" | "IDENTITY";

export type KycVerification = {
  id: string;
  status: KycVerificationStatus;
  provider: KycProvider;
  verificationType: KycVerificationType;
  failureReason: string | null;
  submittedAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Only present on the start endpoint so the browser can launch hosted KYC. */
  verificationUrl?: string | null;
};

export type KycStatus = KycVerificationStatus | "NOT_STARTED";

export type KycStatusResponse = {
  status: KycStatus;
  isVerified: boolean;
  kyc: KycVerification | null;
};

export type StartKycResponse = {
  kyc: KycVerification;
};

/* Payments ---------------------------------------------------------------- */

export type FinancialAccountStatus =
  | "PENDING"
  | "ACTIVE"
  | "FAILED"
  | "SUSPENDED"
  | "CLOSED";

export type VirtualAccountStatus = FinancialAccountStatus | "NOT_ASSIGNED";
export type Currency = "NGN";

export type VirtualAccount = {
  accountNumber: string | null;
  accountName: string | null;
  bankName: string | null;
  currency: Currency | null;
  status: VirtualAccountStatus;
};

export type VirtualAccountResponse = {
  account: VirtualAccount;
};

/* Wallets ----------------------------------------------------------------- */

export type Wallet = {
  id: string;
  walletName: string;
  currency: Currency;
  status: FinancialAccountStatus;
};

export type WalletSummary = {
  wallet: Wallet;
  balanceKobo: string;
};

export type WalletTransaction = {
  id: string;
  transactionId: string;
  reference: string;
  type: string;
  status: string;
  amountKobo: string;
  direction: string;
  description: string | null;
  createdAt: string;
};

export type WalletTransactionsResponse = {
  transactions: WalletTransaction[];
  total: number;
};

/* Transactions ------------------------------------------------------------ */

export type Transaction = {
  id: string;
  provider: string;
  providerReference: string;
  amountKobo: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
};

export type TransactionsResponse = {
  transactions: Transaction[];
  total: number;
};

/* Split rules ------------------------------------------------------------- */

export type SplitRule = {
  id: string;
  name: string;
  type: "PERCENTAGE" | "FIXED";
  destination: "SAVINGS" | "BENEFICIARY";
  amountKobo: string | null;
  percentageBasisPoints: number | null;
  beneficiaryId: string | null;
  priority: number;
  isActive: boolean;
  beneficiary?: {
    id: string;
    accountName: string;
    bankName: string;
  } | null;
};

/* Health ------------------------------------------------------------------ */

export type HealthResponse = {
  status: "success";
  message: string;
};
