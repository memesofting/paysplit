"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { paymentsApi } from "@/lib/api";
import { ApiError } from "@/lib/api/error";
import type { VirtualAccount } from "@/lib/api/types";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/home", active: true },
  { label: "Transactions", href: "/transactions" },
  { label: "Wallets", href: "/wallets" },
  { label: "Split Rules", href: "/split-rules" },
];

function NavItem({
  label,
  href,
  active,
  comingSoon,
}: {
  label: string;
  href: string | null;
  active?: boolean;
  comingSoon?: boolean;
}) {
  const className = [
    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    active
      ? "bg-primary-50 text-action"
      : "text-ink-secondary hover:bg-surface-subtle hover:text-ink",
  ].join(" ");

  if (comingSoon || !href) {
    return (
      <span
        aria-disabled="true"
        title="Coming soon"
        className={`${className} cursor-not-allowed opacity-60`}
      >
        {label}
      </span>
    );
  }

  return (
    <Link href={href} className={className}>
      {label}
    </Link>
  );
}

type AccountState =
  | { phase: "loading" }
  | { phase: "ready"; account: VirtualAccount | null }
  | { phase: "error"; message: string };

export function DashboardContent() {
  const { user } = useAuth();
  const [accountState, setAccountState] = useState<AccountState>({ phase: "loading" });
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [walletSummary, setWalletSummary] = useState<any>(null);
  const [splitRules, setSplitRules] = useState<any[]>([]);
  const [recentTx, setRecentTx] = useState<any[]>([]);
  const [showAccountDetails, setShowAccountDetails] = useState(false);

  const loadAccount = async () => {
    setAccountState({ phase: "loading" });
    try {
      const res = await paymentsApi.getVirtualAccount();
      if (res.account?.status === "NOT_ASSIGNED" || !res.account) {
        try {
          const provisioned = await paymentsApi.requestVirtualAccount();
          setProvisionError(null);
          setAccountState({ phase: "ready", account: provisioned.account });
        } catch (error: unknown) {
          setProvisionError(error instanceof ApiError ? error.message : "Account provisioning failed.");
          setAccountState({ phase: "ready", account: res.account });
        }
      } else if (res.account?.status === "FAILED") {
        // Retry provisioning for a failed record. The backend reuses the
        // existing record instead of creating a new one.
        try {
          const provisioned = await paymentsApi.requestVirtualAccount();
          setProvisionError(null);
          setAccountState({ phase: "ready", account: provisioned.account });
        } catch (error: unknown) {
          setProvisionError(error instanceof ApiError ? error.message : "Account provisioning failed.");
          setAccountState({ phase: "ready", account: res.account });
        }
      } else {
        setAccountState({ phase: "ready", account: res.account });
      }
      try { setWalletSummary(await paymentsApi.getWallet()); } catch {}
      try { setSplitRules((await paymentsApi.listSplitRules()).rules); } catch {}
      try { setRecentTx((await paymentsApi.getTransactions()).transactions.slice(0, 5)); } catch {}
    } catch (error: unknown) {
      setAccountState({
        phase: "error",
        message:
          error instanceof ApiError
            ? error.message
            : "We couldn't load your salary account. Please try again.",
      });
    }
  };

  useEffect(() => {
    void loadAccount();
  }, []);

  if (!user) return null;

  const greeting = `Welcome back, ${user.firstName}`;

  return (
    <div className="flex min-h-screen flex-col bg-surface-subtle lg:flex-row">
      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex flex-row h-16 items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-6">
          <div className="lg:hidden">
            <Logo size="sm" />
          </div>
          <div className="flex flex-row items-center gap-2">
              <div className="flex h-16 items-center gap-2.5 border-b border-border px-6">
                <Logo size="sm" />
              </div>
              <nav aria-label="Primary" className="flex flex-1 flex-row gap-1 p-4">
                {NAV_ITEMS.map((item) => (
                  <NavItem key={item.label} {...item} />
                ))}
              </nav>
              <div className="border-t border-border p-4">
                <ButtonLink href="/welcome" variant="ghost" size="sm" fullWidth>
                  Account setup
                </ButtonLink>
              </div>
          </div>
          <div className="hidden lg:block">
            <label htmlFor="dashboard-search" className="sr-only">
              Search
            </label>
            <input
              id="dashboard-search"
              type="search"
              placeholder="Search…"
              className="h-10 w-full rounded-lg border border-border bg-surface-subtle px-3 text-sm text-ink placeholder:text-ink-muted focus:border-action focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Notifications"
              className="inline-flex size-10 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle"
            >
              <svg viewBox="0 0 24 24" fill="none" className="size-5" aria-hidden="true">
                <path
                  d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2 py-1.5">
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary-50 text-sm font-semibold text-action">
                {user.firstName.charAt(0).toUpperCase()}
              </span>
              <span className="hidden text-sm font-medium text-ink sm:inline">
                {user.firstName}
              </span>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 w-full py-6">
          <div className="flex flex-col gap-6">
            <section className="bg-black h-50 bg-gradient-to-b from-slate-900 to-sky-900 px-6 py-4 flex items-end">
              <h1 className="font-display text-2xl font-semibold text-white">
                {greeting}
              </h1>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Salary account</CardTitle>
                </CardHeader>
                <CardContent>
                  {accountState.phase === "loading" ? (
                    <div className="flex items-center justify-center py-8">
                      <Spinner size="lg" />
                    </div>
                  ) : accountState.phase === "error" ? (
                    <EmptyState
                      title="Could not load salary account"
                      description={accountState.message}
                      action={
                        <Button size="sm" onClick={() => void loadAccount()}>
                          Retry
                        </Button>
                      }
                    />
                  ) : accountState.account && accountState.account.status !== "FAILED" ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-ink">Salary account balance: <span className="font-medium">—</span></span>
                        <button className="text-[text-action] hover:underline text-sm" onClick={() => setShowAccountDetails(!showAccountDetails)} aria-expanded={showAccountDetails} aria-controls="account-details">{showAccountDetails ? "Hide details" : "View details"}</button>
                      </div>
                      <p className="text-sm text-ink-muted">Status: {accountState.account.status}</p>
                      {showAccountDetails && (
                        <div id="account-details" className="mt-2 text-sm text-ink-muted space-y-1">
                          <p>Account number: {accountState.account.accountNumber}</p>
                          <p>Account name: {accountState.account.accountName ?? ""}</p>
                          <p>Bank name: {accountState.account.bankName ?? ""}</p>
                          <p>Status: {accountState.account.status}</p>
                        </div>
                      )}
                    </div>
                  ) : accountState.account?.status === "PENDING" ? (
                    <EmptyState
                      title="Provisioning in progress"
                      description="Your salary account is being created. Please wait a moment and refresh."
                      action={
                        <Button size="sm" onClick={() => void loadAccount()}>
                          Refresh
                        </Button>
                      }
                    />
                  ) : accountState.account?.status === "FAILED" ? (
                    <EmptyState
                      title="Account provisioning failed"
                      description={provisionError ?? "We couldn't create your salary account. Please retry."}
                      action={
                        <Button size="sm" onClick={() => void loadAccount()}>
                          Retry
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      title="No salary account yet"
                      description="Your salary collection account will be created automatically after identity verification is complete."
                      action={
                        <ButtonLink href="/onboarding/kyc" size="sm">
                          Verify identity
                        </ButtonLink>
                      }
                    />
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Wallets</CardTitle>
                </CardHeader>
                <CardContent>
                  {walletSummary ? (
                    <div className="space-y-2">
                      <p className="text-sm text-ink"><span className="font-medium">{walletSummary.wallet.walletName}</span></p>
                      <p className="text-sm text-ink">Balance: {(Number(walletSummary.balanceKobo) / 100).toLocaleString("en-NG", { style: "currency", currency: "NGN" })}</p>
                      <ButtonLink href="/wallets" size="sm">Manage</ButtonLink>
                    </div>
                  ) : (
                    <EmptyState title="No wallets yet" description="Your wallet will appear here." />
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Split rules</CardTitle>
                </CardHeader>
                <CardContent>
                  {splitRules.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-sm text-ink">{splitRules.length} rule(s) configured.</p>
                      <ButtonLink href="/split-rules" size="sm">Manage</ButtonLink>
                    </div>
                  ) : (
                    <EmptyState title="No split rules yet" description="Define how your salary should be split." action={<ButtonLink href="/split-rules" size="sm">Create rule</ButtonLink>} />
                  )}
                </CardContent>
              </Card>
            </section>

            <section>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Recent activity</CardTitle>
                </CardHeader>
                <CardContent>
                  {recentTx.length > 0 ? (
                    <ul className="space-y-2">
                      {recentTx.map((t: any) => (
                        <li key={t.id} className="text-sm text-ink">
                          {t.provider} · {(Number(t.amountKobo) / 100).toLocaleString("en-NG", { style: "currency", currency: "NGN" })} · {t.status}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState title="No activity yet" description="Transactions will appear here as they happen." />
                  )}
                </CardContent>
              </Card>
            </section>

            {/* Mobile bottom nav */}
            <nav
              aria-label="Mobile primary"
              className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border bg-surface px-2 py-2 lg:hidden"
            >
              {NAV_ITEMS.map((item) => (
                <span
                  key={item.label}
                  className="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium text-ink-muted"
                >
                  {item.label}
                </span>
              ))}
            </nav>
          </div>
        </main>
      </div>
    </div>
  );
}