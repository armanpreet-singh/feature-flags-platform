# Project Architecture

Last updated: 2026-11-19  
Status: Initial assessment and target architecture proposal. The target architecture is not implemented yet.

## 1. Architectural goals

Build a maintainable feature flag and experimentation platform that supports multiple organizations, projects and environments; secure flag management; deterministic evaluation; gradual rollouts; user targeting; SDK integration; real-time updates; event analytics; experimentation; auditability; and operational monitoring.

The system should be suitable as a serious full-stack engineering portfolio project. Reliability, tenant isolation, observability and verifiable engineering practices take priority over implementing a large feature surface quickly.

## 2. Current repository facts

The `main` branch after the FOUND-002 partial setup contains the original specification and prompt, project documentation, and the following root workspace files:

```text
.
├── README.md
├── Starting_prompt.md
├── new_GPT+_session.md
├── package.json
├── pnpm-workspace.yaml
└── docs/
```

The root package is private, pins pnpm 12.21.0, and declares Node.js `>=26.13.1 <27`. The workspace globs are `apps/*` and `packages/*`. The lockfile has not yet been generated because pnpm could not be downloaded in the available environment.

There is still no application source, frontend or backend framework, app-level package manifest, TypeScript config, database schema, migrations, tests, CI workflow, Docker configuration or deployment configuration. The repository remains a planning and tooling-baseline project, not a partially functioning feature flag service.

## 3. Target system shape

Adopt a **modular monolith**, not microservices.

- **Web application:** Next.js App Router, React and TypeScript. It provides the team dashboard and communicates with the API over REST.
- **API application:** NestJS with Fastify as the HTTP adapter. Keep domain logic in cohesive NestJS modules and avoid putting business rules in controllers.
- **Persistence:** PostgreSQL accessed through Prisma. Schema constraints, indexes and migrations are part of the design, not optional cleanup.
- **Shared contracts:** add a small shared package only for request/response schemas or types that must be shared. Do not force all code into a generic shared package.
- **SDK:** publishable TypeScript SDK introduced after the evaluation API contract is stable.
- **Real time:** Server-Sent Events (SSE) for one-way configuration updates. Add WebSockets only when bidirectional communication is justified.
- **Background processing:** Redis and BullMQ are deferred until event aggregation or another concrete workload needs a queue.
- **Observability:** structured logs first; metrics and OpenTelemetry as operational requirements emerge.

The web and API may be deployed as separate processes, but the backend begins as one modular application with clear boundaries. Separate deployability does not require distributed microservices.

## 4. Proposed repository layout

This is a target layout, not a current tree:

```text
.
├── apps/
│   ├── web/
│   │   ├── app/                  # Next.js routes/layouts
│   │   ├── components/
│   │   └── lib/
│   └── api/
│       ├── src/
│       │   ├── modules/
│       │   │   ├── auth/
│       │   │   ├── organizations/
│       │   │   ├── projects/
│       │   │   ├── environments/
│       │   │   ├── flags/
│       │   │   ├── evaluation/
│       │   │   ├── targeting/
│       │   │   ├── segments/
│       │   │   ├── analytics/
│       │   │   ├── experiments/
│       │   │   └── audit/
│       │   └── main.ts
│       └── prisma/
│           ├── schema.prisma
│           └── migrations/
├── packages/                    # workspace glob declared; no packages created yet
│   ├── contracts/                # only when shared contracts are needed
│   └── sdk/                      # introduced after evaluation API stabilizes
├── docs/
├── .github/workflows/
├── package.json
├── pnpm-workspace.yaml
└── README.md
```

Do not create all these directories in one scaffold task. Add each boundary when a corresponding chunk needs it. Keep the Prisma schema close to the API initially; extract a database package only if a concrete reuse or deployment constraint emerges.

## 5. Backend module responsibilities

| Module | Responsibility |
|---|---|
| Auth | Validate identity/session credentials and expose authenticated principal context |
| Organizations | Organization lifecycle and membership |
| Projects | Projects owned by organizations |
| Environments | Environment lifecycle and scoped configuration |
| Flags | Flag metadata and environment-specific configuration |
| Evaluation | Deterministic evaluation and default/fallback behavior |
| Targeting / Segments | Attribute predicates, rule priority and reusable audiences |
| Analytics | Evaluation/exposure event ingestion and aggregation |
| Experiments | Variants, allocation, assignment and experiment analysis |
| Audit | Actor, timestamp, action and before/after change history |

