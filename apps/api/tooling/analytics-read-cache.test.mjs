import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { AnalyticsStatsService } from "../dist/analytics/analytics-stats.service.js";
import { ExperimentReportingService } from "../dist/analytics/experiment-reporting.service.js";
import {
  BoundedTtlCache,
  analyticsReadCache,
  invalidateExperimentReportCacheForEnvironment,
} from "../dist/analytics/analytics-read-cache.js";

test("bounded TTL cache expires entries at the TTL boundary", () => {
  const cache = new BoundedTtlCache(4, 50);
  cache.set("daily", { count: "9" }, 100);
  assert.deepEqual(cache.get("daily", 149), { count: "9" });
  assert.equal(cache.get("daily", 150), undefined);
  assert.equal(cache.size, 0);
});

test("bounded TTL cache uses LRU eviction and clones values", () => {
  const cache = new BoundedTtlCache(2, 1_000);
  cache.set("a", { rows: [{ count: "1" }] }, 0);
  cache.set("b", { count: "2" }, 0);

  const firstRead = cache.get("a", 1);
  assert.ok(firstRead);
  firstRead.rows[0].count = "mutated";
  assert.deepEqual(cache.get("a", 2), { rows: [{ count: "1" }] });

  cache.set("c", { count: "3" }, 3);
  assert.equal(cache.get("b", 4), undefined, "least recently used entry is evicted");
  assert.deepEqual(cache.get("a", 5), { rows: [{ count: "1" }] });
  assert.deepEqual(cache.get("c", 5), { count: "3" });
  assert.equal(cache.size, 2);
});

test("cache rejects non-JSON runtime values at the boundary", () => {
  const cache = new BoundedTtlCache(4, 1_000);
  assert.throws(() => cache.set("function", () => "not JSON"), /JSON-compatible/u);
  assert.throws(() => cache.set("date", new Date()), /plain JSON objects/u);
  assert.throws(() => cache.set("undefined", { nested: undefined }), /JSON-compatible/u);
  assert.throws(() => cache.set("infinity", Number.POSITIVE_INFINITY), /finite JSON numbers/u);
  const cyclic = {};
  cyclic.self = cyclic;
  assert.throws(() => cache.set("cyclic", cyclic), /cyclic references/u);
  assert.equal(cache.size, 0);
});

test("cache validates capacity and expiry configuration", () => {
  assert.throws(() => new BoundedTtlCache(0, 10), RangeError);
  assert.throws(() => new BoundedTtlCache(1.5, 10), RangeError);
  assert.throws(() => new BoundedTtlCache(1, 0), RangeError);
  assert.throws(() => new BoundedTtlCache(1, Number.POSITIVE_INFINITY), RangeError);
});

test("getOrLoad caches successful cloned values and does not cache failures", async () => {
  const cache = new BoundedTtlCache(2, 1_000);
  let loads = 0;
  const loader = async () => {
    loads += 1;
    return { result: ["ok"] };
  };

  const first = await cache.getOrLoad("good", loader);
  first.result.push("caller mutation");
  assert.deepEqual(await cache.getOrLoad("good", loader), { result: ["ok"] });
  assert.equal(loads, 1);

  await assert.rejects(
    cache.getOrLoad("bad", async () => {
      loads += 1;
      throw new Error("database unavailable");
    }),
    /database unavailable/u,
  );
  await assert.rejects(
    cache.getOrLoad("bad", async () => {
      loads += 1;
      throw new Error("retry loader called");
    }),
    /retry loader called/u,
  );
  assert.equal(loads, 3);
});

test("environment invalidation removes only that environment's cached experiment reports", () => {
  analyticsReadCache.clear();
  const reportA = JSON.stringify(["experiment-report:v1", "org-a", "project-a", "env-a", "experiment-a"]);
  const reportB = JSON.stringify(["experiment-report:v1", "org-a", "project-a", "env-b", "experiment-b"]);
  const daily = JSON.stringify(["daily-stats:v1", "org-a", "project-a", "env-a", "2026-12-01", "2026-12-01", null]);
  analyticsReadCache.set(reportA, { status: "cached" });
  analyticsReadCache.set(reportB, { status: "cached" });
  analyticsReadCache.set(daily, { status: "cached" });

  invalidateExperimentReportCacheForEnvironment("env-a");
  assert.equal(analyticsReadCache.get(reportA), undefined);
  assert.deepEqual(analyticsReadCache.get(reportB), { status: "cached" });
  assert.deepEqual(analyticsReadCache.get(daily), { status: "cached" });
  analyticsReadCache.clear();
});

