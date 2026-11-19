import assert from "node:assert/strict";
import test from "node:test";

import {
  sessionToApplicationPrincipal,
  toApplicationPrincipal,
} from "../lib/principal-mapping.ts";

test("maps the Better Auth user ID to the stable principal subject", () => {
  const principal = toApplicationPrincipal({
    id: "ba_user_123",
    email: "person@example.com",
    name: "Example Person",
    emailVerified: true,
    role: "admin",
    organizationId: "org_secret",
  });

  assert.deepEqual(principal, {
    subject: "ba_user_123",
    email: "person@example.com",
    displayName: "Example Person",
    emailVerified: true,
  });
});

test("keeps profile context separate from authorization attributes", () => {
  const principal = toApplicationPrincipal({
    id: "ba_user_456",
    email: "unverified@example.com",
    name: "Unverified Person",
    emailVerified: false,
  });

  assert.equal(principal.subject, "ba_user_456");
  assert.equal(principal.emailVerified, false);
  assert.equal("role" in principal, false);
  assert.equal("organizationId" in principal, false);
  assert.equal("permissions" in principal, false);
});

test("resolves an absent Better Auth session to no application principal", () => {
  assert.equal(sessionToApplicationPrincipal(null), null);
});

test("resolves a present Better Auth session to the allowlisted profile principal", () => {
  const principal = sessionToApplicationPrincipal({
    session: {
      id: "ba_session_123",
      userId: "ba_user_789",
    },
    user: {
      id: "ba_user_789",
      email: "profile@example.com",
      name: "Profile Person",
      emailVerified: false,
      role: "owner",
      organizationId: "org_private",
    },
  });

  assert.deepEqual(principal, {
    subject: "ba_user_789",
    email: "profile@example.com",
    displayName: "Profile Person",
    emailVerified: false,
  });
});
