# Project Architecture

Last updated: 2026-12-05
Status: This document records the platform's implemented architecture and accepted decisions. Per-chunk implementation status is maintained in `DEVELOPMENT_ROADMAP.md`; production release readiness remains BLOCKED with 12 open gates.

## 1. Architectural goals

Build a maintainable feature flag and experimentation platform that supports multiple organizations, projects and environments; secure flag management; deterministic evaluation; gradual rollouts; user targeting; SDK integration; real-time updates; event analytics; experimentation; auditability; and operational monitoring.

Reliability, tenant isolation, observability and verifiable engineering practices take priority over implementing a large feature surface quickly.

## 2. Current repository snapshot

The main repository has the root workspace, a Neon-managed development database, an optional local PostgreSQL Compose fallback, the minimal applications and persistent CI. The original Starting_prompt.md remains the specification.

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
│   │   │   ├── api/organizations/route.ts
│   │   │   ├── organizations/page.tsx
│   │   │   ├── sign-in/page.tsx
│   │   │   ├── sign-up/page.tsx
│   │   │   ├── profile/page.tsx
│   │   │   ├── globals.css
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── components/{auth-form.tsx,sign-out-button.tsx,organization-manager.tsx}
│   │   ├── lib/{auth-client.ts,auth-config.ts,auth-environment.ts,auth-form-validation.ts,auth-methods.ts,auth.ts,current-principal.ts,principal-mapping.ts,organization-input.mjs}
│   │   ├── migrations/0001_organization_membership_constraints.sql\n│   │   ├── tooling/{apply-organization-constraints.mjs,auth-environment.test.mjs,auth-entry-points.test.mjs,auth-flow.integration.mjs,organization-input.test.mjs,principal-mapping.test.mjs}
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
│       │   ├── flags/{feature-flag.service.ts,feature-flags.controller.ts}
│       │   ├── organizations/{membership-authorization.service.ts,organization-permission.guard.ts}
│       │   ├── app.controller.ts
│       │   ├── app.module.ts
│       │   └── main.ts
│       ├── tooling/{auth-environment.test.mjs,auth-token-verifier.test.mjs,auth-guard-http.test.mjs,project-lifecycle.integration.mjs,environment-lifecycle.integration.mjs,organization-authorization.integration.mjs,feature-flags-api.integration.mjs}
│       ├── .env.example
│       ├── nest-cli.json
│       ├── package.json
│       ├── tsconfig.json
│       └── tsconfig.build.json
├── packages/
│   ├── contracts/             # shared auth, evaluation and SDK public contracts
│   └── sdk/
│       ├── src/index.ts       # package entry; type-only until SDK-003/004
│       ├── package.json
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

