# Continuation Prompt — Feature Flags & Experimentation Platform

Repository: https://github.com/armanpreet-singh/feature-flags-platform

## Read these files before doing anything

1. `docs/DEVELOPMENT_HANDOFF.md` — authoritative current state and exact task.
2. `docs/PROJECT_ARCHITECTURE.md` — observed and proposed architecture.
3. `docs/DEVELOPMENT_ROADMAP.md` — chunk sequence.
4. `docs/DECISIONS.md` — accepted and pending decisions.
5. `docs/KNOWN_ISSUES.md` — blockers and verification limits.
6. `Starting_prompt.md` — original project requirements and engineering rules.

The latest GitHub repository state and handoff are the source of truth. Do not assume earlier chat history exists.

## Project objective

Build a maintainable LaunchDarkly-inspired feature flags and experimentation platform for organizations, projects and environments. The eventual product includes flag management, deterministic evaluation, percentage rollouts, targeting, a TypeScript SDK, SSE updates, analytics, experiments, RBAC, audit logs and operational monitoring.

## Current architecture and repository state

- Backend target: NestJS + Fastify modular monolith.
- Frontend target: Next.js App Router + React + TypeScript.
- Persistence target: PostgreSQL + Prisma.
- Runtime baseline declared in root `package.json`: Node.js `>=26.13.1 <27`.
- Package manager pinned in root `package.json`: `pnpm@12.21.0`.
- Workspace globs in `pnpm-workspace.yaml`: `apps/*` and `packages/*`.
- No application source, app manifests, runtime dependencies, database, application tests or persistent CI workflow have been added yet.
- TypeScript 7.0.2 is the only root development dependency; `pnpm-lock.yaml` includes its package resolution and the pnpm package-manager configuration.
- `tsconfig.base.json`, `tsconfig.json`, `tooling/typecheck-smoke.ts` and the `pnpm typecheck` script are committed and verified.

## Development phase

Module 1 — Project foundation.

## Last fully completed chunk

FOUND-003 — Strict TypeScript baseline.

## Current status: FOUND-003 complete; FOUND-004 awaits approval

FOUND-003 was committed and verified. The workspace setup commit is `bf874ab7f24d395d1cc26581231ac030a91f5734`; the compiler configuration commit is `e783a720ff896b29c8b3cce43bdae21fe57eec59`; the compiler dependency and lockfile verification commit is `63bd0e429a7817960085168b676254dc1889f6f8`.

The current root baseline includes:
- `package.json`: Node.js `>=26.13.1 <27`, pnpm `12.21.0`, exact TypeScript dev dependency `7.0.2`, and the `typecheck` script.
- `pnpm-workspace.yaml`: `apps/*` and `packages/*` globs.
- `pnpm-lock.yaml`: committed dependency lockfile.
- `tsconfig.base.json`: shared strict compiler options.
- `tsconfig.json`: root compile-only NodeNext/ES2022 smoke-check configuration.
- `tooling/typecheck-smoke.ts`: compile-time assertions for strict null, index access and implicit-any behavior.

Verification evidence:
- GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) completed successfully for FOUND-002.
- GitHub Actions run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886) completed successfully for FOUND-003.
- Runner versions: Node `v26.13.1`, pnpm `12.21.0`, TypeScript `7.0.2`.
- `pnpm install --frozen-lockfile --ignore-scripts`, `pnpm typecheck`, effective tsconfig option assertions and `git diff --check` all passed.
- Temporary verification workflow was removed after the run. No persistent CI has been established.
- No app/runtime dependencies or product functionality were added.

## Exact next task — FOUND-004 (do not start without approval)

Establish environment-variable naming/validation conventions and safe example files as specified in `docs/DEVELOPMENT_ROADMAP.md`. Do not commit secrets, real environment values or credentials. Preserve one-chunk-at-a-time delivery and inspect the latest handoff before editing.

Wait for explicit user approval before starting FOUND-004.

FOUND-003 establishes shared compiler conventions only. Application-specific TypeScript configs, application code, app tests, linting, persistent CI, security checks and deployment remain future work.

## Engineering rules

- Make actual repository changes using the connected GitHub tools.
- Inspect before editing; preserve existing work.
- Work on exactly one small chunk.
- Do not implement the frontend, backend, authentication, database schema or feature functionality during the current foundation chunks unless the approved scope requires it.
- Do not add dependencies merely for future use.
- Never claim tests or commands passed unless they ran.
- Prefer focused commits; never force-push or rewrite history.
- Update this in-repository continuation prompt after every chunk.
- Stop after FOUND-003 is complete and wait for approval before FOUND-004.
