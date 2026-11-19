# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FOUND-001 and FOUND-002 complete.** The root workspace, pinned Node.js/pnpm baseline and lockfile are committed. The exact toolchain and install checks passed on a GitHub Actions runner. Application implementation has not started.

The repository contains a private root `package.json` requiring Node.js 26.13.1+ and pinning pnpm 12.21.0, `pnpm-workspace.yaml` for `apps/*` and `packages/*`, and a generated `pnpm-lock.yaml`. Verification used Node.js 26.13.1, npm 11.20.0 and pnpm 12.21.0 on GitHub Actions. Lockfile generation, frozen-lockfile installation and workspace listing all succeeded. The one-time bootstrap workflow was removed after use; no persistent CI workflow is configured. There is still no executable frontend or backend, database schema, application test suite or deployment configuration. Do not interpret the product objective as functionality that already exists.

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

The next planned task is **FOUND-003 — Configure the strict TypeScript baseline**. It has not started and is pending user approval. See the handoff and in-repository continuation prompt.
