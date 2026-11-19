import "server-only";

import { headers } from "next/headers";

import { auth } from "./auth";
import { sessionToApplicationPrincipal } from "./principal-mapping";

/**
 * Resolve the current request's verified Better Auth cookie session into the
 * provider-neutral principal. Better Auth's auth tables must be migrated
 * before this function can be used at runtime. The provider session is
 * validated by Better Auth; only allowlisted profile fields cross this seam.
 */
export async function getCurrentPrincipal() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  return sessionToApplicationPrincipal(session);
}
