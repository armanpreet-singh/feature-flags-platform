import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const [policyText, report, workflow] = await Promise.all([
  readFile(new URL("ops/release-readiness.json", root), "utf8"),
  readFile(new URL("docs/RELEASE_READINESS.md", root), "utf8"),
  readFile(new URL(".github/workflows/ci.yml", root), "utf8"),
]);
const policy = JSON.parse(policyText);
const blockingGates = policy.gates.filter((gate) => gate.blocking);
const unresolvedBlockingGates = blockingGates.filter((gate) => gate.status !== "verified");

test("DEPLOY-006 assessment is versioned, anchored and fail-closed", () => {
  assert.equal(policy.version, 1);
  assert.equal(policy.assessment.chunk, "DEPLOY-006");
  assert.match(policy.assessment.baseCommit, /^[0-9a-f]{40}$/);
  assert.equal(policy.assessment.decision, "BLOCKED");
  assert.equal(policy.assessment.goLiveAuthorized, false);
  assert.equal(policy.assessment.productionChangesAuthorized, false);
});

test("every evidence item has a unique ID, source and explicit boundary", () => {
  assert.ok(policy.evidence.length >= 8);
  const ids = new Set();
  for (const item of policy.evidence) {
    assert.match(item.id, /^EVID-\d{3}$/);
    assert.equal(ids.has(item.id), false, `duplicate evidence ID: ${item.id}`);
    ids.add(item.id);
    assert.equal(item.status, "verified");
    assert.ok(item.finding.trim().length > 0);
    assert.ok(item.sources.length > 0);
    assert.ok(item.limitations.length > 0);
  }
});

test("every production gate is blocking and has an accountable role and closure evidence", () => {
  assert.ok(blockingGates.length >= 8);
  const ids = new Set();
  for (const gate of policy.gates) {
    assert.match(gate.id, /^GATE-\d{3}$/);
    assert.equal(ids.has(gate.id), false, `duplicate gate ID: ${gate.id}`);
    ids.add(gate.id);
    assert.equal(gate.blocking, true);
    assert.ok(["open", "verified"].includes(gate.status));
    assert.ok(gate.accountableRole.trim().length > 0);
    assert.ok(gate.requiredEvidence.trim().length > 0);
  }
});

test("unresolved blocking gates prevent a GO decision or production authorization", () => {
  assert.ok(unresolvedBlockingGates.length > 0);
  assert.equal(policy.assessment.decision, "BLOCKED");
  assert.equal(policy.assessment.goLiveAuthorized, false);
  assert.equal(policy.assessment.productionChangesAuthorized, false);
});

test("a GO decision requires every blocker verified and explicit human approval", () => {
  if (policy.assessment.decision === "GO") {
    assert.equal(unresolvedBlockingGates.length, 0);
    assert.equal(policy.assessment.goLiveAuthorized, true);
    assert.equal(policy.assessment.explicitHumanApprovalRecorded, true);
  } else {
    assert.equal(policy.assessment.goLiveAuthorized, false);
  }
});

test("the human-readable assessment contains every evidence and gate identifier", () => {
  for (const item of policy.evidence) assert.ok(report.includes(item.id), item.id);
  for (const gate of policy.gates) assert.ok(report.includes(gate.id), gate.id);
  assert.match(report, /NO-GO/i);
  assert.match(report, /not authorized/i);
});

test("standard CI runs the release-readiness policy regression test", () => {
  assert.match(workflow, /node --test \.\/tooling\/release-readiness\.test\.mjs/);
});
