import assert from "node:assert/strict";
import test from "node:test";

import {
  parseOrganizationInput,
  slugifyOrganizationName,
} from "../lib/organization-input.mjs";

test("organization slug suggestion normalizes case, accents and punctuation", () => {
  assert.equal(slugifyOrganizationName("Café & Feature Flags"), "cafe-feature-flags");
});

test("organization input trims and normalizes a valid name and slug", () => {
  assert.deepEqual(
    parseOrganizationInput({ name: "  Example   Team ", slug: "example-team" }),
    {
      success: true,
      data: { name: "Example Team", slug: "example-team" },
    },
  );
});

test("organization input rejects untrusted ownership fields", () => {
  for (const extra of [
    { userId: "another-user" },
    { organizationId: "another-organization" },
    { role: "owner" },
  ]) {
    assert.equal(
      parseOrganizationInput({
        name: "Example Team",
        slug: "example-team",
        ...extra,
      }).success,
      false,
    );
  }
});

test("organization input rejects malformed names and slugs", () => {
  assert.equal(parseOrganizationInput({ name: " ", slug: "example-team" }).success, false);
  assert.equal(parseOrganizationInput({ name: "Example", slug: "Example-Team" }).success, false);
  assert.equal(parseOrganizationInput({ name: "Example", slug: "bad--slug" }).success, false);
  assert.equal(parseOrganizationInput({ name: "Example", slug: "bad/slugs" }).success, false);
  assert.equal(parseOrganizationInput(null).success, false);
});
