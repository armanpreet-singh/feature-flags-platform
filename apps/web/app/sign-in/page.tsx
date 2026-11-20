import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";
import { normalizeAuthCallbackURL } from "@/lib/auth-form-validation";

export const metadata: Metadata = {
  title: "Sign in | Feature Flags Platform",
  description: "Sign in to the Feature Flags Platform.",
};

interface SignInPageProps {
  readonly searchParams: Promise<{
    readonly registered?: string | string[];
    readonly callbackURL?: string | string[];
  }>;
}

export default async function SignInPage({
  searchParams,
}: SignInPageProps) {
  const params = await searchParams;
  const registrationNotice = params.registered === "1";
  const requestedCallbackURL = Array.isArray(params.callbackURL)
    ? params.callbackURL[0]
    : params.callbackURL;
  const callbackURL = normalizeAuthCallbackURL(requestedCallbackURL);

  return (
    <AuthForm
      mode="sign-in"
      registrationNotice={registrationNotice}
      callbackURL={callbackURL}
    />
  );
}
