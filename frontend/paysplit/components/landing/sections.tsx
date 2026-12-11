import type { ReactNode } from "react";

import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { LANDING_NAV_LINKS } from "@/components/landing/navigation";

type SectionProps = {
  id: string;
  title: string;
  children: ReactNode;
};

function Section({ id, title, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border">
      <div className="mx-auto max-w-[77.5rem] px-4 py-16 sm:px-6 lg:px-8">
        <h2 className="font-display text-3xl font-semibold tracking-tight text-ink">
          {title}
        </h2>
        <div className="mt-4 max-w-2xl text-lg leading-7 text-ink-muted">
          {children}
        </div>
      </div>
    </section>
  );
}

export function AboutSection() {
  return (
    <Section id="about" title="About PaySplit">
      PaySplit is a salary-splitting app. It receives your salary into a
      collection account and allocates it to savings and beneficiary payments
      through configurable split rules.
    </Section>
  );
}

export function BlogSection() {
  return (
    <Section id="blog" title="Blog">
      Guides, updates and notes from the PaySplit team.
    </Section>
  );
}

export function ContactSection() {
  return (
    <Section id="contact" title="Contact">
      Questions or feedback: the footer links connect you to the PaySplit
      GitHub repository.
    </Section>
  );
}

export function Footer() {
  return (
    <footer id="pages" className="scroll-mt-24 border-t border-border bg-surface-subtle">
      <div className="mx-auto max-w-[77.5rem] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <Logo size="md" />
            <p className="mt-4 max-w-xs text-sm leading-6 text-ink-muted">
              Split your salary into savings and beneficiary payments as soon
              as it arrives.
            </p>
          </div>

          <div>
            <p className="text-sm font-semibold text-ink">Explore</p>
            <ul className="mt-3 flex flex-col gap-2">
              {LANDING_NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    className="text-sm text-ink-muted transition-colors hover:text-ink"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-sm font-semibold text-ink">Account</p>
            <ul className="mt-3 flex flex-col gap-2">
              <li>
                <Link
                  href="/login"
                  className="text-sm text-ink-muted transition-colors hover:text-ink"
                >
                  Login
                </Link>
              </li>
              <li>
                <Link
                  href="/register"
                  className="text-sm text-ink-muted transition-colors hover:text-ink"
                >
                  Get Started
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-sm font-semibold text-ink">Repository</p>
            <ul className="mt-3 flex flex-col gap-2">
              <li>
                <a
                  href="https://github.com/memesofting/paysplit"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-ink-muted transition-colors hover:text-ink"
                >
                  github.com/memesofting/paysplit
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 border-t border-border pt-6 text-sm text-ink-muted">
          © 2026 PaySplit. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
