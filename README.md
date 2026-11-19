# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FOUND-001 through FOUND-006 complete.** The root workspace, pinned Node.js/pnpm baseline, lockfile, strict TypeScript baseline, environment-variable conventions, local PostgreSQL development environment and persistent baseline CI workflow are committed. Application implementation has not started.

The repository contains a private root `package.json` requiring Node.js 26.13.1+ and pinning pnpm 12.21.0, `pnpm-workspace.yaml` for `apps/*` and `packages/*`, and a committed `pnpm-lock.yaml`. TypeScript 7.0.2 is pinned as a development dependency. Shared strict compiler options live in `tsconfig.base.json`; `pnpm typecheck` runs a compile-only smoke check through `tsconfig.json`. The workspace and TypeScript checks passed on GitHub Actions using Node.js 26.13.1 and pnpm 12.21.0. A persistent GitHub Actions workflow now runs on pushes to `main` and pull requests; it verifies the exact toolchain, frozen installation, `pnpm typecheck`, and local Compose configuration. Its first run passed: [CI run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376). The repository also has a root .gitignore that excludes local .env and .env.* files while allowing .env.example. That example contains only a placeholder for the future API DATABASE_URL; no application currently reads it. docs/ENVIRONMENT_VARIABLES.md documents naming, ownership, secret handling and the fail-fast validation strategy. Runtime environment parsing is deferred until the applications exist. A local PostgreSQL 18.7 service is available through Docker Compose, with loopback-only port binding, a health check and a named persistent volume. No Prisma schema, migrations or application code exist yet. There is still no executable frontend or backend, application unit/integration test suite, lint configuration or deployment configuration. The CI workflow checks only the tooling and configuration that currently exist; it does not claim application test or build coverage. Do not interpret the product objective as functionality that already exists.

## Development documentation

- [Development handoff](docs/DEVELOPMENT_HANDOFF.md) — authoritative continuation state, completed chunks and the next task.
- [Project architecture](docs/PROJECT_ARCHITECTURE.md) — observed repository state and proposed system boundaries.
- [Development roadmap](docs/DEVELOPMENT_ROADMAP.md) — phased implementation sequence.
- [Architecture decisions](docs/DECISIONS.md) — accepted constraints, provisional choices and open decisions.
- [Environment variables](docs/ENVIRONMENT_VARIABLES.md) — naming, safe local examples, secret handling, PostgreSQL lifecycle and runtime validation strategy.
- [Known issues and gaps](docs/KNOWN_ISSUES.md) — current blockers, risks and verification limitations.
- [Original project specification](Starting_prompt.md) — full requirements and engineering rules.
- [Next-session continuation prompt](new_GPT+_session.md) — maintained in the repository after each development chunk.

## Local development database

Prerequisites: Docker Engine and the Docker Compose plugin.

```sh
cp .env.example .env
# Replace POSTGRES_PASSWORD in .env with a local-only password.
docker compose -f docker-compose.yml config --quiet
docker compose -f docker-compose.yml up --detach --wait
docker compose -f docker-compose.yml ps
```

Verify a real SQL connection:

```sh
docker compose -f docker-compose.yml exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql --host 127.0.0.1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align --command "SELECT 1;"'
```

Stop while preserving database data with `docker compose -f docker-compose.yml down`. To intentionally erase all local data, use `docker compose -f docker-compose.yml down --volumes`. See [environment variables and database lifecycle](docs/ENVIRONMENT_VARIABLES.md) for the full instructions and credential-reset behavior.

## Development workflow

Work in one small, independently reviewable chunk at a time. Inspect the latest handoff before changing code, preserve existing work, run the relevant checks, record evidence and update the handoff. Prefer one focused Git commit per completed chunk. Stop after each chunk and wait for approval before continuing.

The next planned task is **FOUND-007 — Scaffold the minimal web and API applications**. It is not started and is pending user approval. See the handoff and in-repository continuation prompt.
