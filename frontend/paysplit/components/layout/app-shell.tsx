"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import Image from "next/image";
import { MenuIcon, CloseIcon } from "@/components/landing/icons";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusIndicator } from "@/components/ui/status-indicator";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/home" },
  { label: "Transactions", href: "/transactions" },
  { label: "Wallets", href: "/wallets" },
  { label: "Split Rules", href: "/split-rules" },
];

export function AppShell({ children, pageTitle, showBreadcrumbs = true }: {
  children: React.ReactNode;
  pageTitle: string;
  showBreadcrumbs?: boolean;
}) {
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const isActive = (label: string) => {
    const item = NAV_ITEMS.find((i) => i.label === label);
    return item ? item.href === pathname : false;
  };

  return (
    <div className="min-h-screen bg-surface-subtle">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface">
        <div className="mx-auto flex h-[63px] w-full max-w-[77.5rem] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Logo */}
          <div className="flex items-center gap-2">
            <Image
              src="/paysplit-logo-blue.png"
              alt="PaySplit logo"
              width={30}
              height={30}
            />
            <p className="font-sans text-[19px] font-normal text-ink tracking-[-0.01em]">Paysplit</p>
          </div>

          {/* Navigation */}
          <nav
            className="flex items-center gap-2"
            aria-label="Primary"
          >
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className={[
                  "rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive(item.label) ? "bg-primary-50 text-action" : "text-ink-secondary hover:bg-surface-subtle hover:text-ink",
                ].join(" ")}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Search field */}
          <div className="hidden lg:block">
            <Input
              placeholder="Search…"
              className="h-10 w-10 rounded-md border border-border bg-surface-subtle px-0 text-sm text-ink placeholder:text-ink-muted focus:border-action focus:outline-none"
            />
          </div>

          {/* Notification & User avatar */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Notifications"
              className="inline-flex size-10 items-center justify-center rounded-md text-ink-secondary hover:bg-surface-subtle"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                className="size-5"
                aria-hidden="true"
              >
                <path
                  d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <div className="flex items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5">
              <span className="inline-flex size-[23px] items-center justify-center rounded-full bg-primary-50 text-sm font-semibold text-action">
                {user?.firstName?.charAt(0).toUpperCase()}
              </span>
              <span className="hidden text-sm font-medium text-ink sm:inline">
                {user?.firstName}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 w-full py-6">
        <div className="flex flex-col gap-6">
          {/* Page header with title and breadcrumbs */}
          {showBreadcrumbs && (
            <section className="mb-6">
              <h1 className="font-display text-2xl font-semibold text-ink">
                {pageTitle}
              </h1>
              {user && (
                <nav aria-label="Breadcrumb" className="mt-2 flex gap-2 text-sm text-ink-muted">
                  <a href="/home" className="hover:text-ink">Dashboard</a>
                  <span className="mx-2">/</span>
                  <span>{pageTitle}</span>
                </nav>
              )}
            </section>
          )}

          {/* Children */}
          <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {children}
          </section>
        </div>
      </main>

      {/* Mobile bottom navigation */}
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
  );
}