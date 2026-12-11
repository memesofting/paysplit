import { useCallback, useEffect, useState } from "react";

import { kycApi } from "@/lib/api";
import { ApiError } from "@/lib/api/error";
import type { KycStatus, KycStatusResponse } from "@/lib/api/types";

export type KycStatusState =
  | { phase: "loading" }
  | { phase: "ready"; status: KycStatusResponse }
  | { phase: "error"; message: string };

const ACTIVE_KYC_STATUSES = ["PENDING", "PROCESSING", "IN_REVIEW"] as const;

const ACTIVE_POLL_INTERVAL_MS = 5_000;

/** True while the backend reports a verification session that can still change state. */
export function isKycActiveStatus(status: KycStatus): boolean {
  return (ACTIVE_KYC_STATUSES as readonly string[]).includes(status);
}

/**
 * Loads the real KYC status through the backend session and keeps it
 * fresh: on load, when the window regains focus, when the tab becomes
 * visible, and (while a verification session is active) on a short
 * polling interval. The status is never derived from a browser
 * redirect or a local guess.
 */
export function useKycStatus() {
  const [state, setState] = useState<KycStatusState>({ phase: "loading" });

  // The request only updates state from a promise callback, so mounting
  // this hook never triggers a synchronous setState during render commit.
  const load = useCallback(() => {
    void kycApi.status()
      .then((status: KycStatusResponse) => {
        setState({ phase: "ready", status });
      })
      .catch((error: unknown) => {
        setState({
          phase: "error",
          message:
            error instanceof ApiError
              ? error.message
              : "We couldn't check your KYC status. Please try again.",
        });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        load();
      }
    };

    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleFocus);
    };
  }, [load]);

  useEffect(() => {
    if (state.phase !== "ready") return;
    if (state.status.isVerified || !isKycActiveStatus(state.status.status)) return;

    const intervalId = window.setInterval(() => {
      load();
    }, ACTIVE_POLL_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [state, load]);

  return { state, load };
}
