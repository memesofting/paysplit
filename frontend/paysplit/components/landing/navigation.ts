/**
 * Navigation of the landing page.
 *
 * The nav labels come from the Figma landing frame. Each label maps to an
 * in-page section: Home -> hero, About PaySplit -> about, Blog -> blog,
 * Contact -> contact and Pages -> footer.
 */
export type LandingNavLink = {
  label: string;
  href: string;
};

export const LANDING_NAV_LINKS: readonly LandingNavLink[] = [
  { label: "About PaySplit", href: "#about" },
  { label: "Blog", href: "#blog" },
  { label: "Contact", href: "#contact" },
];
