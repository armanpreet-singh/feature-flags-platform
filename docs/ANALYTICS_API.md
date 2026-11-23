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

## Current scope

ANALYTICS-002 provides synchronous authenticated ingestion and PostgreSQL persistence. ANALYTICS-003 was assessed under DEC-064: no worker or downstream asynchronous workload currently exists, so Redis/BullMQ is intentionally deferred. ANALYTICS-004 will start with bounded database-native aggregation; queue infrastructure will be reconsidered only if measured processing/latency/backfill requirements justify it. Reporting and retention/deletion jobs are not included. CI applies the ingestion migration only to disposable PostgreSQL.
