import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Create account | Feature Flags Platform",
  description: "Create a Feature Flags Platform account.",
};

export default function SignUpPage() {
  return <AuthForm mode="sign-up" />;
}
