# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. docs/DEVELOPMENT_HANDOFF.md — authoritative current state, evidence and exact next task.
2. docs/PROJECT_ARCHITECTURE.md — observed repository state and proposed system boundaries.
3. docs/DEVELOPMENT_ROADMAP.md — phased implementation sequence and acceptance evidence.
4. docs/DECISIONS.md — accepted constraints, provisional recommendations and open decisions.
5. docs/AUTHENTICATION_ASSESSMENT.md — selected Better Auth configuration and remaining integration/security caveats.
6. docs/KNOWN_ISSUES.md — current blockers, risks and verification limitations.
7. docs/ENVIRONMENT_VARIABLES.md — naming, local PostgreSQL operations, auth schema migration and secret handling.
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
- Web: Next.js 16.4.6, React/React DOM 19.3.1, App Router; homepage, Better Auth email/password entry pages at `/sign-in` and `/sign-up`, plus server-rendered cookie-session-protected `/profile` with current-session sign-out.
- API: NestJS 12.5.1 + Fastify 12.5.1; public GET /health and bearer-protected GET /auth/me. AUTH-007 adds `BearerAuthGuard`, wired to the existing EdDSA/remote-JWKS verifier through `AUTH_TOKEN_VERIFIER`; only verified JWT `sub` becomes `ApplicationPrincipal.subject`. Zod parses `DATABASE_URL`, PORT (default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL at startup. Prisma ORM 7.10.1 uses `@prisma/adapter-pg` + `pg`; `PrismaService` connects through DATABASE_URL. `ProjectService` and `EnvironmentService` implement project/environment lifecycle with organization-scoped parent predicates.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke (run smoke after building).
- Local database: docker-compose.yml pins postgres:18.7-bookworm, publishes host port 5432 on 127.0.0.1, uses a health check and named postgres_data volume at /var/lib/postgresql.
- Environment files: root .env.example is for Compose; apps/api/.env.example documents DATABASE_URL, PORT, AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL; apps/web/.env.example has Better Auth placeholders. Local populated .env* files are ignored. API loads apps/api/.env if it exists. Web Better Auth consumes BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_DATABASE_URL and AUTH_JWT_AUDIENCE; API DATABASE_URL configures Prisma-owned public product tables.
- Better Auth config is shared in `apps/web/lib/auth-config.ts`; `apps/web/lib/auth.ts` remains the server-only runtime entry point. CLI scripts are pinned to `auth@1.7.25`, matching `better-auth@1.7.25`: `auth:migrate` applies Better Auth core/JWT/Organization tables to PostgreSQL schema `auth`; `auth:apply-organization-constraints` adds the application-owned membership unique constraint and user lookup index; `auth:check-schema` checks the generated Better Auth schema read-only.
- Persistent CI: .github/workflows/ci.yml provisions disposable PostgreSQL 18.7, applies and checks the Better Auth schema, tests live registration, persisted user/session, sign-in cookie/session retrieval, JWT/JWKS issuance and verification with the existing API verifier, then runs the pinned toolchain, tests, builds, HTTP smoke and Compose validation. No developer or production DB is mounted or migrated by this workflow.
- AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. AUTH-004 adds an API `jose` verifier that validates EdDSA/JWKS signature, `kid`, issuer, audience, expiry, `iat` and `sub`, then maps only verified `sub` into the shared principal. AUTH-005 adds email/password pages with 12–128 character passwords, auto sign-in disabled and email verification disabled pending a sender. AUTH-006 adds version-pinned schema migration/check commands and passes actual account/session/JWT integration in disposable PostgreSQL CI.
- The persistent developer Compose database remains a distinct store and is not automatically migrated. After exporting the Better Auth variables from `apps/web/.env.local` and setting API `DATABASE_URL` in `apps/api/.env`, run the Better Auth migration/constraint/schema-check commands first, then `pnpm --filter @feature-flags/api db:generate` and `pnpm --filter @feature-flags/api db:migrate:deploy`. The configured database role must be able to create schema `auth` and the `public.project` table.
- No transactional email, mandatory email verification, password recovery, account editing, multi-device session management, organization management UI/services, invitation delivery, RBAC, tenant authorization, project HTTP controller, environment modules or feature-flag product behavior exists. ORG-002 adds Prisma/DB persistence for projects, not a public management API. ORG-001 enables Better Auth's Organization plugin as the canonical organization/member model in `auth`; it does not implement organization management or authorization. AUTH-007 protects GET `/auth/me`; AUTH-008 adds protected web `/profile` and current-session sign-out.

## Last completed chunk

ORG-003 — Add environments under projects. PR #16 is open on `org-003-environments`. Final implementation CI [#44693334209](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44693334209) passed every workflow step on head `2d68ddb1cd6bf1f242424c6310e09077a73ae802`, including Better Auth/Prisma migrations, strict typechecks, auth tests, project/environment lifecycle integration, production builds, API/web smoke and Compose validation. The earlier complete run [#44692969692](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44692969692) also passed before the final archived-parent test was added. Documentation commit/final PR CI, merge and post-merge main verification are pending.

## Next task (pending explicit approval)

ORG-004 — Implement membership roles and authorization guards.

AUTH-002 selected Better Auth; Clerk is not installed. PR #3 was squash-merged to `main` as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`, with passing PR and post-merge CI. AUTH-003 adds the type-only `@feature-flags/contracts` workspace package and provider-neutral `ApplicationPrincipal`; the required `subject` is the Better Auth user ID, and optional profile fields are not authorization inputs. The web app has a server-only `getCurrentPrincipal()` resolver that validates the cookie session and maps allowlisted fields. PR #4 was squash-merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.

AUTH-004 adds the API-side `jose@6.2.17` verifier for Better Auth remote JWKS. Better Auth JWT signing is pinned to EdDSA. The verifier requires a non-empty `kid`, checks signature, configured issuer/audience, expiry, `iat` and `sub`, then returns only `{ subject: verifiedSub }`. Keys are cached for ten minutes; refresh after an unknown key ID is subject to a 30-second cooldown, with a five-second timeout. API environment configuration requires issuer, audience and the same-origin `/api/auth/jwks` URL; production URLs require HTTPS. No API guard or route protection was added. PR #5 was squash-merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed all workflow steps.

AUTH-005 enables Better Auth email/password authentication with a 12-character minimum and 128-character maximum, `autoSignIn: false` to reduce account-enumeration signals, and `requireEmailVerification: false` until a transactional email sender is configured. It adds a browser Better Auth client, shared validated form, `/sign-in` and `/sign-up` pages, homepage account links and generic error handling. PR #8 was squash-merged as `a503ed4d3070b661f0da5e3f7f7f52547278f9b9`; final PR CI [#44550486689](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550486689) and post-merge main CI [#44550716936](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550716936) passed all workflow steps.

AUTH-006 extracts the Better Auth instance into `apps/web/lib/auth-config.ts`; `apps/web/lib/auth.ts` remains server-only and re-exports the same instance. Added `auth:migrate` and `auth:check-schema`, both pinned to CLI `auth@1.7.25` to match runtime `better-auth@1.7.25`, using `database.schemaName: "auth"`. CI starts isolated PostgreSQL 18.7, runs migration and schema check, then tests real signup, user persistence, signin cookie, cookie session, persisted session row, JWT/JWKS endpoints and persisted signing keys; the existing API `jose` verifier verifies the issued JWT and produces only `{ subject: user.id }`. PR #10 was squash-merged as `509412c651b3d63caa6af5806e08c121ce637158`; final PR CI [#44559838199](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44559838199) passed every workflow step.

**Database caveat:** CI uses an ephemeral PostgreSQL service only. It did not access or change any persistent developer/production database. The local operator must run `auth:migrate`, `auth:apply-organization-constraints`, and `auth:check-schema` against the configured `AUTH_DATABASE_URL`. A role with permissions to create schema `auth` and the tables is required.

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

## Current status: ORG-003 implementation in PR #16; final PR CI and merge pending

FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, ORG-001 and ORG-002 are merged. ORG-002 merged as `8015ff6b86ec75e1d849a7c6b6fcbe7144f84fe9`; final PR CI [#44589888963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44589888963) and post-merge main CI [#44590253961](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44590253961) passed all workflow steps.

ORG-003 adds a Prisma-managed `public.environment` table under `public.project`. The migration adds a restrictive FK to the parent project, unique `(project_id, key)`, name/key checks and a `(project_id, archived_at)` index. `EnvironmentService` provides create/list/get/update/soft-archive; all operations scope through the parent project ID and a trusted organization ID. Active environment creation/reads/updates require an active parent project; archiving an existing child remains possible after its parent has been archived. Archived environment keys remain reserved. No default environment rows or HTTP controllers are added.

PR #16 is open on `org-003-environments`. Current implementation head is `2d68ddb1cd6bf1f242424c6310e09077a73ae802`; full CI [#44693334209](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44693334209) passed Better Auth/Prisma migrations, strict typechecks, auth tests, project/environment lifecycle integration, production builds, API/web smoke and Compose validation. The earlier full run [#44692969692](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44692969692) also passed before the final archived-parent test. Documentation commit/final PR-head CI, merge and post-merge main CI are pending.

Local DB caveat: no developer or production database was accessed or migrated. The local operator must configure `apps/web/.env.local` and `apps/api/.env`, run Better Auth `auth:migrate`, `auth:apply-organization-constraints`, `auth:check-schema`, then Prisma `db:generate` and `db:migrate:deploy`. Prisma applies project migration before environment migration; `auth.organization` must exist first. CI uses disposable PostgreSQL 18.7 only.

Email verification remains disabled pending transactional email; account recovery remains incomplete. Project/environment HTTP controllers, membership authorization/RBAC, tenant enforcement and invitations remain incomplete. Do not interpret green CI as production readiness.

## Exact next task — ORG-004 (pending explicit approval)

Implement the canonical membership role model and server-side authorization guards using Better Auth's existing `auth.member` records and verified `ApplicationPrincipal.subject`. Inspect the latest handoff, Better Auth Organization plugin configuration, member schema/roles, current bearer guard and new project/environment services before designing. Never treat session `activeOrganizationId`, URL parameters or client-supplied org/project/environment IDs as proof of membership. Acceptance requires 401 for unauthenticated requests, 403 for non-members or insufficient roles, role-mapping tests, cross-organization negative cases, and disposable-PostgreSQL CI. Do not start ORG-005 tenant-wide query enforcement, ORG-006 invitations, or flag evaluation in this chunk. ORG-003 PR #16 must first pass final-head CI, merge and post-merge main CI. Wait for explicit user approval before beginning ORG-004 or later work.


## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
