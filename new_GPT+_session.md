# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. docs/DEVELOPMENT_HANDOFF.md — authoritative current state, evidence and exact next task.
2. docs/PROJECT_ARCHITECTURE.md — observed repository state and proposed system boundaries.
3. docs/DEVELOPMENT_ROADMAP.md — phased implementation sequence and acceptance evidence.
4. docs/DECISIONS.md — accepted constraints and open decisions.
5. docs/KNOWN_ISSUES.md — blockers, risks and verification limitations.
6. docs/ENVIRONMENT_VARIABLES.md — naming, local PostgreSQL operations, API PORT validation and secret handling.
7. Starting_prompt.md — original project specification and engineering rules.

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
- No auth provider, Prisma schema/client/migrations, database connection, domain modules, flag features, SDK, analytics, experiments, full app test framework, lint or deployment exists.

## Development phase

Module 1 — Project foundation is complete through FOUND-007.

## Last completed chunk

FOUND-007 — Scaffold the minimal web and API applications.

Implementation PR: https://github.com/armanpreet-singh/feature-flags-platform/pull/1 (merged into main by squash commit 878d514d09167e108382d0b8a618e764cf724fdb)

Important implementation commits on branch found-007-app-scaffold:
- 273c33e1fe1d8ac95440653e542996e93559c07b — app scaffold.
- b964dd23f27d8e6354524ddbbffbedadf452786d — generated, pinned pnpm workspace lockfile.
- 25055006b162bbf46800424923d9ab4433266e20 — persistent app CI build/smoke checks; temporary workflow removed.
- 029f052b9bce79fa15f3e5f42d8cdc3745b60b9e — corrected app smoke-script working directories.
- Documentation commits follow these implementation commits.

### FOUND-007 verification

The corrected persistent PR workflow run passed: https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619

The post-merge push on main also passed the full persistent workflow: https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448

It verified:
- Node.js v26.13.1 and pnpm 12.21.0.
- pnpm install --frozen-lockfile --ignore-scripts.
- Root, web and API TypeScript checks.
- Production builds of both apps.
- Default/valid/invalid API PORT parsing without echoing invalid values.
- API /health JSON response and served web homepage over HTTP.
- docker compose -f docker-compose.yml config --quiet.

The initial persistent PR run found a working-directory issue in the smoke script; it was corrected before the successful run. One-time branch verification also passed: https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530499278. The temporary verification workflow was removed; persistent CI now owns the checks.

## Completed foundation chunks

- FOUND-001: repository inspection and architecture assessment. Initial baseline commit: 47eb57869f4dae1b3563325e9c246dd7499351a2.
- FOUND-002: root pnpm workspace and lockfile. Lockfile commit: bf874ab7f24d395d1cc26581231ac030a91f5734.
- FOUND-003: strict TypeScript baseline. Config commit: e783a720ff896b29c8b3cce43bdae21fe57eec59; dependency/lockfile commit: 63bd0e429a7817960085168b676254dc1889f6f8; docs commit: df0e675a37f718991bf97a75ab6e6237670a5f95.
- FOUND-004: safe environment-file conventions. Initial files commit: 4ac67d9cdf9833539721aa22e1030d191876869f; verification correction commit: 1cff0c95535ae0300bf387bf5068f266b3657fe1.
- FOUND-005: PostgreSQL 18.7 Compose setup and verified persistence. Setup commit: 5aab3988b986bcb5c09f207d68873141f5f708dc; test-harness corrections: 4a704e0d368fa42c50d3fe2c4ae7788cb11cab70 and 9312ab902679d61867a88ef683b738c20bfdf2d0.
- FOUND-006: persistent least-privilege baseline CI. Workflow commit: d45868513c133a653dd830f0be6d3c0e8dc78b19.
- FOUND-007: Next.js/NestJS app shells, compiler compatibility split, API environment validation, workspace scripts and persistent build/smoke CI. PR #1.

## Current status: FOUND-007 complete; AUTH-001 awaits approval

The project now has two buildable application shells and meaningful foundation CI. There is still no product functionality or authentication/persistence integration. Do not treat a successful scaffold build or smoke test as full test coverage or production readiness.

## Exact next task — AUTH-001 (do not start without approval)

Inspect current authentication requirements and integration options. Read the authentication requirements in Starting_prompt.md, current handoff, architecture and actual Next.js/NestJS setup. Compare the two permitted candidates — Clerk and Better Auth — specifically for:

- Next.js App Router integration and session handling.
- NestJS/Fastify API server-side identity/token verification.
- Local development and environment/secret requirements.
- Organization membership, RBAC and tenant enforcement boundaries.
- Deployment and operational fit, compatibility and maintenance.

Use current official documentation; separate verified technical facts from project-specific trade-offs. Record the assessment and recommended path in docs/DECISIONS.md and the handoff. AUTH-001 is an assessment/documentation chunk only: do not install an auth provider, add routes/middleware, create credentials or implement authentication. Provider selection/configuration must follow a separately approved task.

Wait for explicit user approval before starting AUTH-001.

## Engineering rules

- Make actual repository changes using the connected GitHub tools.
- Inspect the latest handoff and branch head before every write; use expected-head protection.
- Preserve existing work and do not force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Keep chunks small and independently reviewable; introduce dependencies only when required.
- Do not implement product features outside the approved chunk.
- Never claim tests/builds/lint/security scans passed unless they actually ran.
- Preserve permanent CI. Remove only truly temporary verification workflows.
- Update docs/DEVELOPMENT_HANDOFF.md, relevant project docs and this continuation prompt after each chunk.
- Stop after one completed chunk and wait for approval.
