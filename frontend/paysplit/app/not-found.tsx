import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button-link";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16 sm:px-6">
      <Card className="w-full max-w-md" variant="elevated">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <Logo size="sm" />
          <p className="font-display text-display font-semibold text-primary-850">
            404
          </p>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-xl font-semibold text-primary-850">
              Page not found
            </h1>
            <p className="text-sm text-ink-muted">
              The page you are looking for doesn&apos;t exist or has moved.
            </p>
          </div>
          <ButtonLink href="/">Back to PaySplit</ButtonLink>
        </CardContent>
      </Card>
    </main>
  );
}
