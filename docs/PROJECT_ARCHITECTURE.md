# Project Architecture

Last updated: 2026-11-19  
Status: FOUND-007 through AUTH-003 establish the minimal Next.js/NestJS/Fastify shells, Better Auth server configuration, a shared provider-neutral application principal and a web cookie-session resolver. Full sign-in, auth migrations, API bearer-token verification, authorization and product domain functionality remain unimplemented.

## 1. Architectural goals

Build a maintainable feature flag and experimentation platform that supports multiple organizations, projects and environments; secure flag management; deterministic evaluation; gradual rollouts; user targeting; SDK integration; real-time updates; event analytics; experimentation; auditability; and operational monitoring.

Reliability, tenant isolation, observability and verifiable engineering practices take priority over implementing a large feature surface quickly.

## 2. Current repository snapshot

The main repository has the root workspace, local PostgreSQL Compose service, the minimal applications and persistent CI. The original Starting_prompt.md remains the specification.

~~~text
.
├── .env.example
├── .gitignore
├── README.md
├── Starting_prompt.md
├── new_GPT+_session.md
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json
├── tsconfig.json
├── apps/
│   ├── web/
│   │   ├── app/
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── next-env.d.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── api/
│       ├── src/
│       │   ├── config/environment.ts
│       │   ├── app.controller.ts
│       │   ├── app.module.ts
│       │   └── main.ts
│       ├── .env.example
│       ├── nest-cli.json
│       ├── package.json
│       ├── tsconfig.json
│       └── tsconfig.build.json
├── tooling/
│   ├── typecheck-smoke.ts
│   └── smoke-apps.sh
├── .github/
│   └── workflows/ci.yml
└── docs/
    ├── DECISIONS.md
    ├── DEVELOPMENT_HANDOFF.md
    ├── DEVELOPMENT_ROADMAP.md
    ├── ENVIRONMENT_VARIABLES.md
    ├── KNOWN_ISSUES.md
    └── PROJECT_ARCHITECTURE.md
~~~

