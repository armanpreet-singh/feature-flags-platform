export type InvitationEmailMode = "disabled" | "resend" | "stub";

function isLoopbackWebOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname.replace(/^\[|\]$/g, ""))
    );
  } catch {
    return false;
  }
}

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
    | "isResendCiStubConfirmed"
  >,
): boolean {
  if (configuration.invitationEmailMode === "stub") {
    return (
      (
        (configuration.nodeEnvironment === "development" ||
          configuration.nodeEnvironment === "test") &&
        isLoopbackWebOrigin(configuration.baseUrl)
      ) ||
      (
        configuration.nodeEnvironment === "production" &&
        configuration.isCi &&
        configuration.isGitHubActions &&
        configuration.isResendCiStubConfirmed
      )
    );
  }
  if (configuration.invitationEmailMode !== "resend") {
    return false;
  }

  if (
    configuration.nodeEnvironment === "development" ||
    configuration.nodeEnvironment === "test"
  ) {
    // Real mail outside production still requires the two external policy
    // acknowledgements; local stub delivery is handled above.
    return (
      configuration.invitationResendSingleInstanceConfirmed &&
      configuration.invitationResendIngressRateLimitConfirmed &&
      Boolean(
        configuration.invitationResendIngressToken &&
        configuration.invitationResendIngressToken.length >= 32 &&
        configuration.invitationResendIngressToken.trim() === configuration.invitationResendIngressToken
      ) &&
      configuration.invitationResendLifetimePolicyConfirmed
    );
  }

  // Production and any unknown/unset runtime mode fail closed.
  return (
    configuration.nodeEnvironment === "production" &&
    configuration.invitationResendSingleInstanceConfirmed &&
    configuration.invitationResendIngressRateLimitConfirmed &&
    Boolean(
      configuration.invitationResendIngressToken &&
      configuration.invitationResendIngressToken.length >= 32 &&
      configuration.invitationResendIngressToken.trim() === configuration.invitationResendIngressToken
    ) &&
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
        isLoopbackWebOrigin(baseUrl.origin)
      ) ||
      (
        source.NODE_ENV === "production" &&
        source.CI === "true" &&
        source.GITHUB_ACTIONS === "true" &&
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
    isResendCiStubConfirmed,
    ...(invitationEmailMode === "resend"
      ? { resendApiKey: resendApiKey!, resendFromEmail: resendFromEmail! }
      : {}),
  };
}
