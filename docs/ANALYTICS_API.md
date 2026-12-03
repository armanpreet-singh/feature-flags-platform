# Analytics ingestion API

## Endpoint

`POST /analytics/events` accepts a bounded batch of normalized evaluation and exposure events.

**Authorization:** send an active environment-scoped `ff_eval_` credential as a Bearer token. The API derives the environment from that credential. The request does not accept organization, project or environment selectors.

**Success:** `202 Accepted`

```json
{
  "accepted": 2,
  "duplicates": 0
}
```

- `accepted` is the number of new rows inserted by this request.
- `duplicates` is the number of supplied events already stored with identical canonical content, including identical duplicates within the submitted batch.
- Repeating an accepted event with the same environment and event ID is safe. Reusing that ID with different content returns `409 Conflict`.

## Request body

The top-level object contains exactly one property, `events`, with 1–100 event objects.

Event fields follow the version-1 contract in `@feature-flags/contracts/analytics`. The ingestion transport uses optional `subjectKey` rather than accepting a caller-computed `subjectId`:

- `feature_flag.evaluated`: `schemaVersion`, `eventId`, `occurredAt`, `flagKey`, `type`, Boolean `value`, `reason`, and optional `subjectKey`.
- `feature_flag.exposed`: `schemaVersion`, `eventId`, `occurredAt`, `flagKey`, `type`, `evaluationEventId`, and optional `subjectKey`.
- `experiment.exposed`: `schemaVersion`, `eventId`, `occurredAt`, `flagKey`, `type`, `experimentId`, `variantKey`, `evaluationEventId`, and required `subjectKey`.
- `experiment.converted`: `schemaVersion`, `eventId`, `occurredAt`, `flagKey`, `type`, `experimentId`, `variantKey`, `conversionKey`, `exposureEventId`, and required `subjectKey`.

Example:

```json
{
  "events": [
    {
      "schemaVersion": 1,
      "eventId": "a7c1b8d2-4f32-4d9a-8b11-7c9d1e5a2f30",
      "occurredAt": "2026-11-23T12:00:00.123Z",
      "flagKey": "checkout-v2",
      "type": "feature_flag.evaluated",
      "value": true,
      "reason": "CONFIGURED",
      "subjectKey": "opaque-non-pii-subject-key"
    },
    {
      "schemaVersion": 1,
      "eventId": "b8d2c9e3-5a43-4eab-9c22-8d0e2f6b3a41",
      "occurredAt": "2026-11-23T12:00:01.123Z",
      "flagKey": "checkout-v2",
      "type": "feature_flag.exposed",
      "evaluationEventId": "a7c1b8d2-4f32-4d9a-8b11-7c9d1e5a2f30",
      "subjectKey": "opaque-non-pii-subject-key"
    }
  ]
}
```

An exposure must reference an evaluation event in the same authenticated environment with the same flag key and the same subject pseudonym. The evaluation may be in the same batch or already stored. Orphaned or mismatched exposures are rejected.

## Subject privacy

`subjectKey` is optional and must be a stable, opaque, non-PII identifier. Do not send a name, email address, raw user ID, targeting context or other personal data.

When supplied, the API derives `subjectId` using HMAC-SHA-256 with a dedicated `ANALYTICS_SUBJECT_HMAC_SECRET`, domain-separated with the authenticated environment ID. Only the digest is stored. The dedicated secret must be at least 32 characters, should be generated independently (for example `openssl rand -hex 32`), and must not reuse Better Auth/JWT secrets.

When the secret is unset, aggregate-only events without `subjectKey` remain available; an event containing `subjectKey` receives `503 Service Unavailable`. A subject digest is pseudonymous, linkable data—not anonymous data.

## Validation and failure behavior

- `400 Bad Request`: malformed batch/event, unknown properties, invalid IDs/timestamps/reasons/flag keys, oversized batch, or exposure reference that is missing or mismatched.
- `401 Unauthorized`: missing, invalid or revoked evaluation credential.
- `409 Conflict`: an event ID already exists in that environment with different canonical content.
- `503 Service Unavailable`: required subject-HMAC configuration is unavailable.

The API rejects caller-supplied `subjectId`, raw identity/context, credentials, network metadata, unknown fields and tenant selectors. Normalized payloads are persisted only after strict validation. Idempotency is enforced by a database unique key on `(environment_id, event_id)`; insertion and conflict checks run in one database transaction.

