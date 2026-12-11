"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { authApi } from "@/lib/api";
import { ApiError } from "@/lib/api/error";
import type { LoginInput, PublicUser } from "@/lib/api/types";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export type AuthContextValue = {
  /** Session restoration state. */
  status: AuthStatus;
  /** The safe public user returned by the backend session, never a token. */
  user: PublicUser | null;
  /**
   * Set when the session could not be checked for a reason other than a
   * genuine 401 (for example, the backend was unreachable).
   */
  sessionError: string | null;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<PublicUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<PublicUser | null>;
  clearSession: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Central authentication state. The only credential is the backend's
 * HTTP-only session cookie; this provider never reads or stores a token in
 * localStorage, sessionStorage or JavaScript-readable cookies.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<PublicUser | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const requestRef = useRef<{
    id: number;
    promise: Promise<PublicUser | null>;
  } | null>(null);
  const requestIdRef = useRef(0);
  const generationRef = useRef(0);

  const applyUnauthenticated = useCallback((message: string | null) => {
    setUser(null);
    setSessionError(message);
    setStatus("unauthenticated");
  }, []);

  const clearSession = useCallback(() => {
    // Invalidate any in-flight `me` response so it cannot re-authenticate the
    // UI after a logout or expiry.
    generationRef.current += 1;
    requestRef.current = null;
    applyUnauthenticated(null);
  }, [applyUnauthenticated]);

  const fetchUser = useCallback(async (): Promise<PublicUser | null> => {
    if (requestRef.current) return requestRef.current.promise;

    const generation = generationRef.current;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    const request: Promise<PublicUser | null> = (async () => {
      try {
        const { user: nextUser } = await authApi.me();

        if (generation === generationRef.current) {
          setUser(nextUser);
          setSessionError(null);
          setStatus("authenticated");
          return nextUser;
        }

        // A logout or newer session check superseded this response.
        return null;
      } catch (error: unknown) {
        if (generation === generationRef.current) {
          if (error instanceof ApiError && error.isUnauthorized) {
            applyUnauthenticated(null);
          } else {
            applyUnauthenticated(
              error instanceof ApiError
                ? error.message
                : "We couldn't check your session. Please try again.",
            );
          }
        }

        return null;
      } finally {
        if (requestRef.current?.id === requestId) {
          requestRef.current = null;
        }
      }
    })();

    requestRef.current = { id: requestId, promise: request };

    return request;
  }, [applyUnauthenticated]);

  useEffect(() => {
    void fetchUser();
  }, [fetchUser]);

  // Re-check a believed session when the tab regains focus so revoked or
  // expired sessions are noticed without a full page reload.
  useEffect(() => {
    if (status !== "authenticated") return;

    const revalidate = () => {
      if (document.visibilityState !== "visible") return;
      void fetchUser();
    };

    document.addEventListener("visibilitychange", revalidate);
    window.addEventListener("focus", revalidate);

    return () => {
      document.removeEventListener("visibilitychange", revalidate);
      window.removeEventListener("focus", revalidate);
    };
  }, [status, fetchUser]);

  const login = useCallback(
    async (input: LoginInput) => {
      await authApi.login(input);

      // Discard a session check that was already in flight before sign-in;
      // otherwise its older 401 could be mistaken for the new session result.
      generationRef.current += 1;
      requestRef.current = null;

      // The login response is not trusted for identity: ask the session
      // endpoint which user the HTTP-only cookie now represents.
      const nextUser = await fetchUser();

      if (!nextUser) {
        throw new ApiError({
          status: 401,
          message: "Your session could not be established. Please sign in again.",
        });
      }

      return nextUser;
    },
    [fetchUser],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error: unknown) {
      // A session that is already gone is a successful logout; a transport
      // or server failure is surfaced so the UI does not claim it succeeded.
      if (!(error instanceof ApiError && error.isUnauthorized)) {
        throw error;
      }
    }

    clearSession();
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionError,
      isAuthenticated: status === "authenticated" && user !== null,
      login,
      logout,
      refresh: fetchUser,
      clearSession,
    }),
    [status, user, sessionError, login, logout, fetchUser, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }

  return context;
}