The root package is private, pins pnpm 12.21.0, requires Node.js >=26.13.1 <27, pins TypeScript 7.0.2 and exposes workspace scripts. The workspace globs remain apps/* and packages/*. The shared `packages/contracts` package exposes type-only auth, evaluation and SDK contract entry points. The new `packages/sdk` package exposes the SDK-001 types through a package entry and has a strict NodeNext build that emits ESM and declaration output; runtime initialization/evaluation are not yet implemented. The SDK scaffold remains private while its declarations reference the private contracts workspace. The root tsconfig.json remains a compile-only strictness smoke project and checks the consumer-facing types.

The web app has Better Auth email/password pages, a server-rendered `/profile`, sign-out and `/accept-invitation`. Invitation acceptance is restricted to the verified invited account; unverified signed-in users can request a verification link and return to the invitation. Sign-in/sign-up callbacks are sanitized to same-origin paths. The `/organizations` page lists bounded pending invitation rows for the active organization and supports permission-checked cancellation (ORG-009). ORG-010 adds a same-origin, server-authenticated re-send route with a 1 KiB body cap and five-second body-read deadline. It locks and reuses an existing unexpired pending invitation, checks `invitation:create` before invitation lookup and rechecks after the row lock, applies a one-hour per-invitation HMAC-SHA-256 provider idempotency generation and fixed-window per-user process-local request/provider quotas, and extends expiry only after provider acceptance; failures preserve the pending row/expiry. Local resend-expiry receipts survive stale prop refreshes and partial (100-row) invitation lists. The row lock is held across the bounded 10-second provider request to serialize cancellation/acceptance; this can delay those operations and remains a scale-up concern until a durable claim/outbox flow replaces it. The quotas and in-process generation receipts are best-effort per process; the application has no local pre-auth/IP limiter, so trusted ingress per-IP throttling and a proxy-injected secret ingress header (with client-supplied copies stripped) are required for real Resend mode; shared multi-replica quota/generation state remains a scale-up requirement. A three-second auth dependency deadline with an eight-operation semaphore bounds outstanding non-abortable session/permission calls. The server-side Resend adapter remains disabled until a verified sender and protected key are configured. The API is NestJS/Fastify with the Better Auth EdDSA/JWKS bearer verifier; `/auth/me` is protected and `/health` remains public. ORG-004 provides membership/permission guards; ORG-005 makes service operations enforce canonical `auth.member` membership and tenant scope; ORG-007 exposes nested project/environment REST lifecycle routes that apply those guards and delegate to the services. The developer Compose DB is not automatically migrated.

## 3. Shared TypeScript and app compiler conventions

Environment-neutral strictness options remain in tsconfig.base.json: strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride, noFallthroughCasesInSwitch, noImplicitReturns, forceConsistentCasingInFileNames and skipLibCheck.

- Root development tooling pins TypeScript 7.0.2; the root smoke config uses NodeNext/ES2022, emits no files and compiles tooling/typecheck-smoke.ts.
- Both apps extend the shared base but choose runtime-specific compiler options.
- Web uses bundler module resolution and Next's plugin. API uses NodeNext, decorators and metadata emission for Nest.
- Each app aliases typescript to npm:@typescript/typescript6@6.0.2 and invokes tsc6. This isolates the TypeScript 6 compiler API required by the current Next.js integration and Nest 12 schematics while preserving the established TypeScript 7 root baseline. The framework compatibility arrangement and actual typechecks/builds were verified in FOUND-007.

The TypeScript handbook recommends selecting module settings per runtime/bundler: [compiler option guidance](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options). Current integration references: [Next.js TypeScript compiler API discussion](https://github.com/vercel/next.js/discussions/95633) and [NestJS migration guide](https://docs.nestjs.com/migration-guide).

## 4. Persistent CI

.github/workflows/ci.yml runs on pushes to main and pull requests with read-only contents: read permissions. Checkout and Node setup actions are pinned to reviewed commit SHAs. The workflow verifies Node.js 26.13.1 and pnpm 12.21.0, performs frozen install, provisions disposable PostgreSQL 18.7, migrates Better Auth core/JWT/Organization schema, applies membership constraints, checks schema and exercises account/session/organization-membership/invitation/JWT/JWKS behavior. It then runs root/app typechecks, focused web/API auth and Resend-adapter unit tests, project/environment lifecycle and role integration, signed-EdDSA real HTTP management integration with local JWKS, both builds, app smoke and Compose validation. Invitation integration uses deterministic stub delivery; no real email is sent. QA-001 adds a bounded Chromium browser journey for the authenticated approvals flow; comprehensive multi-browser coverage and lint remain outstanding. Security scanning and deployment verification are separate CI/release gates.

The first complete application check exposed a working-directory error in the smoke script; it was corrected. The final persistent PR run passed: [CI run #44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619). The squash-merged main push also passed: [CI run #44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448).

## 5. Environment and local database configuration

Environment naming, ownership and secret policies are documented in [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

- The root .env.example is for Docker Compose PostgreSQL initialization.
- `apps/api/.env.example` currently documents pooled `DATABASE_URL` for Prisma-owned public product tables and direct `DIRECT_URL` for Prisma CLI schema operations. These are the current selected Prisma runtime and migration settings.
- apps/api/src/config/environment.ts uses Zod to parse PORT as an integer in the inclusive range 1–65535. Invalid values fail startup with a field-level error that does not echo the supplied value.
- Better Auth in the web app consumes `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, pooled `AUTH_DATABASE_URL` and `AUTH_JWT_AUDIENCE`. Its runtime and pinned CLI share `apps/web/lib/auth-config.ts`; `auth:migrate` and `auth:check-schema` run through a wrapper that prefers direct `AUTH_DATABASE_URL_DIRECT` for schema operations. `auth-environment.ts` also validates `ORGANIZATION_INVITATION_EMAIL_MODE`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; the server-side Resend adapter defaults to disabled. See [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) for safe local instructions.
- ORG-008's `/api/organizations` route checks the Better Auth cookie session and same-origin mutation before invoking the trusted server-side organization provisioner. It derives the initial owner from the validated session user ID; the browser cannot submit user/organization IDs or a role. `/organizations` lists only canonical memberships and switches the active organization through Better Auth's membership-checked endpoint.
- The current API runtime uses Prisma 7.10.1 and `@prisma/adapter-pg` with pooled `DATABASE_URL`; `apps/api/prisma.config.ts` loads direct `DIRECT_URL` for current Prisma CLI schema operations. This remains the selected stack under DEC-041. Better Auth continues to own `auth` through native Kysely/PostgreSQL persistence.
- Never expose secrets to browser bundles or log their values.

The Neon development project `feature-flags-platform-dev` (ID `hidden-rice-94345029`) is the default application database. The root docker-compose.yml remains an optional fallback, pins postgres:18.7-bookworm, binds host port 5432 to loopback, checks readiness with pg_isready and persists to the named postgres_data volume at /var/lib/postgresql. Compose config, healthy startup, authenticated SQL and data persistence were previously verified in [run #7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502). The auth integration CI starts its own disposable PostgreSQL 18.7 service. It does not mount or mutate the persistent developer Compose volume; the Compose service is also validated separately.

## 6. Current application scaffolds

### Web — apps/web

Next.js 16.4.6 App Router with React/React DOM 19.3.1. The app contains Better Auth email/password pages, cookie-session-protected `/profile` and `/accept-invitation`. The invitation page preserves a sanitized same-origin sign-in/sign-up callback, requires the invited recipient and verified email before acceptance, and offers a verification-email action when needed. The profile/sign-out lifecycle remains. No organization administration dashboard or feature-flag product UI exists.

### API — apps/api

NestJS 12.5.1 using @nestjs/platform-fastify. The API listens on 127.0.0.1:4000 by default. GET `/health` is public; GET `/auth/me` is bearer-protected. Project routes: GET/POST `/organizations/:organizationId/projects` and GET/PATCH/DELETE `/organizations/:organizationId/projects/:projectId`. Nested environment routes: GET/POST `/organizations/:organizationId/projects/:projectId/environments` and GET/PATCH/DELETE `/organizations/:organizationId/projects/:projectId/environments/:environmentId`. Each management handler applies bearer authentication then `OrganizationPermissionGuard` for the exact operation and passes only the verified principal plus route identifiers to the service. ProjectService and EnvironmentService independently repeat canonical membership/permission checks and tenant/parent-scoped Prisma predicates. FLAG-003 adds POST, collection GET and detail GET at `/organizations/:organizationId/projects/:projectId/flags`; its FeatureFlagService independently repeats membership checks, and all flag predicates retain the verified organization and parent project scope. FLAG-004 adds metadata PATCH at `/:flagId` and environment-state PATCH at `/:flagId/environments/:environmentId`. `flag:update` is owner/admin only; the service independently rechecks membership, active project/flag and active same-project environment before updating or upserting the config. FLAG-005 adds `DELETE /:flagId` under owner/admin-only `flag:archive`; it idempotently sets `archivedAt`, keeps the key reserved and retains environment configuration rows. It remains possible to archive a flag after the parent project is archived. Archived flags are hidden from list/detail and cannot be updated or configured. Body schemas reject ownership overrides. Null tenant-scoped operations return 404, input validation returns 400, permission failures return 403 and uniqueness conflicts return 409. Project, environment and flag archive operations are soft/idempotent; project-child archival remains possible after parent project archive. The API loads apps/api/.env with dotenv when present; Zod configuration validation executes before the server listens. Fastify/Pino emits structured JSON request logs to stdout at the validated `API_LOG_LEVEL` (default `info`). A bounded safe `x-request-id` is accepted as diagnostic correlation metadata; missing or malformed values are replaced with a server-generated UUID, and the effective ID is returned in the response header and included as the Fastify request-log correlation key. Request serializers retain method and path only (never the query string or headers); response serializers retain status only; error serializers retain the error type, replace the raw message with a fixed generic string and blank the stack. Request IDs are not identity, authorization or tenant-scope evidence.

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
- **Persistence:** Neon PostgreSQL accessed through Prisma ORM 7.10.1 for product-domain persistence.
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

Do not create every planned boundary at once. Keep the Prisma schema and query layer close to the API initially; extract a database package only if concrete reuse or deployment constraints emerge.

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

ORG-003 adds Prisma-managed `public.environment` with restrictive parent FK, per-project key uniqueness and database checks. ORG-004 maps Better Auth `owner`, `admin` and `member` roles to product permissions and provides a reusable bearer/membership/permission guard/decorator. Unknown role strings grant no permissions; `activeOrganizationId` and body/query organization IDs are not authorization evidence. ORG-005 applies canonical membership/permission checks inside every project/environment service operation. ORG-006 uses Better Auth's canonical `auth.invitation` table, restricts new invite roles to `member`, sets seven-day expiry and requires the verified invited recipient for acceptance. ORG-007 exposes the services through routes that require both operation-specific route guards and independent service-level authorization.

ORG-007 now exposes project/environment lifecycle through HTTP controllers using the ORG-004 permission decorator, while the services continue to independently enforce canonical membership, operation permissions and tenant/parent scope.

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
The initial event protocol uses `GET /evaluation/events` with the same environment-scoped `ff_eval_` bearer credential as `POST /evaluation`. The server derives the sole environment scope from that credential; requests cannot select organization, project, environment, flag or user IDs. Credentials are sent only in the Authorization header, never in a URL, query string, cookie or event payload. Clients requiring a custom bearer header use Fetch streaming rather than native `EventSource`.

Version 1 emits only the shared `evaluation.refresh` event with the exact payload `{ "type": "evaluation.refresh", "version": 1 }`. It is an invalidation hint, not an evaluation result. Clients re-evaluate through the existing evaluation endpoint. The stream carries no flag keys, values, targeting context, tenant identifiers, credentials or configuration snapshots. Delivery is best-effort without durable event IDs or replay, so reconnecting clients refresh/re-evaluate their tracked flags.

Stream admission is bounded separately from the evaluation request quota; heartbeat comments are transport keep-alives, not domain events. Server streams must terminate when credentials are revoked or their environment/project becomes inactive. Begin with process-local fan-out; do not add Redis pub/sub without a demonstrated multi-instance requirement.

See [DEC-057](DECISIONS.md#dec-057--define-an-environment-authorized-refresh-only-sse-protocol) and the [shared realtime contract](../packages/contracts/src/realtime/index.ts).

## 12. Authentication and authorization

Better Auth 1.7.25 is the selected authentication provider; Clerk is not installed. The Next.js 16 App Router hosts the Better Auth handler at `/api/auth/[...all]` and uses PostgreSQL/Kysely with a dedicated schema name `auth`. AUTH-006 exposes one shared configuration module to the app and CLI, pins `auth@1.7.25` to match the runtime, and provides migration plus read-only schema-check commands. Both have passed in disposable PostgreSQL 18.7 CI. ORG-001 adds `auth:apply-organization-constraints` between schema migration and check to install composite membership uniqueness and a reverse user lookup index. The developer-managed Compose database must be migrated explicitly using `auth:migrate`, `auth:apply-organization-constraints`, then `auth:check-schema`; it is not changed by CI.

AUTH-003 defines the provider-neutral `ApplicationPrincipal` contract and a server-only web cookie-session resolver. AUTH-004 adds the API-side `jose` verifier for Better Auth EdDSA JWTs through the remote JWKS endpoint. It validates signature, key ID, issuer, audience, expiry, `iat` and `sub`, and maps only verified `sub` to the principal subject.

AUTH-005 enables the Better Auth email/password pages; global sign-up verification remains disabled. ORG-006 adds invitation acceptance that only the invited, verified recipient can complete. The same server-side Resend adapter sends invitation and email-verification messages only when `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are configured; delivery defaults disabled. Failed delivery cancels the pending row and an awaited post-create hook rejects undelivered invitations. Built-in resend is rejected until equivalent delivery guarding exists. Same-origin callback validation protects the return path. CI verifies account/session/JWT and invitation lifecycle against disposable PostgreSQL.

ORG-004 defines owner/admin/member permissions and reusable server-side membership/permission guards. Bearer verification runs first; then the API requires an exact `auth.member` row for `(verified subject, requested organizationId)` plus the mapped permission. Missing identity returns 401; non-members and insufficient roles return 403. JWTs remain subject-only. ORG-005 makes every project/environment service operation independently resolve canonical membership/permission and apply the returned organization ID/parent-project relation in Prisma. ORG-006 completes verified invitation acceptance without schema or dependency changes. ORG-007 exposes project/environment lifecycle through guarded HTTP routes while retaining service-level checks; organization administration UI remains outstanding.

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

See [DECISIONS.md](DECISIONS.md). Neon PostgreSQL and Prisma ORM 7.10.1 are the selected product-domain persistence stack (DEC-041). Remaining choices include hosting target, workspace package boundaries and the point at which asynchronous infrastructure is justified.

## 18. Feature flag persistence and integrity constraints (FLAG-001/002)

- `FeatureFlag` is owned by one `Project`. Its key is unique within that project; metadata includes name, optional description, timestamps and soft-archive metadata. Archiving preserves the key reservation.
- `FlagEnvironmentConfig` is a project/flag/environment link with one row per `(flagId, environmentId)`. The `enabled` Boolean defaults to false.
- FLAG-001 established the current Prisma models and composite parent unique keys. FLAG-002 added the physical tables and makes project equality a database invariant: `(flag_id, project_id)` references a flag in that project and `(environment_id, project_id)` references an environment in the same project. PR #24 is merged; PR-head CI [#44747012128](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747012128) and post-merge `main` CI [#44747728805](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747728805) passed. DEC-036 records the constraint choice.
- Flag keys use lowercase kebab-case and names must be non-empty. Flag, project, environment and configuration rows use restrictive delete behavior where referenced; the supported lifecycle uses soft archive rather than physical deletion.
- Migration tests cover project-scoped key uniqueness, flag/environment pair uniqueness, disabled defaults, invalid key/name checks, cross-project link rejection and restrictive deletes. They run through Prisma against disposable PostgreSQL in CI. The same checked-in migration chain is intended for Neon development after the Better Auth auth schema is established; Neon and production remain unmigrated.
- Rollouts, targeting rules, multivariate values, evaluation defaults/contracts and SDK behavior belong to later chunks.

## 19. Feature flag management API (FLAG-003)

- Routes: `POST /organizations/:organizationId/projects/:projectId/flags`, `GET` on the collection and `GET /:flagId`.
- `flag:create` is granted to owners/admins. `flag:read` is granted to owners/admins/members. Controllers authenticate bearer JWTs and apply the operation-specific organization permission; the service independently queries canonical `auth.member` and repeats authorization.
- Create accepts only key, name and optional description. The server normalizes a lowercase kebab-case key, validates a non-empty bounded name and rejects organization/project/configuration/enablement fields from the request.
- Flag creation checks the active project in the verified organization and runs in one transaction: create the flag, insert one disabled config for every currently active project environment, then return the flag with active environment configuration summaries. Archived environments are excluded.
- List/detail reads are scoped by project and verified organization and hide archived flags, archived parent projects and archived environments. Project-scoped list misses yield an empty collection; detail and create misses yield 404.
- CI [#44749260730](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44749260730) verifies signed-EdDSA HTTP behavior, authorization, validation and project isolation against disposable PostgreSQL. This is not an evaluation API; evaluation, rollout, targeting and UI behavior remain later chunks.

## 20. Feature flag updates and environment state (FLAG-004)

- Permission: `flag:update` is granted to owners/admins only. Members retain `flag:read`. Controller guards and service-level `auth.member` checks both enforce this boundary.
- Metadata route: `PATCH /organizations/:organizationId/projects/:projectId/flags/:flagId`. Body accepts only `name` and/or `description`; at least one field is required. Name must be trimmed/non-empty and within the established length; description may be set to `null`. Flag key is immutable after create so SDK identifiers remain stable.
- Environment state route: `PATCH /organizations/:organizationId/projects/:projectId/flags/:flagId/environments/:environmentId`. Body accepts only a Boolean `enabled`. The service resolves the active flag under the authorized organization/project and an active environment under that same project.
- The config mutation uses a transaction and the unique `(flagId, environmentId)` selector. Existing rows are updated; a row is upserted on demand when an active environment was added after flag creation. A newly inserted row's enabled state is the explicitly requested value; the underlying Prisma/SQL default remains false when no value is supplied.
- Unknown/archived flags, archived parent projects, archived environments and cross-project environment identifiers do not mutate a row and return 404. Invalid UUIDs or payloads return 400; membership/role failures return 401/403 through the existing guards/services.
- CI [#44751724572](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44751724572) verifies role mapping and signed-EdDSA HTTP behavior against disposable PostgreSQL, including member write denial, owner/admin updates, immutable keys, strict validation, enable/disable transitions, cross-project/archived environment rejection and the late-environment upsert. No schema migration or new dependency is introduced.


## 21. Feature flag archival (FLAG-005)

- Permission: `flag:archive` is granted to owners/admins; members remain read-only. The controller guard and FeatureFlagService independently authorize against canonical `auth.member`.
- Route: `DELETE /organizations/:organizationId/projects/:projectId/flags/:flagId` performs a soft archive. A valid scoped flag is returned with its `archivedAt` timestamp. Repeated requests are idempotent and preserve the original timestamp.
- Tenant boundary: the mutation and returned row are constrained by the verified organization, route project and flag ID. Archiving remains possible after the parent project is archived, consistent with environment archival.
- Archived flags disappear from collection/detail reads and existing metadata/configuration mutations return 404. The project-scoped key remains reserved by the existing unique constraint; environment configuration rows remain stored. No physical delete or migration is added.
- PR CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed. They cover owner/admin permission, member denial, idempotence, validation/not-found behavior, hidden archived flags, blocked post-archive writes, key reservation and retained configuration rows, cross-project isolation, and archival under an archived parent. Both runs use disposable PostgreSQL only; Neon and production were not migrated.

## 22. Evaluation contract and safe defaults (EVAL-001)

The first evaluation contract is deliberately Boolean and environment-scoped. The current model stores a Boolean `enabled` value in `FlagEnvironmentConfig`; absent configuration already has a safe disabled interpretation.

Request body:

~~~json
{
  "flagKey": "checkout-v2",
  "context": {
    "userId": "user-42",
    "attributes": {
      "plan": "pro",
      "beta": true
    }
  }
}
~~~

Response body for a configured flag:

~~~json
{
  "flagKey": "checkout-v2",
  "value": true,
  "reason": "CONFIGURED"
}
~~~

Response body for an unknown/archived flag or missing environment configuration:

~~~json
{
  "flagKey": "checkout-v2",
  "value": false,
  "reason": "DEFAULT"
}
~~~

- The environment is selected by the environment-scoped evaluation credential planned for EVAL-004. The request must not accept organization/project/environment selectors or other tenant overrides.
- `CONFIGURED` means an active flag and its configuration row were found in the credential's environment; `value` mirrors the stored Boolean.
- `DEFAULT` always means `false`. Unknown/archived flag and missing config deliberately share the same body result to avoid turning the response into a flag-existence oracle.
- Authentication failures, malformed input and infrastructure/database failures remain transport errors (401, 400 or 5xx as applicable). They must not be silently converted to `false`.
- EVAL-001 added the shared TypeScript contract and safe-response factories/tests. EVAL-002 implements the internal Boolean evaluation query in `EvaluationService`; EVAL-003 introduces user context and request validation; EVAL-004 adds the environment-scoped credential and REST endpoint. Rollouts, targeting and SDK behavior are out of scope.

## 23. Boolean evaluation service (EVAL-002)

`EvaluationService.evaluate(environmentId, input)` performs the internal Boolean lookup. The environment ID must be resolved on the server from a validated environment-scoped evaluation credential; it is not a request selector. The service validates the shared request contract, then executes one Prisma `featureFlag.findFirst` query constrained to the requested key, an unarchived flag, an unarchived parent project and an active environment with the trusted ID. The original EVAL-002 query selected only the matching environment configuration's `enabled` value. ROLL-003 added `rolloutPercentage`; RULE-005 now also selects the environment's validated targeting JSON and evaluates caller attributes against ordered rules and reusable segments after the hard-off check and before rollout fallback.

- Active flag + active same-project environment configuration returns the persisted Boolean with reason `CONFIGURED`. A configured `false` is distinct from a missing configuration.
- Unknown or archived flags, archived projects/environments, and an absent environment configuration use the contract's common `value: false`, `reason: DEFAULT` response.
- Invalid requests fail with 400 before database access. Prisma/database errors propagate; they are never swallowed into a default-off response.
- The service is registered in NestJS but is not exposed through an HTTP route. EVAL-004 owns credential verification and REST transport. No schema migration or new dependency is needed.

## 24. User context and request validation (EVAL-003)

The request body extends the original EVAL-001 `{ flagKey }` shape with required `context.userId` and optional `context.attributes`. The example above uses a stable opaque user ID. The context is strictly validated before persistence access. Stable `userId` supplies deterministic rollout bucketing, while the optional flat scalar `attributes` are passed only to the environment's targeting-rule/segment evaluator; neither is an authorization or tenant selector.

- `userId` must be a non-empty, trimmed string, at most 256 characters, without control characters.
- `attributes` is an optional flat record of at most 32 entries. Attribute keys are 1–64 characters and values are strings of at most 256 characters, finite numbers, booleans or null.
- Arrays, nested objects, non-finite numbers, control characters, prototype-sensitive keys and unknown top-level/context properties are rejected.
- Organization, project and environment selectors are not accepted in the body. The environment-scoped credential in EVAL-004 remains authoritative.
- The shared `parseEvaluationRequest(unknown)` returns a validated defensive copy or `null`; the API maps invalid input to HTTP 400 before database access.
- Final PR-head CI [#44876188302](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44876188302) passed all 25 workflow steps, including request-parser/service tests, strict TypeScript, existing integrations, builds, smoke tests and Compose. At the EVAL-003 stage, the service validated user context but did not yet consume its attributes; ROLL-003 later uses `userId` for deterministic bucket assignment and RULE-005 uses `attributes` for targeting. No management route or credential implementation was part of EVAL-003.


## 25. Credential-protected evaluation HTTP API (EVAL-004)

The public evaluator is `POST /evaluation`. It accepts the EVAL-003 request body and returns the EVAL-001 Boolean response. The request cannot select an organization, project or environment: an evaluation-specific Bearer guard resolves the credential's single environment on the server before invoking `EvaluationService`.

- Owners/admins with the existing `environment:update` permission issue credentials through `POST /organizations/:organizationId/projects/:projectId/environments/:environmentId/evaluation-credentials` with a strict `{ "name": "..." }` body. The service independently verifies canonical membership plus active environment/project tenant scope.
- A credential is generated from 32 cryptographically random bytes with the `ff_eval_` prefix. The raw token is returned once; only its SHA-256 hex digest is stored in `public.evaluation_credential`.
- The matching environment-scoped DELETE route revokes a credential. Credential resolution excludes revoked records and credentials whose environment or parent project is archived.
- The evaluation-specific guard is deliberately separate from Better Auth/JWKS management JWT verification. An evaluation credential grants only evaluation access in its one environment and no management permissions.
- Invalid/missing/revoked credentials return generic 401. Invalid request bodies return 400. Database failures propagate as 5xx; they are not converted to default-off values. Unknown/archived flags or missing config still return the shared `false`/`DEFAULT` response.
- The migration, service tests and NestJS/Fastify HTTP integration run against disposable PostgreSQL in CI. PR #35 has not migrated Neon or production and has not changed Render configuration/deployment. The EVAL-005 process-local rate limiter is merged; rollout bucketing is specified in ROLL-001, while executable assignment and evaluation integration remain ROLL-002/003.


## 26. Evaluation availability and rate limits (EVAL-005)

The baseline Boolean evaluator is deterministic for a fixed environment, flag key and stored configuration. Configured true and false values preserve the persisted state with reason `CONFIGURED`; unknown/archived flags and missing configuration return false with reason `DEFAULT`. Subsequent ROLL-003 and RULE-005 work consumes the validated user context for stable rollout bucketing and attribute targeting while preserving the credential-derived environment scope.

The evaluation credential guard authenticates first and attaches a SHA-256 credential digest as the rate-limit key. A subsequent guard enforces a fixed window of 60 requests per credential per 60 seconds. Requests beyond the budget return HTTP 429 with an integer `Retry-After` header. The process-local limiter has a 10,000-credential bucket cap to bound memory.

The limiter is intentionally dependency-free and process-local. Counters are not shared among API replicas and reset when a process restarts; horizontal deployments will need a shared quota implementation before treating this limit as globally enforced. Redis/BullMQ remain deferred under DEC-005 until a concrete multi-instance workload justifies that infrastructure.

Evaluation flag-query and credential-resolution storage failures return generic HTTP 503 responses. Invalid/missing/revoked credentials remain 401, malformed requests remain 400, rate-limited requests are 429, and valid missing/archived flag or configuration lookups retain the common false/`DEFAULT` response. Infrastructure errors are not converted to false values.

Final EVAL-005 implementation verification passed on PR #36. Implementation commit `20ce389a8c6aadfd5a4f7f72b5cd1ca25ac595cc` passed CI [#44880404973](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44880404973), all 26 primary workflow steps; subsequent PR changes are documentation-only. CI migrations and integration fixtures use disposable PostgreSQL; this chunk adds no schema migration or runtime dependency and does not perform a Neon/production migration or Render deployment.


## 27. Percentage-rollout bucketing specification (ROLL-001)

ROLL-001 establishes the deterministic, cross-language assignment contract before executable rollout logic is introduced.

- **Stable inputs:** use the immutable, canonical lowercase UUID of the feature flag and the parser-validated `context.userId` (which must already be trimmed and is preserved unchanged). Do not use the flag key, environment ID, rollout percentage, attributes, timestamps, randomness, IP address, session ID or an authenticated management principal.
- **Versioned bytes:** construct the SHA-256 preimage as ASCII `feature-flags/rollout-bucket/v1`, NUL, canonical lowercase hyphenated flag UUID in ASCII, NUL, UTF-8 bytes of `userId`, NUL, and a four-byte unsigned big-endian retry counter beginning at zero. The parser requires the supplied user ID to already be trimmed and preserves it unchanged; do not lowercase or Unicode-normalize it.
- **Uniform bucket:** compute SHA-256; interpret the first eight digest bytes as unsigned big-endian 64-bit integer `x`. Set `limit = 2^64 - (2^64 mod 10000)`. If `x >= limit`, increment the counter and hash again. Otherwise bucket is `x mod 10000`, an unbiased integer in `[0,9999]`.
- **Threshold:** allocation is an integer whole percentage `p` in `[0,100]`; include the user exactly when `bucket < p * 100`. 0% includes none, 100% includes all, and 25% includes buckets 0–2499. Percentage changes do not change the underlying bucket.
- **Scope:** do not include environment in the hash, so one flag/user pair receives the same bucket in every environment. Distinct flag UUIDs are independently distributed. Caller-provided user IDs are untrusted context, never authorization.
- **Missing identity:** preserve EVAL-003 request validation. Missing/invalid `userId` is a 400; there is no anonymous, random, IP or session fallback.
- **Version compatibility:** retain byte-for-byte v1 behavior. Any incompatible encoding/hash/mapping change requires a new version namespace. Future SDKs must implement the same encoding and conformance vectors.

Conformance vectors for flag UUID `00000000-0000-4000-8000-000000000001`, retry counter 0:
- `user-123`: SHA-256 `dcff0d631c02ffd7fea58127000b875d4da59b23e36b57a40d085d209e163943`, bucket 5207.
- `alice`: SHA-256 `e214c888bdb3470e2c124739eda541f9bad5eca49d4c7f3fc3ec3e816a3c9c32`, bucket 7070.
- `josé`: SHA-256 `e46e3ac0c4312162bed42dcdf1b24dc399e06cfe937fa1e49616ad3eebb71873`, bucket 7554.

The `josé` vector above corrects one extra `9` in the original ROLL-001 digest: recomputing SHA-256 over the specified preimage yields `e46e3ac0c4312162bed42dcdf1b24dc399e06cfe937fa1e49616ad3eebb71873`; its bucket remains 7554. ROLL-002 implements the bucket function and verifies all vectors; ROLL-003 integrates percentage allocation into evaluation. No database schema or runtime dependency is added.

## 28. Percentage-rollout configuration and evaluation (ROLL-003)

Percentage allocation is stored independently for each `FlagEnvironmentConfig` row.

- The Prisma field `rolloutPercentage` maps to `public.flag_environment_config.rollout_percentage`, a non-null PostgreSQL `SMALLINT` with default 100 and a database check constraint restricting it to `[0,100]`. Existing configuration rows therefore retain their previous full-allocation behavior after migration.
- The existing owner/admin-only `PATCH /organizations/:organizationId/projects/:projectId/flags/:flagId/environments/:environmentId` endpoint accepts `enabled`, `rolloutPercentage`, or both. A request must provide at least one. Percentage-only updates preserve the current enabled state; a new config created by a percentage-only update remains disabled. New rows default to 100%.
- `enabled=false` is an unconditional off switch. A missing/unknown/archived flag or missing active environment configuration remains `false` / `DEFAULT`. An enabled configuration at 100% remains `CONFIGURED`; for percentages below 100%, evaluation uses the immutable flag UUID plus validated `context.userId` to derive the ROLL-002 bucket and compares `bucket < rolloutPercentage * 100`. These decisions use reason `ROLLOUT`.
- The bucket does not include environment or percentage, so a flag/user pair receives the same assignment across environments and percentage changes only move the threshold.
- Evaluation does not accept caller-selected organization, project or environment identifiers. The evaluation credential remains the sole environment scope; user context is not an authorization signal.
- The new migration, schema constraint checks, configuration HTTP integration and evaluator tests run on disposable PostgreSQL in CI. No Neon/production schema migration or Render deployment is included.

## 29. Atomic attribute targeting predicates (RULE-001/RULE-002)

The shared `@feature-flags/contracts/evaluation` module publishes the 12 atomic operators and their operator-specific condition types. RULE-002 adds runtime `parseEvaluationAttributeCondition` and `evaluateEvaluationAttributeCondition` utilities.

- Parsing accepts only the exact `{ attribute, operator, value }` shape and applies operator-specific type/bounds checks. Invalid input returns `null` from the parser.
- Evaluation re-validates the condition and fails closed (`false`) on invalid conditions or malformed attribute containers.
- Presence uses own-property semantics. A missing attribute only matches `exists=false`; missing is not null.
- Equality/membership use scalar type-aware comparisons; negative predicates do not match on a type mismatch. Strings are case-sensitive; numeric comparisons require numeric attributes.
- These are pure shared-contract utilities. No rule persistence, compound condition groups, ordered rule resolution, segments, API management or evaluation integration is introduced in these chunks.

## 30. Ordered targeting rules and conflict resolution (RULE-003)

The shared `@feature-flags/contracts/evaluation` module composes RULE-002 atomic predicates into bounded ordered targeting rules.

- A rule has the strict shape `{ conditions, match, value }`. Its condition group contains 1–10 dense valid atomic conditions; `match` explicitly selects `all` (conjunction) or `any` (disjunction); `value` is Boolean.
- A rule set is an ordered dense array of 0–100 rules. The parser rejects sparse arrays, unknown object properties, malformed predicates, empty condition groups and bounds violations.
- Evaluation checks rules in array order. The first matching rule wins, even when its Boolean result is false; later matching rules cannot override it. The result includes the zero-based rule index.
- A valid empty or unmatched set returns `{ matched: false }`; invalid rule input returns `null`. The pure helper deliberately does not choose fallback behavior or call the evaluation service.
- Empty condition groups do not represent unconditional rules. Nested groups, persistent rule IDs/priorities, database storage, management endpoints, segments and evaluation integration remain outside RULE-003. Rule matching is never an authorization control.

## 31. Reusable named user segments (RULE-004)

The shared evaluation contract defines reusable named audiences on top of RULE-002 atomic attribute predicates.

- A segment is exactly `{ key, conditions, match }`: a lowercase kebab-case key (1–63 characters), 1–10 dense atomic conditions and explicit `all` or `any` composition.
- A supplied segment registry contains 0–100 dense definitions with unique keys. Segment definitions cannot refer to other segments, so there are no recursive/cyclic membership dependencies.
- RULE-003 ordered rules accept a positive `{ segment: key }` or negative `{ notSegment: key }` condition alongside atomic predicates. A definition can be reused across multiple rules; each rule retains its normal all/any composition and first-match precedence.
- Unknown segment references, malformed segment registries and malformed attribute maps fail closed. A missing negative reference is not interpreted as a match.
- Segment parsing and membership evaluation are pure shared-contract helpers. No persistence, CRUD/management API, organization/project scoping, schema migration, dynamic cohorts or EvaluationService integration is introduced. Segment matching is not an authorization mechanism.

## 32. Persisted environment targeting and evaluation precedence (RULE-005)

Each `flag_environment_config` has a non-null JSONB `targeting` document shaped as `{ rules, segments }`. Its database default is an empty rules/segments configuration, preserving behavior for existing flags. The existing owner/admin environment configuration PATCH accepts the document with `enabled` and `rolloutPercentage`; partial updates preserve fields not supplied. The shared parser validates rule shape and bounds, segment uniqueness and bounds, atomic conditions, and that all segment references resolve.

Evaluation uses the authenticated credential's environment as before and follows this precedence:

1. Unknown/archived flag or missing environment configuration returns `false/DEFAULT`.
2. `enabled=false` is a hard-off and returns `false/CONFIGURED`, regardless of targeting or rollout.
3. The first matching ordered targeting rule returns its Boolean result with reason `TARGETING`; explicit false matches stop later rules and override percentage rollout.
4. If no targeting rule matches, existing percentage rollout behavior applies. A 100% allocation returns `true/CONFIGURED`; a smaller allocation uses the stable ROLL-002 bucket and `ROLLOUT` reason.

A corrupted persisted targeting document or unresolved segment reference fails closed to the safe default response. User context is not a tenant/authorization input. The schema migration is exercised only against disposable PostgreSQL in CI; this PR does not migrate Neon or production and does not deploy Render.

## 33. TypeScript SDK public API boundary (SDK-001)

The stable evaluation API is the basis for a small environment-scoped TypeScript client. SDK-001 adds only the public type-level surface under `@feature-flags/contracts/sdk`:

- `FeatureFlagsClientOptions` requires an absolute API base URL (`apiUrl`) and a raw environment-scoped `ff_eval_` credential (`credential`).
- `FeatureFlagsContext` aliases the canonical `EvaluationUserContext`, retaining required `userId` and optional flat scalar attributes.
- `FeatureFlagsClient.evaluateBoolean(flagKey, context, defaultValue)` returns `Promise<boolean>`.
- `CreateFeatureFlagsClient` defines the eventual synchronous `createFeatureFlagsClient` factory signature.

The environment is derived only from the credential. The SDK does not accept organization, project or environment IDs as request selectors and must not reuse Better Auth management JWTs. The runtime client will call `POST /evaluation`; a successful `DEFAULT` response maps to the caller default, while configured/rollout/targeting responses use the server Boolean. Transport/auth/rate-limit/server failures are not silently converted into defaults; SDK-005 defines their detailed behavior.

This chunk does not add `packages/sdk`, a runtime factory, fetch implementation, cache, dependencies or deployment. SDK-002 adds package/build configuration; SDK-003 initializes the client and handles the credential; SDK-004 implements Boolean evaluation/default mapping; SDK-005 specifies cache/error semantics. See [SDK_API.md](SDK_API.md) and DEC-052.

## 34. SDK package and build boundary (SDK-002)

The workspace now contains `@feature-flags/sdk` under `packages/sdk`. Its package exports point to the emitted ESM entry and TypeScript declaration entry under `dist/`. The source entry re-exports the SDK-001 public types from `@feature-flags/contracts/sdk`; the package has no runtime network behavior yet.

The package's `tsconfig.build.json` extends the shared strict base and uses NodeNext/ES2022, declaration/declaration-map generation and source maps. `pnpm --filter @feature-flags/sdk typecheck` checks the package source without emitting, while `build` emits its distribution output. Root `pnpm typecheck` and `pnpm build` include the SDK package before the web and API builds, and the permanent CI workflow runs those root commands after the frozen lockfile install.

The package remains `private` because its emitted declarations refer to the private `@feature-flags/contracts` workspace. Do not publish it until declaration bundling or a separately publishable contracts strategy removes that private workspace dependency. SDK-003 adds the runtime factory and credential handling; SDK-004 adds network evaluation/default semantics; SDK-005 defines cache/error behavior. This scaffold adds no runtime dependencies, HTTP implementation, database changes or deployment.


## 35. Runtime TypeScript SDK initialization (SDK-003)

The `@feature-flags/sdk` package exports a synchronous `createFeatureFlagsClient` factory over the SDK-001 public contract. Initialization validates a strict plain options object containing exactly `apiUrl` and `credential`:

- `apiUrl` must be an absolute HTTP(S) API base. Userinfo, query strings, fragments and a base URL already ending in `/evaluation` are rejected; trailing separators are normalized while optional path prefixes are retained.
- `credential` must match the server-issued raw `ff_eval_[A-Za-z0-9_-]{43}` format. Bearer prefixes and Better Auth management JWTs are rejected.
- The validated URL and raw credential are stored as JavaScript private instance fields. Client instances are frozen and disclose no credential-bearing public fields or serialized state.
- The environment remains determined exclusively by the credential; there are no caller-selectable organization/project/environment options.

SDK-003 performs no network request. Its `evaluateBoolean` method rejects explicitly until SDK-004 supplies the typed authenticated `POST /evaluation` implementation and `DEFAULT` mapping. SDK-005 remains responsible for cache, retry, transport/error and lifecycle semantics. The package stays private while declarations refer to the private contracts workspace. No database migration, Neon/production write or Render deployment is part of SDK-003.


## 36. Authenticated Boolean evaluation from the TypeScript SDK (SDK-004)

The runtime SDK client uses its private API base URL and environment-scoped credential to call `POST {apiUrl}/evaluation`. It sends a JSON body containing exactly `flagKey` and `context`, plus JSON accept/content headers and `Authorization: Bearer <credential>`. The credential is not part of the JSON request, and the environment is never caller-selected.

The response boundary accepts only an object containing exactly `flagKey`, Boolean `value` and one known `reason`; the flag key must match the request. A `DEFAULT` result returns the explicit caller default, while `CONFIGURED`, `ROLLOUT` and `TARGETING` return the API Boolean. Non-success HTTP responses and malformed/mismatched response objects reject; transport and JSON parse failures are not converted into defaults.

SDK-004 uses the runtime Fetch API with no new SDK dependency. Caching, deduplication, retries, timeout/abort configuration, typed public errors and lifecycle semantics remain SDK-005. The SDK package stays private while declarations still depend on the private contracts workspace. No database migration, Neon/production write or deployment is part of SDK-004.


## 37. Authorized refresh-only SSE contract (LIVE-001)

The shared `@feature-flags/contracts/realtime` subpath defines the strict, versioned `EvaluationRefreshEvent`. The only v1 event is `evaluation.refresh` with the exact payload `{ "type": "evaluation.refresh", "version": 1 }`. It is an invalidation hint; clients call `POST /evaluation` again to obtain decisions. The payload intentionally excludes flag keys/values, user context, tenant and environment identifiers, credentials, and configuration snapshots.

The planned subscription endpoint is `GET /evaluation/events` and reuses the environment-scoped `ff_eval_` Authorization Bearer credential. The environment must be derived from the verified credential, never from a request selector. Credentials are not accepted in URLs, query parameters or cookies. Clients needing the custom Authorization header use Fetch streaming rather than the browser's native EventSource API.

Delivery is best-effort with no durable event log, event IDs or replay; reconnecting clients refresh/re-evaluate their tracked flags. Connection admission is bounded independently from the evaluation request quota, heartbeats are transport comments, and the server must terminate streams when credentials are revoked or an environment/project becomes inactive. The initial fan-out remains process-local; Redis/pub-sub is deferred until multi-instance delivery is a demonstrated requirement. LIVE-001 adds the contract and tests only; later LIVE chunks implement the stream, publisher and client recovery.


## 38. Authenticated SSE server stream and bounded lifecycle (LIVE-002)

The API exposes `GET /evaluation/events` using the existing `EvaluationCredentialGuard`; the raw `ff_eval_` credential must be supplied in the Authorization Bearer header and is resolved to its environment before the controller starts streaming. Management JWTs are not accepted. The endpoint rejects query parameters and request bodies, and expects an SSE-compatible Accept header. The GET route intentionally does not consume the evaluation POST quota.

The controller takes over the Fastify response and streams `text/event-stream` with no-cache/no-transform and intermediary-buffering headers. It writes a comment-only connection preamble, then comment-only keep-alives every 15 seconds. The stream service implements the DEC-057 `publishRefresh(environmentId)` seam, which sends only the refresh event; LIVE-003 will call it when configuration changes.

The process-local service caps connections at five per credential digest and 1,000 total. It stores only the credential digest and credential-derived environment ID, not the raw token. Every 30 seconds it batch-rechecks active credential-digest/environment pairs in one database query, verifying the credential remains unrevoked in the same active environment under a non-archived project; revoked/archived or unverifiable sessions are closed. Peer disconnect/error and application shutdown release the slot and timers. Backpressured writes close the stream rather than accumulating unbounded queued data. No database schema change, Redis, persistent event log or replay guarantee is introduced.


## 39. Process-local configuration-change refresh publication (LIVE-003)

The existing `FeatureFlagService` now uses the process-local `EvaluationEventStreamService.publishRefresh(environmentId)` seam after evaluation-affecting management transactions commit. Flag creation notifies each active project environment because it creates a disabled configuration for each one. A per-environment configuration upsert notifies only that environment. Soft-archiving a flag atomically captures active project environments and, after commit, notifies each because the flag now resolves to the safe default.

Metadata-only flag name/description edits intentionally do not emit refresh events, because they do not alter Boolean evaluation. A failed transaction, invalid request or missing record emits nothing. Publication is best-effort: a subscriber write failure closes and removes only that connection and delivery continues to other subscribers. Notification errors are isolated from the committed management mutation response.

The event payload remains the DEC-057 minimal `evaluation.refresh` v1 contract; no flag values, keys, user context, tenant IDs or configuration snapshots are included. Delivery remains process-local and non-durable, with no replay or Redis. Integration tests exercise two live environment streams, after-commit flag creation, per-environment updates, metadata-only no-op behavior, archive broadcasts and disposable credential cleanup.


## 40. SDK refresh subscriptions and reconnect recovery (LIVE-004)

The TypeScript SDK now exposes `subscribeToRefresh(onRefresh, options?)` and returns an explicit `close()` handle with a read-only `closed` state. The subscription uses Fetch streaming at `GET /evaluation/events`, sending the environment-scoped evaluation credential only in the Authorization Bearer header. It does not use browser `EventSource`, which cannot supply this header.

The client accepts only strict DEC-057 `evaluation.refresh` v1 frames. On initial connection, after any reconnection and for each valid refresh event, it invalidates the client-local evaluation cache and in-flight coalescing map, then invokes the application callback. An evaluation request started before invalidation may still settle for its original caller but cannot repopulate the cache or be shared with new calls.

EOF, network errors, 408, 429 and 5xx responses reconnect with bounded exponential backoff from 250 ms up to 30 seconds and respect a valid bounded `Retry-After`. 401/403 and other non-transient 4xx statuses are terminal so revoked credentials do not cause an endless retry loop. An AbortSignal or explicit close cancels the Fetch/read stream and clears reconnect timers. Applications re-evaluate their tracked flags inside `onRefresh`; the SDK does not maintain a separate flag registry. The implementation adds no runtime dependency, database schema change, event persistence, Redis or replay guarantee.


## 41. End-to-end SDK refresh, catch-up and credential revocation verification (LIVE-005)

The LIVE-005 integration flow uses the built public TypeScript SDK against the real Nest/Fastify evaluation API and the workflow's disposable PostgreSQL database. It deliberately interrupts the first Fetch stream attempt, changes an environment configuration while no stream is connected, and then allows the SDK to reconnect. The successful connection callback invalidates the client's cache and the application callback re-evaluates the tracked Boolean flag, demonstrating catch-up without durable event replay.

A second configuration mutation is made with the authenticated stream connected. The API publishes the existing environment-scoped `evaluation.refresh` hint after commit; the SDK invalidates cached evaluation state before invoking the callback, and the next `evaluateBoolean` call observes the changed configuration.

Credential revocation is tested across the complete lifecycle: the management endpoint revokes the active environment credential, the stream service revalidates and closes the connection, and the SDK's reconnect receives terminal HTTP 401. A terminal 401/403 also clears the SDK's cached evaluation and in-flight coalescing entries before reporting the authentication error and closing the subscription. Subsequent evaluations therefore reach the API and fail with an authentication error instead of returning a value cached before revocation.

All persistence in this flow is isolated to disposable PostgreSQL in CI. No application schema change, migration, production/Neon write, deployment, event persistence or replay guarantee is added.

## 42. Evaluation and exposure analytics contracts (ANALYTICS-001)

The shared `@feature-flags/contracts/analytics` subpath defines two canonical version-1 event forms. `feature_flag.evaluated` represents one Boolean evaluation and includes its flag key, decision value and existing evaluation reason. `feature_flag.exposed` represents an actual product exposure and references the `eventId` of the evaluation that led to it; the exposure does not repeat the decision value or reason.

Both forms use a UUIDv4 event ID for future idempotency, a canonical UTC timestamp with millisecond precision, a validated flag key and an optional subject identifier. The subject identifier, when permitted, is an environment-scoped HMAC-SHA-256 pseudonym; it is omitted for aggregate-only attribution. It is not a raw user ID and must not be treated as anonymous data.

Tenant scope is intentionally absent from the event payload. The future ingestion service will derive organization/project/environment ownership from the authenticated environment-scoped evaluation credential and store trusted scope as separate metadata. Events do not carry raw user context, targeting attributes, credentials, authorization headers, IP addresses or user-agent strings. A strict parser rejects additional fields and malformed identifiers or timestamps.

ANALYTICS-001 adds contracts and validation only. It does not create an ingestion endpoint, database table, migration, queue, Redis/BullMQ worker or runtime dependency. ANALYTICS-002 will own authenticated ingestion, idempotency storage, server-side subject pseudonymization and retention policy.


## 43. Authenticated analytics ingestion and idempotent persistence (ANALYTICS-002)

`POST /analytics/events` accepts a bounded batch (1–100) under the active environment-scoped evaluation credential. The shared v1 parser validates normalized evaluation/exposure events; the API additionally accepts an optional transport-only `subjectKey`, never `subjectId`, and converts it to an environment-domain-separated HMAC-SHA-256 digest using the dedicated `ANALYTICS_SUBJECT_HMAC_SECRET`. The raw subject key is not persisted. Without that optional secret the endpoint remains available for aggregate-only events and rejects subject-level batches with 503.

The endpoint derives environment ownership from `EvaluationCredentialGuard` and accepts no organization/project/environment selectors. Exposure events must link to an evaluation event in the same authenticated environment with the same flag key and subject pseudonym. They may reference an evaluation in the same batch or an already persisted one.

The `public.analytics_event` table stores normalized JSON plus indexed scope/type/flag/time/pseudonym/source columns. Its unique `(environment_id,event_id)` key scopes idempotency per environment. Batch writes run in one transaction, use conflict-safe inserts and compare canonical content: identical retries are accepted as duplicates, while reusing an event ID with different content produces 409 and rolls back other new rows in that batch. Database constraints enforce the supported event version/type, flag format, subject digest, object payload and event/source shape.

The integration suite exercises the endpoint against disposable PostgreSQL. No production/Neon migration, write, Redis/BullMQ, background worker, aggregation, reporting, retention job or deployment is introduced in this chunk.


## 44. Analytics queue decision and database-native aggregation direction (ANALYTICS-003/004)

ANALYTICS-003 is a conditional infrastructure gate, not an automatic requirement to install Redis and BullMQ. The current analytics flow is a bounded, authenticated 1–100 event batch: strict validation, exposure reference checks, persistence, idempotency and response all complete synchronously in a PostgreSQL transaction. There is no current event consumer, scheduler, external side effect or expensive transformation that needs asynchronous execution. No latency/throughput measurement demonstrates a queue requirement.

DEC-064 therefore defers Redis/BullMQ. The next active work is ANALYTICS-004: begin with bounded database-native aggregation against the canonical event table, keeping PostgreSQL authoritative and avoiding a second stateful service until measurement justifies it. Revisit a queue if recurring aggregation/backfill cannot fit a measured processing window, event volume creates unacceptable ingestion latency, or a downstream consumer needs independent retries/backpressure.

If a queue becomes necessary, use a PostgreSQL transactional outbox to bridge durable committed events to BullMQ. Do not perform an unprotected database-write-then-Redis-enqueue dual write. Jobs must have deterministic identities and idempotent consumers, bounded retry/backoff, failed-job/dead-letter handling, and queue health/lag observability. Redis should enter Compose and CI only alongside the first real producer/consumer.


## 45. Bounded database-native analytics aggregation (ANALYTICS-004)

The canonical `public.analytics_event` table remains the source of truth. `public.analytics_daily_rollup` stores one UTC-day bucket per environment and flag key, with 64-bit evaluation, enabled-evaluation, disabled-evaluation and exposure counts. The rollup has no subject ID or event payload.

The API package provides an operator-invoked aggregation command for a 1–31 day UTC range with an inclusive start and exclusive end. It atomically deletes and reconstructs the requested buckets from `occurred_at` grouped by environment, flag and UTC date. A transaction-scoped PostgreSQL advisory lock serializes rebuilds. Re-running a range is safe and incorporates late-arriving events; later commits are included by the next run. The database transaction preserves the previous buckets if rebuild fails.

This is deliberately not a queue, scheduled worker or public reporting API. ANALYTICS-005 will read the rollup; Redis/BullMQ remains deferred under DEC-064 until measured work warrants it.


## 46. Read-only environment analytics statistics (ANALYTICS-005)

The API exposes `GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/analytics/stats` as a management surface. The route requires a verified management JWT and the canonical organization membership permission `analytics:read`; runtime `ff_eval_` SDK credentials are not interchangeable with management identity. Owner, admin and member roles may read aggregates.

The service validates the active environment under the requested project and organization using the trusted organization ID from membership authorization. The query requires inclusive UTC `from` and `to` dates, allows at most 31 calendar days and accepts an optional validated `flagKey`; unknown query properties are rejected. Results are read exclusively from `analytics_daily_rollup`.

Totals and daily flag buckets expose decimal-string BIGINT counts for evaluations, enabled/disabled evaluations and exposures. Missing buckets are omitted, and an empty query returns zero totals with an empty daily list. No raw event payload, event row, subject pseudonym or subject key is exposed. The endpoint does not trigger aggregation; ANALYTICS-004's operator command controls rollup freshness.

## 47. Read-only environment analytics dashboard (ANALYTICS-006)

- The authenticated web app exposes `/dashboard/analytics` as a server-rendered reporting surface over the ANALYTICS-005 environment statistics endpoint.
- The server obtains the Better Auth session and uses the server-only feature API client; the management JWT is never passed to client components or browser responses.
- Projects and active environments are selected only from membership/project-scoped management API results. The server helper supplies the canonical active organization ID.
- The UI defaults to seven UTC days and permits up to 31 inclusive UTC days plus an optional strict flag key. API checks remain authoritative.
- BIGINT counters stay decimal strings. The display includes only aggregate totals and daily flag rows; no raw events or subject pseudonyms.
- Rollups remain operator-refreshed by ANALYTICS-004. The web page neither aggregates nor schedules work.
- See DEC-067 and [ANALYTICS_API.md](ANALYTICS_API.md).

## 48. Experiment and variant persistence model (EXP-001)

- `public.experiment` is owned by a project and references one feature flag through a composite `(flag_id, project_id)` foreign key, ensuring both belong to the same project.
- Experiment `key` is unique within the project. A checked lifecycle string defaults to `draft` and permits `running`, `paused`, `completed` and `archived`; transition semantics are not part of this model-only chunk.
- `public.experiment_variant` stores each experiment's stable variant key, display name, JSON-object `payload` and `is_control` marker. Variant keys are unique per experiment.
- A PostgreSQL partial unique index enforces at most one control variant per experiment. Draft experiments are allowed to remain incomplete while variants are authored.
- Foreign keys use restrictive deletes to preserve experiment definitions and their variants. No assignment, traffic weighting, evaluation behavior, event tracking, reports or statistical calculations are included.
- See DEC-068; later EXP-002/003/004/005 own assignment, event tracking, reporting and statistical interpretation.

## 49. Experiment allocation and deterministic variant assignment (EXP-002)

- `public.experiment_variant.allocation_weight` stores integer basis points from 0 to 10,000. Zero is the safe draft default; the database checks individual bounds but does not attempt a cross-row sum constraint.
- A configuration is assignable only when there are at least two positive-weight variants, exactly one positive-weight control variant, and all variant weights sum to 10,000. The assignment helper rejects incomplete or malformed configurations rather than silently defaulting.
- The experiment bucket is a versioned SHA-256 0–9,999 value derived from the immutable experiment UUID and validated user ID with domain separation and unbiased rejection sampling. It is independent of environment, variant ordering, weights and process state.
- Half-open bucket intervals are built after sorting variant keys in ascending code-point order. This makes assignments independent of Prisma/database row order and gives deterministic boundary behavior.
- Assignments are computed, not persisted. Changing weights may move a user between variants; subject-level persistence, runtime evaluation/SDK integration, management routes, exposure/conversion events and reporting remain out of scope.
- See DEC-069 and [experiment assignment tests](../apps/api/tooling/experiment-assignment.test.mjs).


## 50. Experiment exposure and conversion event tracking (EXP-003)

- The existing `POST /analytics/events` endpoint accepts two new version-1 event types: `experiment.exposed` and `experiment.converted`. It remains protected by the environment-scoped `ff_eval_` credential.
- An experiment exposure records the project-scoped experiment, stable variant key, source evaluation event and subject. Ingestion requires a running experiment, positive allocation for the selected arm, a successful same-flag/same-subject evaluation in the authenticated environment, and a variant matching the EXP-002 deterministic assignment.
- A conversion event records a stable `conversionKey` and a prior exposure ID. The referenced event must match environment, experiment, variant, flag and subject, and must not occur after the conversion. Late conversions remain valid while the experiment is paused or completed.
- Typed `experiment_id` and `experiment_variant_id` references preserve attribution in canonical `analytics_event`; a source-exposure reference links conversion outcomes to recorded exposures. Experiment and variant foreign keys restrict deletion while events remain.
- Both experiment event types require `subjectKey` equal to the identity used for the EXP-002 assignment. The ingestion service only stores the environment-scoped HMAC digest, never the raw key.
- The existing feature-flag rollup query intentionally counts only `feature_flag.evaluated` and `feature_flag.exposed`; experiment conversions are not included in the current analytics dashboard. EXP-004 owns experiment reporting.
- See DEC-070 and [ANALYTICS_API.md](ANALYTICS_API.md).


## 51. Experiment conversion reporting (EXP-004)

- Read-only management endpoint: `GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/experiments/:experimentId/report`.
- Requires the verified management JWT and `analytics:read`. The service repeats canonical organization membership checks and verifies the non-archived environment/project relationship and project-owned experiment. `Environment` has no separate status field; `archivedAt IS NULL` defines reportable environments. Experiments are project-scoped, while event metrics are filtered by the selected environment.
- Requires an inclusive UTC date window of at most 31 calendar days and a strict lowercase kebab-case `conversionKey`. Every configured variant is returned even when no exposure events exist for that arm.
- Aggregates canonical exposure events directly from `analytics_event`. A matching conversion counts only when its event time is in the same report window and its source exposure is in that window; this keeps converted subjects a subset of the reported exposed cohort.
- Returns event counts, distinct HMAC-subject counts and a percentage conversion rate rounded to two decimal places. PostgreSQL BIGINT counts remain decimal strings; a rate is `null` for an arm with no exposed subjects.
- Overall unique-subject totals are deduplicated across variants. No event payload, raw subject key, HMAC subject ID or event-level export is returned.
- Existing feature-flag daily rollups remain unchanged. This descriptive report does not perform statistical significance testing; EXP-005 owns statistical interpretation.
- No new table, migration, queue, scheduler, SDK change, dashboard UI, Neon/production write or deployment is included. See DEC-071 and [ANALYTICS_API.md](ANALYTICS_API.md).

 
## 52. Experiment statistical-readiness safeguards (EXP-005)

- The EXP-004 report includes an `analysis` object that remains `descriptive_only` and sets `inferentialTest` to `null`. EXP-005 emits no p-values, frequentist confidence intervals, significance labels or causal-effect claims. ADV-001 adds a separate exploratory-only Bayesian posterior summary; it does not relax these readiness gates.
- The readiness helper reports explicit `validated`, `failed`, `unverifiable` and `not_evaluated` statuses. Binary per-subject conversion outcome is defined and validated; subjects with exposure events in multiple variants are counted from canonical `analytics_event` rows for the selected environment and event-time cohort.
- Stable assignment is unverifiable because EXP-002 assignments are computed, not persisted, and EXP-003 does not retain a historical allocation-weight/configuration snapshot. The current `allocationWeightBasisPoints` field is current configuration, not historical evidence.
- Sample-ratio-mismatch and multiple-comparison checks are not evaluated; subject independence is unverifiable. A zero cross-variant count does not prove stable assignment or subject independence.
- `HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED` is always a blocking reason; `SUBJECT_APPEARS_IN_MULTIPLE_VARIANTS` is also added when the observed cross-variant count is nonzero.
- No assignment persistence, allocation-history storage, migration, queue, scheduler, dashboard UI or production/Neon write is included. See DEC-072 and [ANALYTICS_API.md](ANALYTICS_API.md).

 
## Bayesian experiment analysis (ADV-001)

- The EXP-004 report now includes separate per-variant Beta–Binomial posterior summaries using an independent fixed Beta(1,1) prior. The binary observation is one distinct exposed subject with at least one matching conversion for the selected key versus none.
- Posterior shape parameters and counts remain decimal strings; the posterior mean is formatted using integer arithmetic. An equal-tailed 95% Bayesian credible interval is returned up to 1,000,000 exposed subjects per arm; above that bound, exact posterior shapes and mean remain available but the numeric interval is null.
- The output is always exploratory_only and decisionEligible=false. It does not calculate arm-to-arm superiority/winner probabilities, p-values, frequentist confidence intervals, significance labels or ship/stop advice.
- Historical assignment and allocation snapshots remain absent, so assignment stability and sample-ratio assumptions remain unverifiable; independence between subjects also cannot be proven from the event stream. The EXP-005 descriptive-only status and blocking reasons remain unchanged. See DEC-092 and ANALYTICS_API.md.

## 53. Audit event schema and actor model (AUDIT-001)

- Adds `public.audit_event` as a tenant-owned audit envelope. `organization_id` references canonical `auth.organization.id`; optional `project_id` is constrained to that organization; optional `environment_id` is constrained to the selected project.
- The actor is discriminated as `user` or `service`. A user actor ID is the verified Better Auth JWT subject (`ApplicationPrincipal.subject`); a service actor ID is a stable application-owned identifier. Actor IDs are opaque text and intentionally have no FK to `auth.user`, so future audit evidence is not coupled to user profile lifecycle.
- Each event records an action key, resource type and opaque resource ID, optional request correlation ID and database-generated `occurred_at`. Nullable `before_state`/`after_state` JSON-object columns are reserved for AUDIT-002; `metadata` is a non-null JSON object defaulting to `{}`.
- Database checks validate actor type, non-empty actor/resource/request identifiers, action/resource naming, and object-shaped snapshots/metadata. Indexes support organization chronology, project chronology, resource history and actor history.
- This chunk defines persistence and shared types only. No mutation hooks, audit write service, read API or approval workflow is included. AUDIT-002 owns transactionally recording sensitive changes; AUDIT-003 owns tenant-scoped reads. See DEC-073.


## 54. AUDIT-002 — transactional management audit writes

Project, environment, feature-flag, environment configuration and evaluation credential issue/revoke mutations record an audit event in the same Prisma transaction as the state change. The writer requires the interactive transaction client, so audit failure rolls the mutation back. User actors use the verified JWT subject only. Snapshots are allowlisted and omit descriptions, targeting rules/values, profiles, credentials and raw request bodies. Changed-field metadata contains field names only. No-op updates and repeated archives do not emit duplicate events. Retrieval remains deferred to AUDIT-003.


## 55. Tenant-scoped audit event retrieval (AUDIT-003)

- Adds read-only `GET /organizations/:organizationId/audit-events` with verified management JWT authentication and distinct `audit:read` permission. Owner/admin roles are granted the permission; ordinary members are not.
- The service repeats membership authorization against canonical `auth.member` and pins every read to the returned organization ID. Optional project, environment, actor, action, resource, request and UTC time filters remain conjunctive with tenant scope.
- Results sort by descending `occurred_at` and event UUID; pagination uses an opaque event-ID cursor with a default page size of 50 and hard maximum of 100. Cursor validation requires the cursor event to belong to the same tenant and satisfy the same filters.
- The response exposes only persisted audit event fields, including the AUDIT-002 allowlisted before/after states and metadata. It performs no user-profile joins and includes no credential or raw targeting content.
- No schema/migration, audit write changes, approvals, export, Neon/production write or deployment is introduced. See DEC-075.


## 56. Two-person approvals for flag configuration changes (AUDIT-004)

- The owner/admin environment-configuration PATCH is a proposal submission and returns HTTP 202 with a pending approval request. It does not change the evaluator's persisted configuration.
- Approval requests are bound to one organization, project, feature flag and environment. PostgreSQL composite foreign keys enforce those ownership relationships; a partial unique index permits only one pending request per flag/environment target.
- The proposal stores the complete validated target configuration and a SHA-256 fingerprint of its baseline. Approval fails with 409 if the current configuration no longer matches that baseline; callers must submit a fresh proposal rather than approving stale intent.
- Only organization owners/admins can list or decide requests. The requester cannot approve or reject their own proposal. A database CHECK constraint also prevents a decision actor from matching the requester.
- Approval updates request state, applies the configuration, and records both the configuration mutation and approval decision in one Prisma transaction. Audit failure rolls back the decision and configuration together. Environment refresh is published only after commit and remains best-effort.
- Rejection changes only the request state and writes the decision event. Audit snapshots record enabled/rollout and whether targeting is configured; they never include raw targeting values. See DEC-076.
- This slice governs the management HTTP PATCH route; the internal `FeatureFlagService.setEnvironmentConfiguration` remains available to trusted application code. No production database write or deployment is part of this chunk.


## 57. SEC-001 — tenant isolation and RBAC review

- Reviewed every organization-scoped API controller: projects, environments, feature flags, evaluation credentials, audit events, approval requests, analytics statistics and experiment reports. The controller route inventory is now pinned by a test asserting that every route carries its operation-specific `ORGANIZATION_PERMISSION_METADATA` and the ordered `BearerAuthGuard` then `OrganizationPermissionGuard`.
- The role matrix remains explicit: owners receive all product permissions; admins receive all except `organization:delete`; members receive only organization/project/environment/flag read and analytics read. Members cannot create/update/archive, manage evaluation credentials, read audit history or list/decide approvals.
- The membership guard resolves roles from canonical `auth.member` using the verified JWT subject and organization route parameter. Request body/query/session organization selectors do not grant membership. Project/environment/flag services, audit, approval, credential and analytics/report services repeat authorization at their service boundary and bind database reads/writes to the returned organization and validated parent IDs.
- Evaluation and analytics ingestion use a separate credential trust boundary: the environment is derived from a verified active environment-scoped credential; caller request bodies, query parameters and URL selectors cannot choose organization/project/environment scope. Stream revalidation matches credential digest and derived environment pair.
- New disposable-PostgreSQL integration coverage creates two organizations with independent owners and proves credential issue/revoke cannot be redirected across tenant/project/environment/credential IDs. Existing signed-JWT integration suites continue to cover project/environment, flag, audit, approval, analytics and report isolation.
- The review found no critical/high tenant-isolation or RBAC defect in the organization-scoped HTTP API. Internal provider methods that accept a trusted environment ID remain application-internal contracts; they are not directly exposed as management routes. See DEC-077.


## 58. SEC-002 — management and SDK credential lifecycle/security review

- Management identity remains separate from SDK evaluation credentials. Better Auth issues EdDSA management JWTs with a 15-minute expiry; both the issuer and API verifier consume the shared MANAGEMENT_JWT_MAX_AGE contracts constant. The API pins the algorithm, issuer and audience, requires registered claims, and enforces that maximum token age. Only the verified JWT subject becomes the application principal.
- The web server resolves the Better Auth cookie session, obtains the management JWT server-side, sends it only to the configured HTTPS API origin, disables response caching and rejects redirects. The browser does not receive the management bearer token.
- SDK evaluation credentials contain 32 cryptographically random bytes encoded as base64url with the ff_eval_ prefix. The database stores only the SHA-256 digest. The raw token is returned once from credential issuance; that response carries Cache-Control: no-store. Audit snapshots omit both token and digest.
- Remote SDK API origins must use HTTPS. Plain HTTP is accepted only for the exact localhost, 127.0.0.1 and [::1] development loopback hosts; arbitrary *.localhost names are not allowlisted. Evaluation POST and refresh SSE requests reject redirects so their Authorization header cannot be forwarded to a redirected origin.
- Every evaluation request revalidates the credential against its digest and active environment/project. Revocation therefore rejects subsequent evaluations. Existing SSE subscriptions store only the digest/environment pair, are batch-revalidated every 30 seconds, and close on revocation, archival or revalidation failure.
- Evaluation credentials are long-lived: the current schema has no expiry, automatic rotation or credential re-display. Rotate by issuing a replacement, deploying it to consumers, then revoking the old token. Management JWT validation is stateless with respect to Better Auth session revocation, so an already-issued JWT can remain valid until its 15-minute expiry.
- SDK evaluation cache entries have a 30-second TTL. With an active stream, terminal 401/403 invalidates the cache; without a stream, a previously cached result can remain visible until TTL expiry. No schema migration or production/Neon operation was introduced. See DEC-078 and docs/SDK_API.md.
\n\n## 59. SEC-003 — endpoint-specific rate limits and abuse protections

- Evaluation POST remains capped at 60 requests/minute per verified environment credential digest. Analytics ingestion has a separate 30 requests/minute per credential budget; its existing batch ceiling is 100 events. SSE open attempts use a separate 20/minute per credential budget in addition to five concurrent streams per credential and 1,000 process-wide connections.
- Management operations are keyed by a SHA-256 hash of the verified JWT subject and have independent endpoint scopes: issue evaluation credentials 10/10 minutes; revoke 30/minute; audit list 60/minute; approval list 60/minute; approval decisions 10/minute; analytics statistics 30/minute; experiment report 20/minute.
- The common limiter uses fixed windows, separate scope+identity buckets and a bounded 10,000-entry process-local map. Expired buckets are pruned under pressure; when the map is still full, new buckets are denied. Over-budget requests receive 429 and Retry-After.
- The management guard order is bearer verification, endpoint rate limit, then canonical organization membership/permission. Credential-backed ingestion and SSE use the validated evaluation credential digest after EvaluationCredentialGuard. No raw bearer token or raw management subject is used as a limiter key.
- **Operational boundary:** quotas are per process and reset on restart. Multiple API replicas multiply the aggregate allowance; use a shared ingress or distributed limiter before treating these as cluster-wide quotas. The guards run after authentication and do not limit invalid-bearer attempts or public Better Auth endpoints. Fixed-window quotas can permit bursts at window boundaries. No Redis, schema change or production operation was introduced; see DEC-079.



## 60. SEC-004 — validation, error handling, idempotency and data protection

- Request validation remains explicit at the service boundary. Management body/query inputs use strict Zod objects and static errors; evaluation and analytics use shared contract parsers. Unknown fields are rejected rather than stripped or mass-assigned. The security review deliberately avoids a global ValidationPipe that could change established coercion/error contracts.
- Fastify JSON request bodies are explicitly limited to 256 KiB. Oversized bodies fail with 413 and malformed JSON with 400 before route handling; regression tests assert submitted marker strings and credentials are not reflected in responses.
- Serializable mutation transactions retry only Prisma P2034 serialization/deadlock conflicts by replaying the entire transaction up to three attempts with 10/20 ms backoff. Unique violations and application/domain errors are not retried. Exhaustion returns a generic 409 retry response without database error text.
- Transactional audit writes stay within the same database transaction as each mutation. Stream refresh publication and one-time credential responses are outside the transaction and happen only after commit. Existing update no-ops, archive/revocation no-ops and analytics event-ID exact replay semantics remain unchanged.
- The retry unit suite verifies bounded attempts, success after transient conflict, non-retry of P2002/domain failures and sanitized exhaustion. HTTP integration verifies JSON body limits and non-reflection. Existing disposable-PostgreSQL mutation, approval and analytics suites cover database atomicity and idempotency.
- No schema migration or persistent retry/idempotency table is introduced. See DEC-080.

## 61. SEC-005 — security regression coverage and residual-risk register

- The API CI coverage-contract test asserts that the authentication/JWT, organization authorization, management/flag, Serializable retry, evaluation credential/rate-limit/SSE/ingestion, audit schema/mutation/read and approval suites remain declared in their package scripts and invoked by the pull-request and `main` workflow. It also pins the SDK transport/resilience test suite and confirms the explicit 256 KiB JSON body ceiling is wired into the production Fastify adapter at startup.
- The coverage-contract test is a guard against accidental CI/test-script drift. It does not replace the behavioral suites it references, prove absence of vulnerabilities or act as an external security assessment.
- `docs/SECURITY_POSTURE.md` is the canonical residual-risk register. Open boundaries include process-local and post-authentication rate limits; manual evaluation credential expiry/rotation; bounded management JWT, stream and cache revocation windows; trusted internal service contracts; audit retention/governance; external security testing; and infrastructure/operations assurance.
- SEC-001 through SEC-005 completion does not confer production-ready status. Public production exposure still requires the infrastructure, operational and independent security gates recorded in the risk register. See DEC-081.


## 62. API liveness and database readiness (OBS-002)

- `GET /health` is a public, dependency-independent liveness probe. It reports that the API process can serve an HTTP request and deliberately performs no PostgreSQL or external-service query.
- `GET /health/ready` is the public readiness probe. It calls the existing `PrismaService` with a minimal `SELECT 1`, bounds each response to one second and coalesces concurrent database queries. Healthy results are cached for one second; failures/timeouts are cached for 250 ms to dampen repeated unauthenticated probes while allowing rapid recovery.
- A failed or timed-out query maps to HTTP 503 and a generic `{ status: "error" }` response. Never include the Prisma exception, database host, connection URI, username, password or any other dependency detail in the response. A generic structured warning is emitted once when readiness transitions to unavailable; raw dependency errors are not logged.
- Both routes use the normal Fastify request pipeline and retain `x-request-id` response correlation. Neither route uses bearer authentication or tenant authorization. The short cache plus single-flight probe bounds database work from concurrent public readiness requests.
- Operational distinction: orchestration liveness should target `/health`; readiness should target `/health/ready`. A database outage should remove the instance from ready traffic without turning the healthy API process into a liveness failure.
- Unit tests cover successful readiness, cache/single-flight behavior, bounded timeout, sanitized 503 and warning behavior, and liveness independence. A real-process HTTP integration test checks both endpoints against disposable PostgreSQL; its HTTP waits and child-process cleanup are bounded. CI does not connect to Neon/production for these checks.


## 63. Bounded API HTTP request metrics (OBS-003)

- Metrics are process-local and disabled by default. Set `API_METRICS_ENABLED=true` and a 32–256 character `API_METRICS_TOKEN` to expose `GET /metrics`.
- Scrapes require a Bearer token checked with a constant-time comparison. Successful responses use Prometheus text and `Cache-Control: no-store`; scrape requests are excluded from recorded traffic. When metrics are disabled, the route is not registered and returns 404.
- Export request counters, duration histograms and active-request gauge. Labels are normalized method, Fastify route template and status only; cap at 250 series with an overflow bucket.
- Never label raw URLs, queries, request IDs, auth data or tenant/resource identifiers. Metrics reset on restart and each replica must be scraped independently; restrict ingress to trusted scrapers.
- Defer OTel SDK/traces until collector, destination, protocol, sampling and access policy are selected (DEC-084). CI verifies exposition, auth, privacy and cardinality against disposable PostgreSQL.

## 64. Analytics daily rollup query and time-window index (OBS-004)

- `AnalyticsAggregationService.rebuildDailyRollups` rebuilds all environments for a bounded UTC date range. Its filter is global on `analytics_event.occurred_at`; existing analytics indexes begin with `environment_id` and do not directly support that cross-environment date predicate.
- The analytics_event table constraint permits only `feature_flag.evaluated` (evaluation/enabled/disabled counts) and `feature_flag.exposed` (exposure count). Both contribute to the four stored daily counters; there is no event-type subset for a partial index to exclude.
- A standard B-tree index named `analytics_event_rollup_occurred_idx` covers `occurred_at` and supports the global time-window predicate. It is declared in Prisma. The supported `db:migrate:deploy` command first applies Prisma's migration marker, then creates or repairs the physical index with `CREATE INDEX CONCURRENTLY` outside the migration transaction, serialized by a dedicated PostgreSQL advisory lock.
- CI (PostgreSQL 18.7 service image) seeds 120,000 synthetic, time-distributed evaluation/exposure events with valid source-evaluation links against disposable PostgreSQL, runs `ANALYZE` and `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` using the production query's filter/grouping shape, and asserts the intended index appears in the actual plan. The pinned major version makes planner changes explicit for review.
- The same test calls the real aggregation service and compares daily, per-flag evaluation/enabled/disabled/exposure counts with an independent SQL reference query. It does not assert a wall-clock latency threshold; plan shape is the reproducible evidence for this selective fixture.
- No Neon/production database write, live query-plan claim, deployment or runtime dependency is introduced. Revisit index effectiveness with representative production-safe telemetry after deployment, including write amplification and storage cost.


## 65. Evaluation HTTP load baseline (OBS-005)

- CI exercises the actual `POST /evaluation` path through the NestJS `AppModule` and the Fastify adapter used by application startup, bound to an ephemeral loopback port. The fixture and evaluation credentials are created in disposable PostgreSQL and removed after the test.
- The request path includes evaluation-credential hashing/lookup, credential-scoped fixed-window rate limiting and the normal active flag/environment configuration lookup. It uses one enabled 100%-rollout flag and a request context with one scalar attribute.
- The workload measures concurrency 1, 4 and 8. Each profile performs 8 warm-up requests followed by 120 measured requests with 4 dedicated random evaluation credentials; each credential therefore receives 32 requests, below the existing 60-request/minute process-local budget.
- CI records Node and PostgreSQL versions, GitHub Actions run/commit identity, response status/error counts, throughput and p50/p95/p99/mean/min/max latency. A configurable request timeout defaults to 30 seconds; only successful, semantically valid responses contribute latency samples. Metrics are disabled and Pino request logging is set to `silent`.
- The benchmark enforces HTTP 200 and the expected configured-true response, but no latency pass/fail threshold. Results characterize the GitHub-hosted runner, one API process, loopback networking and seeded disposable PostgreSQL only. They are not an SLO, production capacity estimate or measurement of Neon. See DEC-086 and `docs/PERFORMANCE_BASELINE.md`.


## 66. Production configuration and secret-management boundary (DEPLOY-001)

- The platform is two services: Next.js/Better Auth web with PostgreSQL/Kysely ownership of schema `auth`, and NestJS/Fastify API with Prisma ownership of schema `public`. They may share a database instance while keeping separate schema/migration ownership.
- Web runtime configuration includes `BETTER_AUTH_SECRET`, canonical HTTPS `BETTER_AUTH_URL`, pooled `AUTH_DATABASE_URL`, `AUTH_JWT_AUDIENCE`, server-only HTTPS `FEATURE_FLAGS_API_URL`, and optional Resend settings. Live email remains disabled until a verified sender and protected `RESEND_API_KEY` are configured.
- API runtime configuration includes pooled `DATABASE_URL`, HTTPS `AUTH_JWT_ISSUER` and same-origin `AUTH_JWKS_URL`, the same `AUTH_JWT_AUDIENCE`, `PORT`, `API_LOG_LEVEL`, optional metrics settings, and optional `ANALYTICS_SUBJECT_HMAC_SECRET`. Metrics are disabled by default; subject-level attribution is unavailable without its dedicated HMAC secret.
- `DIRECT_URL` and `AUTH_DATABASE_URL_DIRECT` are schema-operation inputs, not request-time runtime inputs. Better Auth migration/constraint commands run before Prisma product migrations. The Prisma `db:migrate:deploy` wrapper also ensures the OBS-004 time index with `CREATE INDEX CONCURRENTLY`; run schema operations from one controlled release task, not concurrently from application replicas.
- Production secrets belong in a selected provider's protected secret facility and are unique per environment. The checked-in development templates currently reuse one owner role across database URL variants; production least-privilege role grants are not provisioned by the repository and need separate review. No secret values are checked in.
- `render.yaml` describes development only; `render.production.yaml` is the manually promoted production candidate selected in DEPLOY-004. The production Render services, Neon project, roles, secrets, notification destination and backup policy have not been provisioned. See `docs/DEPLOYMENT_TARGET.md`, `docs/PRODUCTION_CONFIGURATION.md` and DEC-089.

## DEPLOY-002 container packaging

The web and API are built as separate root-context Docker images so both can consume the pnpm workspace and shared contracts. The web image uses Next.js standalone output; the API image runs `apps/api/dist/main.js`. Both use Node.js 26.13.1, pnpm 12.21.0 for build, an unprivileged runtime `node` user, configurable listener ports and HTTP health checks. Build-time auth settings are disposable non-secret fixtures; runtime secrets are injected only at container start. CI builds both images and exercises their HTTP endpoints.

## DEPLOY-004 production deployment target

- Render is selected for independent production web and API Docker services in Singapore; the candidate uses paid Starter instance tiers and disables automatic deployment. The plan and recurring cost require review before any sync approval.
- Neon is selected for a separate production PostgreSQL project in Singapore. Better Auth `auth` and Prisma `public` remain in the same production database; development Neon resources are not reused.
- `render.production.yaml` is isolated from the development Blueprint. It uses the checked-in non-root Docker images, API database readiness and web homepage health checks, generated Better Auth secret, and protected/manual database and origin variables.
- The API's `AUTH_JWT_ISSUER` is bound to web `BETTER_AUTH_URL`; `AUTH_JWKS_URL` can be omitted because the API derives the same-origin JWKS route from the validated issuer. Runtime services receive pooled URLs only; direct URLs remain in a future serialized migration task.
- No production Blueprint sync, Neon resource, domain, secret, migration, database write or deployment is performed. See DEC-089 and `docs/DEPLOYMENT_TARGET.md`.


## DEPLOY-005 operational monitoring and data recovery

- `tooling/production-healthcheck.mjs` provides credential-free HTTPS probes for the public web homepage, API liveness (`/health`) and API database readiness (`/health/ready`). The `.github/workflows/production-monitor.yml` workflow runs every 15 minutes and is dormant until both production origin variables exist.
- Render's application logs and service metrics are the initial provider-native observability system. Workspace-level failure notifications must be routed to an owner-controlled destination. API request logs include a bounded `x-request-id` and omit sensitive headers, query strings, request bodies and exception stacks. External exception grouping/log export are not yet connected.
- `ops/production-operations-policy.json` sets the Neon production target: Launch-or-higher, 7-day PITR, daily 30-day snapshots, pre-migration manual snapshots and quarterly restore drills into an unfinalized branch. The current development Neon project is Free and remains unchanged; no production snapshot schedule is active.
- Thresholds are initially documented for Render 5xx rate, API p95/p99, CPU and memory. They are operator review thresholds, not an automatically paging alert service. A cross-provider archive and external exception-grouping destination remain outstanding.
- See `docs/OPERATIONS_RUNBOOK.md` and DEC-090. CI validates the monitor and backup policy, not live provider resources or recovery performance.


## 67. Multi-region flag replication study and protocol prototype (ADV-002)

- **Current behavior:** API evaluation reads authoritative PostgreSQL configuration. Management writes use serializable transactions and send best-effort refresh notifications after commit, but `EvaluationEventStreamService` keeps SSE connections in process memory. A mutation in one API process does not fan out to subscribers connected to another process/region.
- **Target topology:** retain one fenced primary writer and treat regional databases as asynchronous read replicas. Every evaluation-affecting mutation increments a per-environment configuration revision and adds a durable outbox entry within the same transaction. A dispatcher publishes a small invalidation message to a durable at-least-once transport partitioned by environment.
- **Consistency fence:** the internal event carries a monotonic writer epoch and per-environment revision as decimal strings. A regional consumer compares the incoming tuple with its published watermark and the replica's applied watermark. Duplicates/stale/out-of-order events are ignored; lagging replicas delay refresh delivery; revision gaps and writer-epoch changes require complete resynchronization. Only after the regional read path has reached the required revision may it publish the unchanged SDK-facing `evaluation.refresh` v1 event.
- **Failover:** primary promotion requires a new writer epoch from a monotonic fencing/lease authority that is not rolled back by database restore. If split-brain safety or epoch continuity is uncertain, keep the control plane read-only. Active-active writes are not supported.
- **Prototype scope:** `packages/contracts/src/realtime/index.ts` defines the internal envelope and pure revision classifier; `apps/api/tooling/region-replication.test.mjs` tests counter range/precision, strict payload validation, duplicates, reordering, replica lag, gaps and epoch change. This does not implement schema revisions, outbox, broker, replica checks, regional cache or runtime wiring.
- **Operational policy:** no stale-serving fallback is enabled. A future region that cannot meet its required revision must route to a caught-up region/primary or become unavailable rather than return an unmarked stale evaluation. Freshness SLO, broker, regional topology, paid resources and failover runbooks require separate review.
- No database migration, provider write, regional replica, broker, Redis, production deployment or live multi-region claim is included. See DEC-093 and [MULTI_REGION_REPLICATION.md](MULTI_REGION_REPLICATION.md).


## 68. Configurable approval quorum workflows (ADV-003)

- **Organization policy:** owners can set the required number of independent approvals from one through five. The policy endpoint is separately guarded by the owner-only `approval:policy` permission; admins can list and decide requests but cannot weaken or change the policy.
- **Capacity check:** policy changes and new proposals verify that the organization has enough distinct owner/admin memberships to provide the requested number of approvers in addition to the requester. This check is repeated at proposal time because membership can change after policy configuration.
- **Immutable request snapshot:** each proposal stores its required quorum. A subsequent policy change applies only to future requests and cannot lower the threshold of an already-pending proposal. Existing organizations with no policy row continue to use one independent approver.
- **Durable voting:** each request/actor pair can have exactly one persisted decision. Approval votes are counted transactionally; intermediate votes leave the request pending and do not mutate evaluator configuration. The final distinct vote changes request state, applies the validated configuration and writes audit events in one serializable transaction.
- **Rejection:** one independent owner/admin rejection vetoes the proposal immediately. The requester cannot approve or reject, duplicate votes are rejected, and stale baseline fingerprints still return HTTP 409 before a vote is recorded.
- **Audit/data protection:** policy changes and every recorded vote produce audit events. Vote audit metadata contains only decision status and quorum counts; it does not contain requested targeting values or configuration payloads. The durable decision table stores actor ID, decision and timestamp.
- **Scope boundary:** approvals still cover only feature-flag environment configuration. There is no expiry, requester cancellation, delegation, staged approver groups, condition-based routing or approval dashboard in this increment. No production/Neon migration or deployment is performed. See DEC-094.


## 69. Bounded tenant-scoped analytics read cache (ADV-004)

- `AnalyticsStatsService` caches only the aggregate rollup read and response construction for an identical organization/project/environment/date/flag-filter key.
- `ExperimentReportingService` caches only the expensive aggregate query results and report model. Its key includes trusted organization/project/environment/experiment identity, the experiment's current metadata and ordered variant definition, the date window and conversion key.
- Both services repeat canonical organization membership authorization and active project/environment/experiment checks before every cache lookup. Authorization decisions and resource existence are never cached.
- A shared in-process LRU holds at most 128 JSON-compatible response values for five seconds. Values are cloned on write/read; failed loaders do not populate the cache. Concurrent same-key misses share one in-flight promise. Keys contain no actor, subject, event payload or credential material.
- This is a per-process optimization, not a distributed consistency mechanism. New analytics events and rollup rebuilds become visible within at most five seconds per process; different API processes may have different cached values during that interval. The authenticated endpoints do not opt into browser/CDN/shared-proxy caching.
- No schema, migration, runtime dependency, Redis, background timer, provider resource, production database write or deployment is added. See DEC-095 and `docs/ANALYTICS_API.md`.

## 70. Credential-safe React bindings (ADV-005)

- @feature-flags/react is a separate React 18/19 peer integration. It exports FeatureFlagsProvider, useFeatureFlag and useFeatureFlags.
- The provider accepts an application-owned evaluator callback, normally a server action or same-origin authenticated proxy. The React package does not import or instantiate the raw credential-bearing SDK client.
- The application server authenticates each evaluation call, derives the authoritative user ID from the verified session and allow-lists any client attributes before calling @feature-flags/sdk. Only the Boolean result returns to React.
- Hooks render the caller default during SSR, evaluate after hydration and ignore stale results from changed dependencies or unmounted components. The optional refresh adapter is application-owned and its subscription is closed during cleanup.
- Raw ff_eval_ credentials and Better Auth management JWTs never enter browser props, state or bundles. Direct browser evaluation/SSE with the raw SDK credential remains prohibited by the SDK security contract.
- No API route, auth provider, schema change, runtime dependency, migration, provider resource, production write or deployment is introduced. See DEC-096 and docs/SDK_API.md.

## 71. Operator-only operations dashboard (ADV-006)

- The web app exposes a dynamic `/operations` page only to signed-in Better Auth users whose exact IDs appear in server-side `PLATFORM_OPERATOR_USER_IDS`. This is a platform-level allowlist, not organization RBAC; an absent or malformed value fails closed.
- The web server makes bounded, no-store requests to API `/health` and `/health/ready`. Optional metrics come from the API's existing bearer-protected `/metrics` endpoint using the server-only web variable `OPS_DASHBOARD_API_METRICS_TOKEN`, which must equal API `API_METRICS_TOKEN`.
- Raw metrics exposition is parsed on the web server; only aggregate request count, HTTP 5xx count/share, active-request gauge and p95 histogram bucket estimate reach the server-rendered page. No labels, route templates, request IDs, tenant/resource IDs or credentials are emitted.
- Counters are API-process-local and reset on restart; multiple replicas are not aggregated. A histogram bucket is an upper-bound estimate, not an exact p95. Disabled or missing metrics are shown as unavailable states, not zero.
- The page is read-only and does not create an alert, notification, paging, tracing or provider integration. Render's provider metrics remain the source for CPU/memory, bandwidth and deploy history; the page does not alter DEPLOY-006's blocked decision.

## Security automation

The repository runs a separate `.github/workflows/security.yml` workflow on pull requests, pushes to `main` and a weekly schedule. It performs CodeQL JavaScript/TypeScript analysis with the `security-extended` query suite, audits the workspace lockfile using the pinned pnpm toolchain at a high-severity reporting threshold. The audit output is visible but temporarily non-blocking because the current baseline contains tracked pre-existing high/critical advisories (GAP-021). Dependabot checks GitHub Actions weekly. Pull-request Dependency Review is deferred because GitHub reports this repository's Dependency Graph is disabled; the unsupported action is not included in CI. Third-party Actions are SHA-pinned; the configuration is covered by a node:test regression contract invoked by the ordinary CI workflow.

CodeQL results are uploaded to GitHub code scanning. The lockfile audit blocks high and critical advisories. This source/dependency automation does not replace DAST, secret scanning, independent penetration testing, infrastructure review or production release evidence.

## 72. Web approval inbox and configuration proposal controls (APPROVAL-UI-001)

- The web application exposes a dynamic, session-authenticated `/dashboard/approvals` page. The active organization is taken from the verified Better Auth session; organization scope and management JWT remain server-side in the existing API client.
- The page reads the existing organization approval policy and tenant-scoped approval request list. It offers pending/all/approved/rejected filters and bounded cursor pagination using the API's maximum 50-row page size.
- Proposal summaries expose only enabled state, rollout percentage and targeting rule/segment counts. Targeting predicates, attribute values, profile information and raw actor identifiers are not rendered. Requester identity is reduced to “You” or “Another organization member”.
- The feature-flag dashboard exposes “Request enable” / “Request disable” forms for each active environment configuration. These submit an allowlisted Boolean proposal through the existing HTTP 202 API route; they never change active evaluator state directly.
- Approve/reject forms use server actions and call the existing organization-scoped endpoints. The API independently enforces canonical membership, owner/admin decision permission, requester self-vote denial, one vote per actor, immutable quorum snapshots, stale-configuration fingerprint validation and transactional audit/application. The active configuration changes only when the required distinct approval quorum completes.
- The web page does not expose approval policy editing, expiry, requester cancellation, delegation, escalation, staged approver groups or conditional routing. No API route/service, schema/migration, dependency, production resource, secret or deployment is introduced. See DEC-101 and GAP-018.
## 73. Owner-managed approval quorum settings (APPROVAL-UI-002)

- The authenticated `/dashboard/approvals` page exposes the current organization quorum and an owner-managed setting to require one through five independent approvals for new configuration requests.
- The web server submits only the `requiredApprovals` value through its existing active-organization API client to `PATCH /organizations/:organizationId/approval-requests/policy`. The active organization and management JWT are resolved from the verified Better Auth session on the server; no organization ID or role claim is supplied by the browser.
- The API remains authoritative. Its `approval:policy` permission is owner-only; the policy value is a bounded integer; and a serializable transaction verifies there are enough distinct eligible owner/admin members other than the requester before it saves.
- The API writes the `approval.policy.updated` audit event in the same transaction as the policy change. The web UI does not persist policy data or create a second audit record.
- Policy updates apply only to requests submitted afterward. Existing requests preserve their captured quorum snapshot, independent votes and decision semantics.
- The web form maps owner-permission, insufficient-approver and invalid-input failures to explicit messages and revalidates the server-rendered approval page after a successful change. The permanent `test:approvals` suite covers form parsing, request payload, errors and refresh behavior.
- No API/service change, database schema/migration, dependency, provider resource, production database write, secret or deployment is introduced. Approval expiry, cancellation, delegation, escalation and conditional routing remain separate gaps. See DEC-102 and GAP-018.

## 74. Requester cancellation of approval requests (APPROVAL-API-001)

- The API exposes `POST /organizations/:organizationId/approval-requests/:approvalRequestId/cancel`. The bearer principal is authenticated and the organization path is authorized with the existing `flag:update` permission; the service separately verifies that the principal subject is the request's original `requested_by` actor.
- Only `pending` requests can transition to `cancelled`. The status is distinct from `rejected`; `cancelled_by` must equal `requested_by`, and `cancelled_at` is the cancellation time. The existing `decided_by` and `decided_at` fields remain null for cancelled requests and retain their approved/rejected meaning.
- Cancellation uses a serializable transaction and a conditional tenant/requester/status update. The `approval.cancelled` audit event is written in the same transaction with the lifecycle state and approval progress. An audit failure rolls back the state transition.
- Prior approval decisions and the request's captured quorum remain intact for audit/history. A database trigger prevents reassignment of `requested_by` after request creation. The cancellation operation never applies or changes feature-flag environment configuration. Moving away from `pending` releases the existing partial unique pending-target constraint so a new proposal may be submitted.
- The API list filter supports `status=cancelled`. A dedicated rate limit bounds cancellation requests. The Prisma migration adds explicit cancellation metadata and tightens terminal-state checks.
- This is an API capability; the dashboard does not yet expose a cancellation action. No expiry scheduler, background worker, delegation, escalation, staged approver groups, conditional routing, production database migration, provider write or deployment is part of this increment. See DEC-103 and GAP-018.

## 75. Requester cancellation controls in the approval dashboard (APPROVAL-UI-003)

- Each pending approval request is matched against the verified server-side Better Auth session subject. Only the original requester sees the two-step cancel confirmation; other organization owners/admins retain their independent approve/reject controls and cannot cancel another request.
- The server action accepts only the request UUID, validates it and calls the existing tenant-scoped active-organization API client. The organization ID and management JWT are resolved server-side. The API independently enforces `flag:update`, immutable requester identity and pending-only cancellation.
- The inbox filter supports `pending`, `approved`, `rejected`, `cancelled` and `all`. The cancelled view uses the existing bounded list endpoint; All includes cancelled records. Cancellation timestamps are rendered without exposing actor identifiers or raw targeting values.
- Successful cancellation revalidates the feature dashboard and approval inbox and redirects to cancelled history. Revalidation failure is logged and does not misrepresent a committed API mutation as failed. API 403/404/409/availability errors map to safe requester-facing messages.
- This is a web-only capability consuming APPROVAL-API-001; no API behavior, database schema/migration, dependency, expiry scheduler, provider resource, secret, production DB write or deployment changes. See DEC-104 and GAP-018.

## 76. Approval request expiry and bounded cleanup (APPROVAL-API-002)

- APPROVAL-API-002 originally established a seven-day lifetime and backfilled existing requests from `created_at`. APPROVAL-API-003 retains seven days as the default but lets organization owners configure a 1–30-day lifetime for future requests. The insert trigger derives the deadline from the row's actual `created_at`; policy changes do not rewrite any existing request deadline. API responses expose `expiresAt` and `expiredAt`.
- `expired` is a terminal state distinct from `approved`, `rejected` and requester-driven `cancelled`. It has a dedicated `expired_at` timestamp and leaves decision/cancellation metadata null. Earlier approver votes and the request's captured quorum remain unchanged.
- Approve/reject requests check the deadline against PostgreSQL `clock_timestamp()` while locking the request row. Cancellation applies the same deadline predicate within its conditional state update. Therefore, the API rejects a late action even before the background sweep reaches the row.
- `ApprovalExpiryScheduler` runs immediately at API startup and then every 60 seconds. Each pass locks at most 100 due pending rows, ordered by deadline, using `FOR UPDATE SKIP LOCKED`. This bounds work and permits multiple API replicas to share the queue without selecting the same locked row.
- Each row transition and its `approval.expired` audit record (service actor `approval-expiry-sweeper`) commit in one serializable transaction. Database timestamps retain PostgreSQL precision. If an audit write fails, the transaction rolls back and the due rows are retried by a later pass.
- Expiry releases the partial unique pending-target slot and never changes flag/environment configuration or deletes votes. The API list supports `status=expired`; the web response contract includes the terminal state and timestamps. The dashboard does not yet add a dedicated Expired filter or expiry-management controls.
- The migration is intended for disposable PostgreSQL CI until separately authorized. No Neon/production migration, dedicated worker process, provider resource, secret or deployment is part of this increment. See DEC-105 and GAP-018.


## 77. Expired approval inbox filter and expiry details (APPROVAL-UI-004)

- The approval inbox accepts `status=expired` and requests the existing tenant-scoped API list filter. The Expired link preserves the same bounded pagination behavior as other status filters. The All view omits the status parameter and remains inclusive of pending, approved, rejected, cancelled and expired records.
- Approval cards show their persisted `expiresAt` deadline. Expired cards also show the `expiredAt` transition timestamp and a fixed explanation that expiry did not apply the proposed configuration and retained earlier votes and the original quorum.
- Expiry details are display-only. The page exposes no approve, reject or requester-cancel action on expired rows. Actor identifiers and targeting predicates remain undisplayed.
- This is a web-only increment that consumes APPROVAL-API-002. No API behavior, migration, scheduler, dependency, production database write, provider resource, secret or deployment changes.


## 78. Organization-configurable approval request expiry (APPROVAL-API-003)

- The existing organization `ApprovalPolicy` now includes `requestExpiryDays`, a bounded integer from 1 to 30. If no policy row exists, the effective value remains seven days; newly created policy rows also default to seven.
- The owner-only policy endpoint remains `PATCH /organizations/:organizationId/approval-requests/policy`. Existing quorum-only callers remain valid; the endpoint supports expiry-only, quorum-only or combined updates. Policy reads expose the effective expiry value.
- PostgreSQL validates the 1–30 bound. The `approval_request` insert trigger reads `request_expiry_days` for `NEW.organization_id` and sets `expires_at = NEW.created_at + configured interval`, preserving database-time anchoring.
- The policy applies only to newly inserted approval requests. Updates never rewrite pending or terminal rows' `expires_at`, votes, quorum snapshots or lifecycle status.
- The existing serializable `approval.policy.updated` transaction records before/after values for both quorum and expiry window. Audit failure rolls the policy update back; no-op updates do not emit a duplicate audit event.
- This increment adds API/database capability and a typed web response field only. Dashboard editing is a separate UI chunk. No production migration, provider resource, secret or deployment change.


## 79. Dashboard control for organization-configurable approval expiry (APPROVAL-UI-005)

- The existing Approval policy panel exposes the effective organization quorum (1–5) and request expiry window (1–30 days). Values are loaded from the existing tenant-scoped policy GET response.
- The form submits both `requiredApprovals` and `requestExpiryDays` through the existing dashboard server action and owner-authorized API method. The helper validates strict integer strings before making the API call; the API remains the authoritative authorization and validation boundary.
- Successful feedback states the new-request policy and explicitly says that existing pending requests keep their original quorum and expiry deadline. Only the approval dashboard is revalidated after a successful mutation.
- This is a dashboard-only change. It does not introduce an endpoint, change API authorization, modify the database schema, rewrite request deadlines, or add delegation/routing behavior. See DEC-108 and GAP-018.


## 80. Proposed organization-scoped approval delegation (APPROVAL-ARCH-001)

- The proposed model is an explicit, same-organization, time-bounded grant that an intended active member must accept. It is not impersonation, membership creation or a role change. The delegate casts a vote under their own verified subject.
- A request snapshots the distinct eligible voter subjects at creation, including accepted delegates then eligible. Later grants do not alter existing requests. The quorum and expiry deadline remain immutable. Actual human subjects are de-duplicated so one person cannot contribute multiple votes.
- Before a delegated vote, the API rechecks the route-selected organization membership, requester self-approval prohibition (a requester cannot use their own outgoing grant to authorize a delegate), pending status and PostgreSQL deadline, request-snapshot eligibility, live grant acceptance/expiry/revocation and the delegator's current owner/admin status. Revocation blocks future delegated votes but never rewrites a decision already committed.
- Do not add `approval:decide` to the global member role. Existing bearer and organization membership guards remain; request-specific delegated eligibility belongs in the approval service. Audit records identify the actual delegate as actor and retain delegator/grant context.
- The conceptual `ApprovalDelegation` and `ApprovalRequestApprover` records, state machine, constraints, endpoint shapes and integration-test matrix are proposed in [APPROVAL_DELEGATION_DESIGN.md](APPROVAL_DELEGATION_DESIGN.md). They are not a finalized schema or API contract.
- **Status:** Accepted with DEC-109 in APPROVAL-ARCH-001 / PR #112. APPROVAL-API-004 implements the approved API/data foundation; APPROVAL-UI-006 delivers the dashboard grant-management UX in PR #115. Notification delivery, escalation, staged approver groups and conditional routing remain separate deferred chunks.
- **References:** DEC-109; GAP-018; APPROVAL-ARCH-001.

## 81. Organization-scoped approval delegation API (APPROVAL-API-004)

- Organization owners opt in through the existing `PATCH /organizations/:organizationId/approval-requests/policy` policy field `approvalDelegationEnabled`. The setting defaults false. Disabling it prevents new grants and excludes delegates from future request snapshots; it does not rewrite existing snapshots.
- `POST /organizations/:organizationId/approval-delegations` lets an active owner/admin create a pending grant to a different active member of the same organization. The intended delegate accepts or declines via the grant-specific routes. The grantor or organization owner may revoke. Grants expire after a database-clock-anchored 1–30 day window (default 30); one pending/active incoming and outgoing slot per subject is enforced by partial unique indexes.
- `GET /organizations/:organizationId/approval-delegations` is tenant-scoped. Owners can review the organization's grant history; other members see only grants in which they are the grantor or delegate. Grant history is retained.
- New approval requests snapshot direct eligible owners/admins plus accepted, active delegates when opt-in is enabled. The requester is excluded and subjects are de-duplicated. The snapshot is immutable; later grants never add voters to a pending request. Existing requests with no snapshot marker retain the legacy direct owner/admin decision path only.
- The member role does not gain global `approval:decide` or `approval:read`. Approve/reject routes use the existing member `flag:read` gate; `ApprovalService` authorizes the actual JWT subject against the request snapshot and current membership. Delegated votes additionally require the same live active grant, its unexpired deadline and the delegator's current owner/admin membership. A delegate with separate direct owner/admin authority may vote under that direct authority, still once as one human.
- Revoke and expiry never delete snapshot rows or committed decisions. A delegated `ApprovalDecision.actorId` is the delegate's own subject; `delegationId` and `delegatorSubject` carry auditable grant context. Database triggers bind snapshot and decision metadata to the same organization, delegate and request.
- Grant state changes, lazy expiry audit, delegated decisions, quorum checks, configuration application and audit writes run within bounded serializable transactions. Refresh publication remains after-commit and best-effort as in the existing workflow.
- **Boundaries:** API/data only in this chunk. Dashboard grant UI is APPROVAL-UI-006; notifications, escalation, staged groups and conditional routing remain separate. Migration validation runs in disposable PostgreSQL CI; no Neon/production migration or write, provider change, secret or deployment.
- **References:** DEC-109; GAP-018; `docs/APPROVAL_DELEGATION_DESIGN.md`; APPROVAL-API-004.


## 82. SEC-008 — refresh the transitive cross-spawn override

- The post-merge Security workflow on PR #113 merge `e0d31f3fae8085a20164eecb500e17de4785d2ae` reported high advisory GHSA-w3gc-668g-rf8f through `foreground-child>cross-spawn@7.1.0`. The blocking dependency audit failed and CodeQL passed.
- SEC-008 updates the supported pnpm workspace override and lockfile resolution to `cross-spawn@7.1.2`; the existing `effect@3.22.1` and `minimatch@11.0.8` pins remain unchanged. Regression coverage asserts the patched package version and lockfile integrity.
- **Status:** Complete — PR #114 merged as `0bfbf97125d801f16f85cde88f853fe0df3ceb85`. PR-head CI [#47483089147](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089147) and Security [#47483089133](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089133) passed; post-merge main CI [#47483620767](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620767) and Security [#47483620782](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620782) also passed.
- **References:** DEC-110; GAP-021; `tooling/security-workflow.test.mjs`.


## 83. APPROVAL-UI-006 — authenticated delegation management dashboard

- **Status:** Complete — PR [#115](https://github.com/armanpreet-singh/feature-flags-platform/pull/115) merged to `main` as `05bd877717a44518ffea252f32b6bcfb24164cf4`; final head `58e3f7058d4046bd6cc3493c4b362579f5ade05d`. Exact-head CI [#47485090548](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47485090548) and Security [#47485090523](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47485090523) passed; post-merge CI [#47486900862](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47486900862) and Security [#47486900754](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47486900754) passed.
- The owner-only policy form includes `approvalDelegationEnabled` and submits it alongside existing quorum and expiry settings through the same owner-authorized API action.
- Grant creation accepts an email for an existing active organization member. The server derives the current subject and active organization from the validated Better Auth session, verifies the owner/admin membership role, resolves the email from the active organization's member list, and invokes the existing API. No browser-supplied subject, organization or role is trusted, and no invitation is sent.
- The dashboard consumes existing tenant-scoped delegation routes. It derives incoming/outgoing labels and lifecycle controls on the server. The display model contains no raw member subjects, emails or organization identifiers.
- The intended delegate may accept or decline pending grants; the grantor or organization owner may revoke a pending/active grant. Revoke requires confirmation; API authorization remains authoritative.
- Permanent web tests assert bounded input, safe server resolution, self-delegation rejection, transition/error behavior, absence of identity/tenant fields from the display model and cache revalidation failure isolation.
- **Boundary:** Web/dashboard only; no new endpoint, permission, schema/migration, notification, invitation, escalation, staged group, conditional routing, production database, provider, secret or deployment.
- **Review automation:** Robin's single-shot review stopped because the 107,642-character filtered diff exceeded the configured 50,000-character limit; no findings or review threads were produced. The limit was not raised.
- **References:** DEC-111; DEC-109; GAP-018; APPROVAL-API-004; APPROVAL-UI-006.


## 84. Authenticated approval dashboard browser regression (QA-001)

- CI includes a focused Chromium browser journey for the authenticated approval dashboard. It opens a fresh browser, verifies the signed-out redirect, registers and explicitly signs in a new test account, creates and activates an organization, then loads the approval policy/inbox/delegation sections and enables delegation through the owner policy control.
- The harness uses Node.js' built-in WebSocket client and Chrome DevTools Protocol against the Chrome binary on the GitHub-hosted Ubuntu runner; it introduces no browser framework or runtime dependency.
- The test uses disposable CI PostgreSQL, the local API and Next.js server, and stub email delivery. The browser-only smoke mode starts Next.js in development mode so its server-side API client can call the loopback HTTP API; normal production build and Docker-container checks remain in place.
- Coverage is intentionally bounded. QA-001 is one Chromium journey and does not replace broader approval-request lifecycle, multi-browser, lint or independent security testing. QA-002 extends this journey to the organization-admin session and owner-only policy boundary; QA-003 adds requester cancellation and independent admin approval; QA-004 adds project/flag create, update and archive flows.


## 85. Approval policy owner/admin role-denial browser regression (QA-002)

- Extend QA-001's dependency-free Chromium CDP journey after the owner has enabled delegation. Sign out, sign in as the second UI-registered test account, activate the same organization as admin, and open the approval dashboard.
- Verify that the admin can reach approval requests/inbox and delegation-management UI, while the owner-only policy panel, policy form and delegation opt-in checkbox remain absent. Allowed admin delegation controls remain visible.
- Reuse QA-001's admin membership seed in disposable CI PostgreSQL; no invitation, email, delegation grant, production database, schema, permission, provider or deployment change is introduced.
- This is a focused browser-level role-boundary regression, not complete approval-request lifecycle or cross-browser certification.



## 86. Approval request lifecycle browser regression (QA-003)

- Extend the existing dependency-free Chromium CDP journey. A project, environment, flag and disabled configuration row are inserted as an isolated fixture inside disposable CI PostgreSQL; the test then uses the real Next.js dashboard and NestJS API for proposal submission, requester cancellation and independent approval.
- First, the owner submits an enable proposal, cancels the pending request through the two-step requester-only confirmation, and verifies the request appears in Cancelled history while the persisted enabled value stays false. The same flag/environment target can then receive a new proposal after the canceled request releases its pending-target uniqueness slot.
- The browser switches to the separate seeded organization admin. The admin must see the pending request and Approve control, not the owner-only policy controls. After approval, the test reads the disposable database and verifies the persisted configuration is enabled. This proves the configuration did not change on request or cancellation and only changed after the independent approval.
- Both accounts, organization membership and product fixture rows are created in disposable CI PostgreSQL only. Email delivery remains stubbed. No invitation, delegation grant, schema/migration, permission, API endpoint, production DB action, provider/secret or deployment change is introduced.
- This is a single Chromium lifecycle regression, not full multi-browser certification. Existing API integration tests remain authoritative for tenant, requester, quorum, transaction and audit invariants.


## 87. Project and feature-flag lifecycle browser regression (QA-004)

- The existing Chromium CDP journey now creates a management project through the authenticated dashboard UI, then creates a feature flag under that project through the visible form. The test does not insert these project/flag records directly.
- It updates the flag's display name and description through the inline edit form and verifies the persisted database values. It then opens the archive flow, checks the key-specific confirmation, submits the confirmed archive and verifies the row remains with an archive timestamp while the active dashboard no longer renders the flag.
- A final browser attempt to create another flag with the archived key must return the project-scoped uniqueness conflict. A database count assertion proves the rejected request did not create a second row.
- All product data and user/organization fixtures are in disposable CI PostgreSQL. The real local Next.js server and NestJS API execute the mutations. No production DB, migration, product permission/API/schema or provider/deployment change; no browser framework or new dependency.
- QA-004 extends QA-001/002/003 in the same single-Chromium journey; multi-browser certification and lint remain separate quality work.


## 89. Cross-browser approval-policy authorization smoke (QA-007)

- The CI-only Playwright 1.65.2 harness verifies the owner/admin approval-policy boundary in fresh Chromium, Firefox and WebKit sessions against local loopback web/API services and disposable PostgreSQL.
- The test registers one owner/admin pair and creates one organization through the UI. The admin membership is seeded only in disposable CI PostgreSQL. The same tenant is retained across all three independent browser contexts; each engine signs in both roles and activates that organization before checking authorization.
- The admin can reach the approval inbox/delegation-management experience and read the policy API, but the server-rendered owner-only policy panel/form/toggle are absent. A direct policy PATCH using the admin's Better Auth JWT must return 403.
- The test checks the persisted quorum, expiry and delegation settings after the rejected request to prove authorization failure caused no mutation. The test does not add roles, permissions, endpoints, application logic or database schema.
- The existing dependency-free Chromium journey remains the deeper approval/request/project/flag lifecycle regression. QA-006 remains the independent cross-browser authenticated-entry smoke.