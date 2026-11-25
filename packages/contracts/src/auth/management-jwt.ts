/**
 * Maximum lifetime for a Better Auth management JWT.
 *
 * The issuer and API verifier both consume this value so token lifetime
 * policy cannot drift between the web and API applications.
 */
export const MANAGEMENT_JWT_MAX_AGE = "15m" as const;
