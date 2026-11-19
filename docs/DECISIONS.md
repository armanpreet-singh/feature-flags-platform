# Architecture and Engineering Decisions

Last updated: 2026-11-19

This log distinguishes repository facts, requirements from the project specification, provisional architecture proposals and decisions still needing approval. A target technology listed here is not evidence that it has been installed.

## DEC-001 — Use a modular monolith

- **Status:** Accepted project constraint
- **Context:** The product has multiple domain areas, but no evidence currently justifies distributed services.
- **Decision:** Keep the backend as one modular NestJS application with explicit domain boundaries. Do not introduce microservices, Kafka or Kubernetes without a concrete requirement.
- **Consequences:** Domain modules can be developed and tested independently while avoiding distributed deployment and consistency complexity. The web app remains a separate client application.

## DEC-002 — Use TypeScript across the application

- **Status:** Accepted target requirement; not yet configured
- **Context:** The intended frontend, backend and SDK are TypeScript-based.
- **Decision:** Use TypeScript throughout and enable strict type checking when the foundation is configured.
- **Consequences:** Shared types/contracts may be introduced where useful, but avoid broad shared packages that couple unrelated modules.

## DEC-003 — PostgreSQL and Prisma are the target persistence stack

- **Status:** Accepted target requirement; schema not designed
- **Context:** The platform needs relational organization, project, environment, membership, flag and experiment data with transactions and constraints.
- **Decision:** Use PostgreSQL with Prisma unless repository evidence or a concrete technical constraint later justifies a change.
- **Consequences:** Design tenant ownership, unique constraints, indexes and migrations explicitly. No database schema or migration exists yet.

## DEC-004 — Start real-time delivery with Server-Sent Events

- **Status:** Accepted target requirement; not implemented
- **Context:** Initial real-time behavior is server-to-client configuration refresh notification.
- **Decision:** Start with SSE. Use WebSockets only if a bidirectional requirement is demonstrated.
- **Consequences:** Specify connection authorization, reconnect behavior and stale-configuration handling in LIVE chunks.

## DEC-005 — Defer Redis and BullMQ until required by a concrete workload

- **Status:** Accepted engineering principle
- **Context:** Background jobs and event aggregation are later product capabilities, not prerequisites for the first CRUD/evaluation slice.
- **Decision:** Do not install Redis/BullMQ at project bootstrap. Revisit them when analytics/event processing or another verified workload needs a queue.
- **Consequences:** Keep the initial local environment and dependency surface small.

## DEC-006 — Select exactly one authentication provider in a dedicated chunk

- **Status:** Open
- **Context:** The project specification permits Clerk or Better Auth. Neither is configured in the repository.
- **Decision:** Defer selection until integration requirements, local development, API token/session verification and deployment constraints are assessed. Do not combine providers.
- **Consequences:** Authentication implementation must wait for a documented selection.

## DEC-007 — Use a workspace layout for the web app, API and future SDK

- **Status:** Proposed; exact package manager pending FOUND-002
- **Context:** The target product has distinct web, API and SDK surfaces, while the backend should remain a modular monolith.
- **Decision:** Prefer a simple workspace repository with `apps/web`, `apps/api` and future `packages/sdk`; introduce shared contracts only when they provide real reuse. pnpm is the candidate package manager.
- **Consequences:** FOUND-002 must verify current supported Node.js/pnpm compatibility and record the exact versions before adding manifests. Do not add a task orchestrator without need.

## DEC-008 — Introduce dependencies just in time

- **Status:** Accepted engineering principle
- **Context:** The full desired stack spans frontend, backend, database, authentication, queues, observability and deployment.
- **Decision:** Add a dependency only when its corresponding chunk requires it.
- **Consequences:** Avoid installing Redis, BullMQ, OpenTelemetry, Grafana, Playwright or every UI/testing library at initial bootstrap merely because they appear in the long-term target stack.

## DEC-009 — Use focused commits and persistent handoff documentation

- **Status:** Accepted project requirement
- **Context:** Work spans multiple sessions and must remain reviewable and recoverable from GitHub.
- **Decision:** Prefer one focused commit for each completed chunk. Update `docs/DEVELOPMENT_HANDOFF.md` and the relevant architecture/issue/decision documents before stopping.
- **Consequences:** The repository, not chat history, is the source of truth. Never claim a commit succeeded without GitHub confirmation.

## Decisions to revisit

- Exact Node.js and package-manager versions (FOUND-002).
- Whether pnpm workspace conventions need any additional tooling (FOUND-002/003).
- Clerk versus Better Auth (AUTH).
- Final organization/project/environment and flag configuration schema (ORG/FLAG).
- Evaluation credential format, caching and rate-limit policy (EVAL/SEC).
- Hosting provider and production topology (DEPLOY).
