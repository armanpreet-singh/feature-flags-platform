import type { Metadata } from "next";

import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Sign in | Feature Flags Platform",
  description: "Sign in to the Feature Flags Platform.",
};

interface SignInPageProps {
  readonly searchParams: Promise<{
    readonly registered?: string | string[];
  }>;
}

export default async function SignInPage({
  searchParams,
}: SignInPageProps) {
  const params = await searchParams;
  const registrationNotice = params.registered === "1";

  return (
    <AuthForm mode="sign-in" registrationNotice={registrationNotice} />
  );
}