The root package is private, pins pnpm 12.21.0, requires Node.js >=26.13.1 <27, pins TypeScript 7.0.2 and exposes workspace scripts. The workspace globs remain apps/* and packages/*; no shared package has been introduced. The root tsconfig.json remains a compile-only strictness smoke project.

The web app is a minimal Next.js App Router shell. The API is a minimal NestJS application using Fastify. No Prisma schema/client/migrations, authentication provider, domain modules, flag evaluation, SDK, analytics, experiments or application persistence code exists. Local PostgreSQL is infrastructure only; the API is not connected to it.

## 3. Shared TypeScript and app compiler conventions

Environment-neutral strictness options remain in tsconfig.base.json: strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride, noFallthroughCasesInSwitch, noImplicitReturns, forceConsistentCasingInFileNames and skipLibCheck.

- Root development tooling pins TypeScript 7.0.2; the root smoke config uses NodeNext/ES2022, emits no files and compiles tooling/typecheck-smoke.ts.
- Both apps extend the shared base but choose runtime-specific compiler options.
- Web uses bundler module resolution and Next's plugin. API uses NodeNext, decorators and metadata emission for Nest.
- Each app aliases typescript to npm:@typescript/typescript6@6.0.2 and invokes tsc6. This isolates the TypeScript 6 compiler API required by the current Next.js integration and Nest 12 schematics while preserving the established TypeScript 7 root baseline. The framework compatibility arrangement and actual typechecks/builds were verified in FOUND-007.

The TypeScript handbook recommends selecting module settings per runtime/bundler: [compiler option guidance](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options). Current integration references: [Next.js TypeScript compiler API discussion](https://github.com/vercel/next.js/discussions/95633) and [NestJS migration guide](https://docs.nestjs.com/migration-guide).

## 4. Persistent CI

.github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read permissions. Checkout and Node setup actions are pinned to reviewed commit SHAs. The workflow verifies Node.js 26.13.1 and pnpm 12.21.0, performs a frozen install, runs root and app typechecks, builds both applications, runs API configuration and live HTTP smoke checks, and validates local Compose configuration. It does not start PostgreSQL and does not claim unit/integration test, lint, browser automation, security scanning or deployment coverage.

The first complete application check exposed a working-directory error in the smoke script; it was corrected. The final persistent PR run passed: [CI run #44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619). The squash-merged main push also passed: [CI run #44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448).

## 5. Environment and local database configuration

Environment naming, ownership and secret policies are documented in [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

- The root .env.example is for Docker Compose PostgreSQL initialization.
- apps/api/.env.example documents PORT=4000 plus required `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL`; copy it to apps/api/.env and keep the values aligned with the web Better Auth origin and audience. The API defaults PORT to 4000 but requires the JWT/JWKS values before startup.
- apps/api/src/config/environment.ts uses Zod to parse PORT as an integer in the inclusive range 1–65535. Invalid values fail startup with a field-level error that does not echo the supplied value.
- The web app currently consumes no environment variables.
- The future API DATABASE_URL remains in the root example for the intended database integration; no current application reads it.
- Never expose secrets to browser bundles or log their values.

The root docker-compose.yml pins postgres:18.7-bookworm, binds host port 5432 to loopback, checks readiness with pg_isready and persists to the named postgres_data volume at /var/lib/postgresql. Compose config, healthy startup, authenticated SQL and data persistence were previously verified in [run #7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502). The application CI validates Compose configuration but does not start the database.

## 6. Current application scaffolds

### Web — apps/web

Next.js 16.4.6 App Router with React/React DOM 19.3.1. The current app contains one root layout, one informational homepage and minimal global CSS. It listens on 127.0.0.1:3000 by default. It has no dashboard, navigation, authentication UI, data fetching or feature functionality.

### API — apps/api

NestJS 12.5.1 using @nestjs/platform-fastify. The API listens on 127.0.0.1:4000 by default and currently exposes only GET /health, returning a JSON object with status "ok". It loads apps/api/.env with dotenv when present. Zod configuration validation executes before the server listens.

### Workspace commands

- pnpm dev:web — Next development server.
- pnpm dev:api — Nest watch-mode server.
- pnpm typecheck — root and both app strict TypeScript checks.
- pnpm build — optimized Next.js build followed by Nest build.
- pnpm smoke — checks API port defaults/valid/invalid input, starts the built apps and validates API/web HTTP responses. Run after pnpm build.

These smoke checks are not substitutes for a proper app test suite. Unit/integration tests, a browser test suite and lint configuration remain open work.

## 7. Target system shape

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

## 8. Planned repository layout beyond the scaffold

The existing app directories are the starting points. The following domain-specific directories are future targets, not current files:

~~~text
apps/
├── web/
│   ├── app/                  # dashboard routes/layouts
│   ├── components/
│   └── lib/
└── api/
    ├── src/modules/          # auth, organizations, projects, flags, evaluation, etc.
    └── prisma/               # schema and migrations
packages/
├── contracts/                # only when shared contracts are needed
└── sdk/                       # introduced after evaluation API stabilizes
~~~

Do not create every planned boundary at once. Keep the Prisma schema close to the API initially; extract a database package only if concrete reuse or deployment constraints emerge.

## 9. Backend module responsibilities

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

## 10. Data and tenancy principles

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

## 11. API and evaluation flow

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

## 12. Authentication and authorization

The project selected **Better Auth** as its sole authentication provider in AUTH-002. Clerk is not installed or configured.

The Next.js 16 App Router hosts the Better Auth server at `/api/auth/[...all]`. The server-only configuration uses Better Auth 1.7.25, a PostgreSQL Kysely dialect backed by `pg.Pool`, and a dedicated PostgreSQL schema named `auth`. It also enables the JWT/JWKS plugin with issuer derived from `BETTER_AUTH_URL`, the explicit `AUTH_JWT_AUDIENCE`, a 15-minute token lifetime and an intentionally empty custom user payload (standard JWT claims such as subject, issuer, audience and expiry remain). The normal Better Auth session cookie and API JWT are distinct credential forms.

Runtime configuration is validated before the auth instance is created. `BETTER_AUTH_SECRET` is server-only and must contain at least 32 characters; production auth origins must use HTTPS. Safe placeholders are in `apps/web/.env.example`.

**Persistence boundary:** auth tables belong in the dedicated `auth` PostgreSQL schema. AUTH-002 does not create the schema or run Better Auth migrations; those require a separately approved persistence step. This isolates Better Auth-owned user/session/JWKS records from the future application-domain Prisma schema in `public`, and avoids coupling the current setup to the Prisma adapter's version constraints. The API's planned `DATABASE_URL` remains independent; the web app currently uses `AUTH_DATABASE_URL`.

**Application principal contract (AUTH-003):** `packages/contracts/src/auth/application-principal.ts` defines a provider-neutral `ApplicationPrincipal`. Its required `subject` is the stable Better Auth user ID; optional email, display name and email-verification state are profile context only and must never be used for authorization. `apps/web/lib/current-principal.ts` resolves the current request's cookie-backed session with `auth.api.getSession({ headers: await headers() })`, then maps only the allowlisted fields through `toApplicationPrincipal`. The AUTH-004 API verifier maps a cryptographically verified JWT `sub` to the same `subject`; no email/profile data is added to API JWTs.

The AUTH-004 verifier lives at `apps/api/src/auth/auth-token-verifier.ts` and uses `jose@6.2.17` with the configured remote JWKS URL. Better Auth's signing algorithm is explicitly pinned to EdDSA; the API accepts only EdDSA tokens with a non-empty `kid`, validates the signature and configured issuer/audience, requires `sub`, `exp` and `iat`, and rejects expired or malformed tokens. The verifier maps only the verified `sub` into `ApplicationPrincipal.subject`; it deliberately ignores email, role, organization and all other token claims. Remote JWKS keys are cached for ten minutes; an unknown `kid` causes a refresh subject to a 30-second cooldown, with a five-second fetch timeout. Production issuer and JWKS URLs must use HTTPS and share the Better Auth origin.

This is a reusable verifier boundary, not yet a NestJS guard: no application route is protected, and bearer-token extraction/request-principal injection are reserved for AUTH-006. Every later management operation must check organization membership and project/environment ownership against authoritative records; a client-supplied organization ID is never proof of authorization. Keep management credentials separate from future SDK evaluation keys.

## 13. Frontend principles

Use Next.js App Router and keep server-side data access and client-side interactions explicit. Use reusable components, typed API clients and schema-backed forms. React Hook Form and Zod are target choices from the project brief. shadcn/ui and Tailwind should support a consistent design system rather than creating a custom component framework.

Protected UI routes improve user experience but do not replace backend authorization.

## 14. Testing strategy

Introduce tests with the code they protect:
- Unit tests for pure domain rules, flag evaluation and stable bucketing.
- API/integration tests for validation, authorization, tenancy and persistence behavior.
- React Testing Library for important form and component interactions.
- Playwright for high-value user flows after the application exists.
- Contract tests for the SDK and evaluation API when the contract stabilizes.

Test isolation must not rely on production data. Add tests for negative authorization paths and boundary conditions, not only happy paths.

## 15. Security and reliability baseline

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

## 16. Deployment and operations

Deployment provider and topology remain undecided. First establish a reproducible local environment, CI checks, migration workflow, health checks and structured logging. Add Docker Compose for local dependencies when the database setup chunk requires it. Add production containers and hosted deployment only after build, test, configuration and migration behavior are understood.

Do not describe the platform as production-ready until automated tests, security checks, operational documentation, deployment evidence and recovery considerations have been demonstrated.

## 17. Architecture decisions still open

See [DECISIONS.md](DECISIONS.md). In particular: exact workspace package boundaries, authentication provider, hosting target, and the point at which asynchronous infrastructure is justified. The Node.js 26.13.1 and pnpm 12.21.0 baselines, root TypeScript 7.0.2 and per-app TypeScript 6.0.2 compiler compatibility arrangement have been verified.
