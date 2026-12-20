import { API_BASE_URL, API_ROUTES } from "./config";
import { apiGet, apiPost, type ApiRequestOptions } from "./core";
import type {
  AuthResponse,
  HealthResponse,
  KycStatusResponse,
  LoginInput,
  RegisterInput,
  RegisterResponse,
  StartKycResponse,
  VirtualAccountResponse,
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
};

export const healthApi = {
  check(options?: RequestOptions) {
    return apiGet<HealthResponse>(API_BASE_URL, API_ROUTES.health, options);
  },
};
