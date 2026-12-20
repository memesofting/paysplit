import { RequireAuth } from "@/components/auth/auth-guard";

import { DashboardContent } from "./dashboard-content";

export const metadata = {
  title: "Dashboard",
};

export default function DashboardPage() {
  return (
    <RequireAuth requireVerified>
      <DashboardContent />
    </RequireAuth>
  );
}
