"use client";

import { useState } from "react";

import Image from "next/image";

// import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button-link";
import { MenuIcon, CloseIcon } from "@/components/landing/icons";
import { LANDING_NAV_LINKS } from "@/components/landing/navigation";

/**
 * Site header: PaySplit brand, landing nav links and the Login / Get
 * Started actions. On mobile the nav collapses into a toggleable panel.
 */
export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-[77.5rem] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* <Link href="/" className="shrink-0" aria-label="PaySplit home">
          <Logo size="md" />
        </Link> */}
        <div className="flex items-center gap-2">
          <Image src="/paysplit-logo-blue.png" alt="PaySplit logo" width={32} height={32} />
          <p>Paysplit</p>
        </div>
        
        <nav
          className="hidden items-center gap-8 md:flex"
          aria-label="Primary"
        >
          {LANDING_NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <ButtonLink href="/login" variant="outline" size="sm">
            Login
          </ButtonLink>
          <ButtonLink href="/register" variant="primary" size="sm">
            Get Started
          </ButtonLink>
        </div>

        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-md text-ink md:hidden"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="landing-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <CloseIcon className="size-5" /> : <MenuIcon className="size-5" />}
        </button>
      </div>

      {menuOpen ? (
        <div
          id="landing-menu"
          className="border-t border-border bg-surface px-4 py-4 md:hidden"
        >
          <nav aria-label="Mobile">
            <ul className="flex flex-col gap-1">
              {LANDING_NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-sm px-3 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-col gap-2">
              <ButtonLink href="/login" variant="outline" fullWidth>
                Login
              </ButtonLink>
              <ButtonLink href="/register" variant="primary" fullWidth>
                Get Started
              </ButtonLink>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
