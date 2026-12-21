import { API_BASE_URL, API_ROUTES } from "./config";
import { apiDelete, apiGet, apiPatch, apiPost, type ApiRequestOptions } from "./core";
import type {
  AuthResponse,
  HealthResponse,
  KycStatusResponse,
  LoginInput,
  RegisterInput,
  RegisterResponse,
  SplitRule,
  StartKycResponse,
  Transaction,
  TransactionsResponse,
  VirtualAccountResponse,
  Wallet,
  WalletSummary,
  WalletTransactionsResponse,
} from "./types";

type RequestOptions = Pick<ApiRequestOptions, "signal" | "timeoutMs">;

export const authApi = {
  register(input: RegisterInput, options?: RequestOptions) {
    return apiPost<RegisterResponse>(API_BASE_URL, API_ROUTES.auth.register, {
      ...options,
      body: input,
    });
  },

  login(input: LoginInput, options?: RequestOptions) {
    return apiPost<AuthResponse>(API_BASE_URL, API_ROUTES.auth.login, {
      ...options,
      body: input,
    });
  },

  me(options?: RequestOptions) {
    return apiGet<AuthResponse>(API_BASE_URL, API_ROUTES.auth.me, options);
  },

  logout(options?: RequestOptions) {
    return apiPost<void>(API_BASE_URL, API_ROUTES.auth.logout, options);
  },
};

export const kycApi = {
  start(options?: RequestOptions) {
    return apiPost<StartKycResponse>(API_BASE_URL, API_ROUTES.kyc.start, {
      ...options,
      body: {},
    });
  },

  status(options?: RequestOptions) {
    return apiGet<KycStatusResponse>(API_BASE_URL, API_ROUTES.kyc.status, options);
  },
};

export const paymentsApi = {
  requestVirtualAccount(options?: RequestOptions) {
    return apiPost<VirtualAccountResponse>(
      API_BASE_URL,
      API_ROUTES.payments.virtualAccount,
      options,
    );
  },

  getVirtualAccount(options?: RequestOptions) {
    return apiGet<VirtualAccountResponse>(
      API_BASE_URL,
      API_ROUTES.payments.virtualAccount,
      options,
    );
  },

  getWallet(options?: RequestOptions) {
    return apiGet<WalletSummary>(API_BASE_URL, API_ROUTES.payments.wallet, options);
  },

  updateWallet(name: string, options?: RequestOptions) {
    return apiPatch<Wallet>(API_BASE_URL, API_ROUTES.payments.wallet, {
      ...options,
      body: { name },
    });
  },

  getWalletTransactions(options?: RequestOptions) {
    return apiGet<WalletTransactionsResponse>(
      API_BASE_URL,
      API_ROUTES.payments.walletTransactions,
      options,
    );
  },

  getTransactions(options?: RequestOptions) {
    return apiGet<TransactionsResponse>(
      API_BASE_URL,
      API_ROUTES.payments.transactions,
      options,
    );
  },

  listBeneficiaries(options?: RequestOptions) {
    return apiGet<{ beneficiaries: any[] }>(
      API_BASE_URL,
      API_ROUTES.payments.beneficiaries,
      options,
    );
  },

  createBeneficiary(input: any, options?: RequestOptions) {
    return apiPost<{ beneficiary: any }>(
      API_BASE_URL,
      API_ROUTES.payments.beneficiaries,
      { ...options, body: input },
    );
  },

  deleteBeneficiary(id: string, options?: RequestOptions) {
    return apiDelete<{ deleted: boolean }>(
      API_BASE_URL,
      `/api/payments/beneficiaries/${id}`,
      options,
    );
  },

  listSplitRules(options?: RequestOptions) {
    return apiGet<{ rules: SplitRule[] }>(
      API_BASE_URL,
      API_ROUTES.payments.splitRules,
      options,
    );
  },

  createSplitRule(input: any, options?: RequestOptions) {
    return apiPost<{ rule: SplitRule }>(
      API_BASE_URL,
      API_ROUTES.payments.splitRules,
      { ...options, body: input },
    );
  },

  updateSplitRule(id: string, input: any, options?: RequestOptions) {
    return apiPatch<{ rule: SplitRule }>(
      API_BASE_URL,
      `/api/payments/split-rules/${id}`,
      { ...options, body: input },
    );
  },

  deleteSplitRule(id: string, options?: RequestOptions) {
    return apiDelete<{ deleted: boolean }>(
      API_BASE_URL,
      `/api/payments/split-rules/${id}`,
      options,
    );
  },
};

export const healthApi = {
  check(options?: RequestOptions) {
    return apiGet<HealthResponse>(API_BASE_URL, API_ROUTES.health, options);
  },
};
