import { RequireAuth } from "@/components/auth/auth-guard";

import { KycOnboardingContent } from "./kyc-content";

export const metadata = {
  title: "Identity verification",
};

export default function KycOnboardingPage() {
  return (
    <RequireAuth requireVerified>
      <KycOnboardingContent />
    </RequireAuth>
  );
}
