import { isValidTrustedInvitationResendIngressToken } from "./organization-invitation-ingress.mjs";
import { isLoopbackWebOrigin } from "./web-origin.mjs";

export type InvitationEmailMode = "disabled" | "resend" | "stub";

export function isOrganizationInvitationResendRouteEnabled(
  configuration: Pick<
    BetterAuthEnvironment,
    | "baseUrl"
    | "invitationEmailMode"
    | "invitationResendSingleInstanceConfirmed"
    | "invitationResendIngressRateLimitConfirmed"
    | "invitationResendIngressToken"
    | "invitationResendLifetimePolicyConfirmed"
    | "nodeEnvironment"
    | "isCi"
    | "isGitHubActions"
    | "isGitHubActionsRunner"
    | "isResendCiStubConfirmed"
    | "isWebStartWrapperConfirmed"
  >,
): boolean {
  if (configuration.invitationEmailMode === "stub") {
    return (
      (
        (configuration.nodeEnvironment === "development" ||
          configuration.nodeEnvironment === "test") &&
        isLoopbackWebOrigin(configuration.baseUrl) &&
        configuration.isWebStartWrapperConfirmed
      ) ||
      (
        configuration.nodeEnvironment === "production" &&
        configuration.isCi &&
        configuration.isGitHubActions &&
        configuration.isGitHubActionsRunner &&
        configuration.isWebStartWrapperConfirmed &&
        configuration.isResendCiStubConfirmed
      )
    );
  }
  if (configuration.invitationEmailMode !== "resend") {
    return false;
  }

  const knownRuntime = ["development", "test", "production"].includes(
    configuration.nodeEnvironment ?? "",
  );
  const hasValidIngressToken = isValidTrustedInvitationResendIngressToken(
    configuration.invitationResendIngressToken,
  );

  // Quotas and idempotency receipts are process-local, so real delivery is
  // fail-closed unless every runtime has the same ingress and topology gates.
  return (
    knownRuntime &&
    configuration.invitationResendSingleInstanceConfirmed &&
    configuration.invitationResendIngressRateLimitConfirmed &&
    hasValidIngressToken &&
    configuration.invitationResendLifetimePolicyConfirmed
  );
}

export interface BetterAuthEnvironment {
  secret: string;
  baseUrl: string;
  databaseUrl: string;
  jwtAudience: string;
  invitationEmailMode: InvitationEmailMode;
  invitationResendSingleInstanceConfirmed: boolean;
  invitationResendIngressRateLimitConfirmed: boolean;
  invitationResendIngressToken?: string;
  invitationResendLifetimePolicyConfirmed: boolean;
  nodeEnvironment: string | undefined;
  isCi: boolean;
  isGitHubActions: boolean;
  isGitHubActionsRunner: boolean;
  isWebStartWrapperConfirmed: boolean;
  isResendCiStubConfirmed: boolean;
  resendApiKey?: string;
  resendFromEmail?: string;
}

type EnvironmentSource = Record<string, string | undefined>;

