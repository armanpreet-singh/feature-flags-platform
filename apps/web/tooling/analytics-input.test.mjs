import assert from "node:assert/strict";
import test from "node:test";

import { resolveAnalyticsFilters } from "../lib/analytics-input.mjs";

test("defaults to the most recent seven UTC calendar days", () => {
  assert.deepEqual(
    resolveAnalyticsFilters({}, new Date("2026-11-23T00:30:00.000Z")),
    {
      success: true,
      filters: { from: "2026-11-17", to: "2026-11-23" },
    },
  );
});

test("accepts a valid inclusive 31-day range and valid flag key", () => {
  assert.deepEqual(
    resolveAnalyticsFilters({
      from: "2026-11-01",
      to: "2026-12-01",
      flagKey: "checkout-v2",
    }),
    {
      success: true,
      filters: {
        from: "2026-11-01",
        to: "2026-12-01",
        flagKey: "checkout-v2",
      },
    },
  );
});

test("rejects partial, malformed, impossible and reversed ranges", () => {
  for (const query of [
    { from: "2026-11-01" },
    { from: "2026-02-30", to: "2026-03-01" },
    { from: "2026-11-24", to: "2026-11-23" },
    { from: ["2026-11-01"], to: "2026-11-02" },
  ]) {
    assert.equal(resolveAnalyticsFilters(query).success, false);
  }
});

test("rejects ranges longer than the inclusive 31-day limit", () => {
  assert.deepEqual(
    resolveAnalyticsFilters({ from: "2026-11-01", to: "2026-12-02" }),
    {
      success: false,
      message: "Choose a date range of no more than 31 inclusive calendar days.",
    },
  );
});

test("rejects malformed or repeated flag keys", () => {
  for (const flagKey of ["Checkout", "contains space", "", ["checkout-v2"]]) {
    assert.equal(
      resolveAnalyticsFilters({
        from: "2026-11-23",
        to: "2026-11-23",
        flagKey,
      }).success,
      false,
    );
  }
});
