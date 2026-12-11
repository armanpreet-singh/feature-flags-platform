# Organization invitation resend operations

This runbook applies to ORG-010 and its shared-state follow-up (issue #155). It describes the PostgreSQL outbox and quota state added by migration `0002_organization_invitation_resend_outbox.sql`. The migration is present in this branch and CI applies it to disposable PostgreSQL; it has **not** been applied to Neon or production. Real resend remains disabled until the separately approved provider and deployment configuration is complete.

## Required deployment gates

Before enabling real Resend traffic:

1. Apply Better Auth migrations and the organization-constraint migration through the reviewed release pipeline. The latter now applies both `0001_organization_membership_constraints.sql` and `0002_organization_invitation_resend_outbox.sql`.
2. Confirm all web instances use the same authoritative auth PostgreSQL database. The outbox uniqueness constraints and quota rows coordinate processes only when they share that database.
3. Keep `ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED=true` until multi-process verification and the target deployment topology have been reviewed and accepted. The shared tables do not prove that the deployed processes use the migrated database.
4. Configure a trusted proxy/WAF to apply per-IP/request throttling before Next.js, strip client-provided `x-organization-invitation-resend-ingress` headers, and inject the secret `ORGANIZATION_INVITATION_RESEND_INGRESS_TOKEN`. Keep `ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED=true` only after this is verified.
5. Confirm the no-cumulative-invitation-lifetime-cap policy with `ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED=true`.
6. Configure a verified Resend sender and API key through the protected secret manager in a separately approved change. Never use live provider credentials in CI; CI uses the stub adapter.

The application does not implement a client-IP limiter. The database quota table is an authenticated per-user limiter, not a replacement for trusted-ingress pre-authentication controls.

## Health report and alert meanings

Run from the web workspace with the intended auth database URL supplied by the secret manager or shell environment:

```sh
pnpm --filter @feature-flags/web auth:resend-outbox:report
```

The command emits aggregate counts only. It does not print user hashes, invitation IDs, recipient email addresses, provider keys or connection strings.

- Exit code `0`: report read succeeded and no critical provider-accepted reconciliation alert is present.
- Exit code `1`: the report could not read the configured database or the required migration is absent.
- Exit code `2`: a provider-accepted outbox row has remained unreconciled for at least five minutes. Treat this as critical: verify database availability and accepted-state reconciliation before allowing a new resend attempt.

The report also warns about expired sending leases, retryable rows whose backoff has elapsed, terminal failed generations, and request/provider quota denials. There is no autonomous outbox delivery consumer in this release: a later authenticated resend request drives retry, lease reclamation, and accepted-state reconciliation. Feed the JSON output into the deployment scheduler/monitoring system; the script itself is a health probe, not a hosted alert manager.

Application logs provide additional sanitized signals:
- Invitation row-lock wait at or above 500 ms, with resend pool total/idle/waiting counts.
- Resend-pool saturation or quota-store failures, with pool counts and error class only.
- Request/provider quota denials, with denial count and retry-after duration.
- Provider duration, durable accepted/unreconciled outcomes and outbox completion, without user, invitation or recipient identifiers.

## Recovery procedures

### Provider accepted, expiry not reconciled

A `provider_accepted` row means the provider accepted the message but the follow-up invitation-expiry transaction did not finish. Do not manually send a second email or delete the row. A subsequent authorized resend request discovers this state and attempts the expiry reconciliation without making another provider call. The state is durable across web-process restarts and remains recoverable after the original invitation expiry.

If the row remains older than five minutes, investigate PostgreSQL availability, lock waits and schema state first. After the database is healthy, retry through the normal authenticated resend route. Confirm the report no longer shows the accepted row as pending reconciliation.

### Sending lease expired

A `sending` row with an expired lease indicates that its process did not finish the provider workflow. A later authorized resend request can reclaim the generation after the lease expires. It reuses the outbox's original idempotency digest and expiry, including across UTC-hour rollover. Verify the provider's idempotency behavior before manually altering a lease or outbox row.

### Retryable and failed generations

Provider failures are persisted as `retryable` with exponential backoff: 5, 10, 20, 40 and then at most 60 seconds. A generation is capped at five provider attempts; it then becomes terminal `failed`. Failed rows remain blocking so the application cannot silently create a new generation and duplicate an uncertain provider delivery. Do not delete or reset a failed row as an ad hoc retry. Review sanitized application logs and the provider event log, confirm whether the idempotency key was accepted, then make a separately reviewed recovery change with an auditable operator action.

### Invitation cancelled or accepted during provider I/O

The invitation status trigger marks active sends `cancelled` or provider-accepted sends `accepted_not_pending`. The invitation is never resurrected and the expiry is not extended. A provider acceptance racing cancellation remains visible as a terminal audit state; do not retry it.

## Quotas, retention and limitations

Request and provider quotas are stored by HMAC-SHA-256 subject hash, quota kind and fixed UTC-hour bucket. All web instances must use the same `BETTER_AUTH_SECRET`; a mixed-secret rollout splits the active-hour counters into different hashes. Coordinate secret rotation so active quotas do not silently reset across instances. Current limits are 60 authenticated request probes and 10 provider attempts per user per hour. Fixed windows can allow nearly twice the nominal limit around an hour boundary. Old quota buckets are deleted only by the explicit cleanup command, intended for a scheduled operational task; it deletes at most 10,000 rows per invocation. The health report only aggregates the active hour.

Outbox rows are retained with the invitation and cascade-delete when the invitation is deleted. This preserves lifecycle audit while the invitation exists; deleting an invitation removes its outbox rows. Do not delete pending invitations to clean up outbox state.

There is no autonomous worker polling the outbox; an authorized subsequent resend request discovers and advances retryable, expired-lease, or provider-accepted state. The provider-accepted marker is committed before expiry reconciliation. If provider acceptance succeeds but PostgreSQL is unavailable before that marker commits, the lease and deterministic provider idempotency key define the retry boundary; this still depends on the provider's idempotency retention contract. Record and periodically verify that contract before production activation.

## Rollback and database recovery

Do not drop the outbox/quota tables as part of an application rollback. A rollback to code that does not read these tables may leave durable state in place; preserve the rows for forward recovery. Schema rollback or outbox deletion requires a reviewed migration, an approved maintenance window, a database backup and a restore test. No production rollback or restore operation is performed by this feature branch.
