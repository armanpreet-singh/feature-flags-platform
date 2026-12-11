# ORG-010: Safe pending invitation resend

## Scope

This change adds safe resend for existing pending organization invitations and moves the delivery workflow's coordination state into shared PostgreSQL. It does not create duplicate invitations, alter the recipient or role, add a standalone delivery service, or change the ordinary invitation-creation email flow.

## Request contract

The authenticated web application accepts `POST /api/organizations/invitations/resend` with an `application/json` body containing exactly one field, `invitationId`. The route rejects oversized, malformed, stalled, or non-canonical requests; applies private/no-store response headers; and checks the configured public origin. In real Resend mode, the request must also include the trusted-ingress token injected by the reverse proxy. The proxy must remove client-supplied copies of that header before setting its own.

The route returns safe, non-sensitive messages for each error class. It checks `invitation:create` before invitation lookup and again while holding the invitation row in the claim transaction. The invitation lookup is constrained to the active organization.

## Durable claim and provider lifecycle

The isolated resend PostgreSQL pool creates a claim in a short transaction: it locks the canonical invitation row, checks that the row remains pending and unexpired using the database clock after the permission re-check, and inserts or resumes a unique organization/invitation/UTC-hour generation with a lease. The transaction commits before provider I/O, so the invitation row is not held while the network request runs.

The provider request uses a deterministic HMAC-SHA-256 idempotency digest derived from an HKDF subkey of `BETTER_AUTH_SECRET`. The digest, generation, requester hash, and intended next expiry are persisted in the outbox. The provider-accepted marker is then committed durably; a second short transaction advances the invitation expiry and marks the generation completed. Both claim and reconciliation use invitation-first lock ordering. A database trigger marks active claims cancelled when an invitation is accepted or cancelled; provider acceptance racing that transition is retained as `accepted_not_pending`, and the invitation is never resurrected.

An accepted-but-unreconciled row remains recoverable after process restart, including after the original invitation expiry. A request with no accepted prior claim cannot start a send once the invitation has expired. Sending leases can be reclaimed after expiry using the original idempotency digest and expiry, including across UTC-hour rollover.

## Shared quotas, retry and duplicate suppression

PostgreSQL atomically enforces per-user quotas using HMAC-hashed subjects, separate quota kinds and UTC-hour windows: 60 authenticated request probes and 10 provider attempts per user per hour across processes sharing the same auth database. Raw user IDs are not stored in the quota table. The generation has a maximum of five provider attempts and durable exponential retry backoff (5, 10, 20, 40, then at most 60 seconds). Terminal failed rows remain blocking rather than silently opening a new provider generation.

Fixed hourly windows can permit nearly twice the nominal rate around a bucket boundary. No client-IP or unauthenticated pre-authentication rate limiter is implemented here; a trusted ingress must still strip and inject the secret header and throttle request volume before Next.js.

## Recovery and operational boundaries

There is no autonomous outbox consumer in this chunk. A later authenticated resend request drives expired-lease reclamation, retry, or accepted-state reconciliation; a periodic report and quota-retention task are provided for operators. Provider-accepted rows older than five minutes should be treated as critical because they require reconciliation. Do not manually delete or reset an unresolved or failed generation.

The durable schema coordinates application instances only if they use the same migrated auth PostgreSQL database. Keep the existing single-instance attestation and trusted-ingress controls until the actual deployment topology, multi-process integration, provider idempotency retention, and migration/recovery procedure have been independently accepted. Real Resend mode remains fail-closed until all existing deployment gates and protected provider configuration are satisfied.

The ordinary invitation-create email sender retains its existing compensating cancellation behavior. The resend sender uses preserve-on-failure semantics and does not cancel the invitation.

## Migration and testing

The reviewed constraints command applies migration `0001_organization_membership_constraints.sql` and migration `0002_organization_invitation_resend_outbox.sql` in one transaction. CI applies them only to disposable PostgreSQL. Unit coverage tests the HMAC subject contract, SQL quota semantics, validation, retry state and aggregate health report. The authenticated CI smoke test uses two independent pools/processes to exercise shared quota increments, a single live lease, cancellation while provider I/O is simulated, restart recovery, hour rollover, and expiry race conditions.

No live Resend credentials, Neon or production migration, production deployment, email delivery, release, or dependency change is included.
