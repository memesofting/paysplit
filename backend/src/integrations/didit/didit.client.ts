import { getDiditConfig, getDiditTimeoutMs } from "../../config/env.js";
import { ProviderRequestError } from "../../modules/kyc/kyc.provider.js";
import type {
  DiditCreateSessionResponse,
  DiditDecisionResponse,
  DiditErrorResponse,
} from "./didit.types.js";

type DiditRequestOptions = {
  method: "GET" | "POST";
  body?: string;
};

async function diditRequest<T>(
  path: string,
  options: DiditRequestOptions,
): Promise<T> {
  const config = getDiditConfig();
  let response: Response;

  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method: options.method,
      headers: {
        "content-type": "application/json",
        "x-api-key": config.apiKey,
      },
      ...(options.body === undefined ? {} : { body: options.body }),
      signal: AbortSignal.timeout(getDiditTimeoutMs()),
    });
  } catch (error: unknown) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");

    throw new ProviderRequestError(
      timedOut
        ? "The identity provider request timed out."
        : "Unable to reach the identity provider.",
      { cause: error },
    );
  }

  if (!response.ok) {
    let errorBody: DiditErrorResponse | null = null;

    try {
      errorBody = (await response.json()) as DiditErrorResponse;
    } catch {
      errorBody = null;
    }

    throw new ProviderRequestError(
      `The identity provider responded with status ${response.status}.`,
      {
        statusCode: response.status,
        ...(errorBody?.code ? { code: errorBody.code } : {}),
        ...(errorBody?.request_id ? { requestId: errorBody.request_id } : {}),
      },
    );
  }

  try {
    return (await response.json()) as T;
  } catch (error: unknown) {
    throw new ProviderRequestError(
      "The identity provider returned an invalid response.",
      { statusCode: response.status, cause: error },
    );
  }
}

export function createDiditSession(input: {
  workflowId: string;
  vendorData: string;
  callbackUrl: string | undefined;
}): Promise<DiditCreateSessionResponse> {
  const body: Record<string, string> = {
    workflow_id: input.workflowId,
    vendor_data: input.vendorData,
  };

  if (input.callbackUrl) {
    body.callback = input.callbackUrl;
  }

  return diditRequest<DiditCreateSessionResponse>("/v3/session/", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function getDiditDecision(
  sessionId: string,
): Promise<DiditDecisionResponse> {
  return diditRequest<DiditDecisionResponse>(
    `/v3/session/${encodeURIComponent(sessionId)}/decision/`,
    { method: "GET" },
  );
}