## Daily aggregation (ANALYTICS-004)

Daily rollups are maintained in `public.analytics_daily_rollup`, keyed by environment, flag key and UTC calendar date. Each row contains 64-bit counts for evaluations, enabled evaluations, disabled evaluations and exposures. The rollup stores no event payload, subject pseudonym or raw subject key.

The database-native rebuild is intentionally bounded to 1–31 complete UTC days. The start date is inclusive and the end date is exclusive; both must be UTC midnight boundaries. After building the API application, run:

```sh
pnpm --filter @feature-flags/api build
pnpm --filter @feature-flags/api analytics:aggregate -- 2026-11-01 2026-11-08
```

The command recomputes every environment/flag/day bucket in the requested range from canonical `analytics_event` rows in one PostgreSQL transaction. Existing buckets in the range are deleted and rebuilt under a transaction-scoped advisory lock, so retries and concurrent rebuild commands do not increment counts twice. Event time (`occurred_at`), not ingestion time, determines the UTC day. Re-running a range incorporates late-arriving events and safely replaces buckets even if source rows have been removed. Events committed after a rebuild's aggregation statement are included on the next run.

This is an operator-invoked maintenance command, not a scheduler or queue worker. There is no public statistics endpoint in this chunk; ANALYTICS-005 owns reporting reads. ANALYTICS-003 remains deferred under DEC-064 until measured processing or backfill requirements justify asynchronous infrastructure. CI applies the rollup migration and exercises aggregation only against disposable PostgreSQL; no Neon/production migration or write is performed.


## Daily statistics (ANALYTICS-005)

Read environment-level daily statistics with a management JWT:

`GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/analytics/stats?from=YYYY-MM-DD&to=YYYY-MM-DD`

Optional filter: `flagKey`.

The route requires the verified management Bearer token and the organization-level `analytics:read` permission. Owner, admin and member roles may read aggregates. An SDK `ff_eval_` credential is not accepted. Organization, project and environment scope come only from the route and are verified against canonical membership and active project/environment ownership.

Both `from` and `to` are required UTC calendar dates and are inclusive. A request may cover at most 31 calendar days. Unknown query properties, malformed dates, reversed ranges and invalid flag keys return `400 Bad Request`. A valid but inaccessible environment/project is returned as `404 Not Found`; a caller without organization membership receives `403 Forbidden`.

Response:

```json
{
  "environmentId": "5f5f3fd9-54b7-4bba-a340-f9b912a9f0a0",
  "from": "2026-11-23",
  "to": "2026-11-23",
  "totals": {
    "evaluationCount": "125",
    "enabledEvaluationCount": "74",
    "disabledEvaluationCount": "51",
    "exposureCount": "62"
  },
  "daily": [
    {
      "date": "2026-11-23",
      "flagKey": "checkout-v2",
      "evaluationCount": "125",
      "enabledEvaluationCount": "74",
      "disabledEvaluationCount": "51",
      "exposureCount": "62"
    }
  ]
}
```

Counts are decimal strings to preserve PostgreSQL `BIGINT` precision in JSON. `daily` contains one row per day/flag bucket that exists; dates/flags without a stored bucket are omitted. An empty result has zero-valued totals and an empty `daily` array. The endpoint reads rollups only; run the ANALYTICS-004 bounded aggregation command to refresh them. The response never includes raw events, event payloads, subject pseudonyms or subject keys.

## Web dashboard analytics (ANALYTICS-006)

The authenticated Next.js dashboard exposes the same read-only daily stats through `/dashboard/analytics`. A project can be selected, then an active environment within that project. The page defaults to the most recent seven UTC calendar days and accepts an inclusive range of up to 31 days, with an optional `flagKey` filter.

The browser does not receive a management JWT. The server-rendered page calls the existing server-only feature API client, which derives the organization from the active Better Auth session and sends the verified management token to the API. The API's `analytics:read` authorization and project/environment scope checks remain authoritative.

Counts remain decimal strings end-to-end so PostgreSQL `BIGINT` precision is preserved. The page shows totals and daily rows only; it never exposes raw event payloads or subject identifiers. Empty rollups are reported as missing/precomputed data rather than evidence that no canonical events exist. The page does not run aggregation: refresh rollups separately with the documented ANALYTICS-004 operator command.

