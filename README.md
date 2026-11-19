# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FOUND-001, FOUND-002 and FOUND-003 complete.** The root workspace, pinned Node.js/pnpm baseline, lockfile and strict TypeScript baseline are committed and verified on GitHub Actions. Application implementation has not started.

The repository contains a private root `package.json` requiring Node.js 26.13.1+ and pinning pnpm 12.21.0, `pnpm-workspace.yaml` for `apps/*` and `packages/*`, and a committed `pnpm-lock.yaml`. TypeScript 7.0.2 is pinned as a development dependency. Shared strict compiler options live in `tsconfig.base.json`; `pnpm typecheck` runs a compile-only smoke check through `tsconfig.json`. The workspace and TypeScript checks both passed on GitHub Actions using Node.js 26.13.1 and pnpm 12.21.0. Their one-time bootstrap workflows were removed after use; no persistent CI workflow is configured. There is still no executable frontend or backend, database schema, application test suite or deployment configuration. Do not interpret the product objective as functionality that already exists.

## Development documentation

- [Development handoff](docs/DEVELOPMENT_HANDOFF.md) — authoritative continuation state, completed chunks and the next task.
- [Project architecture](docs/PROJECT_ARCHITECTURE.md) — observed repository state and proposed system boundaries.
- [Development roadmap](docs/DEVELOPMENT_ROADMAP.md) — phased implementation sequence.
- [Architecture decisions](docs/DECISIONS.md) — accepted constraints, provisional choices and open decisions.
- [Known issues and gaps](docs/KNOWN_ISSUES.md) — current blockers, risks and verification limitations.
- [Original project specification](Starting_prompt.md) — full requirements and engineering rules.
- [Next-session continuation prompt](new_GPT+_session.md) — maintained in the repository after each development chunk.

## Development workflow

Work in one small, independently reviewable chunk at a time. Inspect the latest handoff before changing code, preserve existing work, run the relevant checks, record evidence and update the handoff. Prefer one focused Git commit per completed chunk. Stop after each chunk and wait for approval before continuing.

The next planned task is **FOUND-004 — Establish environment-variable conventions and safe example files**. It has not started and is pending user approval. See the handoff and in-repository continuation prompt.
