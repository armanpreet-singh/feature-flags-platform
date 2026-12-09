import assert from "node:assert/strict";
import test from "node:test";

import {
  releaseResendGenerationReservation,
  tryReserveResendGeneration,
} from "../lib/organization-invitation-generation-capacity.mjs";

test("reserves each receipt slot before provider work and never exceeds the hard limit", () => {
  const reservations = new Set();
  const maximum = 3;
  let acceptedReceipts = 0;

  assert.equal(tryReserveResendGeneration(reservations, "generation-a", acceptedReceipts, maximum), true);
  assert.equal(tryReserveResendGeneration(reservations, "generation-b", acceptedReceipts, maximum), true);
  assert.equal(tryReserveResendGeneration(reservations, "generation-c", acceptedReceipts, maximum), true);
  assert.equal(reservations.size + acceptedReceipts, maximum);
  assert.equal(tryReserveResendGeneration(reservations, "generation-d", acceptedReceipts, maximum), false);
  assert.equal(tryReserveResendGeneration(reservations, "generation-a", acceptedReceipts, maximum), false);

  // Provider acceptance converts a reserved slot into an accepted receipt.
  // It does not free capacity: the accepted receipt still suppresses duplicates.
  releaseResendGenerationReservation(reservations, "generation-a");
  acceptedReceipts += 1;
  assert.equal(reservations.size + acceptedReceipts, maximum);
  assert.equal(
    tryReserveResendGeneration(reservations, "generation-d", acceptedReceipts, maximum),
    false,
    "Accepted receipts continue to consume the bounded generation capacity",
  );
});

test("releases reservations after provider rejection so capacity is reusable", () => {
  const reservations = new Set();
  assert.equal(tryReserveResendGeneration(reservations, "failed-generation", 0, 1), true);
  assert.equal(releaseResendGenerationReservation(reservations, "failed-generation"), true);
  assert.equal(reservations.size, 0);
  assert.equal(tryReserveResendGeneration(reservations, "next-generation", 0, 1), true);
});

test("rejects invalid receipt-capacity inputs", () => {
  assert.equal(tryReserveResendGeneration(new Set(), "x", -1, 10), false);
  assert.equal(tryReserveResendGeneration(new Set(), "x", 0, 0), false);
  assert.equal(tryReserveResendGeneration(new Set(), "x", Number.NaN, 10), false);
});
