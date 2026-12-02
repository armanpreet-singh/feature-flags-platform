# Multi-region flag replication study (ADV-002)

Last updated: 2026-12-02

## Status and decision boundary

This document and the accompanying revision-fence helper are an architecture study and protocol prototype only. They do **not** enable a second region, create a replica, add a broker, change the evaluation API, or authorize a production deployment. The selected production candidate remains Render plus a separate Neon project in Singapore; the connected application inventory previously showed only development resources. Production readiness remains **BLOCKED** under [RELEASE_READINESS.md](RELEASE_READINESS.md).

The prototype's purpose is to make the consistency contract testable before choosing a provider, topology or paid resource. The existing SDK-facing `evaluation.refresh` v1 protocol remains unchanged.

## Current single-region baseline

- The selected candidate has one writer/database region in Singapore. The Next.js/Better Auth web service and NestJS/Fastify API are separate processes; PostgreSQL is authoritative for product configuration in schema `public`.
- Each `POST /evaluation` request resolves its environment from the environment-scoped evaluation credential and reads the current flag/environment configuration from Prisma. The API does not currently use a regional materialized configuration cache or a regional read replica.
- Management mutations use serializable transactions and publish refresh hints only after commit. Flag creation and archival notify affected project environments; an environment configuration change notifies only that environment. Metadata-only edits do not trigger evaluation refresh.
- `EvaluationEventStreamService` stores SSE connections in process memory. A mutation only reaches subscribers connected to the same API process. Publication is best-effort and non-durable; the SDK reconnects and re-evaluates on subscription/reconnect, but there is no cross-process or cross-region broker.
- The SSE payload intentionally contains no flag value, flag key, environment ID, tenant ID, user context or credential. The connection itself is scoped to an environment resolved from the bearer credential.

These properties are safe for the current single-region design but are not a multi-region fanout or recovery guarantee.

## Proposed topology: single writer, regional readers

1. **One fenced writer.** All management mutations go to one primary control-plane/database writer. Do not allow active-active writes or independently writable regional copies. Flag allocation, targeting, archive and environment configuration remain serialized through the primary's transaction boundary.
2. **Transactionally version each environment.** Add a monotonic configuration revision for every environment. Every evaluation-affecting mutation increments the revision of each affected environment and inserts an invalidation-outbox record in the *same database transaction*. Metadata-only edits do not increment it. Flag creation/archive must increment all affected active environments atomically with the corresponding mutation.
3. **Publish after commit.** An outbox dispatcher publishes the committed invalidation to a durable regional message transport. Use at-least-once delivery, partition/key by environment, and tolerate duplicates, delayed delivery and reordering. A process-local event emitter or ephemeral pub/sub channel is not sufficient as the sole recovery mechanism.
4. **Keep the message small.** The internal envelope contains only protocol type/version, writer epoch and environment revision. The environment identifier is the broker routing key, not part of the payload. Never put flag values/configuration, raw subject data, credentials or user context in the message.
5. **Fence every regional reader.** A region records the highest published `(writerEpoch, revision)` for each environment. Before it broadcasts the existing SDK refresh hint, it verifies that its own read replica has replayed at least that version. If the replica is behind, it waits/retries; it must not tell SDKs to re-evaluate against stale configuration.
6. **Refresh from the regional read path.** After the fence passes, the regional API sends the existing `evaluation.refresh` v1 event to its local SSE subscribers. The SDK then re-evaluates over the normal environment-scoped API. No configuration delta is sent over SSE.
7. **Recover from durable state.** On process restart, broker reconnect, offset expiry or a detected revision gap, reconcile the broker offset with the authoritative environment revision and reload the complete environment snapshot before advancing the region's watermark. Do not try to reconstruct current state by applying an incomplete sequence of invalidation messages.

### Version and failover rules

The ordered version is the tuple `(writerEpoch, revision)`, compared lexicographically using integer arithmetic. Both values are canonical non-negative decimal strings bounded by PostgreSQL signed `BIGINT`; no JavaScript `Number` conversion is permitted.

- `revision` increases for each committed evaluation-affecting change within an epoch and is scoped to one environment.
- `writerEpoch` is a monotonically increasing fencing generation. A primary failover must obtain a higher epoch from a durable control-plane lease/fencing mechanism that is not rolled back with a database point-in-time restore. The promoted writer must establish the new epoch before accepting writes.
- A region ignores an incoming version at or below its published watermark. It waits while its replica is below the incoming version. It may publish a refresh only after the replica has caught up.
- A revision gap requires a fresh environment snapshot rather than an attempt to replay deltas. A writer-epoch change always requires full regional resynchronization before refresh publication.
- A delayed event from an older writer epoch can never move a region's watermark backwards.

