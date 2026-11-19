# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. `docs/DEVELOPMENT_HANDOFF.md` — authoritative current state, evidence and exact next task.
2. `docs/PROJECT_ARCHITECTURE.md` — observed repository state and proposed architecture.
3. `docs/DEVELOPMENT_ROADMAP.md` — approved sequence and acceptance evidence.
4. `docs/DECISIONS.md` — accepted constraints and open decisions.
5. `docs/KNOWN_ISSUES.md` — blockers, risks and verification limitations.
6. `docs/ENVIRONMENT_VARIABLES.md` — naming, local PostgreSQL operations, validation and secret handling.
7. `Starting_prompt.md` — original project specification and engineering rules.

The latest GitHub repository state and handoff are the source of truth. Do not assume earlier chat history exists.

## Project objective

Build a maintainable LaunchDarkly-inspired feature flags and experimentation platform for organizations, projects and environments. The eventual product includes flag management, deterministic evaluation, percentage rollouts, targeting, a TypeScript SDK, SSE updates, analytics, experiments, RBAC, audit logs and operational monitoring.

## Current architecture and repository state

- Backend target: NestJS + Fastify modular monolith.
- Frontend target: Next.js App Router + React + TypeScript.
- Persistence target: PostgreSQL + Prisma.
- Runtime baseline: Node.js `>=26.13.1 <27`.
- Package manager: exact `pnpm@12.21.0`.
- Workspace globs: `apps/*` and `packages/*`.
- Root development dependency: exact TypeScript `7.0.2`; `pnpm typecheck` executes the root strictness smoke check.
- Local database: `docker-compose.yml` pins `postgres:18.7-bookworm`, binds host port 5432 to `127.0.0.1`, uses a `pg_isready` health check and persists data in named `postgres_data` mounted at `/var/lib/postgresql`.
- `.env.example` provides local PostgreSQL variables and a planned API `DATABASE_URL`; `.gitignore` excludes populated `.env*` files.
- Persistent CI: `.github/workflows/ci.yml` runs on pushes to `main` and pull requests with read-only permissions and pinned action SHAs. It verifies Node `26.13.1`, pnpm `12.21.0`, frozen install, `pnpm typecheck` and Compose config using an ignored runner-local `.env`.
- No frontend/backend application source, Prisma schema/migrations, authentication provider, application tests, lint configuration, app build or deployment exists.

## Development phase

Module 1 — Project foundation.

## Last completed chunk

FOUND-006 — Add baseline CI workflow.

### Completed foundation chunks

- FOUND-001: repository inspection and architecture assessment. Initial baseline commit: `47eb57869f4dae1b3563325e9c246dd7499351a2`.
- FOUND-002: root pnpm workspace and lockfile. Lockfile commit: `bf874ab7f24d395d1cc26581231ac030a91f5734`.
- FOUND-003: strict TypeScript baseline. Config commit: `e783a720ff896b29c8b3cce43bdae21fe57eec59`; dependency/lockfile commit: `63bd0e429a7817960085168b676254dc1889f6f8`; docs commit: `df0e675a37f718991bf97a75ab6e6237670a5f95`.
- FOUND-004: `.gitignore`, `.env.example` and `docs/ENVIRONMENT_VARIABLES.md`. Initial files commit: `4ac67d9cdf9833539721aa22e1030d191876869f`; workflow correction commit: `1cff0c95535ae0300bf387bf5068f266b3657fe1`.
- FOUND-005: `docker-compose.yml`, expanded `.env.example` and PostgreSQL lifecycle documentation. Initial setup commit: `5aab3988b986bcb5c09f207d68873141f5f708dc`; temporary persistence-test correction commits: `4a704e0d368fa42c50d3fe2c4ae7788cb11cab70` and `9312ab902679d61867a88ef683b738c20bfdf2d0`.
- FOUND-006: persistent `.github/workflows/ci.yml`; workflow commit: `d45868513c133a653dd830f0be6d3c0e8dc78b19`. The handoff/docs update is committed separately after verifying the first push-triggered run.

## FOUND-006 verification evidence

- First push-triggered run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376) passed.
- The run verified Node `v26.13.1`, pnpm `12.21.0`, `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm typecheck`, `docker compose version`, Git ignore behavior for the runner-local `.env` and `docker compose -f docker-compose.yml config --quiet`.
- The workflow grants only `contents: read`; checkout and setup-node actions are pinned to commit SHAs. PostgreSQL is not started by the baseline job.
- No lint, unit/integration test, frontend/backend build or security scanning step exists or is claimed.

## Current status: FOUND-006 complete; FOUND-007 awaits approval

The repository now has persistent baseline CI, but no app source exists yet. GAP-005 is only partially resolved: available root checks are enforced; application tests and lint/build checks remain future work. Branch protection is still disabled and no required status check has been configured.

## Exact next task — FOUND-007 (do not start without approval)

Scaffold the minimal Next.js web and NestJS API applications. Both must start and build, but no product feature should be implemented. Consult the FOUND-007 section of `docs/DEVELOPMENT_HANDOFF.md` and preserve the shared strict TypeScript baseline, Node/pnpm pins, local PostgreSQL service and persistent CI. Add app-specific TypeScript configurations extending the shared base. Do not implement authentication, Prisma schema, domain modules or feature flags as part of the minimal scaffold unless the approved scope explicitly requires it.

Wait for explicit user approval before starting FOUND-007.

## Engineering rules

- Make actual repository changes using the connected GitHub tools.
- Inspect the latest branch head and handoff before every write; use expected-head protection.
- Preserve existing work and do not force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Keep chunks small and independently reviewable; introduce dependencies only when required.
- Do not implement product features outside the approved chunk.
- Never claim tests/builds/lint/security scans passed unless they actually ran.
- Prefer one focused commit per chunk; remove only truly temporary verification workflows and preserve permanent CI.
- Update `docs/DEVELOPMENT_HANDOFF.md`, relevant project docs and this continuation prompt at the end of every chunk.
- Stop after one completed chunk and wait for approval.
