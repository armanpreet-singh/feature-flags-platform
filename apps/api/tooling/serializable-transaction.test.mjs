import assert from "node:assert/strict";
import test from "node:test";
import { ConflictException } from "@nestjs/common";

import {
  retrySerializableTransaction,
  SERIALIZABLE_TRANSACTION_MAX_ATTEMPTS,
} from "../dist/prisma/serializable-transaction.js";

function prismaError(code, message = "database detail must not reach HTTP clients") {
  return Object.assign(new Error(message), { code });
}

test("retries the complete serializable transaction after P2034 and returns only the committed attempt", async () => {
  let attempts = 0;
  const committedAuditWrites = [];

  const result = await retrySerializableTransaction(async () => {
    attempts += 1;
    if (attempts < 3) {
      throw prismaError("P2034");
    }
    // Mutation and audit side effects represent one committed transaction.
    committedAuditWrites.push("mutation+audit");
    return { id: "committed" };
  });

  assert.equal(attempts, 3);
  assert.deepEqual(result, { id: "committed" });
  assert.deepEqual(committedAuditWrites, ["mutation+audit"]);
});

test("does not retry unique-constraint or unrelated application failures", async () => {
  for (const failure of [
    prismaError("P2002", "unique constraint details"),
    new ConflictException("domain conflict"),
    new Error("database unavailable"),
  ]) {
    let attempts = 0;
    await assert.rejects(
      retrySerializableTransaction(async () => {
        attempts += 1;
        throw failure;
      }),
      (error) => error === failure,
    );
    assert.equal(attempts, 1);
  }
});

test("exhausted serialization conflicts become a sanitized retryable 409", async () => {
  let attempts = 0;
  await assert.rejects(
    retrySerializableTransaction(async () => {
      attempts += 1;
      throw prismaError("P2034", "private database and constraint details");
    }),
    (error) => {
      assert.ok(error instanceof ConflictException);
      assert.equal(error.getStatus(), 409);
      assert.equal(
        error.message,
        "The operation conflicted with a concurrent update. Please retry.",
      );
      assert.equal(error.message.includes("private database"), false);
      return true;
    },
  );
  assert.equal(attempts, SERIALIZABLE_TRANSACTION_MAX_ATTEMPTS);
});
