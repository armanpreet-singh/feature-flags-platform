# Project Architecture

Last updated: 2026-11-20  
Status: FOUND-007, AUTH-001 through AUTH-008 and ORG-001 provide the Next.js/NestJS/Fastify shells, Better Auth identity/organization ownership, API JWT verification, protected auth routes, profile/session lifecycle and canonical organization/membership model. ORG-002 adds Prisma-managed `public.project`; PR #15 merged as `8015ff6b86ec75e1d849a7c6b6fcbe7144f84fe9`, with final PR CI [#44589888963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44589888963) and post-merge CI [#44590253961](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44590253961) passing. ORG-003 adds Prisma-managed `public.environment` under projects and an organization-scoped EnvironmentService; implementation PR #16 CI [#44693334209](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44693334209) passed on its current code head, with final docs PR CI and merge verification pending. Prisma owns only the `public` product schema; Better Auth remains authoritative for `auth.organization`. Project/environment HTTP controllers, membership authorization, RBAC and tenant-wide enforcement remain unimplemented.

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
│   │   │   ├── api/auth/[...all]/route.ts
│   │   │   ├── sign-in/page.tsx
│   │   │   ├── sign-up/page.tsx
│   │   │   ├── profile/page.tsx
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── components/{auth-form.tsx,sign-out-button.tsx}
│   │   ├── lib/{auth-client.ts,auth-config.ts,auth-environment.ts,auth-form-validation.ts,auth-methods.ts,auth.ts,current-principal.ts,principal-mapping.ts}
│   │   ├── migrations/0001_organization_membership_constraints.sql\n│   │   ├── tooling/{apply-organization-constraints.mjs,auth-environment.test.mjs,auth-entry-points.test.mjs,auth-flow.integration.mjs,principal-mapping.test.mjs}
│   │   ├── next-env.d.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── api/
│       ├── prisma/{schema.prisma,prisma.config.ts,migrations/}
│       ├── src/
│       │   ├── auth/{auth-token-verifier.ts,bearer-auth.guard.ts}
│       │   ├── config/environment.ts
│       │   ├── prisma/prisma.service.ts
│       │   ├── projects/project.service.ts
│       │   ├── environments/environment.service.ts
│       │   ├── app.controller.ts
│       │   ├── app.module.ts
│       │   └── main.ts
│       ├── tooling/{auth-environment.test.mjs,auth-token-verifier.test.mjs,auth-guard-http.test.mjs,project-lifecycle.integration.mjs,environment-lifecycle.integration.mjs}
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

The web app has Better Auth email/password entry pages and a server-rendered `/profile` route. The profile route calls the server-only `getCurrentPrincipal()` cookie-session resolver, redirects anonymous requests to `/sign-in`, and renders only allowlisted `ApplicationPrincipal` profile context. `SignOutButton` calls the Better Auth React client's sign-out method and returns the user to sign-in only after success. The API is a minimal NestJS application using Fastify with a reusable Better Auth EdDSA/JWKS verifier. AUTH-007 adds a dependency-injected `BearerAuthGuard` and protects GET `/auth/me`; GET `/health` remains public. CI verifies profile rendering, anonymous redirection and persisted session revocation through the real Next.js server as well as the Fastify guard path. AUTH-006 adds pinned CLI migration and schema-check scripts; the schema migration and account/session/JWT flow pass against disposable PostgreSQL. The persistent developer Compose database is not migrated automatically. Prisma now owns `public.project` and `public.environment` with checked-in migrations and internal lifecycle services; project/environment HTTP controllers, flag evaluation, SDK, analytics and experiments do not exist.

## 3. Shared TypeScript and app compiler conventions

Environment-neutral strictness options remain in tsconfig.base.json: strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride, noFallthroughCasesInSwitch, noImplicitReturns, forceConsistentCasingInFileNames and skipLibCheck.

- Root development tooling pins TypeScript 7.0.2; the root smoke config uses NodeNext/ES2022, emits no files and compiles tooling/typecheck-smoke.ts.
- Both apps extend the shared base but choose runtime-specific compiler options.
- Web uses bundler module resolution and Next's plugin. API uses NodeNext, decorators and metadata emission for Nest.
- Each app aliases typescript to npm:@typescript/typescript6@6.0.2 and invokes tsc6. This isolates the TypeScript 6 compiler API required by the current Next.js integration and Nest 12 schematics while preserving the established TypeScript 7 root baseline. The framework compatibility arrangement and actual typechecks/builds were verified in FOUND-007.

