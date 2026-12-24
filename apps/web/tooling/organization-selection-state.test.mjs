import assert from "node:assert/strict";
import test from "node:test";

import { organizationSelectionReducer } from "../lib/organization-selection-state.mjs";

test("server-rendered organization changes replace stale local tenant selection", () => {
  const initial = { selectedOrganizationId: "org-old" };
  const switched = organizationSelectionReducer(initial, {
    type: "server-organization-changed",
    organizationId: "org-external",
  });
  assert.equal(switched.selectedOrganizationId, "org-external");

  const cleared = organizationSelectionReducer(switched, {
    type: "server-organization-changed",
    organizationId: null,
  });
  assert.equal(cleared.selectedOrganizationId, null);
});

test("a successful organization switch is reflected before the server refresh", () => {
  const initial = { selectedOrganizationId: "org-before" };
  const next = organizationSelectionReducer(initial, {
    type: "activation-completed",
    organizationId: "org-after",
    succeeded: true,
  });
  assert.equal(next.selectedOrganizationId, "org-after");
});

test("a failed organization switch preserves the currently active organization", () => {
  const initial = { selectedOrganizationId: "org-current" };
  const next = organizationSelectionReducer(initial, {
    type: "activation-completed",
    organizationId: "org-rejected",
    succeeded: false,
  });
  assert.strictEqual(next, initial);
  assert.equal(next.selectedOrganizationId, "org-current");
});

test("a failed activation after organization creation does not select the new tenant", () => {
  const initial = { selectedOrganizationId: "org-current" };
  const next = organizationSelectionReducer(initial, {
    type: "activation-completed",
    organizationId: "org-created-but-not-active",
    succeeded: false,
  });
  assert.strictEqual(next, initial);
  assert.equal(next.selectedOrganizationId, "org-current");
});