See [DEC-067](DECISIONS.md#dec-067--render-environment-analytics-in-the-authenticated-web-dashboard).


## Experiment exposure and conversion events (EXP-003)

The same `POST /analytics/events` endpoint accepts `experiment.exposed` and `experiment.converted`. Both require `subjectKey`; it must be the same stable opaque identity supplied as `context.userId` when the EXP-002 assignment bucket was calculated. The API uses it transiently to verify deterministic variant selection, then stores only its environment-scoped HMAC digest.

An `experiment.exposed` event describes an actually rendered variant. The referenced experiment must belong to the authenticated environment's project, point to the supplied active `flagKey`, be `running`, and contain the supplied positively weighted variant. Its `evaluationEventId` must reference a successful (`value: true`) evaluation for the same flag and pseudonymous subject in that environment. The API recalculates the EXP-002 assignment from `experimentId` and `subjectKey`; the supplied `variantKey` must match.

An `experiment.converted` event must reference an earlier `experiment.exposed` event in the same authenticated environment, with the same experiment, variant and subject. `conversionKey` is a stable lowercase kebab-case identifier such as `purchase-complete`. A conversion can be recorded while an experiment is running, paused or completed; it cannot invent an exposure or change the exposure's variant attribution.

The API persists typed experiment/variant references, links conversions to their exposure event, and includes the events in the canonical `analytics_event` table. Subject keys are not persisted. Replayed identical events remain idempotent; reusing an event ID with different canonical content returns `409 Conflict`. Conversion events are not included in the existing feature-flag daily rollups or ANALYTICS-005 dashboard totals; experiment reporting is reserved for EXP-004.


## Experiment reporting (EXP-004)

Read a project experiment's environment-specific exposure and conversion report with a management JWT:

`GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/experiments/:experimentId/report?from=YYYY-MM-DD&to=YYYY-MM-DD&conversionKey=purchase-complete`

The route requires the verified management Bearer token and the organization-level `analytics:read` permission. Owner, admin and member roles may read reports. An SDK `ff_eval_` credential is not accepted. The selected environment must belong to the authorized, non-archived project and must not be soft-archived (`archivedAt IS NULL`); the `Environment` model has no separate active/inactive status field. Experiments are project-scoped rather than environment-owned, so the experiment must belong to the selected project while the report query independently limits events to the selected environment. Experiments in any stored lifecycle state remain reportable so paused/completed experiments can be reviewed.

Both `from` and `to` are required inclusive UTC calendar dates. A request may cover at most 31 calendar days. `conversionKey` is required and must use the strict lowercase kebab-case event key format. Unknown query properties, malformed/reversed dates, invalid conversion keys and oversized ranges return `400 Bad Request`; an inaccessible environment or experiment returns `404 Not Found`.

The report reads canonical `analytics_event` rows directly; it does not depend on the feature-flag daily rollups or trigger aggregation. The exposure cohort consists of `experiment.exposed` events whose event time is inside the requested range. A conversion is counted only when it has the requested `conversionKey`, occurs inside the same range, and references an exposure in that cohort with matching environment, experiment, variant and subject. Conversions after the selected end date are not included in that report window.

The response includes every configured variant, including variants with no exposures. Event counts and distinct-subject counts are decimal strings to preserve PostgreSQL `BIGINT` precision. `conversionRatePercent` is the percentage of distinct exposed subjects who recorded at least one matching conversion, rounded to two decimal places and represented as a decimal string; it is `null` when the variant has no exposed subjects. Totals use distinct subjects across the experiment, rather than summing per-variant subject counts.

Example:

```json
{
  "environmentId": "5f5f3fd9-54b7-4bba-a340-f9b912a9f0a0",
  "experiment": {
    "id": "8b7e3b4e-b4c0-4f89-a8d3-b39d4a0c0b11",
    "key": "checkout-ab",
    "name": "Checkout experiment",
    "status": "completed",
    "flagKey": "checkout-v2"
  },
  "from": "2026-11-23",
  "to": "2026-11-23",
  "conversionKey": "purchase-complete",
  "totals": {
    "exposureCount": "1000",
    "exposedSubjectCount": "980",
    "conversionCount": "120",
    "convertedSubjectCount": "118",
    "conversionRatePercent": "12.04"
  },
  "variants": [
    {
      "variantId": "c5c26f12-64a6-4a85-b47a-2fae3b4e4a1e",
      "variantKey": "control",
      "variantName": "Control",
      "isControl": true,
      "allocationWeightBasisPoints": 5000,
      "exposureCount": "500",
      "exposedSubjectCount": "490",
      "conversionCount": "50",
      "convertedSubjectCount": "49",
      "conversionRatePercent": "10.00"
    },
    {
      "variantId": "d63a81c7-60a0-4cb0-8e88-3d03f8a6ab33",
      "variantKey": "treatment",
      "variantName": "Treatment",
      "isControl": false,
      "allocationWeightBasisPoints": 5000,
      "exposureCount": "500",
      "exposedSubjectCount": "490",
      "conversionCount": "70",
      "convertedSubjectCount": "69",
      "conversionRatePercent": "14.08"
    }
  ]
}
```

The API returns aggregate variant metrics only. It never returns raw events, payloads, HMAC subject identifiers or raw subject keys. The report is descriptive, not a significance test or causal claim; EXP-005 owns statistical assumptions and interpretation.


## Statistical readiness and interpretation limits (EXP-005)

The EXP-004 report includes an `analysis` object that evaluates which statistical assumptions can be checked from the currently retained event stream. It does **not** run an inferential test:

- `status` is always `descriptive_only` while historical subject assignment and allocation-weight snapshots are not retained.
- `inferentialTest` is `null`. The API does not return p-values, confidence intervals, significance labels or causal-effect claims.
- `binarySubjectOutcome` is marked `validated` because the reported subject outcome is defined as at least one matching conversion versus none.
- `singleVariantPerSubject` checks whether a pseudonymous subject has exposure events in more than one variant in the selected environment and event-time window. It returns `validated` when the count is zero and `failed` otherwise, together with `crossVariantSubjectCount`.
- `stableAssignment` is `unverifiable`: EXP-002 computes deterministic assignments but does not persist them, and EXP-003 events do not snapshot the allocation weights/configuration version used at exposure time.
- `sampleRatioMismatch` is `not_evaluated`: the current `allocationWeightBasisPoints` is the present experiment configuration, not historical allocation evidence for the report window.
- `subjectIndependence` is `unverifiable`: HMAC subject IDs identify the analysis unit, but the event data cannot prove independence between different subjects or exclude interference.
- `multipleComparisons` is `not_evaluated` because no hypothesis tests are run.

Example diagnostic:

```json
{
  "analysis": {
    "status": "descriptive_only",
    "inferentialTest": null,
    "checks": {
      "binarySubjectOutcome": {
        "status": "validated",
        "detail": "The reported conversion outcome is binary per distinct exposed subject: at least one matching conversion event versus none."
      },
      "singleVariantPerSubject": {
        "status": "validated",
        "crossVariantSubjectCount": "0",
        "detail": "No pseudonymous subject was observed in more than one variant within this report window."
      },
      "stableAssignment": {
        "status": "unverifiable",
        "detail": "Experiment assignments are computed, not persisted, and the event does not retain the allocation-weight configuration/version used at exposure time."
      },
      "sampleRatioMismatch": {
        "status": "not_evaluated",
        "detail": "A sample-ratio-mismatch test requires the allocation weights that were in force during the full report window. Current variant weights are not a historical record."
      },
      "subjectIndependence": {
        "status": "unverifiable",
        "detail": "Distinct HMAC subject IDs define the analysis unit, but the event stream cannot establish independence between different subjects or rule out interference."
      },
      "multipleComparisons": {
        "status": "not_evaluated",
        "detail": "No treatment-versus-control hypothesis tests are run, so no multiple-comparison adjustment is applicable."
      }
    },
    "blockingReasons": [
      "HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED"
    ],
    "limitations": [
      "No p-values, frequentist confidence intervals, statistical-significance labels or causal-effect claims are produced; the separate Bayesian output contains model-conditional credible intervals only.",
      "Current allocation weights must not be interpreted as the historical allocation used by exposures in the selected date range."
    ]
  }
}
```

A `failed` cross-variant check adds `SUBJECT_APPEARS_IN_MULTIPLE_VARIANTS` to `blockingReasons`. A zero cross-variant count does not prove that randomization was stable or subjects were independent. Repeated events are summarized at distinct-subject level for conversion rates; raw event counts remain operational diagnostics, not independent observations.

Decision-grade treatment comparisons remain withheld until a later design retains auditable assignment/allocation history and can validate the relevant analysis assumptions for the full cohort window. The ADV-001 Bayesian output is exploratory only. See [DEC-072](DECISIONS.md#dec-072-withhold-inferential-claims-until-experiment-assignment-history-is-available).

## Bayesian experiment analysis (ADV-001)

The EXP-004 report response also includes a bayesianAnalysis object. This first Bayesian slice is deliberately **exploratory only** and does not change the existing analysis.status of descriptive_only or its blocking readiness checks.

For each configured variant, the API models the conversion outcome of each distinct exposed subject as binary: at least one matching conversion for the requested conversionKey versus none. It uses an independent, fixed Beta(1,1) prior per variant. For s converted subjects among n exposed subjects, the posterior is Beta(s + 1, n - s + 1).

The response contains the prior, exact decimal-string posterior parameters, a posterior mean conversion percentage rounded to two decimal places and an equal-tailed 95% Bayesian credible interval (percentage strings rounded to four decimal places). A variant with no exposed subjects is marked prior_only and retains the prior interval. If a variant exceeds 1,000,000 exposed subjects, its exact posterior parameters and mean are still returned, but credibleInterval95Percent is null because the numerical quantile implementation is explicitly bounded.

Response shape:

```json
{
  "bayesianAnalysis": {
    "status": "exploratory_only",
    "model": "beta_binomial",
    "decisionEligible": false,
    "prior": {
      "distribution": "beta",
      "alpha": "1",
      "beta": "1"
    },
    "variants": [
      {
        "variantId": "c5c26f12-64a6-4a85-b47a-2fae3b4e4a1e",
        "variantKey": "control",
        "isControl": true,
        "status": "estimated",
        "exposedSubjectCount": "490",
        "convertedSubjectCount": "49",
        "posterior": {
          "distribution": "beta",
          "alpha": "50",
          "beta": "442",
          "meanConversionRatePercent": "10.16"
        },
        "credibleInterval95Percent": {
          "lower": "7.6531",
          "upper": "12.9786"
        }
      }
    ]
  }
}
```

The numeric interval above is illustrative of the response format; actual values are computed from the selected report cohort.

This output does not compare variants, calculate a probability that a treatment is superior, select a winner, apply a multiple-comparison adjustment, or produce p-values/frequentist confidence intervals/statistical-significance labels. It does not recommend shipping or stopping an experiment. decisionEligible remains false.

The model assumes independent subject outcomes. The current system still does not persist per-subject assignment or the allocation configuration/version used at exposure time, so stable assignment and historical sample-ratio assumptions remain unverifiable. A zero cross-variant-subject count does not prove those assumptions. The posterior is conditional on the recorded exposure cohort and does not establish causal effects or correct instrumentation. Keep the separate EXP-005 descriptive readiness assessment visible and treat the Bayesian summary as exploratory context only.

Only aggregate counts and variant IDs/keys are returned; raw subject keys and HMAC subject identifiers are not exposed. The calculation uses exact integer arithmetic for posterior shape parameters and mean formatting, with no database/schema changes, new dependencies, or data writes.


## Analytics read-cache behavior (ADV-004)

The authenticated daily-statistics and experiment-report endpoints use a small server-side cache to avoid repeating identical aggregate database reads within one API process.

- Cache entries live for five seconds and the process retains at most 128 entries using least-recently-used eviction.
- The key includes the canonical organization ID, complete project/environment/experiment scope, validated date range and all endpoint filters. Experiment report keys also include the current experiment/variant definition.
- Membership authorization and active resource ownership checks still run on every request before a cache hit can be used. Permission results and resource-existence results are not cached.
- Only JSON-compatible aggregate response objects are cached. Values are cloned on storage and retrieval, so a caller cannot mutate a later response. The TypeScript cache boundary excludes arbitrary non-clonable runtime objects, and failures are not cached.
- Concurrent misses for the same cache key share one in-flight loader promise, avoiding duplicate aggregate queries within one API process. Failed in-flight loads are cleared so a later request can retry.
- This cache is process-local. Different API processes may return different aggregate snapshots for up to five seconds after ingestion or rollup rebuild. It is not a distributed cache, and no browser/CDN/shared-proxy cache is enabled for these authenticated endpoints.

The five-second freshness bound is intentional. This increment does not add Redis, a worker, a scheduler, schema changes or provider infrastructure. See [DEC-095](DECISIONS.md#dec-095--bound-and-tenant-scope-server-side-analytics-read-caching).