The TypeScript handbook recommends selecting module settings per runtime/bundler: [compiler option guidance](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options). Current integration references: [Next.js TypeScript compiler API discussion](https://github.com/vercel/next.js/discussions/95633) and [NestJS migration guide](https://docs.nestjs.com/migration-guide).

## 4. Persistent CI

.github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read permissions. Checkout and Node setup actions are pinned to reviewed commit SHAs. The workflow verifies Node.js 26.13.1 and pnpm 12.21.0, performs a frozen install, provisions disposable PostgreSQL 18.7, runs Better Auth core/JWT/Organization schema migration, applies the custom membership uniqueness/index migration, checks the generated schema, and executes live account/session/organization-membership/JWT/JWKS behavior, then runs root and app typechecks, focused web/API auth tests, both builds, HTTP smoke coverage for the NestJS guard and Next.js profile/session/sign-out lifecycle, and Compose validation. Broader browser coverage, lint configuration, security scanning and deployment verification remain outstanding.

The first complete application check exposed a working-directory error in the smoke script; it was corrected. The final persistent PR run passed: [CI run #44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619). The squash-merged main push also passed: [CI run #44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448).

## 5. Environment and local database configuration

Environment naming, ownership and secret policies are documented in [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

- The root .env.example is for Docker Compose PostgreSQL initialization.
- apps/api/.env.example documents `DATABASE_URL` for Prisma-owned public product tables, PORT=4000 and required `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL`; copy it to apps/api/.env and keep auth values aligned with the web Better Auth origin and audience. The API requires database and JWT/JWKS values before startup.
- apps/api/src/config/environment.ts uses Zod to parse PORT as an integer in the inclusive range 1–65535. Invalid values fail startup with a field-level error that does not echo the supplied value.
- Better Auth in the web app consumes `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_DATABASE_URL` and `AUTH_JWT_AUDIENCE`. Its runtime and pinned CLI share `apps/web/lib/auth-config.ts`; `auth:migrate` applies the built-in Kysely schema to PostgreSQL schema `auth`, and `auth:check-schema` validates the configured schema without modifying it. See [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) for safe local instructions.
- The API consumes `DATABASE_URL` for Prisma 7.10.1 and `@prisma/adapter-pg`; `apps/api/prisma.config.ts` loads it for CLI operations. Prisma schema lists only `public` and manages `public.project` and `public.environment`; it intentionally does not model or migrate Better Auth's externally owned `auth` schema. The project SQL migration creates an FK from `public.project.organization_id` to `auth.organization.id`, with `ON DELETE RESTRICT` and `ON UPDATE CASCADE`. The environment migration creates an FK from `public.environment.project_id` to `public.project.id`, also with `ON DELETE RESTRICT` and `ON UPDATE CASCADE`. CI applies Better Auth schema and ORG-001 constraints first, generates Prisma Client and applies the project/environment migrations against the same disposable PostgreSQL service.
- Never expose secrets to browser bundles or log their values.

The root docker-compose.yml pins postgres:18.7-bookworm, binds host port 5432 to loopback, checks readiness with pg_isready and persists to the named postgres_data volume at /var/lib/postgresql. Compose config, healthy startup, authenticated SQL and data persistence were previously verified in [run #7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502). The auth integration CI starts its own disposable PostgreSQL 18.7 service. It does not mount or mutate the persistent developer Compose volume; the Compose service is also validated separately.

## 6. Current application scaffolds

### Web — apps/web

Next.js 16.4.6 App Router with React/React DOM 19.3.1. The app contains a root layout, homepage, Better Auth email/password pages and a server-rendered `/profile` route. The profile route requires a valid Better Auth cookie session, redirects anonymous requests to `/sign-in`, and renders only allowlisted name/email/email-verification context. The sign-out control revokes the current browser session through the Better Auth client and navigates after success. It listens on 127.0.0.1:3000 by default. There is no dashboard or feature-flag product functionality.

### API — apps/api

NestJS 12.5.1 using @nestjs/platform-fastify. The API listens on 127.0.0.1:4000 by default. GET `/health` is public and returns `{ status: "ok" }`; GET `/auth/me` is protected by `BearerAuthGuard` and returns the subject-only `ApplicationPrincipal` after bearer JWT verification. Prisma 7.10.1 uses the `@prisma/adapter-pg` driver adapter to connect to `DATABASE_URL`; `PrismaService` manages the client lifecycle. `ProjectService` provides validated create/list/get/update/soft-archive operations scoped by a trusted organization ID. `EnvironmentService` provides create/list/get/update/soft-archive operations scoped through both the parent project ID and trusted organization ID. Active environment creation/reads/updates require an active parent project; archiving an existing environment remains possible after its parent is archived. There are intentionally no project/environment HTTP controllers yet: future routes must establish verified membership before calling these services. It loads apps/api/.env with dotenv when present. Zod configuration validation executes before the server listens.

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

ORG-001 establishes Better Auth's Organization plugin records in PostgreSQL schema `auth` as the canonical organization/membership model. The `auth.organization` table owns organizations; `auth.member` owns membership and has foreign keys to `auth.organization.id` and `auth.user.id`. The Better Auth user ID remains `ApplicationPrincipal.subject`. A custom SQL migration adds `UNIQUE ("organizationId", "userId")` and a user lookup index because the pinned plugin's default member schema does not declare pair uniqueness. No duplicate public user, organization or membership tables are created.

ORG-002 adds Prisma 7.10.1-managed `public.project`; each project stores `organization_id TEXT` and has an FK to `auth.organization.id` with `ON DELETE RESTRICT`. Project slugs are unique per organization; archived project slugs remain reserved.

ORG-003 adds Prisma-managed `public.environment` with `project_id UUID` FK to `public.project.id` using `ON DELETE RESTRICT`; environment keys are unique within a project and remain reserved after archive. Environment names and keys have PostgreSQL checks. `EnvironmentService` applies parent-project and trusted-organization predicates on every operation; active environment creation/reads/updates are unavailable under an archived project, while a child may still be archived after its parent is archived. Projects and environments are soft-archived; no hard delete or restore API is exposed.

Neither project nor environment lifecycle has an HTTP controller yet. The services require trusted organization context but do not independently prove membership. Any management controller must derive actor identity from verified `ApplicationPrincipal.subject`, query canonical `auth.member` membership and apply product roles before using these services. Active-organization session context or any client-supplied organization/project/environment identifier is not membership evidence; do not claim tenant authorization until ORG-004/ORG-005.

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

Better Auth 1.7.25 is the selected authentication provider; Clerk is not installed. The Next.js 16 App Router hosts the Better Auth handler at `/api/auth/[...all]` and uses PostgreSQL/Kysely with a dedicated schema name `auth`. AUTH-006 exposes one shared configuration module to the app and CLI, pins `auth@1.7.25` to match the runtime, and provides migration plus read-only schema-check commands. Both have passed in disposable PostgreSQL 18.7 CI. ORG-001 adds `auth:apply-organization-constraints` between schema migration and check to install composite membership uniqueness and a reverse user lookup index. The developer-managed Compose database must be migrated explicitly using `auth:migrate`, `auth:apply-organization-constraints`, then `auth:check-schema`; it is not changed by CI.

AUTH-003 defines the provider-neutral `ApplicationPrincipal` contract and a server-only web cookie-session resolver. AUTH-004 adds the API-side `jose` verifier for Better Auth EdDSA JWTs through the remote JWKS endpoint. It validates signature, key ID, issuer, audience, expiry, `iat` and `sub`, and maps only verified `sub` to the principal subject.

AUTH-005 enables the Better Auth email/password provider and adds `/sign-up` and `/sign-in` pages. Registration uses a 12–128 character password policy, disables automatic sign-in to reduce account-enumeration signals, and does not require email verification until a transactional sender exists. The browser form calls Better Auth's client endpoints through the Next.js handler. AUTH-006 has verified real account creation, PostgreSQL persistence, sign-in, cookie-session retrieval, JWT/JWKS issuance, stored signing keys and the existing API verifier in CI. The test database is disposable; local operators must run the migration and schema-check commands against their own `AUTH_DATABASE_URL`.

AUTH-007 wires the existing API verifier into a dependency-injected NestJS `BearerAuthGuard`. It accepts one `Authorization: Bearer <JWT>` credential, attaches the `ApplicationPrincipal` only after signature and claim validation, and rejects missing or invalid tokens with HTTP 401. GET `/auth/me` returns only `{ subject }`; GET `/health` remains public. AUTH-008 adds a distinct web cookie-session path: `/profile` calls the server-only `getCurrentPrincipal()`, redirects anonymous requests to `/sign-in`, and displays only `displayName`, `email` and `emailVerified`. Sign-out uses the Better Auth client and is tested to delete the persisted session and invalidate the old cookie. ORG-001 enables the server-side Better Auth Organization plugin with `allowUserToCreateOrganization: false` and `disableOrganizationDeletion: true`. Its `organization` and `member` tables are authoritative in `auth`; the member's `userId` is the Better Auth user ID, not a second application user record. A DB uniqueness constraint prevents duplicate user/organization pairs, and userId is separately indexed. Integration tests confirm `/organization/create` returns 403 and `/organization/delete` returns 404 while the row remains. The plugin's `activeOrganizationId` session value is only UI/session selection context and is not membership evidence. The API JWT stays subject-only and does not include organization IDs or roles. No project/environment permissions, RBAC guards, custom product-domain management controller/service or tenant query enforcement is implemented. The Better Auth plugin's own endpoints are mounted, but their existence is not a substitute for product-domain authorization. Every later management operation must independently query authoritative membership and authorize project/environment ownership; a client-supplied organization ID is never proof of authorization.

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