test("environment invalidation fences an in-flight report from repopulating stale data", async () => {
  const cache = new BoundedTtlCache(2, 1_000);
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const pending = cache.getOrLoad("report-key", async () => {
    await blocked;
    return { status: "pre-invalidation snapshot" };
  });

  cache.deleteWhere((key) => key === "report-key");
  release();
  assert.deepEqual(await pending, { status: "pre-invalidation snapshot" });
  assert.equal(cache.get("report-key"), undefined, "the old loader cannot recache its stale result");
});

test("getOrLoad coalesces concurrent misses for the same key", async () => {
  const cache = new BoundedTtlCache(2, 1_000);
  let loads = 0;
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const loader = async () => {
    loads += 1;
    await blocked;
    return { result: ["shared"] };
  };

  const first = cache.getOrLoad("shared", loader);
  const second = cache.getOrLoad("shared", loader);
  await Promise.resolve();
  assert.equal(loads, 1, "one loader runs for concurrent misses on one key");

  release();
  const [firstResult, secondResult] = await Promise.all([first, second]);
  firstResult.result.push("caller mutation");
  assert.deepEqual(secondResult, { result: ["shared"] });
  assert.deepEqual(await cache.getOrLoad("shared", loader), { result: ["shared"] });
  assert.equal(loads, 1);
});

test("in-flight loader tracking stays bounded at cache capacity", async () => {
  const cache = new BoundedTtlCache(1, 1_000);
  let release;
  let firstLoads = 0;
  let overflowLoads = 0;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const firstLoader = async () => {
    firstLoads += 1;
    await blocked;
    return { value: "first" };
  };

  const first = cache.getOrLoad("first", firstLoader);
  const joined = cache.getOrLoad("first", firstLoader);
  await Promise.resolve();
  assert.equal(firstLoads, 1, "same-key reads still join when capacity is full");

  const overflow = await cache.getOrLoad("overflow", async () => {
    overflowLoads += 1;
    return { value: "overflow" };
  });
  assert.deepEqual(overflow, { value: "overflow" });
  assert.equal(overflowLoads, 1, "a new key at the flight limit uses a bounded direct load");

  release();
  assert.deepEqual(await first, { value: "first" });
  assert.deepEqual(await joined, { value: "first" });
});

test("daily statistics cache only the aggregate read after per-request authorization and scope checks", async () => {
  const organizationA = "org-" + randomUUID();
  const organizationB = "org-" + randomUUID();
  const projectId = randomUUID();
  const environmentId = randomUUID();
  let membershipChecks = 0;
  let environmentChecks = 0;
  let rollupReads = 0;
  let environmentAvailable = true;

  const authorization = {
    async requirePermission(principal, organizationId) {
      membershipChecks += 1;
      if (principal.subject === "revoked") throw new Error("membership denied");
      return { subject: principal.subject, organizationId };
    },
  };
  const prisma = {
    environment: {
      async findFirst() {
        environmentChecks += 1;
        return environmentAvailable ? { id: environmentId } : null;
      },
    },
    analyticsDailyRollup: {
      async findMany() {
        rollupReads += 1;
        return [{
          flagKey: "checkout",
          bucketDate: new Date("2026-12-01T00:00:00.000Z"),
          evaluationCount: 12n,
          enabledEvaluationCount: 8n,
          disabledEvaluationCount: 4n,
          exposureCount: 5n,
        }];
      },
    },
  };
  const service = new AnalyticsStatsService(prisma, authorization);
  const query = { from: "2026-12-01", to: "2026-12-01" };
  const call = (organizationId, subject = randomUUID(), input = query) =>
    service.getDailyStats({ subject }, organizationId, projectId, environmentId, input);

  const first = await call(organizationA);
  assert.deepEqual(await call(organizationA), first);
  assert.equal(rollupReads, 1, "identical authorized reads use the cached aggregate");
  assert.equal(membershipChecks, 2, "membership is rechecked on every request");
  assert.equal(environmentChecks, 2, "active resource ownership is rechecked on every request");

  await call(organizationB);
  assert.equal(rollupReads, 2, "the organization is part of the cache key");
  await call(organizationA, randomUUID(), { ...query, flagKey: "checkout" });
  assert.equal(rollupReads, 3, "filters are part of the cache key");

  await assert.rejects(call(organizationA, "revoked"), /membership denied/u);
  assert.equal(rollupReads, 3, "a denied request cannot read or populate the cache");

  environmentAvailable = false;
  await assert.rejects(call(organizationA), (error) => error?.getStatus?.() === 404);
  assert.equal(rollupReads, 3, "an archived or missing environment cannot reuse a cached response");
});

