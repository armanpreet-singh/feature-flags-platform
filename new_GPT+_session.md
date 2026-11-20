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
- API: NestJS 12.5.1 + Fastify 12.5.1; public GET /health and bearer-protected GET /auth/me. AUTH-007 verifies the EdDSA/remote-JWKS token and maps only verified `sub` to `ApplicationPrincipal.subject`. ORG-004 adds `MembershipAuthorizationService`, `OrganizationPermissionGuard` and `@RequireOrganizationPermission(...)`; after bearer verification, it checks canonical `auth.member` for verified subject and `:organizationId`. Owner has all permissions, admin all except org deletion, member read-only. ORG-005 requires the principal, target organization and operation permission in every project/environment service method, and uses the organization ID returned from `auth.member` in every Prisma scope. Create payloads exclude organization/project ownership IDs. No product management route exists. Prisma ORM 7.10.1 manages project/environment persistence.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke (run smoke after building).
- Local database: docker-compose.yml pins postgres:18.7-bookworm, publishes host port 5432 on 127.0.0.1, uses a health check and named postgres_data volume at /var/lib/postgresql.
- Environment files: root .env.example is for Compose; apps/api/.env.example documents DATABASE_URL, PORT, AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL; apps/web/.env.example has Better Auth placeholders. Local populated .env* files are ignored. API loads apps/api/.env if it exists. Web Better Auth consumes BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_DATABASE_URL and AUTH_JWT_AUDIENCE; API DATABASE_URL configures Prisma-owned public product tables.
- Better Auth config is shared in `apps/web/lib/auth-config.ts`; `apps/web/lib/auth.ts` remains the server-only runtime entry point. CLI scripts are pinned to `auth@1.7.25`, matching `better-auth@1.7.25`: `auth:migrate` applies Better Auth core/JWT/Organization tables to PostgreSQL schema `auth`; `auth:apply-organization-constraints` adds the application-owned membership unique constraint and user lookup index; `auth:check-schema` checks the generated Better Auth schema read-only.
- Persistent CI: .github/workflows/ci.yml provisions disposable PostgreSQL 18.7, applies Better Auth schema/constraints and Prisma project/environment migrations, tests auth/session/JWT/JWKS, project/environment lifecycle, ORG-004 membership roles and ORG-005 per-operation membership/tenant enforcement, then typechecks, builds, smoke-tests both apps and validates Compose. ORG-005 code CI [#44714425547](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44714425547) passed all steps. No developer/production DB is migrated.
- AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. AUTH-004 adds an API `jose` verifier that validates EdDSA/JWKS signature, `kid`, issuer, audience, expiry, `iat` and `sub`, then maps only verified `sub` into the shared principal. AUTH-005 adds email/password pages with 12–128 character passwords, auto sign-in disabled and email verification disabled pending a sender. AUTH-006 adds version-pinned schema migration/check commands and passes actual account/session/JWT integration in disposable PostgreSQL CI.
- The persistent developer Compose database remains a distinct store and is not automatically migrated. After exporting the Better Auth variables from `apps/web/.env.local` and setting API `DATABASE_URL` in `apps/api/.env`, run the Better Auth migration/constraint/schema-check commands first, then `pnpm --filter @feature-flags/api db:generate` and `pnpm --filter @feature-flags/api db:migrate:deploy`. The configured database role must be able to create schema `auth` and the `public.project` and `public.environment` tables.
- ORG-002 adds Prisma-backed `public.project`; ORG-003 adds Prisma-backed `public.environment`; ORG-004 adds a reusable owner/admin/member permission map and membership guard querying canonical `auth.member` by verified subject plus organization. ORG-005 requires the verified principal and per-operation permission for every project/environment service call, scopes all data access through the returned organization ID plus parent project, and rejects ownership IDs in create payloads. No project/environment controller exists. Email delivery, mandatory verification, password recovery, invitations, organization UI and feature flags remain outstanding.

## Last completed chunk
ORG-004 — Implement membership roles and authorization guards. PR #17 squash-merged to `main` as `a044226d13f287bbc1284d14cb81e65858307ec4`. Final PR-head CI [#44702657372](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44702657372) and post-merge main CI [#44703000521](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44703000521) passed all workflow steps.
## Completed chunk — ORG-005

Service-level tenant isolation is implemented on branch `org-005-tenant-scoped-services`, PR #18. Code commit: `c5546b40fa42f5e55bb4f1d169f2f11e5df56f2d`. Initial implementation CI [#44714425547](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44714425547) passed every workflow step. The PR is awaiting final docs-inclusive CI, merge and post-merge verification.

Every ProjectService and EnvironmentService method requires the verified `ApplicationPrincipal`, target organization and operation-specific permission; each call resolves canonical `auth.member` membership and uses the returned organization ID for all Prisma scopes. Environment queries retain parent-project scope. Create payloads exclude organization/project IDs. Disposable PostgreSQL tests cover owner in one organization/member in another, member write rejection, cross-tenant list/get/update/archive and ownership ID spoofing. No controllers, schema migrations or new dependencies were added.
## Next planned chunk — ORG-006 (requires separate approval)

Add organization invitations only after explicit approval. Better Auth owns canonical invitation/membership records. Review the pinned Better Auth Organization invitation behavior, secure token/expiry/revocation/acceptance and role validation; resolve transactional email dependency and safe delivery failure behavior before implementation. Do not duplicate invitation tables or membership ownership. Do not start until the user approves this separate chunk.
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

## Current status: ORG-005 implemented; final PR verification pending

FOUND-001 through FOUND-007, AUTH-001 through AUTH-008 and ORG-001 through ORG-004 are merged on `main`. ORG-004 merged as `a044226d13f287bbc1284d14cb81e65858307ec4`; final PR-head CI [#44702657372](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44702657372) and post-merge main CI [#44703000521](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44703000521) passed all steps. ORG-005 implementation is in PR #18 at `95f3ac8dbc45b9ae663800a082aec6cf68882ded`; code CI [#44714425547](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44714425547) passed, and the docs-inclusive run [#44715593982](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715593982) is pending. No developer or production database was accessed or migrated.

ORG-003 adds Prisma-managed `public.environment` with project-scoped keys and soft archive. ORG-004 adds the reusable owner/admin/member membership/permission guard. ORG-005 enforces canonical membership and mapped permissions within every project/environment service method, with parent-project and returned-organization predicates; management controllers remain unimplemented.

PR #16 merged as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all workflow steps. The final CI used disposable PostgreSQL 18.7; no developer or production database was accessed or migrated.

Local operators must configure Better Auth and API connection strings, run Better Auth migrations/constraints/schema check, then Prisma `db:generate` and `db:migrate:deploy`. Prisma applies the project migration before the environment migration. Email verification remains disabled pending transactional email; account recovery remains incomplete.

## ORG-004 design and verification notes
## ORG-004 and ORG-005 verification notes

Better Auth 1.7.25 remains the sole membership source in `auth.member`. ORG-004's guard composes bearer authentication before membership/permission resolution; a path `:organizationId` selects the membership to verify and is not evidence by itself. ORG-005 applies the same rule inside every ProjectService and EnvironmentService operation and uses only the organization ID returned by the authorization service in Prisma queries. Strict create schemas reject body-supplied organization/project IDs. Cross-org role and object-ID substitution integration tests pass in disposable PostgreSQL CI [#44714425547](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44714425547). No developer/production database was accessed. Do not start ORG-006 without separate explicit user approval.
## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
