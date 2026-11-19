# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read before changing anything

1. `docs/DEVELOPMENT_HANDOFF.md` — authoritative current state, evidence and exact next task.
2. `docs/PROJECT_ARCHITECTURE.md` — observed repository state and proposed architecture.
3. `docs/DEVELOPMENT_ROADMAP.md` — approved sequence and acceptance evidence.
4. `docs/DECISIONS.md` — accepted constraints and open decisions.
5. `docs/KNOWN_ISSUES.md` — blockers, deferred work and verification limitations.
6. `docs/ENVIRONMENT_VARIABLES.md` — environment naming, validation and secret-handling policy.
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
- Environment conventions are documented in `docs/ENVIRONMENT_VARIABLES.md`. `.gitignore` excludes local `.env` and `.env.*` files while allowing `.env.example`.
- The example includes only a planned API `DATABASE_URL` with a conspicuous local placeholder. No application currently reads it; no runtime config validator exists.
- No application source, app manifests, runtime dependencies beyond TypeScript, database, Prisma schema/migrations, application tests, Docker files or persistent CI workflow exist.

## Development phase

Module 1 — Project foundation.

## Last completed chunk

FOUND-004 — Establish environment-variable conventions and safe example files.

### Completed foundation chunks

- FOUND-001: repository inspection and architecture assessment. Initial baseline commit: `47eb57869f4dae1b3563325e9c246dd7499351a2`.
- FOUND-002: root pnpm workspace and lockfile. Lockfile commit: `bf874ab7f24d395d1cc26581231ac030a91f5734`.
- FOUND-003: strict TypeScript baseline. Config commit: `e783a720ff896b29c8b3cce43bdae21fe57eec59`; dependency/lockfile commit: `63bd0e429a7817960085168b676254dc1889f6f8`; docs commit: `df0e675a37f718991bf97a75ab6e6237670a5f95`.
- FOUND-004: `.gitignore`, `.env.example` and `docs/ENVIRONMENT_VARIABLES.md`. Initial files commit: `4ac67d9cdf9833539721aa22e1030d191876869f`. Temporary workflow checkout-depth correction commit: `1cff0c95535ae0300bf387bf5068f266b3657fe1`. The temporary verification workflow is removed in the final docs/cleanup commit.

## FOUND-004 verification evidence

- Run [#3](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526281184) passed frozen install, TypeScript and ignore-rule checks but failed at the final diff command because the default checkout lacked the parent commit.
- The temporary workflow was corrected to fetch depth 2.
- Run [#4](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526417953) completed successfully using Node `v26.13.1` and pnpm `12.21.0`: frozen install, `pnpm typecheck`, nested environment-file ignore assertions, `.env.example` allowlist check, placeholder-only content check and commit whitespace check passed.
- No runtime dependency, package manifest or application code was added.
- No temporary verification workflow should remain after the chunk cleanup commit.

## Current status: FOUND-004 complete; FOUND-005 awaits approval

The environment-variable convention is `UPPER_SNAKE_CASE`, with explicit service ownership and per-service typed config validation at startup. Missing/invalid required variables should fail startup without exposing values. Secrets must not have fallback values, reach browser bundles or appear in logs. The validation library is deferred to each app's setup so no unused dependency is added. `DATABASE_URL` is planned for the API but is not yet consumed. Authentication-specific variable names wait until Clerk or Better Auth is selected.

## Exact next task — FOUND-005 (do not start without approval)

Add a reproducible local PostgreSQL development environment. Consult the FOUND-005 handoff section for the authoritative scope and acceptance criteria. Likely work includes Compose service/health configuration, local-only placeholders, documented startup/connection/stop/reset commands and actual database connection verification. Do not scaffold the API, install Prisma or create schema/migrations as part of this chunk.

Wait for explicit user approval before starting FOUND-005.

## Engineering rules

- Make actual repository changes using the connected GitHub tools.
- Inspect the latest branch head and handoff before every write; use expected-head protection.
- Preserve existing work and do not force-push or rewrite history.
- Work on exactly one approved chunk at a time.
- Keep chunks small and independently reviewable; introduce dependencies only when required.
- Do not implement frontend/backend features, authentication, database schema or flag behavior during a foundation chunk unless its approved scope requires it.
- Never claim commands/tests passed unless they actually ran.
- Prefer one focused final commit per chunk and remove temporary verification workflows.
- Update `docs/DEVELOPMENT_HANDOFF.md`, relevant project docs and this continuation prompt at the end of every chunk.
- Stop after one completed chunk and wait for approval before proceeding.
