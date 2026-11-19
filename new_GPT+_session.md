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
- API: NestJS 12.5.1 + Fastify 12.5.1; one GET /health route; Zod parses optional PORT at startup (default 4000, integer range 1–65535). API listens on loopback.
- Root commands: pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke (run smoke after building).
- Local database: docker-compose.yml pins postgres:18.7-bookworm, publishes host port 5432 on 127.0.0.1, uses a health check and named postgres_data volume at /var/lib/postgresql.
- Environment files: root .env.example is for Compose; apps/api/.env.example has optional non-secret PORT=4000; apps/web/.env.example has Better Auth placeholders. Local populated .env* files are ignored. API loads apps/api/.env if it exists. Web Better Auth consumes BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_DATABASE_URL and AUTH_JWT_AUDIENCE; API DATABASE_URL is not read yet.
- Persistent CI: .github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read and pinned actions. It checks pinned Node/pnpm, frozen install, root/web/API typechecks, both builds, API config/default/valid/invalid parsing, live API and web HTTP responses, and Compose configuration.
- Better Auth 1.7.25 is selected and configured on the web server. The Next.js `/api/auth/[...all]` handler is mounted; PostgreSQL/Kysely storage is directed to schema `auth`; JWT/JWKS is configured with explicit issuer/audience, 15-minute expiry and minimal payload. AUTH-003 adds the shared `ApplicationPrincipal` contract and server-only web session resolver. No auth schema migration, login UI, email delivery, NestJS token verifier/guard, organization plugin/flows, tenant authorization, Prisma schema/client/migrations, API database connection, domain modules or feature-flag product behavior exists.

## Last completed chunk

AUTH-003 — Implement the minimal user/principal integration.

AUTH-002 selected Better Auth; Clerk is not installed. PR #3 was squash-merged to `main` as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`, with passing PR and post-merge CI. AUTH-003 adds the type-only `@feature-flags/contracts` workspace package and a provider-neutral `ApplicationPrincipal` whose required `subject` is the Better Auth user ID; email, display name and email-verification state are optional profile context only. The web app now has a server-only `getCurrentPrincipal()` resolver that calls `auth.api.getSession` with the current Next.js request headers and maps only the allowlisted user fields. PR #4 was squash-merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed. The auth DB schema remains unmigrated. No sign-in UI, email delivery, API JWT verification/guard, organization plugin/flows or tenant authorization is implemented. See `docs/DEVELOPMENT_HANDOFF.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DECISIONS.md` and `docs/AUTHENTICATION_ASSESSMENT.md`.

### Assessment findings

- Clerk is the faster managed option: hosted identity and organizations, a first-party Next.js App Router SDK and Fastify request verification. Production custom org roles require its B2B Authentication add-on; the app still must enforce project/environment tenant ownership.
- Better Auth is the stronger provisional fit for application-owned relational data: database-backed users/sessions/orgs/members/invitations, dynamic organization roles, and a JWT/JWKS plugin for the separate API. It requires more application work (UI, migrations, email provider, API guard/JWKS verification).
- Whichever provider is selected, the NestJS API must verify tokens, create a trusted principal and enforce membership/tenant/project authorization server-side. Never trust an unverified token or client-supplied organization ID.

## Completed foundation/auth chunks

- FOUND-001 through FOUND-007: see the completed registry in docs/DEVELOPMENT_HANDOFF.md.
- AUTH-001: official Clerk/Better Auth comparison. PR #2 merged as 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3.
- AUTH-002: Better Auth selected and configured; PR #3 merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge main CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed.
- AUTH-003: shared `ApplicationPrincipal`, Better Auth session-to-principal mapper and server-only current-principal resolver; PR #4 merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.

## Current status: AUTH-003 complete; authentication remains partial

The shared application-principal contract and server-only web session resolver are implemented. Better Auth's auth schema is still unmigrated, and the separate NestJS API still cannot validate bearer JWTs. Do not describe this as a working login system or production-ready authentication.

## Exact next task — AUTH-004 (pending explicit approval)

Implement the API session/token verification boundary for Better Auth JWTs. Before coding:
1. Re-read `docs/DEVELOPMENT_HANDOFF.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DECISIONS.md` and `docs/AUTHENTICATION_ASSESSMENT.md`.
2. Verify the actual Better Auth JWT/JWKS endpoint and token claims for the pinned Better Auth version before implementing the verifier.
3. Verify signature, expected issuer, expected audience, expiry, algorithm and `kid`; refresh the JWKS when an unknown key ID is encountered.
4. Build the shared `ApplicationPrincipal` using only the verified JWT `sub` as `subject`; profile fields remain optional and must not be inferred from unverified data.
5. Do not protect application routes yet; route guards and authenticated/unauthenticated route tests are reserved for AUTH-006.
6. Add focused positive and negative verifier tests and update the handoff/continuation prompt.

Do not start AUTH-004 or any later chunk without the user's approval.

## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
