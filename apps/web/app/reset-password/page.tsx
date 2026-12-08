import type { Metadata } from "next";

import { PasswordResetForm } from "@/components/password-reset-forms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reset password | Feature Flags Platform",
  description: "Choose a new password for your Feature Flags Platform account.",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

interface ResetPasswordPageProps {
  readonly searchParams: Promise<{
    readonly token?: string | string[];
    readonly error?: string | string[];
  }>;
}

export default async function ResetPasswordPage({
  searchParams,
}: ResetPasswordPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" &&
    params.token.length > 0 &&
    params.token.length <= 2_048 &&
    !/[\u0000-\u001f\u007f]/.test(params.token)
      ? params.token
      : null;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;

  return (
    <PasswordResetForm
      token={error === "INVALID_TOKEN" ? null : token}
      invalidLink={error === "INVALID_TOKEN" || !token}
    />
  );
}
