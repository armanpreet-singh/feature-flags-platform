import {
  createRemoteJWKSet,
  customFetch,
  decodeProtectedHeader,
  jwtVerify,
  type RemoteJWKSetOptions,
} from "jose";
import { MANAGEMENT_JWT_MAX_AGE, type ApplicationPrincipal } from "@feature-flags/contracts/auth";

export const AUTH_TOKEN_VERIFIER = Symbol("AUTH_TOKEN_VERIFIER");

export interface AuthTokenVerifierConfiguration {
  readonly authJwksUrl: string;
  readonly authJwtIssuer: string;
  readonly authJwtAudience: string;
}

type JwksFetch = NonNullable<RemoteJWKSetOptions[typeof customFetch]>;

export interface AuthTokenVerifierOptions {
  /** Test seam for supplying deterministic JWKS responses. */
  readonly fetchJwks?: JwksFetch;
  /** Production defaults to 30 seconds to limit refresh amplification from unknown key IDs. */
  readonly jwksCooldownDurationMs?: number;
}

export class InvalidBearerTokenError extends Error {
  constructor() {
    super("Bearer token is invalid.");
    this.name = "InvalidBearerTokenError";
  }
}

export type AuthTokenVerifier = (
  token: string,
) => Promise<ApplicationPrincipal>;

/**
 * Creates a Better Auth JWT verifier. JWKS keys are cached for ten minutes;
 * an unknown kid triggers a refresh after the configured cooldown.
 */
export function createAuthTokenVerifier(
  configuration: AuthTokenVerifierConfiguration,
  options: AuthTokenVerifierOptions = {},
): AuthTokenVerifier {
  const jwks = createRemoteJWKSet(new URL(configuration.authJwksUrl), {
    cacheMaxAge: 10 * 60 * 1000,
    cooldownDuration: options.jwksCooldownDurationMs ?? 30_000,
    timeoutDuration: 5_000,
    ...(options.fetchJwks ? { [customFetch]: options.fetchJwks } : {}),
  });

  return async (token: string): Promise<ApplicationPrincipal> => {
    let protectedHeader: ReturnType<typeof decodeProtectedHeader>;

    try {
      protectedHeader = decodeProtectedHeader(token);
    } catch {
      throw new InvalidBearerTokenError();
    }

    // These untrusted header checks only constrain key selection. No claims
    // are read until jwtVerify has validated the signature and registered claims.
    if (
      protectedHeader.alg !== "EdDSA" ||
      typeof protectedHeader.kid !== "string" ||
      protectedHeader.kid.trim().length === 0
    ) {
      throw new InvalidBearerTokenError();
    }

    const { payload } = await jwtVerify(token, jwks, {
      algorithms: ["EdDSA"],
      issuer: configuration.authJwtIssuer,
      audience: configuration.authJwtAudience,
      requiredClaims: ["iss", "aud", "sub", "exp", "iat"],
      maxTokenAge: MANAGEMENT_JWT_MAX_AGE,
    });

    if (
      typeof payload.sub !== "string" ||
      payload.sub.length === 0 ||
      payload.sub.trim() !== payload.sub ||
      typeof payload.iat !== "number" ||
      !Number.isFinite(payload.iat)
    ) {
      throw new InvalidBearerTokenError();
    }

    // The Better Auth JWT payload is deliberately minimal. Only the verified
    // subject crosses into the domain-facing contract.
    return { subject: payload.sub };
  };
}
