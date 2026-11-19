# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. `docs/DEVELOPMENT_HANDOFF.md` — authoritative current state, evidence and exact next task.
2. `docs/PROJECT_ARCHITECTURE.md` — observed repository state and proposed architecture.
3. `docs/DEVELOPMENT_ROADMAP.md` — approved sequence and acceptance evidence.
4. `docs/DECISIONS.md` — accepted constraints and open decisions.
5. `docs/KNOWN_ISSUES.md` — blockers, deferred work and verification limitations.
6. `docs/ENVIRONMENT_VARIABLES.md` — environment naming, local PostgreSQL operations, validation and secret handling.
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
- Local DB: `docker-compose.yml` pins `postgres:18.7-bookworm`, binds host port 5432 to `127.0.0.1`, uses a `pg_isready` health check and persists data in a named volume mounted at `/var/lib/postgresql`.
- `.env.example` provides local `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT` and a planned API `DATABASE_URL`; only the Compose service currently reads the `POSTGRES_*` values.
- `.gitignore` excludes local `.env` and `.env.*` files while allowing `.env.example`.
- No application source, Prisma client/schema/migrations, authentication provider, API, application test suite, runtime config validator, persistent CI or deployment workflow exists.

## Development phase

Module 1 — Project foundation.

## Last completed chunk

FOUND-005 — Add local PostgreSQL development environment.

### Completed foundation chunks

- FOUND-001: repository inspection and architecture assessment. Initial baseline commit: `47eb57869f4dae1b3563325e9c246dd7499351a2`.
- FOUND-002: root pnpm workspace and lockfile. Lockfile commit: `bf874ab7f24d395d1cc26581231ac030a91f5734`.
- FOUND-003: strict TypeScript baseline. Config commit: `e783a720ff896b29c8b3cce43bdae21fe57eec59`; dependency/lockfile commit: `63bd0e429a7817960085168b676254dc1889f6f8`; docs commit: `df0e675a37f718991bf97a75ab6e6237670a5f95`.
- FOUND-004: `.gitignore`, `.env.example` and `docs/ENVIRONMENT_VARIABLES.md`. Initial files commit: `4ac67d9cdf9833539721aa22e1030d191876869f`; workflow correction commit: `1cff0c95535ae0300bf387bf5068f266b3657fe1`.
- FOUND-005: `docker-compose.yml`, expanded `.env.example` and PostgreSQL lifecycle documentation. Initial setup commit: `5aab3988b986bcb5c09f207d68873141f5f708dc`; temporary persistence-test correction commits: `4a704e0d368fa42c50d3fe2c4ae7788cb11cab70` and `9312ab902679d61867a88ef683b738c20bfdf2d0`. The one-time workflow is removed in the final docs/cleanup commit.

## FOUND-005 verification evidence

- Runs [#5](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527461174) and [#6](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527624425) each started a healthy PostgreSQL container and passed the authenticated `SELECT 1` check, but their persistence assertions failed due to defects in the temporary test script (SQL quoting, then an outdated expected string).
- The probe was changed to insert integer `1`, and the expected output was updated to match.
- Run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502) succeeded using Node `v26.13.1` and pnpm `12.21.0`: frozen install, `pnpm typecheck`, `docker compose config --quiet`, healthy PostgreSQL startup, loopback-only host port, authenticated SQL query, and persistence of a probe row after `docker compose down` and container recreation. `git diff HEAD^ HEAD --check` also passed.
- The runner removed its temporary database container, network and named volume using `docker compose down --volumes`; no local database data or secret was committed.
- The one-time verification workflow must be absent after finalization; no persistent CI has been established.

## Current status: FOUND-005 complete; FOUND-006 awaits approval

The local PostgreSQL service is development infrastructure only. The project has no Prisma schema, API or application runtime. `DATABASE_URL` describes the future API connection from a process running on the host; an API container on the Compose network would use `postgres` as its host. `POSTGRES_PASSWORD` initializes a fresh volume and changing `.env` alone does not rotate an existing database role password. Use the documented SQL rotation path or intentionally run `docker compose down --volumes` to reset local data.

## Exact next task — FOUND-006 (do not start without approval)

Add the first persistent GitHub Actions workflow for pull requests and pushes to `main`. Use Node `26.13.1`, pnpm `12.21.0`, frozen installation, `pnpm typecheck`, and Compose config validation against a runner-local copy of `.env.example`. Use read-only permissions and pin action references to reviewed SHAs. Do not claim or add lint, unit tests, build or security scanning unless such checks are introduced and executed. Consult the FOUND-006 section of `docs/DEVELOPMENT_HANDOFF.md` for exact acceptance criteria.

Wait for explicit user approval before starting FOUND-006.

## Engineering rules

- Make actual repository changes using the connected GitHub tools.
- Inspect the latest branch head and handoff before every write; use expected-head protection.
- Preserve existing work and do not force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Keep chunks small and independently reviewable; introduce dependencies only when required.
- Do not implement frontend/backend features, authentication, Prisma schema, flag behavior or API code during a foundation chunk unless its approved scope requires it.
- Never claim commands/tests passed unless they actually ran.
- Prefer one focused final commit per chunk and remove temporary verification workflows.
- Update `docs/DEVELOPMENT_HANDOFF.md`, relevant project docs and this continuation prompt at the end of every chunk.
- Stop after one completed chunk and wait for approval before proceeding.
