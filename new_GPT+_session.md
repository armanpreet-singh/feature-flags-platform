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
- Web: Next.js 16.4.6, React/React DOM 19.3.1, App Router; minimal informational homepage, layout and CSS only.
- API: NestJS 12.5.1 + Fastify 12.5.1; one GET /health route; Zod parses PORT (default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL at startup. API listens on loopback. AUTH-004 adds a reusable EdDSA/remote-JWKS verifier but no route guard or protected route.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke (run smoke after building).
- Local database: docker-compose.yml pins postgres:18.7-bookworm, publishes host port 5432 on 127.0.0.1, uses a health check and named postgres_data volume at /var/lib/postgresql.
- Environment files: root .env.example is for Compose; apps/api/.env.example documents PORT, AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL; apps/web/.env.example has Better Auth placeholders. Local populated .env* files are ignored. API loads apps/api/.env if it exists. Web Better Auth consumes BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_DATABASE_URL and AUTH_JWT_AUDIENCE; API DATABASE_URL is not read yet.
- Persistent CI: .github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read and pinned actions. It checks pinned Node/pnpm, frozen install, root/web/API typechecks, 7 web auth tests, 13 API auth/environment tests, both builds, API config parsing, live API/web HTTP responses and Compose configuration.
- Better Auth 1.7.25 is selected and configured on the web server. The Next.js `/api/auth/[...all]` handler is mounted; PostgreSQL/Kysely storage is directed to schema `auth`; JWT/JWKS is configured with explicit issuer/audience, 15-minute expiry, minimal payload and EdDSA signing. AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. AUTH-004 adds an API `jose` verifier that validates EdDSA/JWKS signature, `kid`, issuer, audience, expiry, `iat` and `sub`, then maps only verified `sub` into the shared principal. No auth schema migration, login UI, email delivery, NestJS guard/protected route, organization plugin/flows, tenant authorization, Prisma schema/client/migrations, API database connection, domain modules or feature-flag product behavior exists.

## Last completed chunk

AUTH-004 — Implement the API session/token verification boundary.

AUTH-002 selected Better Auth; Clerk is not installed. PR #3 was squash-merged to `main` as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`, with passing PR and post-merge CI. AUTH-003 adds the type-only `@feature-flags/contracts` workspace package and provider-neutral `ApplicationPrincipal`; the required `subject` is the Better Auth user ID, and optional profile fields are not authorization inputs. The web app has a server-only `getCurrentPrincipal()` resolver that validates the cookie session and maps allowlisted fields. PR #4 was squash-merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.

AUTH-004 adds the API-side `jose@6.2.17` verifier for Better Auth remote JWKS. Better Auth JWT signing is pinned to EdDSA. The verifier requires a non-empty `kid`, checks signature, configured issuer/audience, expiry, `iat` and `sub`, then returns only `{ subject: verifiedSub }`. Keys are cached for ten minutes; refresh after an unknown key ID is subject to a 30-second cooldown, with a five-second timeout. API environment configuration now requires issuer, audience and the same-origin `/api/auth/jwks` URL; production URLs require HTTPS. No API guard or route protection was added. PR #5 was squash-merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed all workflow steps. Better Auth's auth DB schema remains unmigrated. No sign-in UI, email delivery, organization flow or tenant authorization is implemented.

### Assessment findings

- Clerk is the faster managed option: hosted identity and organizations, a first-party Next.js App Router SDK and Fastify request verification. Production custom org roles require its B2B Authentication add-on; the app still must enforce project/environment tenant ownership.
- Better Auth was selected for application-owned relational data: database-backed users/sessions/orgs/members/invitations, dynamic organization roles, and a JWT/JWKS plugin for the separate API. It requires more application work (UI, migrations, email provider, API route protection and tenant authorization).
- The selected Better Auth JWT verifier now checks tokens and creates a trusted subject-only principal. The future NestJS guard must invoke it for bearer requests, and application authorization must separately enforce membership/tenant/project access server-side. Never trust an unverified token or client-supplied organization ID.

## Completed foundation/auth chunks

- FOUND-001 through FOUND-007: see the completed registry in docs/DEVELOPMENT_HANDOFF.md.
- AUTH-001: official Clerk/Better Auth comparison. PR #2 merged as 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3.
- AUTH-002: Better Auth selected and configured; PR #3 merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge main CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed.
- AUTH-003: shared `ApplicationPrincipal`, Better Auth session-to-principal mapper and server-only current-principal resolver; PR #4 merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.
- AUTH-004: `jose` EdDSA/JWKS verifier, typed API issuer/audience/JWKS configuration, 13 API auth/environment tests and CI integration; PR #5 merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed.

## Current status: AUTH-004 complete; authentication remains partial

The provider-neutral principal, server-only web session resolver and API JWT/JWKS verifier are implemented. The verifier is not yet wired into a NestJS guard or protected route. Better Auth's auth schema remains unmigrated; no sign-in UI, email delivery, organization flow or tenant authorization exists. Do not describe this as a complete login system or production-ready authentication.

## Exact next task — AUTH-005 (pending explicit approval)

Add login/registration entry points appropriate to Better Auth. Before coding:
1. Re-read `docs/DEVELOPMENT_HANDOFF.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/AUTHENTICATION_ASSESSMENT.md` and `docs/ENVIRONMENT_VARIABLES.md`.
2. Verify the current Better Auth 1.7.25 client APIs and Next.js integration against official documentation.
3. Check the auth schema migration prerequisite: the Better Auth auth tables have not been created, so registration/sign-in cannot complete until a deliberate migration task supplies the required tables. Do not assume they already exist.
4. Decide/document initial sign-in methods and email-verification behavior only as required for the approved scope; do not expose secrets or database credentials to client code.
5. Add focused tests and preserve the provider-neutral principal contract. Do not add API guards or protect routes; AUTH-006 owns API route protection and authenticated/unauthenticated route tests.

Do not start AUTH-005 or any later chunk without the user's approval.

## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
