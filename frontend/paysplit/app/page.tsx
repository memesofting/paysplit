import { SiteHeader } from "@/components/landing/site-header";
import { Hero } from "@/components/landing/hero";
// import {
//   AboutSection,
//   BlogSection,
//   ContactSection,
//   Footer,
// } from "@/components/landing/sections";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <SiteHeader />
      <Hero />
    </main>
  );
}
