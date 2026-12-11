import type { ReactNode } from "react";

import { AppleIcon, GooglePlayIcon } from "@/components/landing/icons";
import { ButtonLink } from "@/components/ui/button-link";
import { MacBookMockup, PaymentCard } from "@/components/landing/mockups";

type StoreButtonProps = {
  href: string;
  icon: ReactNode;
  brand: string;
};

function StoreButton({ href, icon, brand }: StoreButtonProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-2 shadow-xs transition-colors hover:bg-surface-subtle"
    >
      {icon}
      <span className="flex flex-col text-left leading-tight">
        <span className="text-[11px] text-ink-muted">Download on the</span>
        <span className="text-sm font-semibold text-ink">{brand}</span>
      </span>
    </a>
  );
}

/**
 * Hero: heading, supporting copy, the primary (Get Started) and secondary
 * (Login) actions, the store download buttons and the decorative MacBook /
 * payment-card artwork.
 */
export function Hero() {
  return (
    <section id="home" className="relative scroll-mt-24 ">
      <div className="mx-auto grid w-full max-w-[77.5rem] items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:px-8 lg:py-24">
        <div>
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
            We automate salary partitions that ignite financial clarity.
          </h1>
          {/* <p className="mt-6 max-w-xl text-lg leading-7 text-ink-muted">
            Split your salary into savings and beneficiary payments as soon
            as it arrives.
          </p> */}
          {/* <div className="mt-8 flex flex-wrap items-center gap-3">
            <ButtonLink href="/register" size="lg">
              Get Started
            </ButtonLink>
            <ButtonLink href="/login" variant="outline" size="lg">
              Login
            </ButtonLink>
          </div> */}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <StoreButton
              href="https://apps.apple.com/"
              icon={<AppleIcon className="size-6" />}
              brand="App Store"
            />
            <StoreButton
              href="https://play.google.com/"
              icon={<GooglePlayIcon className="size-6" />}
              brand="Google play"
            />
          </div>
        </div>

        {/* <div className="flex flex-col items-center gap-6 lg:items-end">
          <PaymentCard />
          <MacBookMockup />
        </div> */}
      </div>
    </section>
  );
}
