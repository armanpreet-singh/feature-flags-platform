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
- Environment files: root .env.example is for Compose; apps/api/.env.example has optional non-secret PORT=4000. Local populated .env* files are ignored. API loads apps/api/.env if it exists. DATABASE_URL is not read by app code yet.
- Persistent CI: .github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read and pinned actions. It checks pinned Node/pnpm, frozen install, root/web/API typechecks, both builds, API config/default/valid/invalid parsing, live API and web HTTP responses, and Compose configuration.
- No auth provider, auth routes/session verification, Prisma schema/client/migrations, database connection, domain modules, flag features, SDK, analytics, experiments, full app test framework, lint or deployment exists.

## Last completed chunk

AUTH-001 — Inspect current authentication requirements and integration options.

PR #2 was squash-merged into main as commit 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3. The PR CI run 44534147853 and post-merge main CI run 44534309576 both passed.

The original specification permits exactly one of Clerk or Better Auth. The current official-doc comparison is in docs/AUTHENTICATION_ASSESSMENT.md and DEC-018. **Better Auth is provisionally recommended**, not selected or installed. Clerk remains a viable managed alternative with first-party Next.js and Fastify integration. No dependencies, credentials, auth routes, schemas, middleware or runtime behavior were changed by AUTH-001.

### Assessment findings

- Clerk is the faster managed option: hosted identity and organizations, a first-party Next.js App Router SDK and Fastify request verification. Production custom org roles require its B2B Authentication add-on; the app still must enforce project/environment tenant ownership.
- Better Auth is the stronger provisional fit for application-owned relational data: database-backed users/sessions/orgs/members/invitations, dynamic organization roles, and a JWT/JWKS plugin for the separate API. It requires more application work (UI, migrations, email provider, API guard/JWKS verification).
- Whichever provider is selected, the NestJS API must verify tokens, create a trusted principal and enforce membership/tenant/project authorization server-side. Never trust an unverified token or client-supplied organization ID.

## Completed foundation/auth assessment chunks

- FOUND-001 through FOUND-007: see the completed registry in docs/DEVELOPMENT_HANDOFF.md.
- AUTH-001: official Clerk/Better Auth comparison, provisional recommendation Better Auth, no provider selected. PR #2 merged as 83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3. See docs/AUTHENTICATION_ASSESSMENT.md and docs/DECISIONS.md.

## Current status: AUTH-001 complete; AUTH-002 awaits approval

The platform has runnable but minimal web and API shells. Authentication is still entirely unimplemented. Better Auth is a recommendation, not a selection.

## Exact next task — AUTH-002 (do not start without approval)

Select and configure exactly one provider after explicit user approval. The recommendation is Better Auth. The user may instead select Clerk. Before changing code:
1. Confirm the selected provider; never install both.
2. Recheck current provider integration docs and framework/runtime compatibility.
3. Decide how provider identity and organization/member records map to PostgreSQL domain entities before adding schema/migrations.
4. Define the minimal environment variables, add safe examples and keep real secrets out of Git.
5. Implement only the provider's initial configuration and basic setup verification. Keep login UI, profile, principal mapping, API guards/protected routes and end-to-end flow for subsequent approved chunks.

Do not begin AUTH-002 until the user explicitly approves it.

## Engineering rules

- Inspect docs/DEVELOPMENT_HANDOFF.md and the latest main head before every write.
- Preserve existing work; never force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Introduce dependencies only when the approved chunk requires them.
- Never claim tests/builds/lint/security checks passed unless they actually ran.
- Preserve permanent CI and remove only truly temporary verification workflows.
- Update the handoff, relevant docs and this continuation prompt after every completed chunk.
- Stop after one completed chunk and wait for approval.
