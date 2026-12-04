import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  parseFeatureFlagInput,
  parseFeatureFlagUpdateInput,
  parseProjectInput,
  slugifyProjectName,
} from "../lib/feature-dashboard-input.mjs";

test("project slug suggestion normalizes accents and punctuation", () => {
  assert.equal(slugifyProjectName("Café & Checkout V2"), "cafe-checkout-v2");
});

test("project input trims values and normalizes a slug", () => {
  assert.deepEqual(
    parseProjectInput({ name: "  Web   Checkout ", slug: "Web-Checkout" }),
    {
      success: true,
      data: { name: "Web Checkout", slug: "web-checkout" },
    },
  );
});

test("project input rejects caller-supplied organization ownership", () => {
  assert.equal(
    parseProjectInput({
      name: "Checkout",
      slug: "checkout",
      organizationId: "another-organization",
    }).success,
    false,
  );
});

test("project input rejects malformed names and slugs", () => {
  assert.equal(parseProjectInput({ name: " ", slug: "checkout" }).success, false);
  assert.equal(parseProjectInput({ name: "Checkout", slug: "bad--slug" }).success, false);
  assert.equal(parseProjectInput({ name: "Checkout", slug: "bad/slug" }).success, false);
  assert.equal(parseProjectInput(null).success, false);
});

test("feature flag input normalizes a key and converts an empty description to null", () => {
  assert.deepEqual(
    parseFeatureFlagInput({
      key: "  New-Checkout ",
      name: "  New   checkout ",
      description: "   ",
    }),
    {
      success: true,
      data: { key: "new-checkout", name: "New checkout", description: null },
    },
  );
});

test("feature flag input accepts a description and rejects ownership overrides", () => {
  assert.deepEqual(
    parseFeatureFlagInput({
      key: "checkout-v2",
      name: "Checkout v2",
      description: "A gradual checkout redesign.",
    }),
    {
      success: true,
      data: {
        key: "checkout-v2",
        name: "Checkout v2",
        description: "A gradual checkout redesign.",
      },
    },
  );

  assert.equal(
    parseFeatureFlagInput({
      key: "checkout-v2",
      name: "Checkout v2",
      projectId: "another-project",
    }).success,
    false,
  );
});

test("feature flag input rejects malformed keys, names and overlong descriptions", () => {
  assert.equal(
    parseFeatureFlagInput({ key: "bad key", name: "Flag", description: "" }).success,
    false,
  );
  assert.equal(
    parseFeatureFlagInput({ key: "valid-key", name: " ", description: "" }).success,
    false,
  );
  assert.equal(
    parseFeatureFlagInput({
      key: "valid-key",
      name: "Flag",
      description: "x".repeat(2_001),
    }).success,
    false,
  );
});


test("feature flag update trims metadata and clears an empty description", () => {
  assert.deepEqual(
    parseFeatureFlagUpdateInput({
      name: "  New   checkout   flow ",
      description: "   ",
    }),
    {
      success: true,
      data: { name: "New checkout flow", description: null },
    },
  );
});

test("feature flag update supports a description-only change and explicit null", () => {
  assert.deepEqual(parseFeatureFlagUpdateInput({ description: null }), {
    success: true,
    data: { description: null },
  });
  assert.deepEqual(parseFeatureFlagUpdateInput({ name: "Checkout v2" }), {
    success: true,
    data: { name: "Checkout v2" },
  });
});

test("feature flag update rejects empty, immutable and ownership fields", () => {
  assert.equal(parseFeatureFlagUpdateInput({}).success, false);
  assert.equal(parseFeatureFlagUpdateInput({ key: "new-key" }).success, false);
  assert.equal(
    parseFeatureFlagUpdateInput({ name: "Flag", projectId: "another-project" }).success,
    false,
  );
  assert.equal(parseFeatureFlagUpdateInput({ name: " " }).success, false);
  assert.equal(
    parseFeatureFlagUpdateInput({ description: "x".repeat(2_001) }).success,
    false,
  );
  assert.equal(parseFeatureFlagUpdateInput({ description: 42 }).success, false);
});


test("dashboard wires metadata edits and archive to server-side validated actions", async () => {
  const actions = await readFile(new URL("../app/dashboard/actions.ts", import.meta.url), "utf8");
  const api = await readFile(new URL("../lib/feature-api.ts", import.meta.url), "utf8");
  const forms = await readFile(new URL("../components/dashboard-forms.tsx", import.meta.url), "utf8");
  const page = await readFile(new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");

  assert.match(actions, /parseFeatureFlagUpdateInput/);
  assert.match(actions, /updateFlagForProject/);
  assert.match(actions, /archiveFlagForProject/);
  assert.match(actions, /revalidatePath\("\\/dashboard"\)/);
  assert.match(api, /"PATCH"/);
  assert.match(api, /"DELETE"/);
  assert.match(forms, /FeatureFlagEditForm/);
  assert.match(forms, /FeatureFlagArchiveForm/);
  assert.match(forms, /window\\.confirm/);
  assert.match(page, /FeatureFlagEditForm/);
  assert.match(page, /FeatureFlagArchiveForm/);
  assert.match(page, /Environment configuration is read-only here/);
});
