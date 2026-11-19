import "server-only";

import { headers } from "next/headers";

import type { ApplicationPrincipal } from "@feature-flags/contracts/auth";

import { auth } from "./auth";
import { toApplicationPrincipal } from "./principal-mapping";

/**
 * Resolve the current request's verified Better Auth session into the
 * application principal contract. Better Auth's auth tables must be migrated
 * before this function can be used at runtime. This is a server-only
 * cookie-session path; it does not verify bearer JWTs for the separate API.
 */
export async function getCurrentPrincipal(): Promise<ApplicationPrincipal | null> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  return session ? toApplicationPrincipal(session.user) : null;
}
