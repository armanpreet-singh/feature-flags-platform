import { createHash } from "node:crypto";

import type { OrganizationInvitationEmailConfiguration } from "./organization-invitation-email";

export interface PasswordResetEmailData {
  readonly user: {
    readonly id: string;
    readonly email: string;
  };
  readonly url: string;
  readonly token: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

export function createPasswordResetEmailSender({
  configuration,
  fetchImplementation = fetch,
}: {
  readonly configuration: OrganizationInvitationEmailConfiguration;
  readonly fetchImplementation?: typeof fetch;
}) {
  return async (data: PasswordResetEmailData): Promise<void> => {
    // Keep recovery requests account-enumeration safe when delivery is disabled
    // or replaced with the CI-only stub.
    if (configuration.invitationEmailMode === "disabled" || configuration.invitationEmailMode === "stub") {
      return;
    }

    if (!configuration.resendApiKey || !configuration.resendFromEmail) {
      throw new Error("Password reset email delivery is not configured.");
    }

    let resetUrl: URL;
    try {
      resetUrl = new URL(data.url);
    } catch {
      throw new Error("Password reset link is invalid.");
    }

    const expectedOrigin = new URL(configuration.baseUrl).origin;
    if (
      resetUrl.origin !== expectedOrigin ||
      resetUrl.username.length > 0 ||
      resetUrl.password.length > 0 ||
      !["http:", "https:"].includes(resetUrl.protocol)
    ) {
      throw new Error("Password reset link is not a trusted same-origin URL.");
    }

    const tokenDigest = createHash("sha256").update(data.token).digest("hex");
    const text = [
      "A password reset was requested for your Feature Flags Platform account.",
      "Use the following link to choose a new password:",
      resetUrl.toString(),
      "If you did not request this change, you can ignore this email. Your current password will remain unchanged.",
    ].join("\n");
    const html = [
      "<p>A password reset was requested for your Feature Flags Platform account.</p>",
      '<p><a href="' + escapeHtml(resetUrl.toString()) + '">Choose a new password</a></p>',
      "<p>If you did not request this change, you can ignore this email. Your current password will remain unchanged.</p>",
    ].join("");

    const response = await fetchImplementation("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: "Bearer " + configuration.resendApiKey,
        "content-type": "application/json",
        "idempotency-key": "password-reset/" + data.user.id + "/" + tokenDigest,
      },
      body: JSON.stringify({
        from: configuration.resendFromEmail,
        to: [data.user.email],
        subject: "Reset your Feature Flags Platform password",
        text,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error("Password reset email provider rejected the request.");
    }
  };
}
