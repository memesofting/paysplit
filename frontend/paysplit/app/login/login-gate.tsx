import { GuestOnly } from "@/components/auth/auth-guard";
import { firstParam } from "@/lib/auth/redirects";

import { LoginForm } from "./login-form";

export async function LoginGate({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  return (
    <GuestOnly>
      <LoginForm
        nextPath={firstParam(params.next)}
        initialEmail={firstParam(params.email) ?? ""}
        justVerified={firstParam(params.verified) === "1"}
      />
    </GuestOnly>
  );
}
