# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. docs/DEVELOPMENT_HANDOFF.md — authoritative current state, evidence and exact next task.
2. docs/PROJECT_ARCHITECTURE.md — observed repository state and proposed system boundaries.
3. docs/DEVELOPMENT_ROADMAP.md — phased implementation sequence and acceptance evidence.
4. docs/DECISIONS.md — accepted constraints, provisional recommendations and open decisions.
5. docs/AUTHENTICATION_ASSESSMENT.md — current Clerk vs Better Auth comparison, recommendation and integration/security caveats.
6. docs/KNOWN_ISSUES.md — blockers, risks and verification limitations.
7. docs/ENVIRONMENT_VARIABLES.md — naming, local PostgreSQL operations, API PORT validation and secret handling.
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
- Web: Next.js 16.4.6, React/React DOM 19.3.1, App Router; informational homepage plus Better Auth email/password entry pages at `/sign-in` and `/sign-up`.
- API: NestJS 12.5.1 + Fastify 12.5.1; one GET /health route; Zod parses PORT (default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL at startup. API listens on loopback. AUTH-004 adds a reusable EdDSA/remote-JWKS verifier but no route guard or protected route.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke (run smoke after building).
- Local database: docker-compose.yml pins postgres:18.7-bookworm, publishes host port 5432 on 127.0.0.1, uses a health check and named postgres_data volume at /var/lib/postgresql.
- Environment files: root .env.example is for Compose; apps/api/.env.example documents PORT, AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL; apps/web/.env.example has Better Auth placeholders. Local populated .env* files are ignored. API loads apps/api/.env if it exists. Web Better Auth consumes BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_DATABASE_URL and AUTH_JWT_AUDIENCE; API DATABASE_URL is not read yet.
- Persistent CI: .github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read and pinned actions. It checks pinned Node/pnpm, frozen install, root/web/API typechecks, 14 web auth/entry-point tests, 13 API auth/environment tests, both builds, API config parsing, live API/web HTTP responses and Compose configuration.
- Better Auth 1.7.25 is selected and configured on the web server. The Next.js `/api/auth/[...all]` handler is mounted; PostgreSQL/Kysely storage targets schema `auth`; JWT/JWKS is configured with explicit issuer/audience, 15-minute expiry, minimal payload and EdDSA signing. AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. AUTH-004 adds an API `jose` verifier that validates EdDSA/JWKS signature, `kid`, issuer, audience, expiry, `iat` and `sub`, then maps only verified `sub` into the shared principal. AUTH-005 adds Better Auth email/password pages at `/sign-in` and `/sign-up` with 12–128 character passwords, auto sign-in disabled and email verification disabled pending a sender. The PostgreSQL `auth` schema has not been migrated, so account operations cannot yet complete. No transactional email, NestJS guard/protected route, organization plugin/flows, tenant authorization, Prisma schema/client/migrations, API database connection, domain modules or feature-flag product behavior exists.

## Last completed chunk

AUTH-005 — Add Better Auth email/password sign-in and registration entry points.

AUTH-002 selected Better Auth; Clerk is not installed. PR #3 was squash-merged to `main` as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`, with passing PR and post-merge CI. AUTH-003 adds the type-only `@feature-flags/contracts` workspace package and provider-neutral `ApplicationPrincipal`; the required `subject` is the Better Auth user ID, and optional profile fields are not authorization inputs. The web app has a server-only `getCurrentPrincipal()` resolver that validates the cookie session and maps allowlisted fields. PR #4 was squash-merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.

AUTH-004 adds the API-side `jose@6.2.17` verifier for Better Auth remote JWKS. Better Auth JWT signing is pinned to EdDSA. The verifier requires a non-empty `kid`, checks signature, configured issuer/audience, expiry, `iat` and `sub`, then returns only `{ subject: verifiedSub }`. Keys are cached for ten minutes; refresh after an unknown key ID is subject to a 30-second cooldown, with a five-second timeout. API environment configuration requires issuer, audience and the same-origin `/api/auth/jwks` URL; production URLs require HTTPS. No API guard or route protection was added. PR #5 was squash-merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed all workflow steps. Better Auth schema remained unmigrated after AUTH-004.

AUTH-005 enables Better Auth email/password authentication with a 12-character minimum and 128-character maximum, `autoSignIn: false` to reduce account-enumeration signals, and `requireEmailVerification: false` until a transactional email sender is configured. It adds a browser Better Auth client, shared validated form, `/sign-in` and `/sign-up` pages, homepage account links and generic error handling. The form calls Better Auth's standard client methods through the existing Next.js handler. It does not apply a database migration or prove a live account flow. PR #8 was squash-merged as `a503ed4d3070b661f0da5e3f7f7f52547278f9b9`; final PR CI [#44550486689](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550486689) and post-merge main CI [#44550716936](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550716936) passed all workflow steps. The auth DB schema remains unmigrated; account operations cannot yet complete.

### Assessment findings

- Clerk is the faster managed option: hosted identity and organizations, a first-party Next.js App Router SDK and Fastify request verification. Production custom org roles require its B2B Authentication add-on; the app still must enforce project/environment tenant ownership.
- Better Auth was selected for application-owned relational data: database-backed users/sessions/orgs/members/invitations, dynamic organization roles, and a JWT/JWKS plugin for the separate API. It requires more application work (schema migration, email provider, API route protection and tenant authorization).
- The selected Better Auth JWT verifier now checks tokens and creates a trusted subject-only principal. The future NestJS guard must invoke it for bearer requests, and application authorization must separately enforce membership/tenant/project access server-side. Never trust an unverified token or client-supplied organization ID.

## Completed foundation/auth chunks

- FOUND-001 through FOUND-007: see the completed registry in docs/DEVELOPMENT_HANDOFF.md.
- AUTH-001: official Clerk/Better Auth comparison. PR #2 merged as 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3.
- AUTH-002: Better Auth selected and configured; PR #3 merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge main CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed.
- AUTH-003: shared `ApplicationPrincipal`, Better Auth session-to-principal mapper and server-only current-principal resolver; PR #4 merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.
- AUTH-004: `jose` EdDSA/JWKS verifier, typed API issuer/audience/JWKS configuration, 13 API auth/environment tests and CI integration; PR #5 merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed.
- AUTH-005: Better Auth email/password configuration, browser client, `/sign-in` and `/sign-up`, homepage account links, generic error handling and form tests; PR #8 merged as `a503ed4d3070b661f0da5e3f7f7f52547278f9b9`; final PR CI [#44550486689](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550486689) and post-merge main CI [#44550716936](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550716936) passed. The auth schema still must be migrated before account flows work.

## Current status: AUTH-005 complete; authentication remains partial

The provider-neutral principal, web cookie-session resolver, API JWT/JWKS verifier and email/password entry pages are implemented. Better Auth email/password registration and sign-in are configured, but the PostgreSQL `auth` schema/tables have not been migrated. Therefore, CI does not demonstrate live account creation or sign-in. Email verification is disabled until a transactional sender is configured. The API verifier is not wired into a NestJS guard or protected route. Do not describe this as an end-to-end login system or production-ready authentication.

## Exact next task — AUTH-006 (pending explicit approval)

Migrate the Better Auth 1.7.25 schema into PostgreSQL schema `auth` and verify the actual account flow. Before coding or applying a migration:
1. Re-read `docs/DEVELOPMENT_HANDOFF.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/AUTHENTICATION_ASSESSMENT.md` and `docs/ENVIRONMENT_VARIABLES.md`.
2. Verify migration tooling and exact schema output for the pinned Better Auth version; do not use an unpinned `latest` CLI.
3. Inspect database state and permissions; use only the configured local `AUTH_DATABASE_URL` with explicit authorization. Do not run destructive resets or drop unrelated objects.
4. Review generated migration SQL and ensure it targets only schema `auth` and includes active JWT/JWKS plugin tables before applying.
5. Verify tables/schema after migration, then exercise real registration, sign-in, cookie session and JWT/JWKS issuance against PostgreSQL. Record the evidence; do not claim success without database verification.
6. Do not add an API guard or protect a route; AUTH-007 owns that boundary.

Do not start AUTH-006 or any later chunk without the user's approval.

## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
