import { GuestOnly } from "@/components/auth/auth-guard";

import { RegisterForm } from "./register-form";

export const metadata = {
  title: "Create Account",
};

export default function RegisterPage() {
  return (
    <GuestOnly>
      <RegisterForm />
    </GuestOnly>
  );
}
