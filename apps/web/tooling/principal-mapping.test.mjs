import assert from "node:assert/strict";
import test from "node:test";

import { toApplicationPrincipal } from "../lib/principal-mapping.ts";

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