test("experiment reports cache expensive SQL by tenant, cohort and current experiment definition", async () => {
  const organizationA = "org-" + randomUUID();
  const organizationB = "org-" + randomUUID();
  const projectId = randomUUID();
  const environmentId = randomUUID();
  const experimentId = randomUUID();
  const variantId = randomUUID();
  let membershipChecks = 0;
  let environmentChecks = 0;
  let experimentChecks = 0;
  let rawQueryCount = 0;
  let environmentAvailable = true;
  const experiment = {
    id: experimentId,
    key: "checkout-ab",
    name: "Checkout experiment",
    status: "running",
    flag: { key: "checkout" },
    variants: [
      {
        id: variantId,
        key: "control",
        name: "Control",
        isControl: true,
        allocationWeight: 10_000,
      },
    ],
  };

  const authorization = {
    async requirePermission(principal, organizationId) {
      membershipChecks += 1;
      if (principal.subject === "revoked") throw new Error("membership denied");
      return { subject: principal.subject, organizationId };
    },
  };
  const prisma = {
    environment: {
      async findFirst() {
        environmentChecks += 1;
        return environmentAvailable ? { id: environmentId } : null;
      },
    },
    experiment: {
      async findFirst() {
        experimentChecks += 1;
        return experiment;
      },
    },
    async $queryRaw() {
      rawQueryCount += 1;
      if (rawQueryCount % 2 === 1) {
        return [
          {
            variantId,
            exposureCount: "4",
            exposedSubjectCount: "4",
            conversionCount: "2",
            convertedSubjectCount: "2",
            isTotal: 0,
          },
          {
            variantId: null,
            exposureCount: "4",
            exposedSubjectCount: "4",
            conversionCount: "2",
            convertedSubjectCount: "2",
            isTotal: 1,
          },
        ];
      }
      return [{ crossVariantSubjectCount: "0" }];
    },
  };
  const service = new ExperimentReportingService(prisma, authorization);
  const input = {
    from: "2026-12-01",
    to: "2026-12-01",
    conversionKey: "checkout-complete",
  };
  const call = (organizationId, subject = randomUUID(), query = input) =>
    service.getReport(
      { subject },
      organizationId,
      projectId,
      environmentId,
      experimentId,
      query,
    );

  const first = await call(organizationA);
  assert.deepEqual(await call(organizationA), first);
  assert.equal(rawQueryCount, 2, "the metric and readiness SQL execute once for an identical report");
  assert.equal(membershipChecks, 2, "membership is rechecked on every request");
  assert.equal(environmentChecks, 2, "environment scope is rechecked on every request");
  assert.equal(experimentChecks, 2, "current experiment ownership/definition is rechecked on every request");

  await call(organizationB);
  assert.equal(rawQueryCount, 4, "reports are isolated by organization");
  await call(organizationA, randomUUID(), { ...input, conversionKey: "signup-complete" });
  assert.equal(rawQueryCount, 6, "conversion key is part of the report cache key");

  experiment.name = "Renamed experiment";
  await call(organizationA);
  assert.equal(rawQueryCount, 8, "a changed experiment definition gets a distinct cache key");

  await assert.rejects(call(organizationA, "revoked"), /membership denied/u);
  assert.equal(rawQueryCount, 8, "a denied request cannot read or populate the cache");

  environmentAvailable = false;
  await assert.rejects(call(organizationA), (error) => error?.getStatus?.() === 404);
  assert.equal(rawQueryCount, 8, "an inaccessible environment cannot reuse a cached report");
});
