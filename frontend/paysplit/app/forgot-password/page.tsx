import Link from "next/link";

import { AuthAlert, AuthShell } from "@/components/auth/auth-shell";
import { ButtonLink } from "@/components/ui/button-link";

export const metadata = {
  title: "Reset your password",
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset your password"
      description="Password reset by email isn't available yet."
      footer={
        <>
          Remembered your password?{" "}
          <Link
            href="/login"
            className="font-medium text-action underline-offset-4 hover:underline"
          >
            Back to login
          </Link>
        </>
      }
    >
      <AuthAlert variant="info">
        This build does not include password reset, so no reset email has been
        sent. If you&apos;re locked out of your account, contact the PaySplit
        team for help.
      </AuthAlert>

      <ButtonLink href="/login" size="lg" fullWidth>
        Back to login
      </ButtonLink>
    </AuthShell>
  );
}
