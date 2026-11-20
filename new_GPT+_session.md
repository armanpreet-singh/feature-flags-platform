# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. docs/DEVELOPMENT_HANDOFF.md — authoritative current state, evidence and exact next task.
2. docs/PROJECT_ARCHITECTURE.md — observed repository state and proposed system boundaries.
3. docs/DEVELOPMENT_ROADMAP.md — phased implementation sequence and acceptance evidence.
4. docs/DECISIONS.md — accepted constraints, provisional recommendations and open decisions.
5. docs/AUTHENTICATION_ASSESSMENT.md — selected Better Auth configuration and remaining integration/security caveats.
6. docs/KNOWN_ISSUES.md — current blockers, risks and verification limitations.
7. docs/ENVIRONMENT_VARIABLES.md — Neon pooled/direct connection variables, migration order and secret handling.
8. Starting_prompt.md — original project specification and engineering rules.

The latest GitHub repository state and handoff are the source of truth. Do not assume earlier chat history exists.

## Project objective

Build a maintainable LaunchDarkly-inspired feature flags and experimentation platform for organizations, projects and environments. The eventual product includes flag management, deterministic evaluation, percentage rollouts, targeting, a TypeScript SDK, SSE updates, analytics, experiments, RBAC, audit logs and operational monitoring.

## Current architecture and repository state

