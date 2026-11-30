import { z } from "zod";

export const API_METRICS_TOKEN_PATTERN = /^[A-Za-z0-9._~-]{32,256}$/;
export const API_METRICS_SCRAPE_RATE_LIMIT_SCOPE = "api-metrics-scrape";
export const API_METRICS_SCRAPE_RATE_LIMIT_MAX_REQUESTS = 60;
export const API_METRICS_SCRAPE_RATE_LIMIT_WINDOW_MS = 60_000;
export const API_METRICS_UNAUTHORIZED_WARNING_THRESHOLD = 10;

const apiLogLevelSchema = z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]);

export type ApiLogLevel = z.infer<typeof apiLogLevelSchema>;

const environmentSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  API_LOG_LEVEL: apiLogLevelSchema.default("info"),
  API_METRICS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  API_METRICS_TOKEN: z
    .string()
    .regex(API_METRICS_TOKEN_PATTERN)
    .optional(),
  DATABASE_URL: z.string().min(1).max(2_048),
  AUTH_JWKS_URL: z.string().min(1).max(2_048).optional(),
  AUTH_JWT_ISSUER: z.string().min(1).max(512),
  AUTH_JWT_AUDIENCE: z.string().min(1).max(256),
  ANALYTICS_SUBJECT_HMAC_SECRET: z.string().min(32).max(512).optional(),
});

export interface ApiEnvironment {
  port: number;
  logLevel: ApiLogLevel;
  apiMetricsEnabled: boolean;
  apiMetricsToken?: string;
  databaseUrl: string;
  authJwksUrl: string;
  authJwtIssuer: string;
  authJwtAudience: string;
  analyticsSubjectHmacSecret?: string;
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

function parseDatabaseUrl(value: string | undefined): URL | undefined {
  if (!value) return undefined;

  try {
    const url = new URL(value);
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname ||
      url.pathname.length <= 1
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

  const databaseUrl = parseDatabaseUrl(source.DATABASE_URL);
  const issuerUrl = parseHttpUrl(source.AUTH_JWT_ISSUER);
  const jwksUrl = parseHttpUrl(
    source.AUTH_JWKS_URL ??
      (issuerUrl ? new URL("/api/auth/jwks", issuerUrl).toString() : undefined),
  );
  const audience = result.success ? result.data.AUTH_JWT_AUDIENCE : undefined;

  if (!databaseUrl) invalidFields.add("DATABASE_URL");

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
    result.success &&
    result.data.API_METRICS_ENABLED &&
    !result.data.API_METRICS_TOKEN
  ) {
    invalidFields.add("API_METRICS_TOKEN");
  }

  if (
    source.NODE_ENV === "production" &&
    ((!jwksUrl || jwksUrl.protocol !== "https:") ||
      (!issuerUrl || issuerUrl.protocol !== "https:"))
  ) {
    invalidFields.add("AUTH_JWKS_URL");
    invalidFields.add("AUTH_JWT_ISSUER");
  }

  if (
    invalidFields.size > 0 ||
    !result.success ||
    !databaseUrl ||
    !jwksUrl ||
    !issuerUrl ||
    !audience
  ) {
    throw new Error(
      "Invalid API environment configuration: " +
        [...invalidFields].join(", ") +
        ". Values are not included in this error.",
    );
  }

  return {
    port: result.data.PORT,
    logLevel: result.data.API_LOG_LEVEL,
    apiMetricsEnabled: result.data.API_METRICS_ENABLED,
    ...(result.data.API_METRICS_TOKEN === undefined
      ? {}
      : { apiMetricsToken: result.data.API_METRICS_TOKEN }),
    databaseUrl: databaseUrl.href,
    authJwksUrl: jwksUrl.href,
    authJwtIssuer: issuerUrl.origin,
    authJwtAudience: audience,
    ...(result.data.ANALYTICS_SUBJECT_HMAC_SECRET === undefined
      ? {}
      : { analyticsSubjectHmacSecret: result.data.ANALYTICS_SUBJECT_HMAC_SECRET }),
  };
}
