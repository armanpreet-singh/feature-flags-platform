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
- Better Auth 1.7.25 is selected and configured on the web server. The Next.js `/api/auth/[...all]` handler is mounted; PostgreSQL/Kysely storage is directed to schema `auth`; JWT/JWKS is configured with an explicit issuer/audience, 15-minute expiry and minimal payload. Server config validates four required environment variables. No auth schema migration, login UI, email delivery, user/principal mapping, NestJS token verifier/guard, organization plugin/flows, tenant authorization, Prisma schema/client/migrations, API database connection, domain modules or feature-flag product behavior exists.

## Last completed chunk

AUTH-002 — Select and configure Better Auth.

The user selected Better Auth; Clerk is not installed. The initial implementation adds `better-auth@1.7.25`, a server-only config using PostgreSQL/Kysely in schema `auth`, the JWT/JWKS plugin (15-minute API token expiry and explicit audience), the Next.js `/api/auth/[...all]` handler, typed environment validation, a safe `.env.example`, and focused config tests. PR #3 was squash-merged to `main` as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`. Final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge `main` CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) both passed. The DB schema remains unmigrated. No sign-in UI, email delivery, principal mapping, NestJS token verification/guard, organization plugin/flows or tenant authorization is implemented. See `docs/DEVELOPMENT_HANDOFF.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DECISIONS.md` and `docs/AUTHENTICATION_ASSESSMENT.md`.

### Assessment findings

- Clerk is the faster managed option: hosted identity and organizations, a first-party Next.js App Router SDK and Fastify request verification. Production custom org roles require its B2B Authentication add-on; the app still must enforce project/environment tenant ownership.
- Better Auth is the stronger provisional fit for application-owned relational data: database-backed users/sessions/orgs/members/invitations, dynamic organization roles, and a JWT/JWKS plugin for the separate API. It requires more application work (UI, migrations, email provider, API guard/JWKS verification).
- Whichever provider is selected, the NestJS API must verify tokens, create a trusted principal and enforce membership/tenant/project authorization server-side. Never trust an unverified token or client-supplied organization ID.

## Completed foundation/auth chunks

- FOUND-001 through FOUND-007: see the completed registry in docs/DEVELOPMENT_HANDOFF.md.
- AUTH-001: official Clerk/Better Auth comparison. PR #2 merged as 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3.
- AUTH-002: Better Auth selected and configured; PR #3 merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge main CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed. See `docs/DEVELOPMENT_HANDOFF.md` for the full evidence and current repo status.

## Current status: AUTH-002 complete; authentication remains partial

Better Auth is selected and its server-side Next.js configuration is committed. Auth tables are not migrated, and the API cannot yet validate the JWTs produced by the plugin. Do not describe this as a working login system or as production-ready authentication.

## Exact next task — AUTH-003 (pending explicit approval)

Implement the minimal user/principal integration and decide how Better Auth's persisted user identifier maps to the platform's application user/domain records. Before coding:
1. Re-read `docs/DEVELOPMENT_HANDOFF.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DECISIONS.md` and the current auth assessment.
2. Respect the dedicated PostgreSQL `auth` schema and do not create duplicate organization/membership sources of truth.
3. Keep the NestJS token/JWKS verification boundary for its own approved chunk; never trust an unverified JWT or client-supplied tenant ID.
4. Add focused tests and update the handoff/continuation prompt.

Do not start AUTH-003 or any later chunk without the user's approval.
## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
