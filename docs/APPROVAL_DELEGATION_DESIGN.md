# Approval delegation design (APPROVAL-ARCH-001)

**Status:** Accepted design; APPROVAL-API-004 is merged in PR #113; APPROVAL-UI-006 dashboard management is implemented in PR #115 and awaiting owner review.  
**Baseline:** main at PR #114 / SEC-008 merge commit `0bfbf97125d801f16f85cde88f853fe0df3ceb85`.  
**Scope:** Organization-scoped, time-bounded delegation of approval eligibility for future requests. This document records the accepted design and boundaries; the API/data implementation is merged and the dashboard integration is in progress.

## 1. Context and current invariants

The approval workflow currently supports owner/admin decisions, a snapshotted quorum, one durable decision per actor and request, requester self-approval denial, requester cancellation, expiry and atomic audit/application. Organization policy bounds the quorum to one through five and the request lifetime to one through thirty days. The request row captures its quorum and expiry deadline when submitted; policy changes do not rewrite existing requests.

The current API permission guard grants approval:decide to organization owners and admins. The ApprovalDecision unique key on (approvalRequestId, actorId) enforces one decision per actual actor per request. The existing approval service independently checks tenant membership and request state. These are security properties, not implementation details to relax for delegation.

## 2. Goal and non-goals

The goal is to let an eligible approver ask another active member of the same organization to participate in future approval decisions, without granting that member broad organization-management permissions or allowing one human to count as multiple independent voters.

This design does not introduce escalation, staged approver groups, conditional routing, quorum changes, alternate approval states, email delivery, external invitations, production migrations or deployment changes. Those remain separate decisions and chunks.

## 3. Recommended delegation semantics

### 3.1 Delegation is an explicit grant, not impersonation

A delegation authorizes the delegate's own verified account to cast one independent vote on requests whose approver snapshot includes that delegate. The delegate does not impersonate the delegator, and the vote is always attributed to the delegate's verified subject.

The delegator remains eligible to vote as themselves. A delegated vote contributes one distinct human approval, not a second identity for the delegator. If the delegate already qualifies as an owner/admin approver, their subject is de-duplicated and still contributes at most one vote.

This model preserves the existing one-person-one-vote rule. The audit record may additionally identify the grant and delegator that authorized the delegate, but it must never replace the real actor identity.

### 3.2 Organization scope, consent and duration

- A grant is scoped to exactly one organization.
- The delegator must be an active organization owner or admin with current approval-decision authority.
- The delegate must be a different, active member of that same organization. The delegate explicitly accepts before the grant becomes active.
- A grant has a finite end time. Recommended maximum duration is 30 days; the exact upper bound remains a review decision.
- A delegator may have at most one active outgoing grant, and a delegate may have at most one active incoming grant. This prevents fan-in and avoids using several grants to multiply one person's voting weight.
- Delegation is single-hop. A delegate cannot create a sub-delegation on behalf of another person.
- The delegator may revoke their own grant at any time. An organization owner may revoke any grant for administrative/security reasons. An admin may not revoke another person's grant unless separately authorized by an owner.
- There is no implicit email invitation or notification. The first implementation should use an authenticated in-product acceptance path; email delivery remains separately configured and out of scope.

The organization membership records remain authoritative. A grant does not create membership and cannot cross organization boundaries.

### 3.3 Future-request snapshot

When a new approval request is created, the service snapshots the set of eligible voter subjects for that request:

1. Include current active owner/admin subjects with approval-decision authority.
2. Include each delegate whose grant was accepted and active at the request's database creation time.
3. De-duplicate by verified subject. A person who is both an owner/admin and a delegate remains one voter.
4. Snapshot the authorizing delegation ID and delegator subject for a delegated entry.
5. Do not modify the snapshot when a grant is created later. A grant never adds an approver to an already-pending request.

The request's requiredApprovals and expiresAt remain immutable. At request creation and policy-capacity validation, the effective voter set is counted by distinct subject, excluding the requester's own subject. The request must not be created when fewer independent eligible voters exist than its captured quorum.

### 3.4 Decision-time authorization and revocation

The snapshot establishes which subjects may be considered for a request; it is not a permanent authorization token. Before recording a vote, the API must re-check:

- The JWT subject is verified and has active membership in the route-selected organization.
- The request is pending and its persisted expiry deadline has not passed according to PostgreSQL time.
- The actor is not the request requester.
- The actor appears in that request's approver snapshot.
- For a delegated entry, the referenced grant is still accepted, not revoked, not past its end time, and its delegator is still an active owner/admin in the same organization.
- For a direct entry, the actor still has the direct approval-decision permission.

