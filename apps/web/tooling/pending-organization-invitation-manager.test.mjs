import assert from "node:assert/strict";
import test from "node:test";

import { createPendingOrganizationInvitationManagerService } from "../lib/pending-organization-invitation-manager.mjs";
import {
  getPendingOrganizationInvitationCountLabel,
  reconcilePendingOrganizationInvitations,
} from "../lib/organization-invitation-manager-state.mjs";

const headers = new Headers({ cookie: "session=disposable-test-session" });
const invitationRows = [
  {
    id: "invitation-newest",
    email: "newest@example.test",
    role: "member",
    expiresAt: new Date("2026-12-20T00:00:00.000Z"),
  },
];

function makeService({
  canCreate,
  canCancel,
  allowedOrganizationId = "org-a",
  permissionError = null,
}) {
  const calls = { permissions: [], queries: [] };
  const service = createPendingOrganizationInvitationManagerService({
    hasPermission: async (_headers, organizationId, permission) => {
      calls.permissions.push({ organizationId, permission });
      if (permissionError) {
        throw permissionError;
      }
      return organizationId === allowedOrganizationId &&
        (permission === "create" ? canCreate : canCancel);
    },
    query: async (organizationId) => {
      calls.queries.push(organizationId);
      return invitationRows;
    },
  });
  return { service, calls };
}

test("owner with create and cancel permissions receives pending invitations and both capabilities", async () => {
  const { service, calls } = makeService({ canCreate: true, canCancel: true });

  const result = await service(headers, "org-a");

  assert.deepEqual(result, {
    canList: true,
    canCancel: true,
    invitations: invitationRows,
  });
  assert.deepEqual(calls.queries, ["org-a"]);
  assert.deepEqual(calls.permissions.map((call) => call.permission).sort(), ["cancel", "create"]);
});

test("create-only permission permits listing but does not expose cancellation controls", async () => {
  const { service, calls } = makeService({ canCreate: true, canCancel: false });

  const result = await service(headers, "org-a");

  assert.equal(result.canList, true);
  assert.equal(result.canCancel, false);
  assert.deepEqual(result.invitations, invitationRows);
  assert.deepEqual(calls.queries, ["org-a"]);
});

test("cancel-only permission does not disclose invitation emails or expose an unusable manager", async () => {
  const { service, calls } = makeService({ canCreate: false, canCancel: true });

  const result = await service(headers, "org-a");

  assert.deepEqual(result, {
    canList: false,
    canCancel: false,
    invitations: [],
  });
  assert.deepEqual(calls.queries, []);
});

test("members without invitation permissions receive no invitation rows", async () => {
  const { service, calls } = makeService({ canCreate: false, canCancel: false });

  const result = await service(headers, "org-a");

  assert.deepEqual(result, {
    canList: false,
    canCancel: false,
    invitations: [],
  });
  assert.deepEqual(calls.queries, []);
});

test("a cross-organization permission denial never queries invitation rows", async () => {
  const { service, calls } = makeService({
    canCreate: true,
    canCancel: true,
    allowedOrganizationId: "org-a",
  });

  const result = await service(headers, "org-b");

  assert.deepEqual(result, {
    canList: false,
    canCancel: false,
    invitations: [],
  });
  assert.deepEqual(calls.queries, []);
});

test("an unauthenticated permission-check error fails closed without querying rows", async () => {
  const { service, calls } = makeService({
    canCreate: true,
    canCancel: true,
    permissionError: new Error("unauthenticated"),
  });

  await assert.rejects(service(new Headers(), "org-a"), /unauthenticated/);
  assert.deepEqual(calls.queries, []);
});

test("a refresh preserves an in-flight row at its original newest-first position", () => {
  const current = [
    { id: "newest" },
    { id: "in-flight" },
    { id: "oldest" },
  ];
  const incoming = [{ id: "newest" }, { id: "oldest" }];

  const result = reconcilePendingOrganizationInvitations(
    current,
    incoming,
    new Set(["in-flight"]),
    new Set(),
  );

  assert.deepEqual(result.map((row) => row.id), ["newest", "in-flight", "oldest"]);
});

test("a refresh never resurrects a successfully cancelled row", () => {
  const current = [{ id: "newest" }, { id: "cancelled" }, { id: "oldest" }];
  const incoming = current;

  const result = reconcilePendingOrganizationInvitations(
    current,
    incoming,
    new Set(),
    new Set(["cancelled"]),
  );

  assert.deepEqual(result.map((row) => row.id), ["newest", "oldest"]);
});

test("the overflow label remains 100+ during local refill and uses exact count after refresh", () => {
  assert.equal(
    getPendingOrganizationInvitationCountLabel({ hasMore: true, visibleCount: 99 }),
    "100+",
  );
  assert.equal(
    getPendingOrganizationInvitationCountLabel({ hasMore: false, visibleCount: 100 }),
    100,
  );
});
