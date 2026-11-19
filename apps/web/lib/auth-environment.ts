export interface BetterAuthEnvironment {
  secret: string;
  baseUrl: string;
  databaseUrl: string;
  jwtAudience: string;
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
  };
}
