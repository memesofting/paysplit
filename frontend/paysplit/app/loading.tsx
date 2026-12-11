import { Spinner } from "@/components/ui/spinner";

export default function Loading() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <Spinner size="lg" label="Loading PaySplit" />
      <p className="text-sm text-ink-muted">Loading PaySplit…</p>
    </main>
  );
}