The code prototype in `packages/contracts/src/realtime/region-replication.ts` defines and validates the backend-only envelope and classifies these transitions. It does not implement the database counter, transaction outbox, broker, replica polling, or snapshot loader.

## Consistency and failure policy

The desired default is **no stale fallback after a refresh has been announced**.

- A regional consumer must not publish an invalidation until its replica reports a version at least as new as the message.
- During normal asynchronous replication lag, the region retains its prior published watermark and retries with bounded backoff. The freshness SLO must be measured before selecting a wait budget.
- If lag exceeds the approved freshness budget, that region must stop serving freshness-sensitive evaluations or route them to the primary/another caught-up region. It must not silently serve an older configuration indefinitely. If no safe route exists, return a retryable unavailable response rather than a false default or unmarked stale result.
- Broker outage is not proof that there were no updates. Regions reconcile the current high-water revision from durable state on recovery; they do not rely solely on receiving the next notification.
- If the single-writer lease/epoch cannot be proven after failover or restore, keep the control plane read-only. Do not promote a second writer based only on network reachability.
- SDK cache expiry and reconnect remain a secondary recovery path, not a substitute for durable server-side fanout and read-replica fencing.

Availability is intentionally traded for freshness when the region cannot prove it has the required version. A future product decision could define a bounded stale-serving mode per environment, but that mode requires an explicit maximum-staleness contract, visible health signal and owner approval; it is not part of this prototype.

## Prototype contract

The internal `region.configuration.invalidate` v1 envelope is routed on an environment-scoped broker topic and contains:

```json
{
  "type": "region.configuration.invalidate",
  "version": 1,
  "writerEpoch": "1",
  "revision": "42"
}
```

The parser rejects unknown properties, accessors, symbols, malformed/non-canonical integers, zero event counters, and values outside signed PostgreSQL `BIGINT`. It returns a canonical copy. The classifier covers:

- duplicate, replayed and out-of-order messages: ignore;
- replica behind the message version: wait;
- next contiguous revision with a caught-up replica: publish the existing refresh hint;
- skipped revisions: require a fresh snapshot before publishing;
- a newer writer epoch: require full resynchronization and reject later-arriving events from the old epoch;
- counters larger than JavaScript's safe integer range: preserve exact decimal-string values and arithmetic.

The event is an internal replication/control-plane contract, not a new public endpoint or an SDK event. No tenant or environment identifier is added to the payload.

## Rollout and measurement gates before a live pilot

1. **Schema and mutation inventory:** enumerate every evaluation-affecting mutation and prove its environment revision increment and outbox insert share the mutation transaction. Define idempotency keys and retention/cleanup.
2. **Transport choice:** choose a durable, regionally available broker only after comparing delivery guarantees, partition ordering, retention/replay, quotas, security/IAM, regional failure behavior and recurring cost.
3. **Replica proof:** measure replication lag and expose an applied-version read for each region. Validate that a region cannot publish early under delayed replay, broker reordering, duplicate events, process restart and offset loss.
4. **Failover proof:** document writer fencing, epoch promotion, split-brain prevention, PITR/restore interaction, old-primary rejection and rollback. Test a real failover before opening writes.
5. **Security and privacy:** private broker connectivity, least-privilege producer/consumer identities, environment-topic isolation, payload minimization, encryption, audit trail and secret rotation.
6. **SLO/capacity/cost:** measure end-to-end commit-to-refresh latency, regional read availability, broker lag, outbox backlog, reconnect storms, per-region connection limits, database replica compute/storage, egress and failover recovery. Define a freshness SLO and RPO/RTO with the service owner.
7. **Controlled pilot:** canary one read-only region, compare its evaluation responses to the primary on synthetic/non-sensitive fixtures, prove no stale response after an announced revision, then rehearse rollback to single-region reads.

A pilot is not approved by this study. DEPLOY-006's 12 production gates and a separate explicit human approval remain mandatory.

## Explicit non-goals for ADV-002

- No multi-region Render service, Neon branch/replica, paid plan, broker, Redis, queue, domain, secret or notification destination is created.
- No Prisma/SQL migration, data write, outbox table, replica, production deployment or provider setting is changed.
- No active-active write path, conflict-free merge, region-local flag authoring, SDK payload change or cross-region analytics replication is introduced.
- No stale-while-revalidate behavior is enabled, and no claim of multi-region readiness or availability is made.
