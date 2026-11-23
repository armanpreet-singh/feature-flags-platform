import assert from "node:assert/strict";
import test from "node:test";

import {
  EVALUATION_STREAM_MAX_CONNECTIONS_PER_CREDENTIAL,
  EVALUATION_STREAM_MAX_CONNECTIONS_TOTAL,
  EvaluationEventStreamService,
} from "../dist/evaluation/evaluation-event-stream.service.js";

const ENVIRONMENT_A = "00000000-0000-4000-8000-000000000001";
const ENVIRONMENT_B = "00000000-0000-4000-8000-000000000002";
const CREDENTIAL_A = "a".repeat(64);
const CREDENTIAL_B = "b".repeat(64);

function createSink() {
  const chunks = [];
  const closeListeners = [];
  let ended = false;
  return {
    chunks,
    get ended() { return ended; },
    write(chunk) {
      if (ended) return false;
      chunks.push(chunk);
      return true;
    },
    end() {
      if (ended) return;
      ended = true;
      for (const listener of closeListeners) listener();
    },
    onClose(listener) {
      closeListeners.push(listener);
    },
  };
}

test("bounds streams per credential while isolating credential budgets", (t) => {
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) =>
      new Set(scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)),
  });
  t.after(() => service.onModuleDestroy());

  const handles = [];
  for (let index = 0; index < EVALUATION_STREAM_MAX_CONNECTIONS_PER_CREDENTIAL; index += 1) {
    const handle = service.open(CREDENTIAL_A, ENVIRONMENT_A, createSink());
    assert.ok(handle);
    handle.start();
    handles.push(handle);
  }
  assert.equal(service.open(CREDENTIAL_A, ENVIRONMENT_A, createSink()), null);

  const otherCredential = service.open(CREDENTIAL_B, ENVIRONMENT_B, createSink());
  assert.ok(otherCredential);
  otherCredential.start();
  assert.equal(service.activeConnectionCount, EVALUATION_STREAM_MAX_CONNECTIONS_PER_CREDENTIAL + 1);

  for (const handle of handles) handle.close();
  otherCredential.close();
  assert.equal(service.activeConnectionCount, 0);
});

test("enforces the process-wide cap across distinct credential digests", (t) => {
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) =>
      new Set(scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)),
  });
  t.after(() => service.onModuleDestroy());

  const handles = [];
  for (let index = 0; index < EVALUATION_STREAM_MAX_CONNECTIONS_TOTAL; index += 1) {
    const digest = index.toString(16).padStart(64, "0");
    const handle = service.open(digest, ENVIRONMENT_A, createSink());
    assert.ok(handle, `connection ${index + 1} should be admitted`);
    handles.push(handle);
  }
  assert.equal(service.activeConnectionCount, EVALUATION_STREAM_MAX_CONNECTIONS_TOTAL);
  assert.equal(service.open("f".repeat(64), ENVIRONMENT_A, createSink()), null);

  for (const handle of handles) handle.close();
  assert.equal(service.activeConnectionCount, 0);
});

test("publishes the refresh-only event to connections in the matching environment", (t) => {
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) =>
      new Set(scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)),
  });
  t.after(() => service.onModuleDestroy());

  const sinkA = createSink();
  const sinkB = createSink();
  const streamA = service.open(CREDENTIAL_A, ENVIRONMENT_A, sinkA);
  const streamB = service.open(CREDENTIAL_B, ENVIRONMENT_B, sinkB);
  assert.ok(streamA && streamB);
  streamA.start();
  streamB.start();

  assert.equal(service.publishRefresh(ENVIRONMENT_A), 1);
  assert.equal(
    sinkA.chunks[0],
    'event: evaluation.refresh\ndata: {"type":"evaluation.refresh","version":1}\n\n',
  );
  assert.equal(sinkB.chunks.length, 0);
  assert.equal(sinkA.chunks[0].includes("id:"), false);
  assert.equal(sinkA.chunks[0].includes("credential"), false);
  assert.equal(sinkA.chunks[0].includes("environment"), false);
});

test("sends heartbeat comments rather than domain events", (t) => {
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) =>
      new Set(scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)),
  });
  t.after(() => service.onModuleDestroy());

  const sink = createSink();
  const stream = service.open(CREDENTIAL_A, ENVIRONMENT_A, sink);
  assert.ok(stream);
  stream.start();
  service.sendHeartbeats();

  assert.deepEqual(sink.chunks, [": keep-alive\n\n"]);
});

test("revalidation closes revoked and unverifiable streams", async (t) => {
  let active = true;
  let failStore = false;
  let batchCalls = 0;
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) => {
      batchCalls += 1;
      if (failStore) throw new Error("database details must not leak");
      return new Set(
        active
          ? scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)
          : [],
      );
    },
  });
  t.after(() => service.onModuleDestroy());

  const sink = createSink();
  const stream = service.open(CREDENTIAL_A, ENVIRONMENT_A, sink);
  assert.ok(stream);
  stream.start();

  await service.revalidateConnections();
  assert.equal(service.activeConnectionCount, 1);
  assert.equal(batchCalls, 1);

  active = false;
  await service.revalidateConnections();
  assert.equal(service.activeConnectionCount, 0);
  assert.equal(sink.ended, true);

  active = true;
  failStore = true;
  const secondSink = createSink();
  const secondStream = service.open(CREDENTIAL_A, ENVIRONMENT_A, secondSink);
  assert.ok(secondStream);
  secondStream.start();
  await service.revalidateConnections();
  assert.equal(service.activeConnectionCount, 0);
  assert.equal(secondSink.ended, true);
});

test("client disconnect releases its connection slot", (t) => {
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) =>
      new Set(scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)),
  });
  t.after(() => service.onModuleDestroy());

  const sink = createSink();
  const stream = service.open(CREDENTIAL_A, ENVIRONMENT_A, sink);
  assert.ok(stream);
  stream.start();
  assert.equal(service.activeConnectionCount, 1);

  sink.end();
  assert.equal(service.activeConnectionCount, 0);
  stream.close();
  assert.equal(service.activeConnectionCount, 0);
});


test("isolates subscriber write exceptions and continues publishing to healthy streams", (t) => {
  const service = new EvaluationEventStreamService({
    findActiveCredentialScopes: async (scopes) =>
      new Set(scopes.map((scope) => `${scope.tokenHash}:${scope.environmentId}`)),
  });
  t.after(() => service.onModuleDestroy());

  let failedSinkClosed = false;
  const failedHandle = service.open(CREDENTIAL_A, ENVIRONMENT_A, {
    write() {
      throw new Error("socket already closed");
    },
    end() {
      failedSinkClosed = true;
    },
    onClose() {},
  });
  const healthySink = createSink();
  const healthyHandle = service.open(CREDENTIAL_B, ENVIRONMENT_A, healthySink);
  assert.ok(failedHandle && healthyHandle);
  failedHandle.start();
  healthyHandle.start();

  assert.doesNotThrow(() => service.publishRefresh(ENVIRONMENT_A));
  assert.equal(failedSinkClosed, true);
  assert.equal(healthySink.chunks.length, 1);
  assert.equal(service.activeConnectionCount, 1);
  healthyHandle.close();
  assert.equal(service.activeConnectionCount, 0);
});