Revocation takes effect immediately for delegated votes not yet cast on pending requests. The snapshot and grant history remain stored. Votes already committed are never deleted or rewritten. If the delegate is independently an owner/admin, they may still vote under their direct authority after a delegation is revoked, but they can only contribute one decision.

A later grant cannot retroactively authorize an actor on an existing request. Membership loss, organization removal or loss of the delegator's owner/admin role invalidates delegated authority at decision time. The service must fail closed if membership or grant state cannot be verified.

### 3.5 Quorum and self-approval

- Quorum continues to count distinct verified human subjects, not grant rows or delegator identities.
- A delegate can cast at most one vote per request, even if data corruption or legacy records produce duplicate grant references. Keep the unique (request, actor) constraint.
- The requester can never vote on their own request, directly or through a delegation. The requester's subject is excluded from the effective voter snapshot.
- A delegation does not lower quorum, bypass the maximum of five, change the proposal, or alter stale-configuration checks.
- Approval is still reached only when the number of distinct committed approvals reaches the immutable request quorum. Rejection, cancellation, expiry and transactional configuration application retain their existing behavior.

## 4. Proposed persistence shape (conceptual)

The following is a design model, not a finalized Prisma schema or migration.

### ApprovalDelegation

- id: UUID primary key
- organizationId: canonical organization ID
- delegatorSubject: verified Better Auth user ID
- delegateSubject: verified Better Auth user ID
- status: pending, active, declined or revoked
- createdAt, acceptedAt, revokedAt, revokedBy
- expiresAt: finite database timestamp
- optional reason: bounded plain text, never executable or used as an authorization input

Required database constraints include no self-delegation, distinct grant subjects, one active outgoing grant per delegator, one active incoming grant per delegate, valid status/timestamp combinations and organization-scoped lookup indexes. Membership and role validity must still be checked against canonical auth.member because it is owned by Better Auth; the product schema must not create a duplicate organization/member table.

### ApprovalRequestApprover

- approvalRequestId
- approverSubject: actual human subject authorized to vote
- source: direct or delegated
- delegationId: nullable reference to the authorizing grant
- delegatorSubject: nullable audit context for delegated entries
- createdAt

Use a unique key on (approvalRequestId, approverSubject), plus a constraint that direct rows have no delegation metadata and delegated rows have the grant context. This table is an immutable eligibility snapshot. A revoked or expired grant invalidates the delegated row at decision time but does not erase the historical snapshot.

### ApprovalDecision

Keep actorId as the actual verified human who cast the decision and retain the unique (approvalRequestId, actorId) key. Add nullable delegation metadata only if needed for a query-efficient audit trail; it must reference the grant and agree with the request's approver snapshot. Never store the delegator as actorId for a delegated vote.

The final relational shape, indexes, foreign keys and migration order must be reviewed against the existing Prisma schema and PostgreSQL audit transaction before implementation.

## 5. Authorization and API boundary

The route organization ID remains the only tenant selector; body/query values and Better Auth activeOrganizationId are not authorization evidence. Grant creation verifies the caller's current owner/admin role and that the target is a different active member of the same organization. Acceptance is authenticated as the target delegate. Revocation is authenticated as the grantor or an authorized organization owner.

The current static approval:decide guard cannot by itself authorize ordinary members who have a request-specific delegation. A future API chunk must keep bearer authentication and organization membership checks at the route boundary, then perform the request-specific voter-snapshot and live-grant checks inside ApprovalService before inserting the decision. It must not add approval:decide globally to the member role or accept caller-supplied role, actor, delegator or organization claims.

Illustrative routes, subject to API design review:

- POST /organizations/:organizationId/approval-delegations
- GET /organizations/:organizationId/approval-delegations
- POST /organizations/:organizationId/approval-delegations/:delegationId/accept
- POST /organizations/:organizationId/approval-delegations/:delegationId/decline
- POST /organizations/:organizationId/approval-delegations/:delegationId/revoke

All writes require strict schemas, tenant-scoped service checks, rate limits, serializable transactions where multiple records change, and generic non-disclosing errors. No route is authorized by this design document.

## 6. Audit and retention

