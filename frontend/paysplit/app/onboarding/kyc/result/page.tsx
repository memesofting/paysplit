import { RequireAuth } from "@/components/auth/auth-guard";

import { KycResultContent } from "./kyc-result-content";

export const metadata = {
  title: "Identity verification result",
};

export default function KycResultPage() {
  return (
    <RequireAuth requireVerified>
      <KycResultContent />
    </RequireAuth>
  );
}
