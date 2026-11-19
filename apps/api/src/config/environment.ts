import { z } from "zod";

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  AUTH_JWKS_URL: z.string().min(1).max(2_048),
  AUTH_JWT_ISSUER: z.string().min(1).max(512),
  AUTH_JWT_AUDIENCE: z.string().min(1).max(256),
});

export interface ApiEnvironment {
  port: number;
  authJwksUrl: string;
  authJwtIssuer: string;
  authJwtAudience: string;
}

type EnvironmentSource = Record<string, string | undefined>;

function parseHttpUrl(value: string | undefined): URL | undefined {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      url.search.length > 0 ||
      url.hash.length > 0
    ) {
      return undefined;
    }

    return url;
  } catch {
    return undefined;
  }
}

export function loadEnvironment(
  source: EnvironmentSource = process.env,
): ApiEnvironment {
  const result = environmentSchema.safeParse(source);
  const invalidFields = new Set<string>();

  if (!result.success) {
    for (const issue of result.error.issues) {
      for (const pathPart of issue.path) invalidFields.add(String(pathPart));
    }
  }

  const jwksUrl = parseHttpUrl(source.AUTH_JWKS_URL);
  const issuerUrl = parseHttpUrl(source.AUTH_JWT_ISSUER);
  const audience = result.success ? result.data.AUTH_JWT_AUDIENCE : undefined;

  if (!jwksUrl || jwksUrl.pathname !== "/api/auth/jwks") {
    invalidFields.add("AUTH_JWKS_URL");
  }

  if (!issuerUrl || issuerUrl.pathname !== "/") {
    invalidFields.add("AUTH_JWT_ISSUER");
  }

  if (!jwksUrl || !issuerUrl || jwksUrl.origin !== issuerUrl.origin) {
    invalidFields.add("AUTH_JWKS_URL");
    invalidFields.add("AUTH_JWT_ISSUER");
  }

  if (!audience || audience.trim() !== audience || audience.length > 256) {
    invalidFields.add("AUTH_JWT_AUDIENCE");
  }

  if (
    source.NODE_ENV === "production" &&
    ((!jwksUrl || jwksUrl.protocol !== "https:") ||
      (!issuerUrl || issuerUrl.protocol !== "https:"))
  ) {
    invalidFields.add("AUTH_JWKS_URL");
    invalidFields.add("AUTH_JWT_ISSUER");
  }

  if (invalidFields.size > 0 || !result.success || !jwksUrl || !issuerUrl || !audience) {
    throw new Error(
      `Invalid API environment configuration: ${[...invalidFields].join(", ")}. Values are not included in this error.`,
    );
  }

  return {
    port: result.data.PORT,
    authJwksUrl: jwksUrl.href,
    authJwtIssuer: issuerUrl.origin,
    authJwtAudience: audience,
  };
}
