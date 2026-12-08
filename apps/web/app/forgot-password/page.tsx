import type { Metadata } from "next";

import { PasswordResetRequestForm } from "@/components/password-reset-forms";
import { loadBetterAuthEnvironment } from "@/lib/auth-environment";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Forgot password | Feature Flags Platform",
  description: "Request a password reset link for your Feature Flags Platform account.",
};

export default function ForgotPasswordPage() {
  const environment = loadBetterAuthEnvironment();
  const redirectTo = new URL("/reset-password", environment.baseUrl).toString();
  return <PasswordResetRequestForm redirectTo={redirectTo} />;
}
