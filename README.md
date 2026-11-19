# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**Foundation / repository reconnaissance complete. Application implementation has not started.**

The repository currently contains project instructions and planning documents only. There is no executable frontend or backend, dependency manifest, database schema, test suite, CI workflow or deployment configuration yet. Do not interpret the product objective as functionality that already exists.

## Development documentation

- [Development handoff](docs/DEVELOPMENT_HANDOFF.md) — authoritative continuation state, completed chunks and the next task.
- [Project architecture](docs/PROJECT_ARCHITECTURE.md) — observed repository state and proposed system boundaries.
- [Development roadmap](docs/DEVELOPMENT_ROADMAP.md) — phased implementation sequence.
- [Architecture decisions](docs/DECISIONS.md) — accepted constraints, provisional choices and open decisions.
- [Known issues and gaps](docs/KNOWN_ISSUES.md) — current blockers, risks and verification limitations.
- [Original project specification](Starting_prompt.md) — full requirements and engineering rules.
- [Generic session continuation instructions](new_GPT+_session.md).

## Development workflow

Work in one small, independently reviewable chunk at a time. Inspect the latest handoff before changing code, preserve existing work, run the relevant checks, record evidence and update the handoff. Prefer one focused Git commit per completed chunk. Stop after each chunk and wait for approval before continuing.

The next proposed task is **FOUND-002 — Establish the root workspace and package-manager baseline**. See the handoff for its objective and acceptance criteria.