Cross-cutting authorization and tenant-scope checks must be applied consistently. A module boundary is not a substitute for access control.

## 6. Data and tenancy principles

The initial relational model is expected to include organizations, memberships, projects, environments and flags. The exact schema is deliberately deferred to the relevant design and implementation chunks.

Principles:
- Tenant-owned records must have explicit ownership/parent relationships.
- Enforce uniqueness at the correct scope with database constraints (for example, a flag key within a project/environment scope as finalized by the schema design).
- Use foreign keys and indexes for common lookup and tenant-scoped access paths.
- Use transactions for multi-record management changes.
- Derive the authorized tenant context from the authenticated principal and verified membership, not from untrusted request fields.
- Add audit records for sensitive management mutations.
- Keep SDK/evaluation credentials distinct from interactive management credentials; store only appropriate credential hashes where secret verification is required.
- Never commit secrets or real environment values.

## 7. API and evaluation flow

### Management API
The dashboard sends authenticated REST requests to NestJS. Controllers should:
1. Parse and validate input at the boundary.
2. Establish authenticated principal and organization context.
3. Authorize the operation and tenant scope.
4. Call an application/domain service.
5. Return a stable, documented response contract.

### Evaluation API
An SDK sends a flag key, environment-scoped credential and user context to a dedicated evaluation API. The service resolves the environment, fetches the relevant flag configuration, evaluates rules deterministically, and returns the value plus evaluation metadata. The endpoint must have explicit safe defaults, credential scope, validation and rate limits. Detailed semantics and caching are designed in the evaluation chunks.

### Real-time updates
When configuration changes, clients with an authorized SSE subscription receive a refresh/update notification. Reconnection and authorization behavior must be designed and tested. Do not add Redis pub/sub until multi-instance delivery or a concrete scaling constraint requires it.

## 8. Authentication and authorization

The specification allows Clerk **or** Better Auth. No provider is configured. Select one in a dedicated chunk after comparing integration fit, local development, deployment constraints and how the API will verify tokens/sessions.

Regardless of provider:
- The API must verify identity/session credentials server-side.
- Organization membership and roles must be checked for every management operation.
- Tenant-scoped reads and writes must be enforced in service/data access paths.
- Public SDK credentials must be environment-scoped and limited to evaluation operations.
- Administrative credentials must never be exposed to browser bundles or SDK clients.

## 9. Frontend principles

Use Next.js App Router and keep server-side data access and client-side interactions explicit. Use reusable components, typed API clients and schema-backed forms. React Hook Form and Zod are target choices from the project brief. shadcn/ui and Tailwind should support a consistent design system rather than creating a custom component framework.

Protected UI routes improve user experience but do not replace backend authorization.

## 10. Testing strategy

Introduce tests with the code they protect:
- Unit tests for pure domain rules, flag evaluation and stable bucketing.
- API/integration tests for validation, authorization, tenancy and persistence behavior.
- React Testing Library for important form and component interactions.
- Playwright for high-value user flows after the application exists.
- Contract tests for the SDK and evaluation API when the contract stabilizes.

Test isolation must not rely on production data. Add tests for negative authorization paths and boundary conditions, not only happy paths.

## 11. Security and reliability baseline

Security is cross-cutting from the first executable feature:
- Validate input at API boundaries.
- Enforce authentication, authorization and tenant isolation server-side.
- Apply least privilege to credentials.
- Rate-limit public evaluation and event-ingestion endpoints as appropriate.
- Use secure secret handling and environment variables.
- Treat audit history as append-oriented evidence.
- Add explicit timeouts, error handling and safe defaults.
- Avoid logging secrets or sensitive user attributes.
- Define migration and rollback practices before production deployment.

## 12. Deployment and operations

Deployment provider and topology remain undecided. First establish a reproducible local environment, CI checks, migration workflow, health checks and structured logging. Add Docker Compose for local dependencies when the database setup chunk requires it. Add production containers and hosted deployment only after build, test, configuration and migration behavior are understood.

Do not describe the platform as production-ready until automated tests, security checks, operational documentation, deployment evidence and recovery considerations have been demonstrated.

## 13. Architecture decisions still open

See [DECISIONS.md](DECISIONS.md). In particular: package manager and Node.js version, exact workspace package boundaries, authentication provider, hosting target, and the point at which asynchronous infrastructure is justified.
