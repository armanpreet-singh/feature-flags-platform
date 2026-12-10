import { createHash } from "node:crypto";

export interface OrganizationInvitationEmailConfiguration {
  readonly baseUrl: string;
  readonly invitationEmailMode: "disabled" | "resend" | "stub";
  readonly resendApiKey?: string;
  readonly resendFromEmail?: string;
}

export interface OrganizationInvitationEmailData {
  readonly id: string;
  readonly role: string;
  readonly email: string;
  readonly organization: {
    readonly name: string;
  };
  readonly invitation: {
    readonly expiresAt: Date | string;
  };
  readonly idempotencyKey?: string;
  readonly inviter: {
    readonly user: {
      readonly name?: string | null;
      readonly email: string;
    };
  };
}

type CreateInvitationEmailSenderOptions =
  | {
      readonly configuration: OrganizationInvitationEmailConfiguration;
      readonly failureMode: "preserve";
      readonly cancelInvitation?: never;
      readonly fetchImplementation?: typeof fetch;
    }
  | {
      readonly configuration: OrganizationInvitationEmailConfiguration;
      readonly failureMode?: "cancel";
      readonly cancelInvitation: (invitationId: string) => Promise<boolean>;
      readonly fetchImplementation?: typeof fetch;
    };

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

function safeHeaderText(value: string): string {
  return value.replace(/[\r\n\x00-\x1f\x7f]/g, " ").replace(/\s+/g, " ").trim();
}

function invitationExpiryLabel(value: Date | string): string {
  const expiresAt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(expiresAt.getTime())) {
    return "the configured expiry date";
  }
  return expiresAt.toISOString();
}

export function createOrganizationInvitationEmailSender({
  configuration,
  cancelInvitation,
  failureMode = "cancel",
  fetchImplementation = fetch,
}: CreateInvitationEmailSenderOptions) {
  return async (data: OrganizationInvitationEmailData): Promise<void> => {
    if (configuration.invitationEmailMode === "stub") {
      return;
    }

    try {
      if (
        configuration.invitationEmailMode !== "resend" ||
        !configuration.resendApiKey ||
        !configuration.resendFromEmail
      ) {
        throw new Error("Invitation email delivery is not configured.");
      }

      const acceptUrl = new URL("/accept-invitation", configuration.baseUrl);
      acceptUrl.searchParams.set("invitationId", data.id);

      const organizationName = safeHeaderText(data.organization.name);
      const inviterName = safeHeaderText(
        data.inviter.user.name?.trim() || data.inviter.user.email,
      );
      const role = safeHeaderText(data.role);
      const expiry = invitationExpiryLabel(data.invitation.expiresAt);
      const escapedOrganizationName = escapeHtml(organizationName);
      const escapedInviterName = escapeHtml(inviterName);
      const escapedRole = escapeHtml(role);
      const escapedAcceptUrl = escapeHtml(acceptUrl.toString());

      const text = [
        inviterName + " invited you to join " + organizationName + " on Feature Flags Platform.",
        "Your organization role will be " + role + ".",
        "Accept the invitation: " + acceptUrl.toString(),
        "This invitation expires at " + expiry + ".",
        "If you were not expecting this invitation, you can ignore this email.",
      ].join("\n");

      const html = [
        "<p>" + escapedInviterName + " invited you to join <strong>" + escapedOrganizationName + "</strong> on Feature Flags Platform.</p>",
        "<p>Your organization role will be <strong>" + escapedRole + "</strong>.</p>",
        '<p><a href="' + escapedAcceptUrl + '">Review and accept invitation</a></p>',
        "<p>This invitation expires at " + escapeHtml(expiry) + ".</p>",
        "<p>If you were not expecting this invitation, you can ignore this email.</p>",
      ].join("");

      const response = await fetchImplementation("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + configuration.resendApiKey,
          "content-type": "application/json",
          "idempotency-key": data.idempotencyKey ?? "organization-invitation/" + data.id,
        },
        body: JSON.stringify({
          from: configuration.resendFromEmail,
          to: [data.email],
          subject: "You're invited to join " + organizationName,
          html,
          text,
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        throw new Error("Invitation email provider rejected the request.");
      }
    } catch {
      if (failureMode === "preserve") {
        throw new Error(
          "Invitation email delivery failed; the pending invitation remains unchanged.",
        );
      }

      try {
        const canceled = cancelInvitation
          ? await cancelInvitation(data.id)
          : false;
        if (!canceled) {
          throw new Error("Cancellation was not confirmed.");
        }
      } catch {
        throw new Error(
          "Invitation email delivery failed and cancellation could not be confirmed.",
        );
      }

      throw new Error(
        "Invitation email delivery failed; the pending invitation was canceled.",
      );
    }
  };
}


export interface VerificationEmailData {
  readonly user: {
    readonly id: string;
    readonly name?: string | null;
    readonly email: string;
  };
  readonly url: string;
  readonly token: string;
}

export function createVerificationEmailSender({
  configuration,
  fetchImplementation = fetch,
}: {
  readonly configuration: OrganizationInvitationEmailConfiguration;
  readonly fetchImplementation?: typeof fetch;
}) {
  return async (data: VerificationEmailData): Promise<void> => {
    if (configuration.invitationEmailMode === "stub") {
      return;
    }
    if (
      configuration.invitationEmailMode !== "resend" ||
      !configuration.resendApiKey ||
      !configuration.resendFromEmail
    ) {
      throw new Error("Verification email delivery is not configured.");
    }

    const inviterName = escapeHtml(safeHeaderText(data.user.name?.trim() || data.user.email));
    const verificationUrl = escapeHtml(data.url);
    const idempotencyHash = createHash("sha256")
      .update(data.token)
      .digest("hex");

    const response = await fetchImplementation("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: "Bearer " + configuration.resendApiKey,
        "content-type": "application/json",
        "idempotency-key": "email-verification/" + data.user.id + "/" + idempotencyHash,
      },
      body: JSON.stringify({
        from: configuration.resendFromEmail,
        to: [data.user.email],
        subject: "Verify your Feature Flags Platform email",
        text: [
          "Hello " + safeHeaderText(data.user.name?.trim() || data.user.email) + ",",
          "Verify your email address to sign in and use your Feature Flags Platform account:",
          data.url,
          "If you did not request this, you can ignore this email.",
        ].join("\n"),
        html: [
          "<p>Hello " + inviterName + ",</p>",
          "<p>Verify your email address to sign in and use your Feature Flags Platform account.</p>",
          '<p><a href="' + verificationUrl + '">Verify email address</a></p>',
          "<p>If you did not request this, you can ignore this email.</p>",
        ].join(""),
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error("Verification email provider rejected the request.");
    }
  };
}
