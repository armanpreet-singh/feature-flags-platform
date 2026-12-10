# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Current authoritative state (2026-12-09)

- `main` is at ORG-009 / PR #152 merge commit `34613fcc51211891854367293b7cc4175e261348`.
- ORG-009 adds bounded pending-invitation administration on `/organizations`; PR #152 final-head CI [#48251372024](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48251372024) and Security [#48251372037](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48251372037) passed.
- **Current chunk:** ORG-010 — safe pending-invitation re-send on `feat/org-010-safe-invitation-resend`, tracked in [PR #153](https://github.com/armanpreet-singh/feature-flags-platform/pull/153), based on the ORG-009 merge above. The branch contains the guarded route, locked-row sender, resend UI and disposable-PostgreSQL/source/unit coverage. Verify exact-head CI, Security and review automation; fix any findings before considering the chunk complete.
- **ORG-010 acceptance:** same-origin mutation with a 1 KiB streamed JSON body cap; server-side service independently derives active organization from the Better Auth session and rechecks `invitation:create`; no browser-supplied organization ID; only active, unexpired pending invitation; preserve recipient/role and canonical row; one-hour database-clock per-invitation idempotency plus ten provider resend attempts per user per UTC hour per process (provider failures consume an attempt); expiry extends only after provider acceptance and is never shortened; failure preserves existing pending row/expiry. Verify owner/admin success, actual member denial, cross-tenant IDs, anonymous/cross-origin/oversized-body rejection, canceled/expired denial, concurrent requests, long pre-existing expiry and quota behavior.
- **Guardrails:** Do not use Better Auth's built-in `resend: true` path. Do not configure a real sender/key, send live email, change provider resources/secrets, apply Neon/production migrations or deploy. CI uses the mail stub; the production stub path remains disabled. Do not merge without explicit owner instruction.
- The per-user resend quota is process-local, best-effort and bounded (5,000 hashed subjects); it does not coordinate across multiple API replicas. The same provider idempotency key is used across instances, but a durable resend-generation/outbox record and shared quota are required before claiming a strict global delivery cap. Trusted ingress IP throttling remains separate. A shared limiter/outbox requires a separate reviewed infrastructure/schema chunk. ORG-010 adds no schema migration or dependency. Production readiness remains BLOCKED with 12 open gates.

## Read before changing anything

1. docs/DEVELOPMENT_HANDOFF.md — authoritative current state, evidence and exact next task.
2. docs/PROJECT_ARCHITECTURE.md — observed repository state and proposed system boundaries.
3. docs/DEVELOPMENT_ROADMAP.md — phased implementation sequence and acceptance evidence.
4. docs/DECISIONS.md — accepted constraints, provisional recommendations and open decisions.
5. docs/AUTHENTICATION_ASSESSMENT.md — selected Better Auth configuration and remaining integration/security caveats.
6. docs/KNOWN_ISSUES.md — current blockers, risks and verification limitations.
7. docs/ENVIRONMENT_VARIABLES.md — Neon pooled/direct connection variables, migration order and secret handling.
8. Starting_prompt.md — original project specification and engineering rules.
9. docs/SDK_API.md — public TypeScript SDK contract and chunk boundaries.

The latest GitHub repository state and handoff are the source of truth. Do not assume earlier chat history exists.

## Project objective

Build a maintainable LaunchDarkly-inspired feature flags and experimentation platform for organizations, projects and environments. The eventual product includes flag management, deterministic evaluation, percentage rollouts, targeting, a TypeScript SDK, SSE updates, analytics, experiments, RBAC, audit logs and operational monitoring.

## Current architecture and repository state

- Runtime: Node.js >=26.13.1 <27.
- Package manager: exact pnpm@12.21.0.
- Workspace globs: apps/* and packages/*.
- Root compiler: exact TypeScript 7.0.2; root pnpm typecheck includes a strictness smoke project covering shared strictness requirements and the SDK public type contract.
- App compilers: apps/web and apps/api alias TypeScript to npm:@typescript/typescript6@6.0.2 and run tsc6 so current Next/Nest integrations use the Compiler API they support. Each app extends tsconfig.base.json with framework-specific settings.
- Web: Next.js 16.4.6, React/React DOM 19.3.1, App Router; homepage, Better Auth entry pages at `/sign-in` and `/sign-up`, cookie-session-protected `/profile` with sign-out, `/accept-invitation`, ORG-008 `/organizations` page with signed-in organization listing/create/switch, and FLAG-006 dashboard basics (merged in PR #31): active-organization project list/create and per-project feature-flag list/create with read-only environment status. Server-to-server API requests use a JWT generated from the validated Better Auth cookie session; no bearer token is sent to the browser.
- API: NestJS 12.5.1 + Fastify 12.5.1; public GET `/health`, bearer-protected GET `/auth/me`, guarded project/environment lifecycle routes under `/organizations/:organizationId/projects` and nested `/environments`, and FLAG-003/004/005 project-scoped flag create/list/detail, metadata update, environment state and soft-archive routes at `/organizations/:organizationId/projects/:projectId/flags`. Each handler applies BearerAuthGuard followed by `OrganizationPermissionGuard` with the operation-specific permission. Controllers pass the verified principal and route IDs to ProjectService/EnvironmentService; ORG-005 services independently re-check canonical `auth.member` membership and tenant/parent scope. Strict request schemas reject caller-supplied ownership IDs. Tenant-scoped null results map to 404; validation, authorization and unique conflicts map to 400/403/409. The checked-in product persistence is still Prisma ORM 7.10.1; DEC-041 confirms Prisma ORM 7.10.1 on Neon as the selected product persistence stack.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck (includes SDK), pnpm build (SDK first, then web/API) and pnpm smoke (run smoke after building).
- Managed development database: Neon project `feature-flags-platform-dev` (ID `hidden-rice-94345029`), AWS Singapore `aws-ap-southeast-1`, PostgreSQL 18.7, branch `main`, database `feature_flags`. Better Auth uses pooled runtime and direct schema-operation URLs. The API uses Prisma pooled/direct URLs for product persistence. Local Compose PostgreSQL remains an optional fallback.
- Environment files: root .env.example is for the optional Compose fallback; apps/api/.env.example documents pooled `DATABASE_URL`, direct `DIRECT_URL` and API JWT settings; apps/web/.env.example documents pooled `AUTH_DATABASE_URL`, direct `AUTH_DATABASE_URL_DIRECT`, Better Auth and optional Resend settings. Resend defaults disabled; set `resend` only with a verified sender and protected secret. Populated local `.env*` files are ignored.
- Better Auth config is shared in `apps/web/lib/auth-config.ts`; `apps/web/lib/auth.ts` remains the server-only runtime entry point. CLI scripts are pinned to `auth@1.7.25`, matching `better-auth@1.7.25`: `auth:migrate` applies Better Auth core/JWT/Organization tables to PostgreSQL schema `auth`; `auth:apply-organization-constraints` adds the application-owned membership unique constraint and user lookup index; `auth:check-schema` checks the generated Better Auth schema read-only.
- Persistent CI: .github/workflows/ci.yml provisions disposable PostgreSQL 18.7, applies Better Auth schema/constraints and current Prisma product migrations, tests auth/session/JWT/JWKS, project/environment lifecycle, membership roles, ORG-005 tenant enforcement, ORG-006 invitation lifecycle, ORG-007 management HTTP routes and ORG-008 organization provisioning/list/switch integration, then typechecks SDK/web/API, builds SDK/web/API, smoke-tests both apps and validates Compose. Invitation tests use CI stub delivery. Neon connection integration PR #21 merged as `b0bb578ac192b5d6c58e4ebc1a07ce8359d9eeb0`; post-merge CI [#44739077909](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44739077909) passed all steps. Neon development Better Auth and Prisma migrations were applied by the Render API deploy on 2026-11-21; production was not migrated.
- AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. AUTH-004 adds an API `jose` verifier that validates EdDSA/JWKS signature, `kid`, issuer, audience, expiry, `iat` and `sub`, then maps only verified `sub` into the shared principal. AUTH-005 adds email/password pages with 12–128 character passwords and auto sign-in disabled; global sign-up email verification remains disabled. ORG-006 adds an invitation-only verified-email acceptance flow using the Resend adapter, with delivery disabled until configured. AUTH-006 adds version-pinned schema migration/check commands and passes account/session/JWT integration in disposable PostgreSQL CI.
- Neon is the selected development database. On 2026-11-21 the Render API deployment applied Better Auth schema/constraints and all three Prisma product migrations to development branch `main`; schema checks and Prisma Client generation passed. CI continues to use disposable PostgreSQL; production remains unmigrated.
Current delivery status: FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, ORG-001 through ORG-008, FLAG-001 through FLAG-006, EVAL-001 through EVAL-005, ROLL-001 through ROLL-003 and RULE-001 through RULE-005 are merged; SDK-001 is also merged. SDK-001 PR #45 squash-merged as `7cc97913c89653e294a02d7ebd2df45bb34177cb`; final PR-head CI [#45015702210](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45015702210) and post-merge main CI [#45016166436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45016166436) passed all 30 steps. SDK-002 is current on `feat/sdk-002-package-build`.

## Last completed chunk
SDK-001 — public TypeScript SDK API. PR #45 squash-merged as `7cc97913c89653e294a02d7ebd2df45bb34177cb`; final PR-head CI [#45015702210](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45015702210) and post-merge main CI [#45016166436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45016166436) passed all 30 workflow steps.

Earlier completed chunk: ROLL-001 — stable SHA-256 percentage-rollout bucketing contract. PR #37 squash-merged as `e4261a3770681980f1565c4b2c1b7e56c458b546`; final PR-head CI [#44881669198](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44881669198) passed all 26 primary steps.

Earlier completed chunks:
FLAG-005 — feature flag archive lifecycle. PR #27 merged with regular two-parent merge commit `5ddf0a3ff6d02b1986054ebd375afd6c999686c8`; its three original commits are preserved. Final PR CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge main CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed.
FLAG-003 — project-scoped flag create/list/detail routes. PR #25 merged as `f5de3c3fd199495b1ef3c65894cb01fb5dee6ee3`.
FLAG-002 — physical feature flag schema and same-project integrity constraints. PR #24 merged as `1e94179d532362b147e8df26502768410a6b894a`; final PR CI [#44747012128](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747012128) and post-merge main CI [#44747728805](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747728805) passed.
FLAG-001 — project-scoped feature flag and environment configuration Prisma models. PR #23 squash-merged as `3541a8f62c9db18c304c79b149f1f2b5480c5299`; PR-head CI [#44744328710](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44744328710) passed.
ORG-008 — trusted organization creation, owner assignment, membership-scoped listing and active switching. PR #22 squash-merged as `45224a97388264ebde99d682932593a51dc66a64`; post-merge main CI [#44742284625](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44742284625) passed.
ORG-007 — Expose project/environment management HTTP controllers. PR #20 squash-merged to `main` as `0cb020365da5425f5bc64f1e9a14acac24ab4176`. Final PR-head CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge main CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed every workflow step.
## Completed chunk — ORG-005

Service-level tenant isolation is implemented and merged to `main` via PR #18 as `85ff1d5039a396972f874537b06aa6d57e7df788`. Final PR-head CI [#44715808948](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715808948) and post-merge main CI [#44716202330](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44716202330) passed every workflow step.

Every ProjectService and EnvironmentService method requires the verified `ApplicationPrincipal`, target organization and operation-specific permission; each call resolves canonical `auth.member` membership and uses the returned organization ID for all Prisma scopes. Environment queries retain parent-project scope. Create payloads exclude organization/project IDs. Disposable PostgreSQL tests cover owner in one organization/member in another, member write rejection, cross-tenant list/get/update/archive and ownership ID spoofing. No controllers, schema migrations or new dependencies were added.
## Completed chunk — ORG-006

Better Auth 1.7.25 remains the canonical `auth.invitation`/`auth.member` source. Owners/admins can invite only `member`; invitations expire after seven days and can be canceled. Acceptance requires the verified invited recipient. Resend sends invitation and verification emails only when configured; delivery defaults disabled, and failed invitation delivery cancels the pending row. Built-in re-send remains rejected until the delivery-success guard covers it. The acceptance page preserves a sanitized same-origin sign-in/sign-up return path. No migration or dependency was added.

## Completed chunk — ORG-007

ORG-007 exposes project GET/POST/list/detail/PATCH/soft-archive routes under `/organizations/:organizationId/projects` and nested environment routes under `/organizations/:organizationId/projects/:projectId/environments`. Every handler applies bearer authentication followed by its operation-specific organization permission guard. Controllers pass the verified principal and route IDs into ORG-005 services, which independently repeat canonical membership/tenant checks. Strict bodies reject organization/project ownership overrides. Tenant-scoped null results become 404; validation, authorization and uniqueness errors remain 400/403/409. Archive is soft and idempotent. No migration or dependency was added.

## Completed chunk — FLAG-003

FLAG-003 project-scoped flag create/list/detail was merged in PR #25 as `f5de3c3fd199495b1ef3c65894cb01fb5dee6ee3`. Final PR-head CI [#44750324972](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750324972) and post-merge main CI [#44750912960](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750912960) passed.

## Completed chunk — FLAG-004

PR #26 merged into `main` with regular two-parent merge commit `64f0479355129ea6ad07734c800b0d50d1019d2d`. Final PR-head CI [#44753277264](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44753277264) and post-merge main CI [#44755965868](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44755965868) passed. Owners/admins may update flag name/description and environment enabled state; keys remain immutable. No migration or dependency.

## Completed chunk — FLAG-005

PR #27 merged into `main` as regular two-parent merge commit `5ddf0a3ff6d02b1986054ebd375afd6c999686c8`; its three original commits are preserved. It adds owner/admin-only `flag:archive` and idempotent soft archival through `DELETE /organizations/:organizationId/projects/:projectId/flags/:flagId`. Archived flags are hidden from list/detail, cannot be updated or configured, retain reserved keys and keep environment config rows. Archiving is possible after parent project archive; physical deletion is not exposed. Final PR CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed against disposable PostgreSQL; no Neon/production migration was applied.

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

## Current status: EVAL-001 through EVAL-005 and ROLL-001 through ROLL-002 merged; ROLL-003 in review; Prisma + Neon confirmed

EVAL-001 shared contract, EVAL-002 Boolean evaluator, EVAL-003 user-context validation and EVAL-004 environment-scoped credential/API are merged. EVAL-005 PR #36 merged as `234feb10c167dfa2052d21eb519c1f2fdb462358`; final PR-head CI [#44880808406](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44880808406) passed all 26 primary steps. ROLL-001 PR #37 merged as `e4261a3770681980f1565c4b2c1b7e56c458b546`; final PR-head CI [#44881669198](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44881669198) passed all 26 primary steps. ROLL-002 PR #38 merged as `c14f077b79670a170b805691c8c962dae958bde7`; final PR-head CI [#44902810414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44902810414) passed all 26 primary steps. ROLL-003 adds per-environment percentage configuration and applies the stable bucket during evaluation. Neon development migrations remain applied; this PR's migration tests use disposable CI PostgreSQL; production is unmigrated.



ORG-003 adds Prisma-managed `public.environment` with project-scoped keys and soft archive. ORG-004 adds the reusable owner/admin/member membership/permission guard. ORG-005 enforces canonical membership and mapped permissions within every project/environment service method, with parent-project and returned-organization predicates. ORG-007 exposes guarded management routes while preserving service-level authorization.

PR #16 merged as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all workflow steps. The final CI used disposable PostgreSQL 18.7; no developer or production database was accessed or migrated.

Neon development branch `main` has Better Auth auth-schema/organization constraints and all three Prisma product migrations applied by the Render API deploy on 2026-11-21. CI uses disposable PostgreSQL; production remains unmigrated. Local operators may configure runtime connection strings for local development, but do not re-run migrations against production without a reviewed backup/recovery procedure. Configure `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` through ignored local config or a deployment secret manager to send invitation/verification messages; otherwise delivery remains disabled. Global sign-up verification and recovery remain incomplete.

## ORG-004 design and verification notes
## ORG-004 and ORG-005 verification notes

Better Auth 1.7.25 remains the sole membership source in `auth.member` and invitation source in `auth.invitation`. ORG-004/005/007 retain route and service-level membership/permission enforcement. ORG-008 keeps Better Auth canonical and derives the initial owner from a verified session. FLAG-001 adds project-scoped Boolean flag metadata and environment configuration. FLAG-002 enforces same-project references in PostgreSQL with composite FKs, not just service-level checks.
## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.




## Completed chunk — ROLL-003 percentage-rollout evaluation integration (2026-11-21)

- Working branch: `feat/roll-003-percentage-rollout-evaluation`, based on ROLL-002 PR #38 squash merge `c14f077b79670a170b805691c8c962dae958bde7`. Review PR: [#39](https://github.com/armanpreet-singh/feature-flags-platform/pull/39).
- Add `FlagEnvironmentConfig.rolloutPercentage` backed by a non-null PostgreSQL `SMALLINT`, default 100 and constrained to 0–100. Existing rows retain 100% rollout.
- Extend the existing owner/admin-only flag/environment PATCH route to accept `enabled`, `rolloutPercentage`, or both. Require at least one property; percentage-only updates preserve enabled. New percentage-only configs remain disabled; their percentage defaults to the supplied value or 100.
- Evaluation keeps `enabled=false` as a hard off switch. Enabled 100% configurations preserve `CONFIGURED`; values below 100% use `getRolloutBucket(flag.id, userId) < rolloutPercentage * 100` and reason `ROLLOUT`. Missing/unknown configurations remain false/`DEFAULT`.
- Tests cover known bucket 5207 at 52%/53%, 0%/100%, disabled override, cross-environment stability, API validation/preservation, default 100% and the database check constraint.
- CI run [#44903720271](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903720271) passed all 30 workflow steps on implementation commit `858e1f97d6c9ef9cdc06be40d123f53e64fe869c`. Final PR-head CI [#44903997580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903997580) passed all 30 workflow steps. PR #39 is squash-merged as `1426810fdb631a5e1f4fc5a348ea34e9bc24c369`. Migration/integration tests used disposable PostgreSQL; no Neon/production migration or Render deployment was performed.


## Completed chunk — RULE-001 targeting attribute contract (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
Base: ROLL-003 PR #39 squash merge `1426810fdb631a5e1f4fc5a348ea34e9bc24c369`.
Branch: `feat/rule-001-targeting-contract`.

### Objective
Define the stable shared targeting condition vocabulary and operator-specific operand types before implementing predicate behavior.

### Contract published
- Operators: `exists`, `equals`, `notEquals`, `in`, `notIn`, `contains`, `startsWith`, `endsWith`, `greaterThan`, `greaterThanOrEqual`, `lessThan`, `lessThanOrEqual`.
- Scalar values: string (0–256 characters), finite number, Boolean and null. Context attributes remain flat; no nested objects or array-valued attributes.
- Operator operands: Boolean for `exists`; scalar for equality; 1–50 scalar candidates for membership; non-empty string for string operators; finite number for ordering.
- Type-aware equality/membership without coercion; case-sensitive string matching; missing keys match only `exists=false`; explicit null differs from a missing key.
- `userId` is a stable identity and is not implicitly exposed as a targeting attribute.

### Scope boundary
This chunk published the types, stable operator registry and contract tests/docs only. Predicate execution is RULE-002; compound rule composition/order is RULE-003; segments are RULE-004; connecting targeting to evaluation is RULE-005. Do not add database schema, rules persistence, management APIs or dependencies here.

### Acceptance and verification
- Shared TypeScript contract defines typed operator/value combinations.
- Permanent CI contract test asserts the supported operator registry.
- DEC-048 documents missing-key/type mismatch/null/case semantics and operand limits.
- Final PR-head CI [#44905057215](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44905057215) passed all 30 workflow steps.
- No Neon/production migration or deployment.

### Engineering rules
- Read docs/DEVELOPMENT_HANDOFF.md and the current repository head before each write.
- Work only on RULE-001; preserve existing behavior; no force-push.
- Update roadmap, handoff, decisions, README and this continuation prompt after verified completion.
- PR #40 was reviewed, approved for merge and squash-merged as `2a427d3047817b8069596fc62dd7006e352c9f4c`.


## Completed chunk — RULE-002 atomic attribute predicates (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #41 squash-merged as `1e26a0c945c02db3b95f39e67d768f2bf21abfdd`.
Final PR-head CI [#45009427811](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45009427811) and post-merge main CI [#45010802791](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45010802791) passed all 30 workflow steps.

- Added strict runtime parsing and pure evaluation for all 12 RULE-001 atomic operators.
- Conditions are revalidated at evaluation time; invalid conditions/containers fail closed.
- Missing keys only match `exists=false`; explicit null differs from missing; scalar comparisons are type-aware and do not coerce.
- No database migration, dependency, Neon/production write or deployment.

## Completed chunk — RULE-003 ordered targeting rules (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #42 squash-merged as `a1e01be7d0f0cbe858c1be0ddb83b1011c36d2f4`.
Final PR-head CI [#45011492650](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45011492650) and post-merge main CI [#45012426935](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45012426935) passed all 30 workflow steps.

- Added bounded ordered rules with strict `{ conditions, match, value }` shape, 1–10 dense conditions and 0–100 rules.
- Added explicit all/any condition composition and first-match-wins ordering; an explicit false result stops later matching rules.
- Valid no-match returns `{ matched: false }`; invalid rule input returns `null`; fallback remains caller-owned.
- No persistence, schema migration, dependency, Neon/production write or deployment.

## Completed chunk — RULE-004 reusable user segments (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #43 squash-merged as `3d2510e1c2fe72e8568f41fc16d74d5cbd10cde1`.
Final PR-head CI [#45013121624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013121624) and post-merge main CI [#45013437369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013437369) passed all 30 workflow steps.

- Added strict named segment definitions and unique bounded registries.
- Added positive and negative reusable segment references within ordered rules.
- Segment membership uses all/any atomic predicates. Segment definitions cannot nest.
- Unknown refs and malformed attribute maps fail closed.
- No persistence, schema migration, Neon/production write or deployment.

## Completed chunk — SDK-001 public TypeScript SDK API (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #45 squash-merged as `7cc97913c89653e294a02d7ebd2df45bb34177cb`.
Final PR-head CI [#45015702210](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45015702210) and post-merge main CI [#45016166436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45016166436) passed all 30 workflow steps.

- Defined type-only `FeatureFlagsClientOptions`, `FeatureFlagsContext`, `FeatureFlagsClient.evaluateBoolean` and `CreateFeatureFlagsClient`.
- Reused the stable evaluation context and required a caller default argument; options/context do not accept tenant/environment selectors.
- Added DEC-052, `docs/SDK_API.md` and compile-time consumer checks.
- No SDK runtime package, HTTP client, caching or additional dependency was introduced.

## Completed work — SDK-002 SDK package and build configuration (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #46 squash-merged as `8e03a8335b700cff7e8d7a7a68022cfd7e9bcc86`.
Final PR-head CI [#45017036892](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45017036892) and post-merge main CI [#45017722138](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45017722138) passed all workflow steps.

- Added private `@feature-flags/sdk` ESM workspace package and strict NodeNext/ES2022 build output.
- Added declaration/source maps, public type re-exports and workspace/root CI build integration.
- Keep package private until its private contracts declaration dependency can be bundled or separately published.
- No runtime factory, network request, credential handling, migration, Neon/production write or deployment was included.

## Completed work — SDK-003 client initialization and scoped credential handling (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #47 squash-merged as `320ec3ea44e040fdf13993e176827e514fa956f3`.
Final PR-head CI [#45018319288](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45018319288) and post-merge main CI [#45024911756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45024911756) passed all 30 workflow steps.

- Exported synchronous `createFeatureFlagsClient` from the SDK package.
- Strictly validated the HTTP(S) API base and own-data-only `{ apiUrl, credential }` options; rejected caller-selected scope, inherited/accessor values and URL credentials/query/fragment.
- Required the raw server-issued `ff_eval_[A-Za-z0-9_-]{43}` token; retained it and the normalized API base in private instance fields.
- Added initialization tests and a persistent CI step. No network behavior, additional runtime dependency, migration, Neon/production write or deployment.

## Completed work — SDK-004 authenticated Boolean evaluation (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #48 squash-merged as `10d1227883c5eed106c78da0c7e608dd98e5559d`.
Final PR-head CI [#45025390318](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45025390318) and post-merge main CI [#45025743035](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45025743035) passed all 31 workflow steps.

- Implemented authenticated `POST {apiUrl}/evaluation` with `{ flagKey, context }` JSON body and private bearer credential.
- Validated the exact response contract and mapped `DEFAULT` to the caller-supplied default.
- Added request, credential/body-isolation, reason mapping, HTTP, transport and malformed response tests.
- No runtime dependency, API/database migration, Neon/production write or deployment.

## Completed work — SDK-005 cache, error and lifecycle semantics (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #49 squash-merged as `1c6f1bf830a0eaa7bfc7bbd7781bd29f81fc23ac`.
Final PR-head CI [#45026849516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45026849516) and post-merge main CI [#45027241173](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027241173) passed all 31 workflow steps.

- Added bounded per-client response caching, caller-default-safe mapping, in-flight coalescing, bounded retry with Retry-After, per-call timeout and cancellation.
- Exported a stable FeatureFlagsError class/code taxonomy with sanitized messages and safe status/retry metadata.
- Added deterministic tests for cache expiry, coalescing, transient retries, HTTP classification, malformed response, timeout, abort and non-caching of failures.
- No runtime dependency, Redis, API/database schema change, migration, Neon/production write or deployment.

## Completed work — SDK-006 user documentation and Node.js integration example (2026-11-22)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #50 squash-merged as `b260e5186ab9e9ec1f8bb5ce7f8a890700528337`.
Final PR-head CI [#45027705688](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027705688) and post-merge main CI [#45028167525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45028167525) passed all 31 workflow steps.

- Added the secure Node.js SDK quickstart, environment evaluation credential issue/revoke instructions and executable/tested integration example.
- Preserved private SDK status pending a public contracts/declaration strategy.
- No package publication, database migration, Neon/production write or deployment.

## Completed work — LIVE-001 authorized SSE subscription contract (2026-11-23)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #51 squash-merged as `2082acd15868c3c7a214da65a3562d134d17776f`.
Final PR-head CI [#45029206602](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45029206602) and post-merge main CI [#45160229032](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45160229032) passed all 32 workflow steps.

- Added the `@feature-flags/contracts/realtime` refresh-only versioned payload and strict parser, with dedicated API tests and CI.
- Defined the environment-scoped bearer authorization, no-selector/no-sensitive-payload, best-effort/no-replay and bounded lifecycle semantics in DEC-057 and project docs.
- No stream controller, publisher, database migration, Redis, Neon/production write or deployment.

## Completed work — LIVE-002 authenticated SSE server stream (2026-11-23)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #52 squash-merged as `d7239cf5fa25a9c5f9f61e4c087a41aec8b4c0ba`.
Final PR-head CI [#45162902103](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45162902103) and post-merge main CI [#45163512906](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45163512906) passed all 32 workflow steps.

- Added the authenticated `GET /evaluation/events` endpoint and bounded process-local stream registry.
- Added five-per-credential / 1,000-total caps, 15-second comment heartbeats, 30-second batched digest/environment credential revalidation, and cleanup on revocation, archival, write backpressure, disconnect and app shutdown.
- Exposed the environment-scoped `publishRefresh` seam, unit tests and disposable-PostgreSQL HTTP integration.
- No schema change, Redis, Neon/production write or deployment.

## Completed work — LIVE-003 process-local configuration refresh publisher (2026-11-23)

Repository: `armanpreet-singh/feature-flags-platform`.
PR #53 squash-merged as `4a51cac0b802ba024cc11dfba91e27647c3e5b35`.
Final PR-head CI [#45165295658](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45165295658) and post-merge main CI [#45166085999](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45166085999) passed all 32 workflow steps.

- Wired flag creation, per-environment configuration upserts and first-time flag archival to publish only after transaction commit and only to the affected active environment streams.
- Kept name/description-only metadata edits quiet and isolated subscriber write exceptions from persisted mutation responses.
- Added two-environment disposable-PostgreSQL/Fastify SSE integration and stream subscriber failure unit coverage.
- Recorded DEC-059 and updated architecture/roadmap/handoff. No migration, Redis, Neon/production write or deployment.

## Completed work — LIVE-004 SDK refresh subscriptions and reconnect recovery

Repository: `armanpreet-singh/feature-flags-platform`.
PR #55 squash-merged as `e8ec29d7644f7ccdb90d4ed53def8e2d441d8188`.
Final PR-head CI [#45168637031](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45168637031) and post-merge main CI [#45171672525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45171672525) both passed all 32 workflow steps.

- Added authenticated Fetch-based SDK refresh subscriptions with strict DEC-057 event parsing, cache/in-flight invalidation, catch-up callback on connect/reconnect, bounded retry and explicit close/AbortSignal.
- No database schema change, migration, Redis, Neon/production write or deployment.

## Completed work — LIVE-005 SDK refresh catch-up and credential revocation

Repository: `armanpreet-singh/feature-flags-platform`.
PR #56 squash-merged to `main` as `88cd581a1e0c6134fe26b532b2df475994ced489`.
Final PR-head CI [#45176638800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45176638800) and post-merge main CI [#45177547771](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45177547771) both passed all 32 workflow steps.

- Verified the built SDK against the real evaluation API for missed-event catch-up, active-stream cache invalidation and terminal credential revocation.
- Terminal stream 401/403 invalidates cached evaluations and in-flight coalescing before subsequent calls re-check authorization.
- No schema migration, Neon/production write, Render deployment, Redis or event persistence was introduced.

## Completed work — ANALYTICS-001 evaluation and exposure event contracts

Repository: `armanpreet-singh/feature-flags-platform`.
PR #57 squash-merged to `main` as `3b8613cced70c859f7e33e3d6e2d3d669e31cc77`.
Final PR-head CI [#45179443248](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45179443248) and post-merge main CI [#45180309451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45180309451) passed all 33 workflow steps.

- Added versioned evaluation/exposure contracts, strict parser and privacy/scope boundaries.
- No ingestion endpoint or persistence was included in that chunk.

## Completed work — ANALYTICS-002 authenticated ingestion and idempotency

Repository: `armanpreet-singh/feature-flags-platform`.
Base: ANALYTICS-001 PR #57 squash merge `3b8613cced70c859f7e33e3d6e2d3d669e31cc77`.
Branch: `feat/analytics-002-authenticated-ingestion`.
PR #58 squash-merged to `main` as `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`.

### Implementation

- Authenticated `POST /analytics/events` derives environment scope from the active evaluation credential.
- Validates batches of 1–100 normalized v1 evaluation/exposure events and checks exposure references against an evaluation in the same environment, flag and pseudonymous subject.
- Optional non-PII `subjectKey` is converted to an environment-scoped HMAC-SHA-256 digest using dedicated `ANALYTICS_SUBJECT_HMAC_SECRET`. When absent, aggregate-only events remain available and subject-level attribution is rejected.
- Persists normalized events with unique `(environment_id,event_id)`; identical replay is idempotent, conflicting reuse returns 409 atomically.
- Adds the Prisma model/migration, integration and secret-config tests, DEC-063, `docs/ANALYTICS_API.md`, and project handoff updates.

### Verification

- Final PR-head CI [#45182762437](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45182762437) and post-merge main CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed all 33 steps.

### Boundaries

- Migration is tested in disposable CI PostgreSQL only. No Neon/production migration/write, Render deployment, Redis/BullMQ, worker, aggregation/reporting or retention job.
- No Neon/production migration/write or Render deployment occurred.

## Current decision — ANALYTICS-003 Redis/BullMQ assessment

Base: `main` at `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`; post-merge CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed 33/33.

- DEC-064 defers Redis/BullMQ. Current ingestion is synchronous, bounded (1–100 events) and transactional in PostgreSQL; no worker/consumer, scheduler, external side effect or measured asynchronous workload exists.
- Do not introduce Redis packages, containers, hosted resources or environment configuration yet.
- Keep PostgreSQL authoritative and begin ANALYTICS-004 with bounded database-native rollups.
- Revisit BullMQ only when measured aggregation/backfill latency, throughput, or independent retry/backpressure makes background work necessary. At that point use transactional outbox, deterministic job identity, idempotent consumers and bounded retries.
- Review PR #59 records this decision. After it is merged/approved, ANALYTICS-004 is next.


## QA-001 current chunk

- Use the dependency-free Chromium DevTools Protocol regression at `apps/web/tooling/approval-dashboard.browser-e2e.mjs`.
- It exercises signed-out approval-route redirect, account registration/sign-in, protected profile, organization creation/activation, policy opt-in and delegation management controls.
- CI runs this through `pnpm smoke` with `APPROVAL_BROWSER_E2E=true`, disposable PostgreSQL, local loopback API/JWKS origins and stub email delivery. The smoke script uses Next.js dev mode only for this browser run; production build/container checks remain separate.
- No browser framework or workspace dependency is added. Do not add provider, secret, production DB, migration, or deployment changes.
- The exact QA-001 PR head must pass full CI and Security before the PR is considered ready; never merge automatically.

- **Advisory review:** Robin's review did not execute because the 72,660-character filtered diff exceeded the configured 50,000-character single-shot limit; no partial diff, findings or review threads were generated, and the limit was not raised.


## Completed QA-001 — authenticated approval dashboard browser regression

- PR #116 merged as `13dbec2cac4e378b8a08192cdd3f45638104e85c`. Implementation head `69d21cb2f4ab9702d12d98dd465970deb85ef14b` passed CI #47490731249 and Security #47490731314; post-merge main CI #47491173360 and Security #47491173349 passed.
- The Chromium journey tests signed-out approval-route protection, owner and secondary-admin registration, explicit sign-in, protected profile, organization creation/activation, owner policy opt-in and delegation controls. The secondary admin membership seed is limited to disposable CI PostgreSQL; no invitation or real email is sent.

## QA-002 current chunk

- Extend `apps/web/tooling/approval-dashboard.browser-e2e.mjs`: after the owner flow, sign out and sign in as the seeded admin, activate the organization through the UI, and revisit approvals.
- Assert the admin can reach approvals/inbox and allowed delegation management while owner-only policy panel/form/checkbox are absent.
- Reuse QA-001's disposable-database fixture only. No product permission changes, invitations, grants, real email, production DB, providers or deployments.
- Require exact-head full CI and Security; do not merge automatically.
