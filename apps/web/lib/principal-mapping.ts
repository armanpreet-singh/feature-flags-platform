import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";
import type { auth } from "./auth";

type BetterAuthSession = typeof auth.$Infer.Session;
type BetterAuthUser = BetterAuthSession["user"];

/**
 * Projects Better Auth's provider-specific user model into the stable,
 * provider-neutral application principal contract. Only these four fields
 * cross the boundary; plugin/user extensions are intentionally not copied.
 */
export function toApplicationPrincipal(user: BetterAuthUser): ApplicationPrincipal {
  return {
    subject: user.id,
    email: user.email,
    displayName: user.name,
    emailVerified: user.emailVerified,
  };
}