- Runtime: Node.js >=26.13.1 <27.
- Package manager: exact pnpm@12.21.0.
- Workspace globs: apps/* and packages/*.
- Root compiler: exact TypeScript 7.0.2; root pnpm typecheck includes a strictness smoke project.
- App compilers: apps/web and apps/api alias TypeScript to npm:@typescript/typescript6@6.0.2 and run tsc6 so current Next/Nest integrations use the Compiler API they support. Each app extends tsconfig.base.json with framework-specific settings.
- Web: Next.js 16.4.6, React/React DOM 19.3.1, App Router; homepage, Better Auth entry pages at `/sign-in` and `/sign-up`, cookie-session-protected `/profile` with sign-out, `/accept-invitation`, and an ORG-008 `/organizations` page with signed-in organization listing/create/switch. Trusted creation derives `userId` from the validated cookie session; public Better Auth org creation/deletion remain disabled.
- API: NestJS 12.5.1 + Fastify 12.5.1; public GET `/health`, bearer-protected GET `/auth/me`, and guarded project/environment lifecycle routes under `/organizations/:organizationId/projects` and nested `/environments`. Each handler applies BearerAuthGuard followed by `OrganizationPermissionGuard` with the operation-specific permission. Controllers pass the verified principal and route IDs to ProjectService/EnvironmentService; ORG-005 services independently re-check canonical `auth.member` membership and tenant/parent scope. Strict request schemas reject caller-supplied ownership IDs. Tenant-scoped null results map to 404; validation, authorization and unique conflicts map to 400/403/409. Prisma ORM 7.10.1 manages project/environment persistence.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke (run smoke after building).
- Managed development database: Neon project `feature-flags-platform-dev` (ID `hidden-rice-94345029`), AWS Singapore `aws-ap-southeast-1`, PostgreSQL 18.7, branch `main`, database `feature_flags`. API and Better Auth runtimes use pooled URLs; Prisma and Better Auth schema operations use direct URLs. Local Compose PostgreSQL remains an optional fallback.
- Environment files: root .env.example is for the optional Compose fallback; apps/api/.env.example documents pooled `DATABASE_URL`, direct `DIRECT_URL` and API JWT settings; apps/web/.env.example documents pooled `AUTH_DATABASE_URL`, direct `AUTH_DATABASE_URL_DIRECT`, Better Auth and optional Resend settings. Resend defaults disabled; set `resend` only with a verified sender and protected secret. Populated local `.env*` files are ignored.
- Better Auth config is shared in `apps/web/lib/auth-config.ts`; `apps/web/lib/auth.ts` remains the server-only runtime entry point. CLI scripts are pinned to `auth@1.7.25`, matching `better-auth@1.7.25`: `auth:migrate` applies Better Auth core/JWT/Organization tables to PostgreSQL schema `auth`; `auth:apply-organization-constraints` adds the application-owned membership unique constraint and user lookup index; `auth:check-schema` checks the generated Better Auth schema read-only.
- Persistent CI: .github/workflows/ci.yml provisions disposable PostgreSQL 18.7, applies Better Auth schema/constraints and Prisma project/environment migrations, tests auth/session/JWT/JWKS, project/environment lifecycle, membership roles, ORG-005 tenant enforcement, ORG-006 invitation lifecycle, ORG-007 management HTTP routes and ORG-008 organization provisioning/list/switch integration, then typechecks, builds, smoke-tests both apps and validates Compose. Invitation tests use CI stub delivery. Neon + Prisma PR #21 merged as `b0bb578ac192b5d6c58e4ebc1a07ce8359d9eeb0`; post-merge CI [#44739077909](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44739077909) passed all steps. No Neon app migrations have been applied.
- AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. AUTH-004 adds an API `jose` verifier that validates EdDSA/JWKS signature, `kid`, issuer, audience, expiry, `iat` and `sub`, then maps only verified `sub` into the shared principal. AUTH-005 adds email/password pages with 12–128 character passwords and auto sign-in disabled; global sign-up email verification remains disabled. ORG-006 adds an invitation-only verified-email acceptance flow using the Resend adapter, with delivery disabled until configured. AUTH-006 adds version-pinned schema migration/check commands and passes account/session/JWT integration in disposable PostgreSQL CI.
- Neon is the intended development database. The project is provisioned and SQL connection-verified, but no Better Auth or Prisma migrations have been run against it. After configuring the four service connection variables, run Better Auth migration/constraints/schema-check with the direct URL first, then Prisma `db:generate` and `db:migrate:deploy` with `DIRECT_URL`. CI continues to use disposable PostgreSQL; never apply these commands to production without a reviewed migration/backup procedure.
- ORG-002 adds Prisma-backed `public.project`; ORG-003 adds Prisma-backed `public.environment`; ORG-004 adds owner/admin/member authorization. ORG-005 makes every project/environment service independently authorize canonical membership and scope data by the returned organization plus parent project. ORG-006 adds seven-day member-only Better Auth invitations, verified-recipient acceptance, cancellation, Resend adapter (disabled by default) and safe same-origin callbacks. ORG-007 exposes guarded project/environment HTTP lifecycle routes while retaining the service checks. Organization lifecycle/admin UI, invitation re-send, password recovery, global sign-up verification and feature flags remain outstanding.

## Last completed chunk
ORG-007 — Expose project/environment management HTTP controllers. PR #20 squash-merged to `main` as `0cb020365da5425f5bc64f1e9a14acac24ab4176`. Final PR-head CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge main CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed every workflow step.
## Completed chunk — ORG-005

Service-level tenant isolation is implemented and merged to `main` via PR #18 as `85ff1d5039a396972f874537b06aa6d57e7df788`. Final PR-head CI [#44715808948](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715808948) and post-merge main CI [#44716202330](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44716202330) passed every workflow step.

Every ProjectService and EnvironmentService method requires the verified `ApplicationPrincipal`, target organization and operation-specific permission; each call resolves canonical `auth.member` membership and uses the returned organization ID for all Prisma scopes. Environment queries retain parent-project scope. Create payloads exclude organization/project IDs. Disposable PostgreSQL tests cover owner in one organization/member in another, member write rejection, cross-tenant list/get/update/archive and ownership ID spoofing. No controllers, schema migrations or new dependencies were added.
## Completed chunk — ORG-006

Better Auth 1.7.25 remains the canonical `auth.invitation`/`auth.member` source. Owners/admins can invite only `member`; invitations expire after seven days and can be canceled. Acceptance requires the verified invited recipient. Resend sends invitation and verification emails only when configured; delivery defaults disabled, and failed invitation delivery cancels the pending row. Built-in re-send remains rejected until the delivery-success guard covers it. The acceptance page preserves a sanitized same-origin sign-in/sign-up return path. No migration or dependency was added.

## Completed chunk — ORG-007

ORG-007 exposes project GET/POST/list/detail/PATCH/soft-archive routes under `/organizations/:organizationId/projects` and nested environment routes under `/organizations/:organizationId/projects/:projectId/environments`. Every handler applies bearer authentication followed by its operation-specific organization permission guard. Controllers pass the verified principal and route IDs into ORG-005 services, which independently repeat canonical membership/tenant checks. Strict bodies reject organization/project ownership overrides. Tenant-scoped null results become 404; validation, authorization and uniqueness errors remain 400/403/409. Archive is soft and idempotent. No migration or dependency was added.

## Current chunk — ORG-008 in progress

Implement trusted organization provisioning using the signed-in Better Auth cookie session, initial owner assignment, membership-scoped listing and active-organization switching. The current feature branch is `feat/org-008-organization-lifecycle`. Invitation administration/re-send, role editing, organization update/deletion remain deferred; FLAG-001 requires separate explicit approval.

### Assessment findings

- Clerk is the faster managed option: hosted identity and organizations, a first-party Next.js App Router SDK and Fastify request verification. Production custom org roles require its B2B Authentication add-on; the app still must enforce project/environment tenant ownership.
- Better Auth was selected for application-owned relational data: database-backed users/sessions/orgs/members/invitations, dynamic organization roles, and a JWT/JWKS plugin for the separate API. It requires more application work (email provider, API route protection and tenant authorization).
- The selected Better Auth JWT verifier checks tokens and creates a trusted subject-only principal. The future NestJS guard must invoke it for bearer requests, and application authorization must separately enforce membership/tenant/project access server-side. Never trust an unverified token or client-supplied organization ID.

## Completed foundation/auth chunks

- FOUND-001 through FOUND-007: see the completed registry in docs/DEVELOPMENT_HANDOFF.md.
- AUTH-001: official Clerk/Better Auth comparison. PR #2 merged as 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3.
- AUTH-002: Better Auth selected and configured; PR #3 merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge main CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed.
- AUTH-003: shared `ApplicationPrincipal`, Better Auth session-to-principal mapper and server-only current-principal resolver; PR #4 merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.
- AUTH-004: `jose` EdDSA/JWKS verifier, typed API issuer/audience/JWKS configuration, 13 API auth/environment tests and CI integration; PR #5 merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed.
- AUTH-005: Better Auth email/password configuration, browser client, `/sign-in` and `/sign-up`, homepage account links, generic error handling and form tests; PR #8 merged as `a503ed4d3070b661f0da5e3f7f7f52547278f9b9`; final PR CI [#44550486689](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550486689) and post-merge main CI [#44550716936](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550716936) passed.
- AUTH-006: pin Better Auth CLI migration/check to runtime version, move shared configuration to CLI-loadable module, migrate `auth` schema, validate schema, and verify real registration/signin/session/JWT/JWKS flow against disposable PostgreSQL CI; PR #10 merged as `509412c651b3d63caa6af5806e08c121ce637158`; final PR CI [#44559838199](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44559838199) passed all steps.

AUTH-007 adds an injected verifier token and NestJS `BearerAuthGuard`. The guard accepts one bearer credential, calls the existing EdDSA/JWKS verifier, and attaches only the verified subject-only principal. Missing or rejected credentials return a generic 401. GET `/auth/me` is protected; GET `/health` remains public. The HTTP integration suite starts the real NestJS/Fastify app and a local EdDSA JWKS fixture; it covers missing/malformed headers, valid token, malformed/expired/wrong-issuer/wrong-audience/unknown-key tokens, and public health. Existing verifier tests cover key rotation. PR #12 was squash-merged to `main` as `0fe2f676765ac0e7952130cb444aac41180b0d08`; final PR CI [#44568728814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44568728814) and post-merge `main` CI [#44569001312](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44569001312) passed all steps.

AUTH-008 adds `sessionToApplicationPrincipal()` to return `null` when no validated Better Auth cookie session exists; otherwise it maps only allowlisted principal fields. The server-rendered `/profile` route redirects anonymous requests to `/sign-in` and displays name, email and email-verification status without exposing session tokens. The sign-out button calls the Better Auth React client's `signOut()`, handles pending/error states and redirects only after success. The homepage links to `/profile`. Unit tests cover present/absent session mapping. The live disposable-PostgreSQL Next.js HTTP integration verifies anonymous redirect, signed-in profile rendering, sign-out, persisted session deletion and invalidation of the old cookie. An initial test fixture returned HTTP 415 because it omitted the JSON content type/body; the request was corrected. PR #13 was squash-merged to `main` as `f7d7e1a22122fb20b0af7e9050f739f5478013e4`; final PR CI [#44573729636](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44573729636) and post-merge `main` CI [#44574122347](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44574122347) passed all steps.

## Current status: Neon integration merged; ORG-008 implementation in progress

FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, ORG-001 through ORG-007 and Neon + Prisma integration are merged on `main`. PR #21 merged as `b0bb578ac192b5d6c58e4ebc1a07ce8359d9eeb0`; post-merge CI [#44739077909](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44739077909) passed. ORG-008 is open in PR #22 on `feat/org-008-organization-lifecycle`; CI [#44741164750](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44741164750) passed on head `cc292f6f6d65dc6b34e008699126a4f7c34dc194`. The PR is awaiting review and has not been merged. No Neon migrations have been applied; CI uses disposable PostgreSQL.

ORG-003 adds Prisma-managed `public.environment` with project-scoped keys and soft archive. ORG-004 adds the reusable owner/admin/member membership/permission guard. ORG-005 enforces canonical membership and mapped permissions within every project/environment service method, with parent-project and returned-organization predicates. ORG-007 exposes guarded management routes while preserving service-level authorization.

PR #16 merged as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all workflow steps. The final CI used disposable PostgreSQL 18.7; no developer or production database was accessed or migrated.

Local operators must configure Better Auth/API connection strings, run Better Auth migrations/constraints/schema check, then Prisma `db:generate` and `db:migrate:deploy`. Configure `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` through ignored local config or deployment secret manager to send invitation/verification messages; otherwise delivery remains disabled. Global sign-up verification and recovery remain incomplete.

## ORG-004 design and verification notes
## ORG-004 and ORG-005 verification notes

Better Auth 1.7.25 remains the sole membership source in `auth.member` and invitation source in `auth.invitation`. ORG-004's guard composes bearer authentication before membership/permission resolution; route IDs only select the organization to check. ORG-005 applies this inside every ProjectService and EnvironmentService operation. ORG-007 applies bearer+organization permission guards at HTTP routes and retains independent service checks. ORG-008 keeps Better Auth canonical: the web create route first validates the session then invokes the trusted server provisioning API with the session-derived ID only. Public creation/deletion remain disabled, and project/environment authorization never relies on activeOrganizationId.
## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
