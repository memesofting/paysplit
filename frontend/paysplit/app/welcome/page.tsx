import { RequireAuth } from "@/components/auth/auth-guard";

import { WelcomeContent } from "./welcome-content";

export const metadata = {
  title: "Welcome to PaySplit",
};

export default function WelcomePage() {
  return (
    <RequireAuth requireVerified>
      <WelcomeContent />
    </RequireAuth>
  );
}
