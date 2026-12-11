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
  verificationEmailDelivered: boolean;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type AuthResponse = {
  user: PublicUser;
};

export type VerifyEmailInput = {
  email: string;
  code: string;
};

export type ResendVerificationInput = {
  email: string;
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

/* Health ------------------------------------------------------------------ */

export type HealthResponse = {
  status: "success";
  message: string;
};
