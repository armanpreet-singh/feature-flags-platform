# ORG-010: Safe pending invitation resend

## Scope

This change adds an explicit resend action for pending organization invitations. It does not replace invitation creation or cancellation, and it does not introduce shared quotas or a durable queue. Those are separate follow-up work.

## Request contract

The authenticated web application accepts `POST /api/organizations/invitations/resend` with an `application/json` body containing exactly one field, `invitationId`. The route rejects oversized, malformed, stalled, or non-canonical requests; applies private/no-store response headers; and checks the configured public origin. In real Resend mode, the request must also include the trusted-ingress token injected by the reverse proxy. The proxy must remove client-supplied copies of that header before setting its own.

The route returns a safe, non-sensitive message for each error class. It does not return invitation details before the caller has passed authorization.

## Authorization and concurrency

A resend requires an authenticated session, an active organization, and `invitation:create` in that organization. Permission is checked before invitation lookup and again after the invitation row is locked. The invitation lookup is constrained to the active organization. Only a pending, unexpired invitation may begin a provider attempt.

The current implementation uses a dedicated, small PostgreSQL pool for resend work, bounded connection acquisition, transaction timeouts, and a bounded provider request. The invitation row remains locked during the provider request so a concurrent cancel or accept cannot race the send and expiry update. This is an intentionally limited transitional design; the outbox follow-up should move provider I/O outside the request transaction while preserving a durable claim/reconciliation protocol.

## Duplicate suppression and limits

Provider idempotency keys are derived from a keyed digest of the organization, invitation, and database-clock hour. A bounded process-local receipt suppresses same-process duplicate attempts and reconciles an accepted send whose database commit did not complete. Request and provider-attempt quotas are also process-local.

**The process-local quota and receipt maps are not shared across replicas and are not durable across restarts.** Real Resend mode therefore fails closed unless the operator explicitly confirms a single-instance topology, trusted pre-authentication ingress rate limiting, a valid high-entropy ingress token, and the resend lifetime policy. Do not enable these flags as a substitute for the durable quota/outbox follow-up. Do not scale the resend route across instances until shared enforcement is implemented.

## Delivery behavior

A failed provider request leaves the existing pending invitation unchanged. A provider-accepted request updates the invitation expiry, using a database-clock hour bucket for the idempotency generation. If the provider accepted but the database update/commit could not be confirmed, the route attempts bounded reconciliation and reports an explicit uncertain outcome rather than implying that no email was sent.

The ordinary invitation-create email sender retains its existing compensating cancellation behavior. The resend sender uses preserve-on-failure semantics and does not cancel the invitation.

## Local and CI testing

The stub delivery adapter is restricted to loopback development/test server invocations. Use the supported `pnpm dev` and `pnpm start` scripts; they run `tooling/start-web.mjs`, which derives and validates the bind host. Do not launch Next.js directly when testing stub mode.

The auth test suite covers route preflight helpers, origin and ingress validation, request/provider quotas, generation-capacity reservations, email behavior, and invitation-manager state. The CI smoke run exercises the authenticated invitation lifecycle against disposable PostgreSQL. Playwright installation includes operating-system dependencies for Chromium, Firefox, and WebKit.