function parseUrl(value: string | undefined): URL | undefined {
  if (!value) {
    return undefined;
  }

  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export function loadBetterAuthEnvironment(
  source: EnvironmentSource = process.env,
): BetterAuthEnvironment {
  const invalidFields = new Set<string>();
  const secret = source.BETTER_AUTH_SECRET;
  const baseUrl = parseUrl(source.BETTER_AUTH_URL);
  const databaseUrl = parseUrl(source.AUTH_DATABASE_URL);
  const jwtAudience = source.AUTH_JWT_AUDIENCE;
  const resendApiKey = source.RESEND_API_KEY;
  const resendFromEmail = source.RESEND_FROM_EMAIL;
  const configuredEmailMode = source.ORGANIZATION_INVITATION_EMAIL_MODE;
  const invitationResendSingleInstanceConfirmed =
    source.ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED === "true";
  const invitationResendIngressRateLimitConfirmed =
    source.ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED === "true";
  const invitationResendIngressToken =
    source.ORGANIZATION_INVITATION_RESEND_INGRESS_TOKEN;
  const invitationResendLifetimePolicyConfirmed =
    source.ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED === "true";
  const isResendCiStubConfirmed =
    source.ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED === "true";
  const invitationEmailMode =
    configuredEmailMode ??
    (resendApiKey || resendFromEmail ? "resend" : "disabled");

  if (
    !secret ||
    secret.length < 32 ||
    secret.trim() !== secret
  ) {
    invalidFields.add("BETTER_AUTH_SECRET");
  }

  if (
    !baseUrl ||
    !["http:", "https:"].includes(baseUrl.protocol) ||
    baseUrl.username.length > 0 ||
    baseUrl.password.length > 0 ||
    baseUrl.pathname !== "/" ||
    baseUrl.search.length > 0 ||
    baseUrl.hash.length > 0
  ) {
    invalidFields.add("BETTER_AUTH_URL");
  } else if (source.NODE_ENV === "production" && baseUrl.protocol !== "https:") {
    invalidFields.add("BETTER_AUTH_URL");
  }

  if (
    !databaseUrl ||
    !["postgres:", "postgresql:"].includes(databaseUrl.protocol) ||
    !databaseUrl.hostname ||
    databaseUrl.pathname.length < 2
  ) {
    invalidFields.add("AUTH_DATABASE_URL");
  }

  if (
    !jwtAudience ||
    jwtAudience.trim() !== jwtAudience ||
    jwtAudience.length > 256
  ) {
    invalidFields.add("AUTH_JWT_AUDIENCE");
  }

  if (!["disabled", "resend", "stub"].includes(invitationEmailMode)) {
    invalidFields.add("ORGANIZATION_INVITATION_EMAIL_MODE");
  }

  if (Boolean(resendApiKey) !== Boolean(resendFromEmail)) {
    if (!resendApiKey) invalidFields.add("RESEND_API_KEY");
    if (!resendFromEmail) invalidFields.add("RESEND_FROM_EMAIL");
  }

  if (invitationEmailMode === "resend") {
    if (!resendApiKey || resendApiKey.trim() !== resendApiKey) {
      invalidFields.add("RESEND_API_KEY");
    }
    const fromAddress = resendFromEmail?.match(/<([^<>]+)>/)?.[1] ?? resendFromEmail;
    if (
      !resendFromEmail ||
      resendFromEmail.trim() !== resendFromEmail ||
      resendFromEmail.length > 320 ||
      /[\r\n]/.test(resendFromEmail) ||
      !fromAddress ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)
    ) {
      invalidFields.add("RESEND_FROM_EMAIL");
    }
  }

  if (
    invitationEmailMode === "stub" &&
    !(
      (
        (source.NODE_ENV === "development" || source.NODE_ENV === "test") &&
        baseUrl &&
        isLoopbackWebOrigin(baseUrl.origin) &&
        source.FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED === "true"
      ) ||
      (
        source.NODE_ENV === "production" &&
        source.CI === "true" &&
        source.GITHUB_ACTIONS === "true" &&
        Boolean(source.GITHUB_RUN_ID && source.GITHUB_WORKFLOW && source.GITHUB_JOB && source.RUNNER_NAME) &&
        source.FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED === "true" &&
        isResendCiStubConfirmed
      )
    )
  ) {
    // Stub email is a loopback-only local test adapter or an explicitly
    // isolated GitHub Actions exception. Unknown/preview/hosted runtimes fail closed.
    invalidFields.add("ORGANIZATION_INVITATION_EMAIL_MODE");
  }

  if (invalidFields.size > 0) {
    throw new Error(
      `Invalid web authentication environment: ${[...invalidFields].join(", ")}. Configuration values are not included in this error.`,
    );
  }

  return {
    secret: secret!,
    baseUrl: baseUrl!.origin,
    databaseUrl: source.AUTH_DATABASE_URL!,
    jwtAudience: jwtAudience!,
    invitationEmailMode: invitationEmailMode as InvitationEmailMode,
    invitationResendSingleInstanceConfirmed,
    invitationResendIngressRateLimitConfirmed,
    ...(invitationResendIngressToken ? { invitationResendIngressToken } : {}),
    invitationResendLifetimePolicyConfirmed,
    nodeEnvironment: source.NODE_ENV,
    isCi: source.CI === "true",
    isGitHubActions: source.GITHUB_ACTIONS === "true",
    isGitHubActionsRunner: Boolean(
      source.GITHUB_RUN_ID && source.GITHUB_WORKFLOW && source.GITHUB_JOB && source.RUNNER_NAME
    ),
    isWebStartWrapperConfirmed:
      source.FEATURE_FLAGS_WEB_START_WRAPPER_CONFIRMED === "true",
    isResendCiStubConfirmed,
    ...(invitationEmailMode === "resend"
      ? { resendApiKey: resendApiKey!, resendFromEmail: resendFromEmail! }
      : {}),
  };
}