Record durable audit actions for grant creation, acceptance, decline and revocation. A delegated approval decision must identify the actual delegate actor and include the delegation ID and delegator subject as context. Audit insertion and grant state transitions must be atomic. Decision insertion, quorum evaluation, flag-configuration application and approval audit must retain their current transaction guarantees.

Do not delete grants, request-approver snapshots or decisions as a cleanup strategy. Revoked/expired grants become ineffective but remain available for audit and incident review. Do not expose actor IDs, delegate relationships or sensitive grant reasons in the general approval inbox; any management view should disclose only the minimum necessary to the authorized organization members.

## 7. State model

Grant lifecycle:

- pending -> active, after explicit acceptance by the intended delegate
- pending -> declined, by the intended delegate
- pending -> revoked, by the delegator or organization owner
- active -> revoked, by the delegator or organization owner
- active -> time-expired, derived from expiresAt using database time; the historical row remains

No transition reactivates a revoked or expired grant. A new grant is required. An expired state need not require a scheduler; authorization checks compare expiresAt with PostgreSQL time. If an expiry audit event is required, its writer and retry semantics must be designed separately rather than adding an unbounded polling worker.

## 8. Required implementation tests

The future API/data chunk must add disposable-PostgreSQL and real HTTP integration coverage for:

- Cross-organization, missing-membership, self-delegation, stale-member, invalid-role and malformed grant rejection.
- Explicit acceptance, decline, grant expiry, revocation and owner override; invalid state transitions and retries.
- One outgoing and one incoming active grant limits; no chaining; no fan-in; duplicate subjects are counted once.
- Request snapshot behavior: grants made after submission do not affect existing requests; grants active at submission are captured; revocation blocks uncast delegated votes without deleting prior decisions.
- Decision authorization with actual JWT subjects, current membership, current grant state, requester self-approval denial and direct-voter compatibility.
- One-person-one-vote under concurrent/duplicate requests and unique-constraint races.
- Quorum capacity using distinct eligible subjects; quorum snapshots and expiry deadlines remain unchanged.
- Audit rollback for grant transitions and decisions; successful approval still applies the complete proposal atomically and publishes refresh only after commit.
- All terminal statuses, cancellation cutoff, expiry cutoff, stale configuration and existing rate limits remain intact.

## 9. Alternatives rejected

- **Impersonation:** recording the delegator as actor obscures who actually voted and can allow the delegate and delegator to appear as one or two voters inconsistently.
- **Global member permission:** adding approval:decide to the member role grants broad organization-wide authority unrelated to an accepted request or grant.
- **Retroactive grants:** applying a new grant to already-pending requests changes an existing request's reviewer set after submission and undermines auditability.
- **Unlimited fan-in or chains:** multiple delegators funneling into one delegate or chained grants make quorum capacity and authorization difficult to reason about and risk counting one human repeatedly.
- **Role mutation as delegation:** changing Better Auth organization roles to represent a temporary grant broadens unrelated permissions and mixes identity administration with request review.

## 10. Approved implementation choices

The following choices were accepted with APPROVAL-ARCH-001 and govern APPROVAL-API-004:

1. Maximum duration is 30 days; each grant accepts a duration from 1 through 30 days, default 30. The expiry is anchored to the database-created timestamp.
2. The grantor can revoke their own grant; an organization owner can revoke any grant, including an admin's grant.
3. At most one pending/active outgoing grant per delegator and one pending/active incoming grant per delegate may exist in an organization.
4. Revocation immediately blocks uncast delegated votes on already-pending requests. A vote committed before revocation remains immutable and retained.
5. Delegation requires an explicit organization-owner opt-in. The setting defaults to false and is exposed by the existing approval-policy endpoint. Disabling it prevents new grants and excludes delegates from future request snapshots; it does not rewrite snapshots already created.
6. No free-form reason is stored in the first implementation. Durable actor, grantor, delegate, grant ID, before/after state and timestamp context are recorded in audit events.

## 11. Delivery sequence and boundaries

1. APPROVAL-ARCH-001 and DEC-109 are accepted.
2. APPROVAL-API-004 implements the API/data foundation and real authorization/invariant tests without dashboard UI.
3. APPROVAL-UI-006 adds the authenticated dashboard grant/accept/decline/revoke flow using existing API routes, server-side member resolution and privacy-safe display models.
4. Consider notification delivery only after a verified provider sender and delivery-failure compensation are explicitly approved.

The approved design does not authorize production/Neon migrations or writes, provider configuration, secret changes or deployment. Escalation, staged groups and conditional routing remain separately deferred.
