/**
 * Provider-neutral identity context for application services.
 *
 * `subject` is the stable Better Auth user ID today. The API verifier
 * in a later AUTH chunk must derive the same value from a verified JWT `sub` claim.
 * Email and display name are profile context only, never authorization inputs.
 */
export interface ApplicationPrincipal {
  readonly subject: string;
  readonly email?: string;
  readonly displayName?: string;
  readonly emailVerified?: boolean;
}
