import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";
import { normalizeAuthCallbackURL } from "@/lib/auth-form-validation";

export const metadata: Metadata = {
  title: "Create account | Feature Flags Platform",
  description: "Create a Feature Flags Platform account.",
};

interface SignUpPageProps {
  readonly searchParams: Promise<{
    readonly callbackURL?: string | string[];
  }>;
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const params = await searchParams;
  const requestedCallbackURL = Array.isArray(params.callbackURL)
    ? params.callbackURL[0]
    : params.callbackURL;

  return (
    <AuthForm
      mode="sign-up"
      callbackURL={normalizeAuthCallbackURL(requestedCallbackURL)}
    />
  );
}
