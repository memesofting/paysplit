import type { ReactNode } from "react";

type SectionProps = {
  id: string;
  title: string;
  children: ReactNode;
};

function Section({ id, title, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-border ">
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
        <div className="mt-10 border-t border-border pt-6 text-sm text-ink-muted">
          © 2026 PaySplit. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
