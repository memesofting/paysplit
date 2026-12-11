import { firstParam } from "@/lib/auth/redirects";

import { VerifyEmailForm } from "./verify-email-form";

export async function VerifyEmailGate({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const deliveryParam = firstParam(params.delivery);

  const delivery =
    deliveryParam === "sent" || deliveryParam === "failed"
      ? deliveryParam
      : null;

  return (
    <VerifyEmailForm
      initialEmail={firstParam(params.email) ?? ""}
      delivery={delivery}
    />
  );
}
