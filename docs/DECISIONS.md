# Architecture and Engineering Decisions

Last updated: 2026-12-05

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

## DEC-003 — Use PostgreSQL and Prisma for product persistence

- **Status:** Accepted and implemented; current product-domain ORM decision, reaffirmed by DEC-041.
- **Context:** The platform needs relational organization, project, environment, membership, flag and experiment data with transactions and database-enforced constraints.
- **Decision:** Use Prisma ORM 7.10.1 with PostgreSQL for API-owned product tables in schema `public`; use Neon PostgreSQL as the managed development database. Better Auth remains the canonical identity and organization provider and retains its native Kysely/PostgreSQL persistence in schema `auth`.
- **Consequences:** Prisma owns product models and migrations only. Product tables may reference canonical Better Auth organization records but must not duplicate them. Keep tenant isolation, uniqueness, restrictive foreign keys and soft-archive semantics enforced in the database and services.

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

## DEC-006 — Select exactly one authentication provider

- **Status:** Accepted and implemented in AUTH-002. Better Auth is the sole selected provider.
- **Context:** The project specification permits exactly one of Clerk or Better Auth. The web app is Next.js App Router and the separately hosted API is NestJS with the Fastify adapter.
- **Decision:** Use Better Auth. AUTH-001 compared both options; in AUTH-002 the user explicitly chose Better Auth. Configure the Next.js server handler, PostgreSQL/Kysely persistence adapter in the `auth` schema, JWT/JWKS plugin and validated server-only configuration. Do not install or combine Clerk.
- **Consequences:** Auth is configured but not complete: there is no auth schema migration, sign-in UI, transactional email, NestJS JWT verification, protected-route guard or tenant authorization yet. AUTH-003 adds the minimal web session-to-principal mapping; later approved AUTH chunks own API verification and route protection. See [AUTHENTICATION_ASSESSMENT.md](AUTHENTICATION_ASSESSMENT.md) for the comparison and [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md) for the current boundary.

## DEC-007 — Use a pnpm workspace for the web app, API and future SDK

- **Status:** Accepted and verified in FOUND-002
- **Context:** The target product has distinct web, API and SDK surfaces, while the backend should remain a modular monolith.
- **Decision:** Use pnpm workspaces with `apps/*` and `packages/*` globs. The root private package is named `feature-flags-platform` and pins `pnpm@12.21.0`. The intended app/package directories will be created only when their respective chunks begin.
- **Consequences:** The package-manager pin and `pnpm-lock.yaml` are committed. GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) verified Node.js 26.13.1, pnpm 12.21.0, lockfile generation, frozen installation and the workspace listing. Do not add a task orchestrator without need.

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

- Whether future app-specific TypeScript configs need additional environment-specific options; define these when web/API apps are scaffolded. Do not add task orchestration without a demonstrated need.
- Clerk versus Better Auth (AUTH).
- Final organization/project/environment and flag configuration schema (ORG/FLAG).
- Evaluation credential format, caching and rate-limit policy (EVAL/SEC).
- Hosting provider and production topology (DEPLOY).


## DEC-010 — Target the Node.js 26 Active LTS release line

- **Status:** Accepted for the initial runtime baseline
- **Context:** The project needs a supported Node.js runtime for its TypeScript tooling and future frontend/backend frameworks. On 2026-11-19, Node.js 26 had entered Active LTS; Node.js 27 was still Alpha.
- **Decision:** Declare Node.js `>=26.13.1 <27` in the root package engine range. This floor includes the November 11, 2026 security update. Recheck the latest 26.x patch before setting up local developer environments and CI. Node.js 26.13.1 is the current patched 26.x release identified on 2026-11-19.
- **Consequences:** The initial local inspection shell was Node.js 22.16.0 and could not verify the baseline. The declared runtime was subsequently verified on a GitHub Actions runner using Node.js 26.13.1.
- **Source:** [Node.js release schedule](https://nodejs.org/en/about/previous-releases).

## DEC-011 — Pin pnpm 12.21.0 as the workspace package manager

- **Status:** Accepted and verified in FOUND-002
- **Context:** A single package manager and committed lockfile make installs repeatable. pnpm 12 is the current release line and its compatibility table lists Node.js 26 as supported.
- **Decision:** Pin `pnpm@12.21.0` using the root `packageManager` field; declare a pnpm 12 engine range. Generate the lockfile with this exact version once it can be installed.
- **Consequences:** The exact pnpm 12.21.0 executable and lockfile operations were verified on GitHub Actions with Node.js 26.13.1. The original inspection shell remains constrained by its own Node/DNS environment, but this no longer blocks the repository baseline.
- **Sources:** [pnpm installation and compatibility](https://pnpm.io/installation); [pnpm npm release tags](https://www.npmjs.com/package/pnpm).

## DEC-012 — Use a shared strict TypeScript baseline

- **Status:** Accepted and verified in FOUND-003
- **Context:** The future web app, API and SDK share core type-safety expectations, but they will execute in different module/runtime environments.
- **Decision:** Pin TypeScript 7.0.2 as an exact root development dependency. Keep environment-neutral strictness in `tsconfig.base.json`, expose `pnpm typecheck`, and use a root compile-only smoke config until application projects exist. Require each future app/library to add its own environment-specific config extending the shared base.
- **Compiler baseline:** `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `forceConsistentCasingInFileNames` and `skipLibCheck`.
- **Consequences:** TypeScript 7.0.2 is pinned in `package.json` and `pnpm-lock.yaml`. `pnpm typecheck` compiles the strictness smoke fixture with no output. GitHub Actions run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886) verified the compiler version, frozen install, typecheck and effective options. No application framework or runtime dependency was introduced.
- **Sources:** [TypeScript npm releases](https://www.npmjs.com/package/typescript); [TypeScript compiler option guidance](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options).

## DEC-013 — Establish environment-variable and secret-handling conventions

- **Status:** Policy accepted in FOUND-004; the API startup configuration boundary is implemented and verified in FOUND-007.
- **Context:** The root tooling does not currently consume runtime environment variables. The future web and API services will need distinct configuration, and the authentication provider has not yet been selected.
- **Decision:** Use UPPER_SNAKE_CASE names, give each variable an explicit owning service, and document purpose, required/optional status, sensitivity and format. Each application must parse its environment through one typed configuration boundary at startup, validate required values and fail fast without disclosing values. Defaults are limited to safe non-sensitive conveniences; secrets must not have fallback values. Only explicitly public, non-sensitive values may reach browser bundles.
- **Secret handling:** Ignore .env and .env.* in Git; allow only the safe .env.example template. Production secrets must be injected through protected deployment environment/secret facilities. Git ignore rules are not a secrets manager.
- **Consequences:** docs/ENVIRONMENT_VARIABLES.md records the policy. The root example documents a local placeholder for the future API DATABASE_URL; no current application reads it. The API's optional PORT is validated at startup with Zod in `apps/api/src/config/environment.ts`; the web app currently consumes no environment variables. Provider-specific authentication names remain undefined until AUTH-002 selects one provider. Authentication-specific names remain undefined until one provider is selected.

## DEC-014 — Use PostgreSQL 18.7 for local development

- **Status:** Accepted and verified in FOUND-005.
- **Context:** The project needs a reproducible local PostgreSQL environment. On 2026-11-19, PostgreSQL's current stable release announcement listed 18.7 as the latest PostgreSQL 18 patch release; PostgreSQL 19 was still a release candidate.
- **Decision:** Pin the Docker Official Image to `postgres:18.7-bookworm`. Publish container port 5432 only on host loopback (`127.0.0.1`), use a named `postgres_data` volume, and gate readiness with `pg_isready`. Mount the PostgreSQL 18 data volume at `/var/lib/postgresql`, matching the official image's PostgreSQL 18+ layout.
- **Consequences:** `docker-compose.yml` and `.env.example` provide the local service. `docker compose config`, healthy startup, authenticated `SELECT 1`, loopback port binding and persistence after container recreation passed in GitHub Actions run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502). `POSTGRES_*` values initialize a fresh data directory; changing the password variable alone does not rotate an existing database role password. No Prisma client, schema or migration was added.
- **Sources:** [PostgreSQL 18.7 release announcement](https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/); [Docker Official Image PostgreSQL documentation](https://github.com/docker-library/docs/blob/master/postgres/README.md).

## DEC-015 — Establish a persistent, least-privilege baseline CI workflow

- **Status:** Accepted and verified in FOUND-006.
- **Context:** The root workspace and local PostgreSQL Compose configuration now have repeatable setup checks, but previous verification was performed only by one-time workflows that were removed after each chunk.
- **Decision:** Keep `.github/workflows/ci.yml` as the persistent baseline workflow. Run it on pushes to `main` and all pull requests. Grant only `contents: read`, pin the checkout and Node setup actions to reviewed commit SHAs, and use the exact repository toolchain (Node.js `26.13.1`, pnpm `12.21.0`). Verify the committed lockfile with `pnpm install --frozen-lockfile --ignore-scripts`, run `pnpm typecheck`, and validate `docker-compose.yml` using a runner-local `.env` copied from `.env.example`. Do not start PostgreSQL in the baseline workflow.
- **Consequences:** The initial root-only workflow passed in [run #44528500376](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376). FOUND-007 extended the same least-privilege workflow to run root/web/API typechecks, build both apps, validate API environment parsing, smoke-test live web/API responses, and validate Compose config. The final PR run passed in [run #44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619); the post-merge push to main passed in [run #44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448). The workflow still has no write permissions, deployment steps, dedicated unit/integration/browser test framework, lint or security scan.


## DEC-016 — Pin minimal Next.js and NestJS application scaffolds

- **Status:** Accepted and verified in FOUND-007.
- **Context:** The repository needed one buildable application shell per workspace while preserving the Node.js 26 / pnpm 12 baseline and avoiding product implementation.
- **Decision:** Pin Next.js `16.4.6`, React/React DOM `19.3.1`, NestJS core/common/platform-fastify `12.5.1`, and the Nest CLI/schematics `12.0.13`. Use Next App Router and NestJS with the Fastify adapter. Keep the API listener on loopback for the local scaffold.
- **Consequences:** `apps/web` contains a minimal page/layout; `apps/api` contains the `GET /health` endpoint and a Zod-backed startup `PORT` parser. Neither application implements product behavior, authentication or persistence. Exact versions, frozen install, app typechecks and production builds passed in FOUND-007 PR CI [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619).

## DEC-017 — Isolate TypeScript 6 in framework app workspaces

- **Status:** Accepted and verified in FOUND-007.
- **Context:** The root TypeScript 7.0.2 smoke baseline should remain unchanged, but the current Next.js integration and NestJS 12 schematics require the TypeScript Compiler API exposed by the TypeScript 6 package line.
- **Decision:** Keep exact root `typescript@7.0.2`. In `apps/web` and `apps/api`, alias `typescript` to `npm:@typescript/typescript6@6.0.2` and use its `tsc6` binary. Each app retains a distinct `tsconfig.json` extending `tsconfig.base.json`: bundler mode for Next.js and NodeNext/decorator settings for NestJS.
- **Consequences:** The root compiler baseline remains stable while app-specific checks/builds use the compiler API supported by the selected framework integrations. Root and app typechecks and both production builds passed in CI. Reassess this split when the framework/toolchain versions are next upgraded.
- **References:** [Next.js TypeScript compiler API discussion](https://github.com/vercel/next.js/discussions/95633); [NestJS migration guide](https://docs.nestjs.com/migration-guide); [TypeScript 6 package](https://www.npmjs.com/package/@typescript/typescript6).


## DEC-018 — Record the AUTH-001 provider assessment and Better Auth selection

- **Status:** AUTH-001 assessment and AUTH-002 provider selection/configuration complete.
- **Context:** The application is Next.js 16 App Router plus a separate NestJS/Fastify API, with local PostgreSQL. The product needs user sessions, organization membership, invitations, tenant isolation and roles.
- **Assessment:** Clerk remains a valid managed alternative with first-party Next.js and Fastify integrations, but provider-hosted identity and plan-dependent production custom organization roles are trade-offs. Better Auth provides app-owned sessions and organization data, a JWT/JWKS plugin for the API and PostgreSQL/Kysely support.
- **Decision:** The user explicitly selected Better Auth in AUTH-002. It is the only authentication provider in the repository. The web route handler is mounted at `/api/auth/[...all]`; the server config enables JWT/JWKS with issuer, audience and 15-minute expiry. The API's future verifier is deliberately not implemented in this chunk.
- **Guardrail:** This does not constitute complete authentication. No database tables are migrated, no login/registration UI or email delivery is configured, and the API does not yet verify the tokens or authorize tenants.
- **References:** [AUTHENTICATION_ASSESSMENT.md](AUTHENTICATION_ASSESSMENT.md), [Better Auth Next.js integration](https://better-auth.com/docs/integrations/next), [Better Auth PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql), [Better Auth JWT plugin](https://better-auth.com/docs/plugins/jwt).

## DEC-019 — Isolate Better Auth persistence in the PostgreSQL auth schema

- **Status:** Accepted in AUTH-002; schema migration deferred.
- **Context:** Better Auth owns identity/session/JWKS records, while the product domain is expected to use PostgreSQL with Prisma. No Prisma schema or migrations exist yet, and current Better Auth Prisma adapter documentation does not support Prisma 8. We should avoid prematurely coupling auth records to an undecided shared Prisma migration boundary.
- **Decision:** Configure Better Auth with its built-in Kysely PostgreSQL dialect using a dedicated `pg.Pool` and `database.schemaName: "auth"`. Use `AUTH_DATABASE_URL` for this web-owned connection. Reserve the default `public` schema and the planned API `DATABASE_URL` for future domain persistence. Create the auth schema and its generated tables only in a separately approved migration task.
- **Consequences:** Auth and domain data share the local PostgreSQL service but have distinct schema and connection ownership. The DB role must be able to create/use the `auth` schema when migrations are run. Future application organization/project membership ownership and mapping must be decided before enabling the Organization plugin.
- **References:** [Better Auth PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql), [Better Auth database concepts](https://better-auth.com/docs/concepts/database), [Prisma adapter compatibility](https://better-auth.com/docs/adapters/prisma).


## DEC-020 — Define a provider-neutral application principal

- **Status:** Accepted and implemented in AUTH-003.
- **Context:** Better Auth owns the user/session identity in the dedicated `auth` schema, while the separate NestJS API must eventually construct the same domain-facing principal after verifying API JWTs. The API JWT deliberately omits user profile data, and this project should not add a duplicate application user table or copy provider-specific models into domain code.
- **Decision:** Define the type-only `ApplicationPrincipal` contract in `packages/contracts`. Its required `subject` is the Better Auth user ID. Optional `email`, `displayName` and `emailVerified` are profile context only; they are not authorization inputs. In the web app, resolve the current cookie-backed Better Auth session on the server with `auth.api.getSession`, then allowlist-map the returned user to this contract. In AUTH-004, derive `subject` only from the verified JWT `sub` and leave absent profile fields unset.
- **Consequences:** The web and API can share one provider-neutral principal contract without importing Better Auth into the API. This does not create a database/domain user row, verify API bearer tokens, authorize organizations or protect any endpoint. The auth schema migration and organization/membership source-of-truth decisions remain deferred.
- **References:** [Better Auth Next.js integration](https://better-auth.com/docs/integrations/next), [Better Auth TypeScript inference](https://better-auth.com/docs/1.6/concepts/typescript), [Better Auth session management](https://better-auth.com/docs/concepts/session-management).


## DEC-021 — Verify API identity JWTs with Better Auth JWKS and EdDSA

- **Status:** Accepted and implemented in AUTH-004.
- **Context:** The Next.js app issues short-lived Better Auth JWTs for the separate NestJS/Fastify API. The two services need a common identity boundary without adding provider-specific dependencies to domain services.
- **Decision:** Pin Better Auth JWT signing to EdDSA and use `jose@6.2.17` in the API to verify the remote JWKS at `/api/auth/jwks`. Require an EdDSA protected header with a non-empty `kid`; validate the signature, exact configured issuer and audience, expiration, issued-at and subject. Derive `ApplicationPrincipal.subject` only from the verified JWT `sub`; do not copy profile, role, organization or permission claims.
- **JWKS behavior:** Cache remote keys for ten minutes, use a five-second fetch timeout, and allow an unknown-`kid` refresh after a 30-second cooldown. Keep the JWKS URL on the same origin as the issuer. API startup requires `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL`; both URLs must use HTTPS in production.
- **Consequences:** The API now has a tested, reusable token verifier and strict configuration boundary. No NestJS guard, bearer-token route integration, protected route, auth schema migration, login UI, organization flow or tenant authorization is introduced by AUTH-004; those are later approved chunks.
- **References:** [Better Auth JWT plugin](https://better-auth.com/docs/plugins/jwt); [jose remote JWKS](https://github.com/panva/jose/blob/main/docs/jwks/remote/functions/createRemoteJWKSet.md).


## DEC-022 — Start with Better Auth email/password registration and sign-in

- **Status:** Accepted and implemented in AUTH-005.
- **Context:** The initial application needs a small, provider-native registration and sign-in surface. The repository has no transactional email provider yet and Better Auth's PostgreSQL `auth` schema has not been migrated.
- **Decision:** Use Better Auth's built-in email/password provider for the first entry points. Require a 12-character minimum and 128-character maximum password; validate registration name and password confirmation in the web form. Keep `autoSignIn: false` so the registration endpoint can use Better Auth's generic response behavior for existing email addresses and avoid immediately creating a session. Keep `requireEmailVerification: false` until a transactional email sender and verification flow are implemented and tested.
- **Consequences:** The web app exposes `/sign-in` and `/sign-up` and calls the Better Auth client APIs. Sign-in/registration requests are not usable until the separate Better Auth schema migration is applied to PostgreSQL schema `auth`. The current choice not to require email verification is a development-stage decision, not a production launch approval; revisit it before public deployment.
- **References:** [Better Auth email and password](https://better-auth.com/docs/authentication/email-password); [Better Auth Next.js integration](https://better-auth.com/docs/integrations/next); [Better Auth database migrations](https://better-auth.com/docs/concepts/database).


## DEC-023 — Pin Better Auth schema migrations to the runtime release

- **Status:** Accepted and implemented in AUTH-006.
- **Context:** Better Auth runs on its built-in Kysely PostgreSQL adapter and uses a dedicated PostgreSQL schema named `auth`. The active configuration includes both email/password core models and the JWT plugin's JWKS model. A hand-maintained SQL snapshot could drift from the installed provider/plugin schema, while using an unpinned CLI could migrate a different schema version than the application executes.
- **Decision:** Keep one shared Better Auth configuration in `apps/web/lib/auth-config.ts` and load it from both the server-only runtime entry point and the CLI. Pin the CLI package to `auth@1.7.25`, exactly matching `better-auth@1.7.25`. Use the built-in Kysely `migrate` command to apply the schema and the read-only `check schema` command to verify it. Keep `database.schemaName: "auth"` as the sole schema selector; do not maintain a parallel hand-authored SQL schema file.
- **Verification:** CI applies and checks the schema against a disposable PostgreSQL 18.7 service, then verifies registration, user/session persistence, sign-in cookie, cookie session retrieval, JWT/JWKS endpoints, persisted signing keys and signature/claim verification through the existing API verifier. Local operator environments are migrated explicitly using the same pinned scripts.
- **Consequences:** The installed Better Auth package and CLI must be upgraded together with deliberate review. The role used by `AUTH_DATABASE_URL` needs permission to create schema `auth` and its tables. CI does not modify persistent developer or production databases. The future API/Prisma domain schema remains separate.
- **References:** [Better Auth CLI](https://better-auth.com/docs/concepts/cli); [Better Auth PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql); [Better Auth JWT plugin schema](https://better-auth.com/docs/plugins/jwt).

## DEC-024 — Protect the first API route with a NestJS bearer guard

- **Status:** Accepted and implemented in AUTH-007.
- **Context:** AUTH-004 created a reusable Better Auth EdDSA/JWKS verifier and maps only a verified JWT `sub` to the provider-neutral `ApplicationPrincipal`. The NestJS/Fastify API needed a request-level boundary to apply that verifier before exposing any user context.
- **Decision:** Register the verifier through a NestJS injection token and construct it from the validated API environment. Use a focused `BearerAuthGuard` on GET `/auth/me`. Require one `Authorization: Bearer <JWT>` credential; only attach the principal after the existing verifier completes successfully. Return a generic HTTP 401 for missing, malformed or rejected bearer credentials, without including token or JOSE/JWKS details in the response. Keep GET `/health` public.
- **Verification:** A real NestJS/Fastify HTTP integration test uses a locally served deterministic EdDSA JWKS fixture and signed JWTs. It covers the public health route, missing and malformed authorization, a valid token returning only `{ subject }`, and malformed, expired, wrong-issuer, wrong-audience and unknown-key tokens. Existing verifier tests continue to cover JWKS key rotation. PR #12 CI [#44566585069](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44566585069) passed typechecks, focused auth tests, both builds and application smoke checks.
- **Consequences:** The API now establishes authenticated identity for the first protected route. Authentication is not authorization: organization membership, RBAC, project/environment ownership, tenant isolation and credential revocation remain future work. No new dependency or provider was added.


## DEC-025 — Keep profile rendering server-side and sign out through Better Auth

- **Status:** Accepted and implemented in AUTH-008.
- **Context:** AUTH-003 already resolves a Better Auth cookie session into the provider-neutral `ApplicationPrincipal`. AUTH-005 added sign-in and registration entry points, and AUTH-007 protects the separate API with bearer JWTs. The web app needed a minimal signed-in profile and a way to revoke the current browser session.
- **Decision:** Keep `/profile` as a Next.js server component. It calls the existing server-only `getCurrentPrincipal()`, redirects requests without a valid session to `/sign-in`, and renders only allowlisted name, email and email-verification context. Do not render session tokens, provider-specific account records, roles, organization IDs or permissions. The browser sign-out control calls Better Auth's React client `signOut()`; it shows a generic failure message and only navigates to sign-in after success. No new dependency or environment variable is introduced.
- **Verification:** Unit tests cover absent and present session-to-principal mapping. The disposable-PostgreSQL HTTP integration starts the actual Next.js app and verifies anonymous redirection, authenticated profile HTML, sign-out, deletion of the persisted session row, and redirection when the old cookie is reused. Final PR #13 CI [#44573729636](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44573729636) and post-merge `main` CI [#44574122347](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44574122347) passed every workflow step, including strict typechecks, focused web/API auth tests, production builds, live HTTP profile/session/sign-out smoke, and Compose validation.
- **Consequences:** The web app now has a minimal profile and current-session sign-out lifecycle. This does not add account editing, multi-device session management, password recovery, mandatory email verification, organizations, RBAC or tenant authorization. Authentication is not production-ready until outstanding email/security and authorization work is complete.


## DEC-026 — Use Better Auth Organization as the canonical organization and membership store

- **Status:** Accepted and implemented in ORG-001.
- **Context:** DEC-019 reserves PostgreSQL schema `auth` for Better Auth records and the future product-domain schema for Prisma-backed resources. DEC-020 makes the Better Auth user ID the provider-neutral `ApplicationPrincipal.subject` and rejects a duplicate application user table. The pinned Better Auth 1.7.25 Organization plugin already models organizations and memberships with foreign keys to its own `user` and `organization` records.
- **Decision:** Enable the Better Auth Organization plugin as the single canonical owner of `auth.organization` and `auth.member`. `auth.member.userId` references `auth.user.id`, which is the same stable ID used as `ApplicationPrincipal.subject`. Do not create parallel `public.user`, `public.organization` or `public.member` tables, and do not mirror organization/member records. Future domain resources will store the canonical Better Auth organization ID; any cross-schema FK and Prisma multi-schema implications will be resolved when domain persistence is introduced. Keep the active organization session field as selection context only; server authorization must query canonical membership.
- **Lifecycle restrictions:** Configure `allowUserToCreateOrganization: false` and `disableOrganizationDeletion: true` until a trusted organization lifecycle API/service and its authorization rules are implemented. The plugin remains server-side; its built-in Better Auth endpoints are mounted, but no organization client/UI or invitation delivery is added. User-driven organization creation and deletion are blocked. Teams and dynamic organization-role access control remain disabled. The existing JWT payload stays minimal and contains no organization or role claims.
- **Integrity:** Better Auth 1.7.25's default member model provides the user/organization foreign-key references but no composite unique constraint for the pair. Add `UNIQUE ("organizationId", "userId")` in a separately maintained, idempotent SQL migration and an index on `userId` for reverse membership lookup. Keep Better Auth's own generated schema migration pinned to `auth@1.7.25`; apply the custom integrity SQL immediately after it.
- **Verification:** Disposable PostgreSQL integration checks the plugin's organization/member/invitation tables in `auth`, no duplicate `public` user/org/member tables, the unique constraint and user index, valid multi-org membership, duplicate pair and slug rejection, missing-user and missing-organization FK rejection, HTTP 403 for public organization creation, and HTTP 404 for organization deletion with the existing row retained. Final PR CI [#44580513369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44580513369) and post-merge main CI [#44581217975](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44581217975) passed. It does not access developer or production databases.
- **References:** [Better Auth Organization plugin](https://better-auth.com/docs/plugins/organization); [Better Auth PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql); [Better Auth 1.7.25 Organization schema source](https://github.com/better-auth/better-auth/blob/v1.7.25/packages/better-auth/src/plugins/organization/schema.ts); [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html).


## DEC-027 — Use Prisma for product projects while Better Auth retains organization ownership

- **Status:** Accepted and implemented in ORG-002; current product-domain ORM choice, reaffirmed by DEC-041.
- **Context:** ORG-001 establishes Better Auth 1.7.25 as the only owner of user, organization and membership records in PostgreSQL schema `auth`. The API had no domain database integration. Projects belong to organizations and must not duplicate organization or user tables.
- **Decision:** Use Prisma ORM 7.10.1 for API-owned product tables. Prisma 7's PostgreSQL runtime uses `@prisma/adapter-pg` and `pg`; CLI configuration lives in `apps/api/prisma.config.ts`. Prisma manages schema `public`; it does not model or migrate `auth.organization` or any Better Auth table. Keep Better Auth's connection in `AUTH_DATABASE_URL`; the API consumes `DATABASE_URL`.
- **Ownership:** A hand-maintained SQL migration creates `public.project.organization_id TEXT` with FK to `auth.organization.id`, `ON DELETE RESTRICT` and `ON UPDATE CASCADE`. This preserves Better Auth as the sole organization source and prevents deleting an organization while projects still reference it. Do not create duplicate organization/user tables or mapping records.
- **Project invariants:** Project names are trimmed/non-empty and at most 120 characters; slugs are normalized lowercase kebab-case and at most 63 characters. PostgreSQL enforces name/slug shape and uniqueness of `(organization_id, slug)`, not a global slug namespace. An index on `(organization_id, archived_at)` supports org-scoped active listing. Archive is soft and idempotent; archived rows and slugs remain reserved. No physical project delete is exposed.
- **Service boundary:** Provide a reusable `ProjectService` for create/list/get/update/archive with organization-scoped predicates. The service requires a trusted organization ID; any future HTTP controller must derive that context from an authenticated principal and verify canonical membership before invoking it. ORG-002 intentionally adds no project HTTP controller, membership guard, RBAC or tenant-wide authorization enforcement. Environments are ORG-003.
- **Verification:** CI uses only disposable PostgreSQL 18.7. It applies Better Auth schema and ORG-001 membership constraints first, generates Prisma Client and applies the project migration, then tests per-org slug uniqueness, missing-organization FK rejection, org-scoped reads, updates, soft/idempotent archive, archived project update rejection and organization deletion restriction. Initial complete CI run [#44587363814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44587363814) passed on the implementation head. PR #15 merged as `8015ff6b86ec75e1d849a7c6b6fcbe7144f84fe9`; final PR-head CI [#44589888963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44589888963) and post-merge main CI [#44590253961](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44590253961) passed.
- **References:** [Prisma release status](https://www.prisma.io/docs/orm/release-status); [Prisma ORM 7 setup and configuration](https://www.prisma.io/docs/orm/v7/prisma-client/setup-and-configuration/introduction); [Prisma multi-schema support](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/multi-schema); [PostgreSQL foreign-key constraints](https://www.postgresql.org/docs/current/ddl-constraints.html).


## DEC-028 — Model environments as project-owned records with scoped keys and soft archive

- **Status:** Accepted and implemented in ORG-003.
- **Context:** ORG-002 established Prisma as the owner of product-domain records in `public`, while Better Auth remains the sole owner of organizations in `auth`. Environments are nested within projects and must not create a second organization relationship or independent global key namespace.
- **Decision:** Add Prisma model `Environment` in `public.environment` with UUID ID, `project_id`, required display name, required key, optional description, archive timestamp and timestamps. A required relation references `public.project.id` with `ON DELETE RESTRICT` and `ON UPDATE CASCADE`. No organization_id is duplicated on the environment; tenant context is derived through the parent project relation.
- **Uniqueness and validation:** Environment keys are normalized lowercase kebab-case, at most 63 characters, and unique per project with database unique constraint `(project_id, key)`. Names are trimmed/non-empty and at most 120 characters. PostgreSQL checks enforce non-empty names and key format. The `(project_id, archived_at)` index supports active project environment listing. Archived environment rows and keys remain reserved; no physical delete, restore or default seed environments are introduced.
- **Lifecycle and isolation:** `EnvironmentService` provides create/list/get/update/archive. Each method takes a trusted organization ID and parent project ID; queries constrain the environment through its parent project's organization. Active create/list/get/update require an unarchived project. Archiving a child remains permitted after its parent project is archived, while the organization predicate is retained. Parent archival hides active child environments but does not mutate/delete their rows. No HTTP controller, membership proof, RBAC or tenant middleware is exposed in this chunk.
- **Verification:** CI uses only disposable PostgreSQL 18.7. It applies Better Auth schema and ORG-001 membership constraints first, then Prisma project and environment migrations. Integration tests cover per-project key uniqueness (same key accepted in separate projects and organizations), duplicate conflict, invalid key, unknown parent, wrong organization, project-scoped reads, update/duplicate-key conflict, soft/idempotent archive, archived-key reservation, project-delete restriction and parent archive/child archive behavior. Implementation CI [#44693334209](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44693334209) passed on the implementation head. PR #16 merged as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all workflow steps.
- **References:** [Prisma ORM 7 relation fields](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/relations); [PostgreSQL foreign-key constraints](https://www.postgresql.org/docs/current/ddl-constraints.html).


## DEC-029 — Resolve organization membership and product permissions from Better Auth

- **Status:** Accepted and implemented in ORG-004. PR #17 merged as `a044226d13f287bbc1284d14cb81e65858307ec4`; final PR-head CI [#44702657372](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44702657372) and post-merge CI [#44703000521](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44703000521) passed.
- **Context:** ORG-001 makes Better Auth 1.7.25 the canonical owner of `auth.organization` and `auth.member`. API JWTs intentionally carry only a cryptographically verified subject; organization IDs and roles are not token claims. Project and environment services already scope data through trusted organization/project context, but the API did not yet provide a reusable server-side mechanism to verify membership and authorize an organization operation.
- **Decision:** Treat `auth.member` as the sole membership source. Resolve membership by the conjunction of the verified `ApplicationPrincipal.subject` and requested organization ID. The organization ID selects the membership to check; it is not proof of membership. Do not consult `session.activeOrganizationId`, body/query IDs or unverified profile/token properties as authorization evidence.
- **Role mapping:** Map Better Auth's default `owner`, `admin` and `member` roles to an explicit product permission set. Owners receive all organization/project/environment permissions. Admins may read/update the organization and manage projects/environments but may not delete the organization. Members receive read-only organization/project/environment permissions. The parser follows Better Auth 1.7.25 comma-separated role normalization; unknown roles are ignored and unknown-only roles grant no permissions. Multiple recognized roles union their permissions.
- **API boundary:** `MembershipAuthorizationService` reads `auth.member` using bound SQL parameters and returns verified membership context. `OrganizationPermissionGuard` requires explicit permission metadata and a target `:organizationId` route parameter. `@RequireOrganizationPermission(...)` composes the existing `BearerAuthGuard` first and membership/permission guard second. Missing identity is 401; non-members and insufficient roles are 403. No organization ID or role is added to the JWT.
- **Scope boundary:** ORG-004 introduces no project/environment management routes or controllers. ORG-005 implements the service-side membership and tenant boundary independently of HTTP controllers; ORG-006 remains invitations.
- **Verification:** Disposable PostgreSQL integration covers role parsing and permission union, owner/admin/member mappings, 401/400/403 boundaries, same user with different roles in two organizations, non-member and cross-organization rejection, and attempts to influence authorization with body/query/active-organization context. Final PR-head CI [#44702657372](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44702657372) and post-merge CI [#44703000521](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44703000521) passed. CI does not access developer or production databases.


## DEC-030 — Enforce membership and tenant scope inside project/environment services

- **Status:** Accepted and implemented in ORG-005. PR #18 squash-merged to `main` as `85ff1d5039a396972f874537b06aa6d57e7df788`; final PR-head CI [#44715808948](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715808948) and post-merge main CI [#44716202330](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44716202330) passed all workflow steps.
- **Context:** ORG-004 establishes a reusable owner/admin/member permission model and a NestJS guard, but management controllers are not present. A service method must not assume a future caller applied the HTTP guard correctly; tenant authorization must protect the persistence boundary itself.
- **Decision:** Require the verified `ApplicationPrincipal` and target organization ID as separate arguments on every ProjectService and EnvironmentService operation. For each method, call `MembershipAuthorizationService.requirePermission(principal, organizationId, operationPermission)` against canonical `auth.member`. Use only the returned membership organization ID in project/environment Prisma predicates. Project and environment reads/conditional mutations remain scoped by resource ID plus organization; environment operations additionally retain the parent project relationship.
- **Mutation boundary:** Strict create schemas do not accept organizationId or projectId. Those identifiers are separate service arguments selected by the caller and authorized via membership and ownership checks. A foreign parent project does not create or expose a row. Existing lifecycle semantics remain: active environment create/read/update require an active parent project, while a child may still be archived after parent archive if its parent remains in the authorized organization.
- **Permission mapping:** Project and environment create, read, update and archive each require their corresponding product permission; read operations accept member role, while write/archive operations are rejected for read-only members. Authorization is repeated on every service call rather than trusting a prior check or a client-selected active organization.
- **Scope boundary:** No management HTTP controller, route, database schema change or dependency is added. The route guard remains available for controller-level defense, while the services enforce membership regardless of call path. Organization management and invitations remain later approved work.
- **Verification:** Disposable PostgreSQL tests seed one user as owner in one organization and member in another, plus a second owner in the latter organization. They verify permitted reads, denied member writes, cross-tenant object-ID substitution for read/update/archive, strict create-payload ownership rejection, project-parent scoping and existing lifecycle semantics. Final PR-head CI [#44715808948](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715808948) and post-merge main CI [#44716202330](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44716202330) passed migrations, strict typechecks, auth/authorization and project/environment integrations, both production builds, application smoke, Compose validation and container cleanup. Both use disposable PostgreSQL; CI does not access developer or production databases.

## DEC-031 — Use Better Auth's canonical invitation flow with verified recipient acceptance and guarded email delivery

- **Status:** Accepted and implemented in ORG-006. PR #19 squash-merged to `main` as `8dd780c8ea4a1291dc10900e88503fafa8d71705`; final PR-head CI [#44725757222](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44725757222) and post-merge main CI [#44727931346](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44727931346) passed every workflow step.
- **Context:** ORG-001 selected Better Auth 1.7.25 as canonical organization/member store; its Organization plugin owns `auth.invitation`. ORG-004/ORG-005 established server-side role permissions and service-level tenant isolation. Invitations must not introduce a parallel membership store or allow an unverified or different account to join an organization.
- **Source of truth and roles:** Keep Better Auth `auth.invitation` and `auth.member` as the only invitation/membership source. Built-in organization endpoints enforce invite permission (owner/admin); `beforeCreateInvitation` permits only `member`. Invitations expire after seven days. Acceptance is limited to the invited recipient, and `beforeAcceptInvitation` rejects users whose email is not verified. Cancellation is supported.
- **Delivery:** Use one server-side Resend adapter for invitation and email-verification links. Real delivery is opt-in through `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; safe default is disabled. HTML is escaped, header values normalized, provider requests carry idempotency keys and a ten-second timeout, and acceptance links derive from validated `BETTER_AUTH_URL`. CI selects deterministic `stub` mode and sends no real email.
- **Failure semantics:** Better Auth v1.7.25 catches exceptions from its invitation email callback. The adapter compensates failed delivery by canceling the persisted pending invitation, and an awaited `afterCreateInvitation` hook rejects unless delivery is marked successful. If cancellation cannot be confirmed, the adapter reports that explicitly. Built-in resend is rejected because it bypasses the post-create success hook; implement it only when equivalent delivery verification and compensation can be enforced.
- **Acceptance UX and redirects:** Add no-referrer `/accept-invitation` with recipient and verified-email checks, a verification-email action and sign-in/sign-up paths preserving the invitation destination. `normalizeAuthCallbackURL` accepts only same-origin paths and rejects absolute, protocol-relative, backslash and control-character input. The invitation identifier is not rendered in visible page content.
- **Scope and verification:** No dependency or schema migration was needed; existing Better Auth tables hold invitation/member records. Disposable-PostgreSQL integration covers create, duplicate, resend rejection, role escalation, cross-organization authorization, cancellation, wrong recipient, unverified acceptance denial, verification callback, successful acceptance, replay and expiry. Unit tests cover sender payloads, escaping, idempotency and compensation. No developer/production database was accessed and CI sends no live email.
- **Consequences:** Invitation delivery remains disabled until the deployment configures the Resend key and verified sender. Global sign-up verification, password recovery and invitation admin UI remain separate work. ORG-007 adds project/environment management controllers without changing the invitation model.

## DEC-032 — Expose project/environment lifecycle through guarded HTTP controllers and retain service authorization

- **Status:** Accepted and implemented in ORG-007. PR #20 squash-merged to `main` as `0cb020365da5425f5bc64f1e9a14acac24ab4176`; PR-head CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge main CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed every workflow step.
- **Context:** ORG-005 made membership, operation permission and tenant/parent scope mandatory inside every ProjectService and EnvironmentService method. The product needed HTTP endpoints without weakening this persistence/service authorization boundary.
- **Routes:** Projects use GET/POST `/organizations/:organizationId/projects`, then GET/PATCH/DELETE `/organizations/:organizationId/projects/:projectId`. Environments use GET/POST `/organizations/:organizationId/projects/:projectId/environments`, then GET/PATCH/DELETE `/organizations/:organizationId/projects/:projectId/environments/:environmentId`. DELETE means soft archive; archive is idempotent and returns the archived resource. POST retains NestJS 201; reads/updates/archives return 200.
- **Authentication and permissions:** Each handler uses `RequireOrganizationPermission`, which runs BearerAuthGuard first and OrganizationPermissionGuard second. Permissions are specific to project/environment read, create, update or archive; the organization target is selected only from the `:organizationId` route parameter. Controllers extract the verified `ApplicationPrincipal` and pass it with route IDs to the service. Each service independently performs canonical `auth.member` authorization and tenant/parent-scoped Prisma operations; route guards are defense-in-depth, not a replacement.
- **HTTP error mapping:** Existing strict service schemas remain the input boundary and reject body-supplied `organizationId`/`projectId`. Validation remains 400, missing membership/permission 403, and uniqueness conflicts 409. A `null` result for a tenant-scoped get/update/archive maps to 404 rather than returning HTTP 200 with a null body. No organization create/delete or administration routes are added.
- **Scope and verification:** Adds two controllers, module registration, one dedicated integration suite, its package script and CI step. No dependency, migration, schema/table or dashboard UI. The integration suite starts real NestJS/Fastify, verifies signed EdDSA JWTs through a local JWKS fixture, seeds two organizations and owner/member/outsider identities in disposable PostgreSQL, and exercises authentication denial, member read/write policy, project/environment lifecycle, ownership spoofing, cross-organization object-ID substitution, uniqueness conflicts and child archive after parent archive. Both PR and post-merge CI passed the suite. No developer/production database was accessed.
- **Consequences:** Project/environment lifecycle routes are available, but organization lifecycle/admin UI, role administration UI, invitation administration/re-send, password recovery, flag/evaluation APIs and broader product UI remain future work. Keep service-layer authorization mandatory for any future non-HTTP caller as well.


## DEC-033 — Use Neon PostgreSQL for managed development persistence with Prisma

- **Status:** Accepted and implemented; remains current, reaffirmed by DEC-041.
- **Context:** The application already uses PostgreSQL, Prisma ORM 7.10.1 and Better Auth's native Kysely/pg PostgreSQL integration. The project needs a managed development database without replacing its established ORM or identity provider.
- **Decision:** Use Neon project `feature-flags-platform-dev` (project ID `hidden-rice-94345029`), AWS region `aws-ap-southeast-1`, PostgreSQL 18.7, default branch `main`, database `feature_flags`. Prisma ORM 7.10.1 remains the product-domain ORM for records in schema `public`; Better Auth remains the identity provider and owns records in schema `auth`.
- **Connection policy:** API and Better Auth runtimes use pooled Neon connections (`DATABASE_URL` and `AUTH_DATABASE_URL`). Prisma CLI schema operations use direct/unpooled `DIRECT_URL`. Better Auth CLI migration and organization-constraint migration use `AUTH_DATABASE_URL_DIRECT`. Prisma `@prisma/adapter-pg` and Better Auth `pg.Pool` remain in use.
- **CI and operations:** CI must keep using disposable PostgreSQL, with runtime/direct variables pointed at that test service; it must never require Neon credentials. The Neon development branch is not a production database. Repository setup does not apply migrations automatically; operators apply Better Auth schema/constraints first and Prisma migrations second after reviewing the target URL.
- **Consequences:** Four distinct connection variables prevent pooled URLs from being used for schema changes. Checked-in examples contain placeholders, not credentials. The Neon project has been provisioned and its connection verified, but this integration task does not migrate the database.
- **References:** [Neon Prisma connection guide](https://neon.com/docs/guides/prisma), [Neon Prisma migration guide](https://neon.com/docs/guides/prisma-migrations), [Neon connection pooling](https://neon.com/docs/connect/connection-pooling).


## DEC-034 — Provision organizations through a session-verified server boundary

- **Status:** Accepted for ORG-008.
- **Context:** Better Auth remains the canonical store for organizations and memberships. Public organization creation is disabled, while the application needs an explicit onboarding path that creates a new organization and assigns its first owner without trusting a browser-supplied identity.
- **Decision:** The web server exposes a same-origin, cookie-session-protected organization provisioning route. It validates the session using Better Auth, strictly accepts only organization name and slug from the request, and invokes the pinned Better Auth 1.7.25 server API in its trusted provisioning form using the user ID derived from the verified session. Better Auth's `creatorRole` is explicitly set to `owner`. The client cannot supply `userId`, `organizationId`, or `role`.
- **Listing and switching:** The signed-in organization page reads the user's organizations through Better Auth's canonical membership-aware list operation. Active-organization switching uses Better Auth's membership-checked endpoint; active organization state is not an authorization input to project/environment services.
- **Retained restrictions:** `allowUserToCreateOrganization: false` and `disableOrganizationDeletion: true` remain enabled for public Better Auth calls. Invitation acceptance keeps its verified-recipient guard. Invitation administration/re-send, role editing, organization update and deletion are not part of this slice.
- **Consequences:** No duplicate organization/member table, Prisma model, migration, or dependency is added. Integration tests use disposable PostgreSQL and exercise anonymous/cross-origin denial, forged ownership rejection, initial owner membership, membership-scoped listing, slug conflict and active-organization switching.

## DEC-035 — Scope flags to projects and store environment-specific Boolean state

- **Status:** Accepted for FLAG-001.
- **Context:** A logical feature flag should have one stable key across all environments in a project, while its enabled state can vary by environment. Project and environment ownership are already represented by `public.project` and `public.environment`.
- **Decision:** Model `FeatureFlag` as a child of `Project`, with `UNIQUE (project_id, key)`, soft-archive metadata and a composite `UNIQUE (id, project_id)` key for same-project references. Model `FlagEnvironmentConfig` as a row scoped to a project, flag and environment, with `UNIQUE (flag_id, environment_id)` and `enabled BOOLEAN NOT NULL DEFAULT FALSE`. Keep Boolean flags as the first supported flag type; do not add JSON variants, rollout percentages or targeting fields in this chunk.
- **Integrity boundary:** The Prisma schema declares ordinary ownership relations and the composite parent uniqueness needed for stronger constraints. FLAG-002 must add composite foreign keys from each configuration's `(flag_id, project_id)` and `(environment_id, project_id)` to the matching parent rows, plus key/name format checks and restrictive delete behavior. This prevents a configuration from linking a flag in one project to an environment in another.
- **Migration boundary:** FLAG-001 is a schema-definition chunk only. It does not apply or create a SQL migration. FLAG-002 owns the migration and disposable-PostgreSQL constraint verification. No Neon or production database is touched.
- **Consequences:** Missing environment configuration is interpreted as disabled by future evaluation behavior; created configuration rows also default to disabled. Archive semantics reserve the flag key. Rollout, targeting, evaluation, CRUD endpoints and dashboard UI remain later chunks.

## DEC-036 — Enforce flag/environment project consistency in PostgreSQL

- **Status:** Accepted for FLAG-002.
- **Context:** FLAG-001 stores one logical feature flag under a project and environment-specific configuration rows. A normal foreign key from `flag_id` and another from `environment_id` would still permit a configuration to point to an environment owned by a different project.
- **Decision:** Add `UNIQUE (id, project_id)` to `public.environment` and `public.feature_flag`. Add `public.flag_environment_config` with `UNIQUE (flag_id, environment_id)`, `enabled BOOLEAN NOT NULL DEFAULT FALSE`, and composite foreign keys `(flag_id, project_id) -> feature_flag(id, project_id)` and `(environment_id, project_id) -> environment(id, project_id)`. Both composite relationships use `ON DELETE RESTRICT ON UPDATE CASCADE`.
- **Validation:** The database enforces a lowercase kebab-case flag key and non-empty trimmed flag name. Project/key uniqueness applies to archived flags too, preserving identifiers after soft archive.
- **Indexing:** Keep project/environment lookup indexing and add child-side composite indexes for the flag and environment foreign keys.
- **Migration and test boundary:** Use a forward-only Prisma migration; CI applies it to the ephemeral PostgreSQL 18.7 service and tests successful inserts, invalid names/keys, duplicate keys/configs, cross-project spoofing and restrictive deletion. No automatic Neon or production migration is allowed.


## DEC-037 — Create flags with disabled configurations for active project environments

- **Status:** Accepted for FLAG-003.
- **Context:** FLAG-001/002 establish a project-owned Boolean flag and one configuration per flag/environment. The management API needs a safe initial state without allowing the browser to select an arbitrary project, environment or enabled value.
- **Decision:** Expose project-nested flag create, list and detail routes. Owners/admins may create; owners/admins/members may read. The controller applies bearer and organization permission guards, and the service independently checks canonical `auth.member` membership and the required permission on every operation.
- **Creation semantics:** Accept only key, name and optional description. Normalize the key to lowercase kebab-case and enforce the database-compatible key/name limits. Within one transaction, check that the parent project is active under the authorized organization, create the flag, and create one `enabled = false` configuration for each environment active at that time. Archived environments are excluded. Environments added later have no config row until a later configuration operation; an absent configuration is treated as disabled by the future evaluation layer.
- **Read semantics:** Scope list/detail queries to the route project and verified organization; hide archived flags, archived projects and archived environments. A scoped collection query returns an empty list when the selected project does not belong to that organization; item/create misses return 404.
- **Consequences and boundary:** Flag update, enable/disable, archive/delete, evaluation, rollouts, targeting and dashboard UI are not included. No migration or dependency is added. CI uses disposable PostgreSQL only; Neon/production migration remains an explicit operator action.


## DEC-038 — Keep flag keys immutable and separately authorize metadata/configuration updates

- **Status:** Accepted for FLAG-004.
- **Context:** FLAG-003 exposes project-scoped flag create/read. A feature key is the stable identifier future evaluation clients will request, while human-readable metadata and environment-specific Boolean state must remain editable. Writes must not allow members to change production behavior.
- **Decision:** Introduce `flag:update` for owner/admin only; members keep read-only `flag:read`. Expose a metadata PATCH accepting only `name` and `description`, and a distinct environment PATCH accepting only Boolean `enabled`. Flag keys are immutable after creation.
- **Authorization and scope:** Both routes require bearer authentication and the operation permission at the controller, and independently check canonical `auth.member` in the FeatureFlagService. Metadata updates scope the flag to the route project, authorized organization and active project/flag. Config updates additionally require an active environment belonging to the same project.
- **Configuration lifecycle:** Upsert the unique flag/environment row in a transaction. Existing rows are toggled; for an active environment introduced after the flag, create the row using the explicit requested state. The schema default remains false for rows created without an enabled value. An absent configuration continues to mean disabled until explicitly configured.
- **Consequences and boundary:** Do not permit key renames because they would invalidate stable SDK/evaluation identifiers. No migration/dependency is required. Archive/delete, evaluation, rollout, targeting and UI remain future chunks. CI uses disposable PostgreSQL only; Neon/production remain unmigrated.


## DEC-039 — Soft-archive feature flags and retain their identifiers/configuration

- **Status:** Accepted for FLAG-005.
- **Context:** Feature flags already have an `archivedAt` column, a project-scoped unique key and restrictive relationships from environment configurations. Project and environment management establish soft archive as the supported lifecycle; physical deletion would discard configuration history and conflict with restrictive references.
- **Decision:** Expose `DELETE /organizations/:organizationId/projects/:projectId/flags/:flagId` as a soft-archive operation protected by a distinct `flag:archive` permission granted to owners/admins only. Members retain read-only flag access. Repeated archive requests are idempotent and preserve the first archive timestamp.
- **Visibility and retention:** Archived flags are excluded from list/detail reads and cannot be updated or configured. Keep the project-scoped key reserved and retain all environment configuration rows. Do not expose physical deletion or key reuse.
- **Authorization and tenant scope:** The controller applies bearer and organization permission guards; the service independently checks canonical `auth.member` membership and constrains the flag by verified organization, route project and ID. Child flag archival remains possible after parent project archival, matching environment lifecycle semantics.
- **Consequences:** The existing schema supports this behavior, so no migration or dependency is introduced. CI validates behavior against disposable PostgreSQL only; Neon and production remain unmigrated.

## DEC-040 — Historical proposal to use Drizzle ORM for product-domain persistence

- **Status:** Superseded by DEC-041; not the current architecture.
- **Context:** A Drizzle-based product persistence layer was briefly considered after the initial Prisma implementation. The proposal would have replaced the existing Prisma schema, repositories and migration workflow.
- **Historical proposal:** Keep Neon PostgreSQL and move product-domain persistence to Drizzle while Better Auth retained native Kysely persistence in schema `auth`.
- **Outcome:** The project owner has confirmed that the existing Prisma ORM 7.10.1 implementation should remain in place with Neon PostgreSQL. No Prisma-to-Drizzle conversion was implemented or is planned. Keep the checked-in Prisma schema, migrations, runtime adapter and CLI configuration as the product persistence path.

## DEC-041 — Retain Prisma ORM with Neon PostgreSQL

- **Status:** Accepted by the project owner; current architecture.
- **Context:** The API already has Prisma ORM 7.10.1 models, migrations, a PostgreSQL adapter, direct-URL CLI configuration and disposable-PostgreSQL CI coverage. Neon is already provisioned as the managed development PostgreSQL service.
- **Decision:** Continue with Prisma ORM 7.10.1 for product-domain tables in Neon PostgreSQL schema `public`. Do not introduce Drizzle or rewrite the existing persistence layer. Better Auth remains the sole owner of user, organization, membership and invitation records in schema `auth`, using its native PostgreSQL/Kysely integration.
- **Connection handling:** Keep pooled Neon URLs for application runtime (`DATABASE_URL` and `AUTH_DATABASE_URL`) and direct/unpooled URLs for schema operations (`DIRECT_URL` and `AUTH_DATABASE_URL_DIRECT`). Prisma continues to use `@prisma/adapter-pg` at runtime and `prisma.config.ts` for CLI operations.
- **Migration state:** The Prisma migration chain is exercised by CI against disposable PostgreSQL. Render's API deployment applied Better Auth auth-schema/organization constraints and all three Prisma product migrations to Neon development branch `main` on 2026-11-21. Production remains unmigrated; any production migration requires a separate review, backup and recovery procedure.

## DEC-042 — Environment-scoped Boolean evaluation contract and fail-closed defaults

- **Status:** Accepted for EVAL-001.
- **Context:** The current product schema supports Boolean feature flags and one enabled/disabled configuration per flag/environment. A stable evaluation contract must exist before implementing the evaluator, credentials or SDK.
- **Decision:** The version-one JSON request contains only `flagKey`. The response contains `flagKey`, Boolean `value`, and `reason`, whose current values are `CONFIGURED` and `DEFAULT`.
- **Environment scope:** A narrowly scoped evaluation credential (to be introduced in EVAL-004) identifies exactly one environment. The request must not accept organization, project or environment IDs; a caller must not be able to override credential scope with body or query parameters.
- **Configured result:** When an active flag has an environment configuration row, return its stored Boolean `enabled` state with reason `CONFIGURED`.
- **Safe default:** An unknown or archived flag, or a flag with no configuration row for the credential's environment, returns `value: false` and reason `DEFAULT`. Use the same response shape/reason for those lookup cases to avoid exposing whether a flag exists outside the scoped environment.
- **Error boundary:** Invalid/missing credentials, malformed requests and service/database failures remain appropriate 401/400/5xx transport errors. Do not catch all errors and turn them into a disabled evaluation.
- **Consequences:** EVAL-001 publishes shared contract types/helpers and tests only. Boolean lookup behavior is EVAL-002, user context and validation EVAL-003, and credential-protected REST transport EVAL-004. Rollouts, targeting and SDK semantics remain later chunks.


## DEC-043 — Bounded evaluation user context and strict request validation

- **Status:** Accepted for EVAL-003.
- **Context:** The original EVAL-001 evaluation request contains only `flagKey`. EVAL-003 extends it with caller context before deterministic assignment and targeting are introduced.
- **Decision:** Require `context.userId` as a stable, opaque, non-empty, trimmed string of at most 256 characters. Accept optional `context.attributes` as a flat record with at most 32 entries. Attribute keys are 1–64 characters; values are bounded strings (256 characters), finite numbers, booleans or null.
- **Validation:** Reject arrays, nested objects, non-finite numbers, control characters, reserved prototype-sensitive keys, unknown root/context properties and tenant/environment selectors. The shared parser returns a validated defensive copy; invalid input is a 400 before persistence.
- **Trust boundary:** The user ID and attributes are untrusted caller context, not an authenticated principal. They do not grant authorization or select a tenant. The evaluation environment remains selected exclusively by the server-verified environment-scoped credential planned for EVAL-004.
- **Consequences:** EVAL-003 validates user context only. The Boolean evaluator does not yet apply attributes to rollout or targeting decisions; those semantics belong to later ROLL/RULE chunks. No database schema or dependency is required.


## DEC-044 — Separate, revocable, environment-scoped SDK evaluation credentials

- **Status:** Accepted for EVAL-004.
- **Context:** Better Auth user-session JWTs protect management APIs. SDK callers need a different trust boundary: a credential that can evaluate flags in one environment but cannot perform management actions.
- **Decision:** Generate an opaque bearer secret from 32 cryptographically random bytes and prefix it with `ff_eval_`. Persist only the SHA-256 hex digest in a dedicated `public.evaluation_credential` table linked to one environment. Return the raw value only in the issuance response; do not log or display it again. Store a human-readable name and creation/revocation timestamps.
- **Issuance/revocation:** Only verified owners/admins with `environment:update` may issue or revoke credentials through routes nested beneath the authorized organization/project/environment. Service methods independently check canonical `auth.member` membership and tenant scope. Revocation is idempotent.
- **Evaluation:** `POST /evaluation` accepts only the evaluation-specific Bearer credential. Its guard resolves exactly one active environment and rejects revoked/unknown credentials and credentials tied to archived environments/projects. The evaluation request body cannot override tenant or environment scope. Management JWTs and evaluation credentials are not interchangeable.
- **Error boundary:** Missing/invalid/revoked credential is a generic 401; EVAL-003 malformed requests remain 400; database failures remain 5xx and must not be turned into false evaluations.
- **Consequences:** EVAL-004 adds the credential table/migration, issuance/revocation routes, dedicated guard and evaluation HTTP route. Rate limiting, credential expiry/rotation UX, deterministic assignment and targeting remain future hardening/product chunks. CI validates migration and HTTP behavior against disposable PostgreSQL only; no Neon/production migration or deployment is performed by this change.


## DEC-045 — Deterministic Boolean evaluation, retryable storage errors and per-credential rate limits

- **Status:** Accepted for EVAL-005.
- **Context:** EVAL-004 exposes a credential-protected evaluation route. Before SDK adoption, callers need bounded request volume and a stable distinction between legitimate disabled/default results and infrastructure failures.
- **Decision:** For the current Boolean model, a fixed environment, flag key and stored configuration produce the same response on repeated evaluations. EVAL-003 user context remains validated but is not yet consumed; percentage allocation and targeting will define additional deterministic inputs in ROLL/RULE.
- **Rate limiting:** After a valid evaluation credential resolves, enforce a fixed window of 60 requests per credential per 60 seconds. Key buckets by the credential's SHA-256 digest, return HTTP 429 with `Retry-After` when exceeded, and cap the process-local map at 10,000 entries. The current limiter is per process, resets on restart and does not coordinate multiple replicas. Do not add Redis solely for this chunk; revisit shared quotas if multi-instance deployment requires them, consistent with DEC-005.
- **Error semantics:** Invalid/missing/revoked credentials return 401; malformed requests return 400; over-budget valid credentials return 429; evaluation/credential lookup storage failures return generic 503 responses. Only legitimate unknown/archived flag or missing-configuration lookups return the common false/`DEFAULT` evaluation. Never convert infrastructure failures into false results or authentication failures.
- **Consequences:** EVAL-005 adds no schema migration or runtime dependency. It adds a rate-limit service/guard, unit tests and HTTP integration coverage. CI uses disposable PostgreSQL; no Neon/production migration or Render deployment is performed.


## DEC-046 — Versioned deterministic percentage-rollout bucketing

- **Status:** Accepted for ROLL-001.
- **Context:** Percentage rollout assignment must be reproducible in the API and future SDKs, stable across restarts/deployments, and independent from the caller's selected environment. The user context contract already requires a validated `userId` that is already trimmed; the evaluation scope supplies the selected feature flag.
- **Identity:** Derive a bucket from the immutable feature-flag UUID and the parser-validated `context.userId` exactly as supplied (after the parser's trim-equality check). Do not use the flag key, project/environment selector, attributes, rollout percentage, timestamp, random input, IP address, session ID or management principal. The same logical flag/user pair therefore maps to the same bucket across environments; different flag records are independently distributed.
- **Canonical preimage (v1):** Concatenate ASCII `feature-flags/rollout-bucket/v1`, one NUL byte, the canonical lowercase hyphenated flag UUID in ASCII, one NUL byte, the UTF-8 bytes of the validated `userId` exactly as supplied; the parser requires `value.trim() === value` and does not transform it, one NUL byte, then a four-byte unsigned big-endian retry counter starting at zero. Do not lowercase or Unicode-normalize `userId`; use the existing parser's normalized value exactly.
- **Digest and bucket:** Compute SHA-256 of the preimage. Interpret the first eight digest bytes as an unsigned big-endian 64-bit integer `x`. Let `limit = 2^64 - (2^64 mod 10000)`. If `x >= limit`, increment the counter and recompute; otherwise bucket is `x mod 10000`. This rejection-sampling step avoids modulo bias and produces an integer in `[0,9999]`.
- **Percentage semantics:** ROLL-002/003 represent allocation as an integer whole percentage `p` from 0 through 100. Include a user exactly when `bucket < p * 100`. Therefore 0% includes nobody, 100% includes everyone, and 25% includes buckets 0–2499. Percentage changes do not alter the underlying bucket.
- **Validation/trust:** Missing or malformed `userId` remains a 400 request-validation error. Do not substitute a random value, IP address, anonymous identity or session. The caller-supplied user ID is not authenticated and must never authorize access or be used as a security boundary.
- **Compatibility:** The namespace is versioned. Any incompatible preimage, digest, byte-order, identity or bucket mapping change requires a new version; do not silently change v1. API and SDK implementations must share the exact byte construction and published test vectors.
- **Conformance vectors:** For flag UUID `00000000-0000-4000-8000-000000000001`, counter 0: `user-123` → SHA-256 `dcff0d631c02ffd7fea58127000b875d4da59b23e36b57a40d085d209e163943`, bucket 5207; `alice` → SHA-256 `e214c888bdb3470e2c124739eda541f9bad5eca49d4c7f3fc3ec3e816a3c9c32`, bucket 7070; `josé` → SHA-256 `e46e3ac0c4312162bed42dcdf1b24dc399e06cfe937fa1e49616ad3eebb71873`, bucket 7554.
- **Conformance correction:** The original `josé` digest contained one extra `9` after `...dc399`. ROLL-002 independently recomputed SHA-256 from the specified 79-byte UTF-8 preimage and corrected it to `e46e3ac0c4312162bed42dcdf1b24dc399e06cfe937fa1e49616ad3eebb71873`; the bucket remains 7554. The implementation and test use the corrected digest.
- **Consequences:** ROLL-001 is a specification-only change. ROLL-002 implements the hash/bucket function and conformance tests; ROLL-003 consumes buckets in evaluation. No schema migration or runtime dependency is introduced by this decision.

## DEC-047 — Persist per-environment percentage rollout configuration

- **Status:** Accepted for ROLL-003.
- **Context:** ROLL-001 defines stable 0–9999 buckets and whole-percentage thresholds; ROLL-002 implements the deterministic bucket primitive. Evaluation still has only a Boolean per-environment configuration and needs an authorized way to set the allocation.
- **Decision:** Add a non-null `rollout_percentage` `SMALLINT` to `public.flag_environment_config`, defaulting to 100 and constrained to 0–100. The setting belongs to the flag/environment configuration because allocation may differ between environments.
- **Management API:** Extend the existing owner/admin-only flag/environment configuration PATCH request to accept `enabled`, `rolloutPercentage`, or both. Require at least one property; percentage-only updates must preserve `enabled`. Upserting a missing config through a percentage-only request keeps it disabled; the percentage defaults to 100 unless provided. Reject fractions, strings, null and values outside 0–100.
- **Evaluation:** `enabled=false` is a hard off switch. When enabled and allocation is 100%, preserve the existing `CONFIGURED` response. For values below 100%, derive the ROLL-002 bucket from immutable feature-flag UUID and validated user ID, and include the user exactly when `bucket < rolloutPercentage * 100`; report reason `ROLLOUT`. Missing/unknown flags/configurations retain false/`DEFAULT`, and malformed user IDs remain 400.
- **Compatibility:** The 100% default preserves all existing enabled Boolean flags and existing rows. The setting is per environment; the hash itself remains environment-independent. User IDs are caller context, never authorization.
- **Verification:** Migration/default/range, API authorization/validation/preservation, allocation thresholds and cross-environment stability are tested against disposable PostgreSQL. No Neon/production migration or Render deployment is performed by the PR.

## DEC-048 — Define atomic targeting operators and operand types

- **Status:** Accepted for RULE-001.
- **Context:** EVAL-003 already accepts bounded, shallow user attributes as string, finite number, Boolean or null. RULE needs a shared and predictable condition vocabulary before predicate code, ordered rules or SDK behavior are added.
- **Condition shape:** A condition is one flat attribute key, one operator and one operator-specific value. It references only an explicitly supplied key in `context.attributes`; `userId` is a separate stable identity and is not implicitly exposed as an attribute. Attribute names reuse the existing 1–64 character key grammar and reserved-key rejection.
- **Value domain:** User attributes and scalar operands are string (0–256 characters), finite IEEE-754 number, Boolean or null. Attribute values remain scalar; nested objects and arrays are not supported. Set-membership operands are non-empty arrays of 1–50 scalar values.
- **Operators:** `exists` takes a Boolean operand; `equals` and `notEquals` take one scalar; `in` and `notIn` take a non-empty scalar list; `contains`, `startsWith` and `endsWith` take a non-empty string; `greaterThan`, `greaterThanOrEqual`, `lessThan` and `lessThanOrEqual` take a finite number.
- **Comparison semantics:** Equality and set membership are type-aware with no string/number/Boolean coercion. `null` is a valid explicit value for equality and set membership. String operations are case-sensitive substring/prefix/suffix comparisons, not regular expressions or locale-sensitive matching. Numeric comparisons apply only to numeric attributes and numeric operands.
- **Missing attributes:** A key is present only when it is an own property of the validated flat attributes object. `exists` compares that presence with its Boolean operand. Every other operator returns no match for a missing key, including negative operators; a missing key is not treated as null.
- **Invalid combinations:** Type mismatch, invalid/empty/oversized operands, unknown operators, reserved or malformed keys, and nested/array-valued context attributes are invalid conditions and must fail validation rather than coerce or broaden a match.
- **Scope boundaries:** RULE-001 defines the vocabulary and data types only. RULE-002 implements individual predicates and tests; RULE-003 defines compound condition composition, ordering and conflict resolution; RULE-005 connects rules to evaluation. Rule matches affect flag evaluation only and are never authorization controls.


### RULE-002 implementation semantics

- `parseEvaluationAttributeCondition` is the runtime validation boundary. It accepts exactly `attribute`, `operator` and `value`; applies the existing attribute-key grammar/reserved-name rules; checks operator-specific operand types; rejects non-finite numbers, control characters, sparse membership arrays, empty string-match operands, and membership lists outside 1–50 values; and returns a copied canonical condition or `null`.
- `evaluateEvaluationAttributeCondition` re-validates untrusted conditions and returns `false` for malformed conditions or malformed attribute containers. The missing-attribute behavior above is enforced using own-property checks; an omitted attributes object behaves as an empty attribute map.
- Equality and membership compare only same-typed scalar values, with `null` equal only to `null`. For `notEquals` and `notIn`, an attribute/operand type mismatch also returns `false` rather than creating a broader negative match. For `notIn`, at least one candidate must have the same scalar type as the actual attribute.
- String matching uses case-sensitive JavaScript substring/prefix/suffix semantics; numeric ordering is applied only to finite numeric attributes. There is no coercion, regex evaluation, locale folding or implicit access to `userId`.
- This is a pure contract utility only. API rule persistence, compound condition groups, rule order/conflict resolution, segments, and evaluation integration remain separate RULE chunks.

## DEC-049 — Compose targeting predicates into ordered rules

- **Status:** Accepted for RULE-003.
- **Context:** RULE-001 publishes the atomic condition vocabulary and RULE-002 implements each predicate. The targeting layer needs a bounded way to combine multiple predicates into individual rules and resolve overlapping rule matches deterministically before evaluation integration.
- **Rule shape:** Each rule contains exactly `conditions`, `match` and `value`. `conditions` is a dense, non-empty array of 1–10 valid RULE-002 atomic conditions. `match` is explicitly `all` or `any`; `value` is Boolean.
- **Composition:** `all` matches only when every condition matches. `any` matches when at least one condition matches. Empty condition groups are invalid so a rule cannot accidentally become an unconditional match.
- **Ordering/conflict resolution:** A rule set is a dense ordered array of at most 100 rules. Evaluate in array order and return the first matching rule's Boolean value and zero-based index. A matching `false` is still a match and stops evaluation; later matching rules do not override it.
- **No match/invalid input:** An empty valid rule set or a set with no matching rule returns `{ matched: false }`. Invalid rule sets return `null`. The rule evaluator does not choose the flag's fallback or configured value; the caller owns that integration.
- **Safety:** Atomic predicate semantics remain those of DEC-048. Malformed attributes fail closed through RULE-002. Rule results are evaluation inputs only and never authorization controls.
- **Scope boundaries:** RULE-003 adds shared parsing/composition and pure deterministic evaluation only. Nested groups, rule IDs/priority fields, persistence, schema migration, management APIs, reusable segments (RULE-004) and EvaluationService integration (RULE-005) remain out of scope. No new dependency, Neon/production write or deployment is required.

## DEC-050 — Define reusable named user segments

- **Status:** Accepted for RULE-004.
- **Context:** RULE-002 provides strict atomic predicates and RULE-003 composes them into ordered rules. Teams need reusable named audiences so the same membership definition can be referenced by multiple targeting rules without copying predicates or creating recursive dependencies.
- **Segment shape:** A segment contains exactly `key`, `conditions` and `match`. The key is a stable lowercase kebab-case identifier of 1–63 characters. Conditions are a dense non-empty list of 1–10 valid RULE-002 atomic predicates. `match` explicitly chooses `all` or `any`.
- **Registry:** A supplied segment registry is a dense array of 0–100 definitions with unique keys. Unknown properties, invalid conditions, duplicate keys, sparse arrays and bounds violations are rejected.
- **Rule references:** A RULE-003 condition may be an atomic predicate, `{ segment: key }` (membership), or `{ notSegment: key }` (non-membership). References are resolved against the supplied registry; the same definition may be reused in multiple rules. Segment definitions contain only atomic predicates and cannot reference other segments, preventing cycles.
- **Membership:** A positive reference matches when the named segment's all/any predicate group matches the supplied attributes. A negative reference matches only when the definition exists, the attribute map is valid, and the user is not a member. Missing/unknown segment definitions and malformed attributes fail closed for both positive and negative references.
- **Scope boundaries:** RULE-004 adds pure shared parsing and membership/reference evaluation only. There is no persistence, CRUD API, schema migration, organization/project scoping, nesting, dynamic cohort, user-ID implicit attribute, or EvaluationService integration (RULE-005). Segment results are targeting inputs, never authorization controls. No new dependency, Neon/production write or deployment is required.

## DEC-051 — Apply environment targeting before percentage rollout fallback

- **Status:** Accepted for RULE-005.
- **Context:** RULE-002 through RULE-004 provide atomic predicates, ordered rules and reusable segments as pure helpers. The evaluator needs an environment-specific persisted targeting document and deterministic precedence relative to the existing Boolean enable switch and percentage rollout.
- **Persistence:** Each `flag_environment_config` stores a non-null JSONB `targeting` document shaped exactly as `{ rules, segments }`. New configurations default to empty rule and segment arrays. The management configuration PATCH accepts this field alongside `enabled` and `rolloutPercentage`; updating targeting alone preserves the other settings. Existing owner/admin `flag:update` authorization and trusted organization/project/environment scoping apply.
- **Validation:** The shared parser validates bounded RULE-003 rule sets, RULE-004 segment registries and every positive/negative segment reference. Invalid shapes, duplicate keys, invalid rules and unresolved references are rejected with HTTP 400 before persistence. Evaluation revalidates stored JSON and fails closed if persisted data is malformed.
- **Evaluation precedence:** Resolve the active flag and environment configuration first. An absent flag/config returns `false/DEFAULT`. `enabled=false` remains an unconditional hard-off and wins over targeting. When enabled, the first matching targeting rule returns its Boolean value with reason `TARGETING`, ahead of percentage rollout. When no targeting rule matches, preserve existing percentage behavior: 100% returns `true/CONFIGURED`; values below 100% use the stable ROLL-002 bucket and return reason `ROLLOUT`. An empty rule set therefore preserves existing evaluation behavior.
- **Compatibility/fallback:** The JSONB default of `{ rules: [], segments: [] }` leaves pre-existing configurations with no targeting behavior. Targeting is environment-specific just like enabled state and rollout percentage. Segment/rule data never changes authorization scope; caller-supplied user context remains data only.
- **Scope boundaries:** RULE-005 adds environment-scoped targeting persistence, validation at the existing management endpoint, and evaluation integration. It does not add a new rules CRUD API, nested segment definitions, a new evaluation endpoint, new dependencies or SDK behavior. The migration is validated by disposable PostgreSQL CI only; no Neon/production migration or deployment is performed in this PR.

## DEC-052 — Define the environment-scoped TypeScript SDK client API

- **Status:** Accepted for SDK-001; runtime implementation remains deferred.
- **Context:** EVAL-001 through EVAL-005 define a stable Boolean request/response contract and a revocable `ff_eval_` credential scoped to one environment. ROLL-003 and RULE-005 extend the existing evaluation result without changing the request's trusted environment boundary. The SDK needs a deliberately small public API over that contract.
- **Decision:** Define `FeatureFlagsClientOptions` with required `apiUrl` and `credential`; `FeatureFlagsContext` aliases the shared `EvaluationUserContext`; `FeatureFlagsClient.evaluateBoolean(flagKey, context, defaultValue)` returns `Promise<boolean>`; and `CreateFeatureFlagsClient` describes the synchronous client factory signature. The eventual runtime factory is named `createFeatureFlagsClient`.
- **Scope:** The client URL is an absolute HTTP(S) API base URL and the client targets the existing `POST /evaluation` route. The environment is derived exclusively from the supplied `ff_eval_` bearer credential. The SDK context cannot select organization, project or environment. Never reuse Better Auth management JWTs as evaluation credentials.
- **Default/error distinction:** A successful API response with reason `DEFAULT` maps to the caller's `defaultValue`; successful configured, rollout and targeting responses use the server Boolean. Transport, authentication, rate-limit and server failures remain errors; SDK-005 specifies their concrete behavior and caching.
- **Consequences:** Add type-only contracts under `@feature-flags/contracts/sdk`, export their TypeScript entry point and compile-check the public surface. SDK-001 adds no runtime package, implementation, dependency, network client, database migration, Neon write or deployment. SDK-002 creates the separate SDK package/build; SDK-003/004 implement initialization and evaluation.
- **References:** [SDK public API contract](SDK_API.md); [environment-scoped evaluation contract](../packages/contracts/src/evaluation/index.ts); DEC-044.

## DEC-053 — Create the TypeScript SDK workspace package with a strict ESM build

- **Status:** Accepted for SDK-002; package remains private until publication dependencies are resolved.
- **Context:** SDK-001 freezes the public Boolean client API in the shared contracts workspace. The SDK needs its own package boundary and reproducible build output before client initialization and HTTP behavior are implemented.
- **Decision:** Create `@feature-flags/sdk` at `packages/sdk`, use ESM package metadata and explicit root exports to `dist/index.js` / `dist/index.d.ts`, and compile with the root-pinned TypeScript 7.0.2 using NodeNext/ES2022. Emit JavaScript, declarations, declaration maps and source maps. The entry point re-exports SDK-001 types from `@feature-flags/contracts/sdk`.
- **Workspace/build integration:** Link `@feature-flags/contracts` as a workspace dependency; commit its importer in `pnpm-lock.yaml`. Include SDK typecheck and build before the web/API steps in the root scripts. The permanent CI continues to exercise the root commands after a frozen install.
- **Publication guard:** Keep the SDK package `private` for now. Its generated declarations reference `@feature-flags/contracts`, which is also private; do not publish this package until declarations are bundled or the contracts package is made available through a separately reviewed publication strategy.
- **Scope boundaries:** SDK-002 adds package metadata, entry-point type re-exports, compiler/build configuration and workspace/CI wiring only. Runtime factory/credential handling (SDK-003), network evaluation/default behavior (SDK-004), caching/error semantics (SDK-005), database changes and deployment are excluded.
- **Consequences:** No new runtime dependency is needed. The package emits a minimal type-only ESM entry until later SDK chunks implement runtime behavior.
- **References:** [SDK public API contract](SDK_API.md); DEC-052.


## DEC-054 — Validate and privately bind the SDK environment credential at construction

- **Status:** Accepted for SDK-003.
- **Context:** SDK-001 fixes a synchronous client factory signature with an API base URL and an environment-scoped evaluation credential. SDK-002 creates the ESM package boundary. The runtime factory must reject ambiguous configuration and preserve the API's credential-derived environment scope before evaluation transport is introduced.
- **Decision:** `createFeatureFlagsClient` accepts only a plain options record with exactly own data properties `apiUrl` and `credential`. Reject inherited/accessor properties, symbol/extra fields and caller-selected tenant/environment selectors. Require an absolute HTTP or HTTPS base URL with no userinfo, query or fragment and no trailing `/evaluation` route; normalize trailing slashes and retain an optional path prefix. Require the raw `ff_eval_[A-Za-z0-9_-]{43}` token, not a Bearer-prefixed value or management JWT.
- **Credential handling:** Store the normalized URL and raw credential in private instance fields; do not expose public properties, serialization or logs containing either. Freeze the constructed client instance. The token alone determines environment scope.
- **Scope boundary:** SDK-003 is initialization/validation only. It does not make network requests or implement response/default/cache/error behavior. SDK-004 adds evaluation; SDK-005 defines transport/error/cache/lifecycle semantics. No runtime dependency, database migration, Neon/production write or deployment is required.
- **References:** [SDK API](SDK_API.md); DEC-052; [evaluation credential format](../apps/api/src/evaluation/evaluation-credential.service.ts).


## DEC-055 — Evaluate Boolean flags over the environment-scoped API

- **Status:** Accepted for SDK-004.
- **Context:** SDK-001 defines `evaluateBoolean(flagKey, context, defaultValue)`; SDK-003 constructs a client with a strictly validated API base and a raw environment credential kept in private fields. The SDK now needs to consume the existing evaluation endpoint without allowing request data to select a tenant or environment.
- **Request:** Send `POST {apiUrl}/evaluation` using the runtime Fetch API. Set JSON accept/content headers and the environment credential in `Authorization: Bearer`. The JSON body contains only `flagKey` and `context`; it never contains the credential, organization, project or environment selectors.
- **Response:** Accept only an exact three-field `EvaluationResponse` with the requested flag key, Boolean `value` and one of `CONFIGURED`, `DEFAULT`, `ROLLOUT` or `TARGETING`. Return the explicit caller default only for a successful `DEFAULT` response; return the server value for the other reasons.
- **Failure boundary:** Non-success HTTP responses reject with status-only detail; their bodies are not read. Malformed/mismatched successful responses reject. Fetch and JSON parsing failures propagate and must never be converted into a caller default. SDK-005 may refine these into a stable public error/retry/cache policy.
- **Scope boundary:** SDK-004 does not add caching, request deduplication, retries, custom timeouts/abort, public typed errors or lifecycle controls. It adds no runtime dependency, schema migration, Neon/production write or deployment.
- **References:** [SDK API](SDK_API.md); DEC-052 and DEC-054; the existing [evaluation controller](../apps/api/src/evaluation/evaluation.controller.ts) and [response contract](../packages/contracts/src/evaluation/index.ts).


## DEC-056 — SDK evaluation cache, retry and lifecycle semantics

- **Status:** Accepted for SDK-005.
- **Context:** SDK-004 provides authenticated Boolean evaluation but intentionally leaves caching, request coalescing, retry behavior, timeouts, cancellation and public error classification open. The evaluation API is read-only and applies a process-local per-credential request limit of 60 requests per 60-second window, returning 429 with Retry-After.
- **Cache:** Cache only validated successful EvaluationResponse objects, for 30 seconds per client, in a bounded 1,000-entry LRU. Cache the API response rather than the mapped Boolean so callers can apply different defaultValue values to the same DEFAULT result. Expire lazily; do not add a background refresh timer. Failed, malformed, timed-out and aborted calls do not populate the cache.
- **Coalescing:** Share concurrent identical serialized request bodies within the same client only when callers use the default timeout and supply no AbortSignal. Calls with caller cancellation or a custom timeout remain independent. Cache and in-flight state are isolated to the environment-scoped client.
- **Retry:** Permit at most two retries. Retry transient network failures and per-attempt timeouts with 100 ms then 200 ms backoff. Retry HTTP 408 and 5xx using bounded backoff, respecting a valid Retry-After value when present. Retry 429 only with a valid Retry-After; do not automatically wait more than 30 seconds. Do not retry 401/403, other 4xx, malformed responses or invalid JSON. No response body from a non-success status is read.
- **Timeout and abort:** Add optional per-call timeoutMs (1–120,000 ms, default 5,000 ms) and standard AbortSignal controls as an optional fourth evaluation argument. Timeouts apply independently to each retry. Caller abort is terminal and does not trigger another attempt. A supplied signal bypasses in-flight sharing so one caller cannot cancel another.
- **Errors:** Export FeatureFlagsError and a stable FeatureFlagsErrorCode union. Distinguish caller abort, authentication, other HTTP, serialization, invalid response, network, rate limit, server, timeout and unsupported runtime. Expose HTTP status and parsed retry delay only; never attach credential, response body or raw transport error text.
- **Lifecycle:** Client-local cache and in-flight maps are private and bounded; TTL expiry is lazy. No persistent timers, worker, connection or explicit close/dispose method is needed. State is released with the client.
- **Consequences:** No new runtime dependency, API/database schema change, migration, Neon/production write or deployment. Tests use deterministic Fetch/timer/clock doubles.
- **References:** SDK_API.md; DEC-055; EVAL-005's evaluation limiter and Retry-After contract.


## DEC-057 — Define an environment-authorized, refresh-only SSE protocol

- **Status:** Accepted for LIVE-001.
- **Context:** Evaluation credentials already grant access to exactly one active environment through `POST /evaluation`. Configuration changes need a real-time invalidation path without granting management permissions or duplicating evaluation results over a long-lived connection.
- **Endpoint and authorization:** Use `GET /evaluation/events` with `Accept: text/event-stream` and the same raw environment-scoped credential in `Authorization: Bearer` as `POST /evaluation`. Resolve the environment only through the existing evaluation-credential verification boundary. Missing, malformed, revoked or inactive-scope credentials receive a generic 401; credential-store failures remain 5xx/503. Better Auth management JWTs are not accepted.
- **No alternate scope channel:** The request has no body and accepts no organization, project, environment, flag or user selectors. Credentials must never appear in the URL, query string, cookies or event payload. Clients requiring a custom Authorization header use Fetch streaming; native `EventSource` does not provide a way to set that header.
- **Event contract:** Version 1 has one domain event, `evaluation.refresh`, with the exact JSON data shape `{ "type": "evaluation.refresh", "version": 1 }`. It is an invalidation hint only. Consumers re-evaluate through `POST /evaluation`; the stream never carries flag keys, Boolean decisions, targeting context, tenant/environment IDs, credentials or configuration snapshots. Heartbeat comments are transport keep-alives, not domain events.
- **Delivery:** Version 1 is best-effort and has no durable event log, event IDs or replay guarantee. Reconnection requires clients to refresh/re-evaluate their tracked flags rather than depend on missed-event replay. Process-local notification fan-out is acceptable initially; do not add Redis/pub-sub until multi-instance delivery is a demonstrated requirement.
- **Resource and lifecycle controls:** SSE connections require bounded connection admission separate from the existing 60-evaluations-per-minute quota; heartbeats do not consume evaluation requests. Server implementation must terminate streams when their credential becomes revoked or their environment/project becomes inactive, using an explicit bounded revalidation or equivalent revocation mechanism.
- **HTTP behavior:** Successful streams use `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, and disable intermediary buffering. Authentication occurs before response streaming starts.
- **Consequences:** LIVE-001 adds only the shared event contract, strict parser, tests and documentation. LIVE-002 implements the stream; LIVE-003 publishes changes; LIVE-004 defines client reconnection/refresh; LIVE-005 verifies authorization and stale-state recovery. No schema migration, runtime dependency, Redis, Neon/production write or deployment is part of this decision.
- **References:** [evaluation credential guard](../apps/api/src/evaluation/evaluation-credential.guard.ts); [credential service](../apps/api/src/evaluation/evaluation-credential.service.ts); [realtime contract](../packages/contracts/src/realtime/index.ts); DEC-054 through DEC-056.


## DEC-058 — Implement bounded, revalidated evaluation SSE streams

- **Status:** Accepted for LIVE-002.
- **Context:** DEC-057 fixes an environment-authorized, refresh-only SSE protocol. A long-lived connection must not inherit the evaluation POST rate limit, bypass credential revocation, or create unbounded process resources.
- **Endpoint:** Expose `GET /evaluation/events` behind the existing `EvaluationCredentialGuard`. Use the same environment-scoped `ff_eval_` Bearer credential as `POST /evaluation`; the endpoint accepts no query parameters or request body and requires `Accept: text/event-stream` (or the generic `*/*` Fetch accept value). Management JWTs remain invalid.
- **Connection admission:** Enforce at most 5 active streams per credential digest and 1,000 total active streams per API process. A rejected connection returns 429. These slots are independent of the 60-requests-per-minute evaluation limiter.
- **Stream framing and headers:** Take over the Fastify response with `reply.hijack()` and the Node response stream. Send `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, and `X-Accel-Buffering: no`. Start with a comment-only connection preamble. Send comment-only keep-alives every 15 seconds; they are not domain events. If a write reports backpressure, close the stream instead of retaining an unbounded queued response.
- **Authorization revalidation:** Store only the SHA-256 credential digest and credential-derived environment ID for each connection; do not retain the raw bearer token after the request guard. Every 30 seconds, batch-recheck all active digest/environment pairs with one bounded database query, verifying each belongs to a non-revoked credential in the same active environment and non-archived project. Close the stream on revocation, archival, or revalidation/storage errors. Also close on peer socket close/error and application shutdown.
- **Event delivery seam:** The process-local stream service exposes environment-scoped `publishRefresh(environmentId)`, which sends only the DEC-057 refresh event and no event ID. LIVE-003 will connect configuration mutations to this seam. No durable queue/replay is added.
- **Consequences:** The implementation is process-local and best-effort. Multi-instance fan-out, configuration-change publishers and client reconnection remain later LIVE chunks. No Redis, runtime dependency, database schema change, migration, Neon/production write or deployment is included.
- **References:** DEC-057; [evaluation credential guard](../apps/api/src/evaluation/evaluation-credential.guard.ts); [credential service](../apps/api/src/evaluation/evaluation-credential.service.ts); [stream service](../apps/api/src/evaluation/evaluation-event-stream.service.ts); [stream controller](../apps/api/src/evaluation/evaluation-events.controller.ts).


## DEC-059 — Publish environment-scoped refresh hints after evaluation-affecting mutations

- **Status:** Accepted for LIVE-003.
- **Context:** LIVE-001/002 define and implement a process-local, environment-authorized stream whose only domain event is the minimal `evaluation.refresh` hint. Persisted flag/configuration changes must invalidate connected SDK caches without sending evaluation results or cross-environment data.
- **Publish after commit:** Invoke the stream service only after a successful database transaction has committed. Failed validation, missing/unauthorized records and rolled-back writes do not publish. Stream delivery is best-effort and never turns a committed management mutation into an HTTP failure.
- **Environment configuration upsert:** After a successful `setEnvironmentConfiguration` upsert, publish to that validated environment only.
- **Flag creation:** A new flag creates disabled configuration rows for all active project environments. After commit, publish one refresh hint to each of those environment streams.
- **Flag archival:** Soft-archiving a flag changes evaluation results to the safe default. In the same transaction, collect the project's active environment IDs and archive the flag; after commit, publish to those active environment streams. Idempotent repeated archival does not publish again.
- **Non-evaluation metadata:** Name/description-only flag edits and environment metadata updates do not affect Boolean evaluation and do not publish. Project/environment archival continues to invalidate open streams through LIVE-002 authorization revalidation; no duplicate configuration event is required.
- **Failure isolation:** A subscriber write returning false or throwing is treated as a disconnected/backpressured subscriber: close and remove that stream, continue delivery to other subscribers, and do not propagate the socket error to the management request.
- **Consequences:** Notifications remain process-local, best-effort and without replay. SDKs still re-evaluate via `POST /evaluation`; LIVE-004 implements automatic client refresh/reconnect. No Redis, event persistence, database schema change, migration, runtime dependency, Neon/production write or deployment is included.
- **References:** DEC-057/058; [FeatureFlagService](../apps/api/src/flags/feature-flag.service.ts); [stream service](../apps/api/src/evaluation/evaluation-event-stream.service.ts); [flag integration suite](../apps/api/tooling/feature-flags-api.integration.mjs).


## DEC-060 — Add authenticated SDK refresh subscriptions and reconnect recovery

- **Status:** Accepted for LIVE-004.
- **Context:** LIVE-001 through LIVE-003 provide an authorized, refresh-only SSE endpoint and publish process-local configuration invalidations. SDK clients need to discard local evaluation cache entries and give applications a reliable hook to re-evaluate their tracked flags after change notifications or connection gaps.
- **Transport and authorization:** Use Fetch streaming for `GET /evaluation/events`, with `Accept: text/event-stream` and the same environment-scoped `ff_eval_` Bearer credential used by `POST /evaluation`. Do not use native `EventSource`, which cannot set the required Authorization header. The credential is sent only in the header, never in a URL.
- **Strict event handling:** Accept only the exact DEC-057 `evaluation.refresh` v1 event shape. Ignore heartbeat comments, unknown event names, malformed JSON and extra/sensitive payload fields. No event ID or replay dependency is added.
- **Cache invalidation and catch-up:** Invalidate the client-local evaluation cache and detach the previous in-flight coalescing entries whenever a valid refresh arrives and whenever a stream connection is established (including reconnect). A request already in flight when invalidation occurs may complete for its original caller, but it must not be shared with newer calls or write its stale response back into the cache.
- **Application responsibility:** The SDK owns stream lifecycle and cache invalidation, not an application flag registry. Its `onRefresh` callback fires on initial connection, each valid refresh event and every successful reconnection. Applications re-evaluate the flags they track through `evaluateBoolean`.
- **Reconnect and terminal handling:** Retry EOF and transient network failures, HTTP 408, 429 and 5xx with bounded exponential backoff starting at 250 ms and capped at 30 seconds; respect a valid bounded `Retry-After` delay. Authentication failures (401/403) and other non-transient 4xx responses are terminal and close the subscription. Never retry indefinitely with a revoked credential.
- **Lifecycle and errors:** Return an explicit `close()` handle and support an optional AbortSignal. Closing/aborting cancels the reader, aborts Fetch, clears reconnect timers and removes listeners. An optional sanitized `onError` callback reports terminal errors; exceptions thrown by application callbacks do not corrupt the transport lifecycle.
- **Consequences:** The SDK remains dependency-free. This is best-effort delivery with reconnect catch-up, not durable replay; no Redis, event persistence, schema change, migration, Neon/production write or deployment is added. LIVE-005 owns broader end-to-end stale-state and credential-revocation verification.
- **References:** DEC-057 through DEC-059; [SDK client](../packages/sdk/src/client.ts); [refresh subscription](../packages/sdk/src/refresh-subscription.ts); [SDK refresh tests](../packages/sdk/tooling/client-refresh.test.mjs).


## DEC-061 — Invalidate SDK evaluation cache on terminal stream authorization failure

- **Status:** Accepted for LIVE-005.
- **Context:** LIVE-004 makes HTTP 401/403 terminal for an authenticated refresh subscription. Credential revocation also invalidates the authority to continue using previously evaluated state. A still-valid local cache entry must not outlive the subscription's terminal authentication failure.
- **Decision:** When `GET /evaluation/events` terminates with HTTP 401 or 403, increment the client's cache generation and clear both its evaluation cache and in-flight coalescing map before reporting the sanitized terminal error and closing the subscription.
- **Consequences:** The next `evaluateBoolean` call performs a new authenticated `POST /evaluation` and surfaces the API authentication failure rather than returning a cached value. Pre-invalidation in-flight evaluations may complete for their original callers, but the generation guard prevents those results from repopulating the cache. No new token refresh behavior, persistence, replay, schema change or network dependency is introduced.
- **Verification:** SDK unit test and LIVE-005 disposable-PostgreSQL/Fastify integration exercise cached evaluation followed by terminal stream 401 and verify that a subsequent evaluation reaches the API and fails authentication.
- **References:** DEC-057/058/060; [SDK refresh subscription](../packages/sdk/src/refresh-subscription.ts); [SDK evaluation cache](../packages/sdk/src/client.ts); [evaluation API integration](../apps/api/tooling/evaluation-api.integration.mjs).

## DEC-062 — Define privacy-minimized evaluation and exposure analytics events

- **Status:** Accepted for ANALYTICS-001.
- **Context:** Analytics must distinguish a server-side Boolean evaluation from an actual product exposure. Events need stable identities for deduplication and explicit links, while avoiding raw user context and caller-controlled tenant scope.
- **Canonical v1 events:** `feature_flag.evaluated` records a UUIDv4 `eventId`, canonical UTC `occurredAt`, `flagKey`, Boolean `value` and existing evaluation `reason`. `feature_flag.exposed` records its own event ID/time/flag key and an `evaluationEventId` reference to the decision that led to the exposure; it does not duplicate the decision value or reason. Both carry schema version 1.
- **Subject privacy:** `subjectId` is optional. When subject-level attribution is permitted, it is a lower-case 64-character HMAC-SHA-256 digest keyed and domain-separated per environment. It is a pseudonymous join key, not an anonymous identifier; raw user IDs, emails and targeting attributes are not event fields. Omitting it supports aggregate-only analytics.
- **Trusted scope:** Organization, project and environment identifiers are not accepted in the event payload. Future ingestion derives scope from the authenticated environment evaluation credential and stores trusted scope separately. A client cannot choose or override tenant/environment ownership.
- **Strict boundary:** The shared parser rejects unknown properties, unsupported versions, malformed IDs/timestamps, invalid flag keys/reasons, accessors, inherited properties and symbol keys. Credentials, authorization headers, raw context/attributes, IP addresses and user-agent strings are excluded.
- **Consequences:** This chunk defines types and parsing only. ANALYTICS-002 owns ingestion authentication, validation, idempotency persistence, subject pseudonymization and retention policy. No event ingestion endpoint, database table, migration, queue, Redis/BullMQ, runtime dependency, Neon/production write or deployment is added.
- **Verification:** Contract unit tests cover both event types, exposure linkage, optional subject attribution, strict parsing and prohibited privacy/scope fields.
- **References:** [analytics contracts](../packages/contracts/src/analytics/index.ts); [contract tests](../apps/api/tooling/analytics-contract.test.mjs); [analytics roadmap](DEVELOPMENT_ROADMAP.md).


## DEC-063 — Authenticated, environment-scoped analytics ingestion with idempotent writes

- **Status:** Accepted for ANALYTICS-002.
- **Endpoint and trust:** `POST /analytics/events` uses the active environment-scoped evaluation Bearer credential. The guard resolves the environment; the body accepts no organization, project or environment selectors. Management JWTs and revoked evaluation credentials are rejected.
- **Batch and validation:** Accept 1–100 strict v1 event objects per request. Validate each event through the shared analytics parser. An exposure must reference an evaluation event in the same environment with the same flag key and subject pseudonym, either in the submitted batch or already persisted.
- **Subject pseudonymization:** The optional transport-only `subjectKey` must be a stable opaque non-PII value. The server derives an environment-scoped HMAC-SHA-256 `subjectId` using a dedicated `ANALYTICS_SUBJECT_HMAC_SECRET` of at least 32 characters. The raw subject key is not stored. If the secret is unset, aggregate-only events remain accepted and events carrying `subjectKey` fail with 503. A caller-computed `subjectId` is rejected.
- **Idempotency:** `(environment_id, event_id)` is unique. Batch inserts use one database transaction and skip duplicate keys, then compare every persisted canonical field/payload. Identical repeats return an accepted/duplicate count; reuse of an event ID with different content returns 409 and rolls back new rows in that batch.
- **Persistence:** Store normalized event JSON plus environment, type, flag, occurrence time, pseudonym and optional source-evaluation ID as indexed columns. Add database constraints for supported event version/type, flag key, subject digest, object payload and evaluation/exposure source shape.
- **Consequences:** This provides authenticated synchronous ingestion and idempotent persistence only. No queue, Redis/BullMQ, worker, aggregation, reporting, retention job, production/Neon migration or deployment is added. The migration is applied by disposable PostgreSQL CI only.
- **Verification:** Evaluation API integration covers missing/wrong credentials, strict privacy/scope rejection, HMAC environment isolation, aggregate-only ingestion, exposure linkage, idempotent replay, conflicting ID reuse, bounded batches and cleanup.
- **References:** DEC-062; [analytics ingestion service](../apps/api/src/analytics/analytics-ingestion.service.ts); [analytics controller](../apps/api/src/analytics/analytics-events.controller.ts); [analytics API](ANALYTICS_API.md); [Prisma migration](../apps/api/prisma/migrations/20261123133000_add_analytics_event_ingestion/migration.sql).


## DEC-064 — Defer Redis/BullMQ until a concrete asynchronous workload exists

- **Status:** Accepted; ANALYTICS-003 is deferred pending an evidenced background-processing requirement.
- **Context:** ANALYTICS-002 introduced synchronous, bounded ingestion. `POST /analytics/events` validates batches of 1–100 events, checks exposure references, persists canonical events and resolves idempotency in one PostgreSQL transaction. The repository has no analytics consumer, scheduled processor, external side effect, backfill runner or long-running event transformation that currently requires queue delivery.
- **Decision:** Do not add Redis, BullMQ, queue/worker dependencies, Redis configuration, Docker services or hosted infrastructure at this stage. Keep ingestion synchronous and PostgreSQL authoritative. Proceed with ANALYTICS-004 using bounded database-native aggregation first.
- **Reasoning:** A queue without a consumer workload would add another stateful dependency and operational failure modes without reducing current work. A direct post-commit enqueue would also introduce a database/Redis dual-write gap. No workload measurements currently justify those costs.
- **Revisit criteria:** Introduce Redis/BullMQ only when a measured or specified requirement cannot be met by bounded PostgreSQL operations—for example, aggregation/backfill routinely exceeds its processing window, event volume creates unacceptable ingestion latency, or a downstream operation needs independent retries and backpressure.
- **Required design when revisited:** Use a PostgreSQL transactional outbox to bridge committed events to the queue; use deterministic job identities, idempotent consumers, bounded retries/backoff, dead-letter/failed-job handling, and explicit queue health/lag metrics. Add disposable Redis to CI only with the first real producer/consumer.
- **Consequences:** No runtime dependency, Redis service, deployment change or infrastructure secret is introduced. ANALYTICS-003 remains deferred; ANALYTICS-004 is the next active implementation chunk.
- **References:** DEC-063; [analytics ingestion API](ANALYTICS_API.md); [ingestion service](../apps/api/src/analytics/analytics-ingestion.service.ts); [roadmap](DEVELOPMENT_ROADMAP.md).


## DEC-065 — Rebuild bounded UTC daily analytics rollups from canonical events

- **Status:** Accepted for ANALYTICS-004.
- **Context:** ANALYTICS-005 needs stable summary data, but incrementing rollups in the ingestion transaction would couple ingestion to aggregation and make replay/late-arrival handling more difficult. A queue is not justified by a current asynchronous workload (DEC-064).
- **Decision:** Keep `public.analytics_event` canonical and introduce `public.analytics_daily_rollup`, keyed by environment, flag key and UTC calendar date. Store 64-bit counts for total evaluations, enabled evaluations, disabled evaluations and exposures. Do not copy event payloads or subject identifiers into rollups.
- **Processing contract:** An operator-invoked command rebuilds a start-inclusive/end-exclusive range of 1–31 whole UTC days. In one PostgreSQL transaction, it takes a transaction-scoped advisory lock, removes existing buckets in the range, and inserts grouped counts from canonical events using `occurred_at`. The end boundary is exclusive.
- **Correctness:** Rebuilds are deterministic and idempotent, handle late-arriving events when their event-time day is rebuilt, and serialize concurrent rebuild commands. Events committed after the aggregation statement are picked up by a subsequent run. A failed transaction leaves the previous rollups intact.
- **Consequences:** No enqueue-on-ingest dual write, Redis/BullMQ, worker, scheduler, public statistics API or subject-level rollup is added. CI verifies migrations and processing only against disposable PostgreSQL. ANALYTICS-005 will expose read-only statistics.
- **References:** DEC-063/064; [analytics aggregation service](../apps/api/src/analytics/analytics-aggregation.service.ts); [operator command](../apps/api/tooling/analytics-aggregate.mjs); [analytics API and aggregation contract](ANALYTICS_API.md).


## DEC-066 — Protect aggregate analytics reads with management membership permissions

- **Status:** Accepted for ANALYTICS-005.
- **Context:** Analytics rollups are environment-scoped product data. They should be available in management/reporting surfaces, not to runtime SDK credentials, and authorization must not rely on caller-supplied body/query tenant IDs.
- **Decision:** Expose read-only daily stats under the nested organization/project/environment route and protect it with the verified management JWT plus canonical Better Auth membership. Add explicit `analytics:read` to owner/admin/member roles. The route IDs select the requested scope; the service verifies active project/environment ownership against the trusted organization ID returned by membership authorization.
- **Query contract:** Require inclusive UTC `from`/`to` date parameters, reject unknown properties and invalid/reversed dates, enforce a 31-calendar-day maximum, and optionally filter by a validated flag key.
- **Response/privacy:** Read only precomputed daily rollups. Return decimal-string counters to preserve PostgreSQL BIGINT precision; omit buckets without stored rows. Do not return raw event rows, JSON payloads, subject IDs or subject keys. Missing aggregate buckets produce zero totals and an empty daily list.
- **Consequences:** No runtime evaluation credential access, event-level export, subject analytics, public endpoint, schema change or additional infrastructure is introduced. Integration tests use disposable PostgreSQL. This PR is stacked on ANALYTICS-004 until its rollup schema reaches main.
- **References:** DEC-063/064/065; [analytics stats controller](../apps/api/src/analytics/analytics-stats.controller.ts); [stats service](../apps/api/src/analytics/analytics-stats.service.ts); [analytics API](ANALYTICS_API.md).

## DEC-067 — Render environment analytics in the authenticated web dashboard

- **Status:** Accepted for ANALYTICS-006.
- **Context:** ANALYTICS-005 exposes authorized, read-only daily environment statistics. The existing web dashboard manages projects and flags but does not yet surface those aggregates to organization members.
- **Decision:** Add a server-rendered `/dashboard/analytics` page in the Next.js application. It obtains the Better Auth session server-side and calls the existing management API helper; no management JWT or analytics response credential is sent to browser JavaScript.
- **Scope selection:** Populate project choices from the membership-scoped project API and environment choices from the active project-scoped environment API. The organization ID continues to be derived by the server helper from the verified session. The page must not accept a browser-selected organization ID.
- **Filters:** Default to the most recent seven UTC calendar days. Allow a caller-selected inclusive UTC date interval of up to 31 calendar days and an optional strict lowercase flag key. The API remains the authorization and validation boundary.
- **Presentation/privacy:** Show aggregate totals and daily environment/flag rows for evaluations, enabled/disabled evaluations and exposures. Preserve PostgreSQL BIGINT values as decimal strings and format them without JavaScript floating-point conversion. Never render raw events, event payloads, subject IDs or subject keys.
- **Refresh semantics:** The dashboard reads only precomputed daily rollups. It must not trigger the operator aggregation command or imply that missing rollup rows mean no canonical events exist; explain that aggregation is a separate operator action.
- **Consequences:** No new API route, schema change, migration, queue, scheduler, browser credential, Neon/production write or deployment is introduced. Filter behavior is covered with deterministic tests and full workspace CI.
- **References:** DEC-064/065/066; [analytics stats API](ANALYTICS_API.md); [web dashboard](../apps/web/app/dashboard/analytics/page.tsx).

## DEC-068 — Persist project-scoped experiments and variants before assignment logic

- **Status:** Accepted for EXP-001.
- **Context:** The platform now has project-owned flags, environment configuration and evaluation, but A/B experimentation needs an explicit durable experiment/variant identity model before it can allocate traffic or assign subjects.
- **Decision:** Persist an `Experiment` under one project and link it to one feature flag in the same project. Enforce the project/flag relationship with a composite foreign key to `feature_flag(id, project_id)`; enforce a stable lowercase key unique within each project.
- **Lifecycle:** Store one of `draft`, `running`, `paused`, `completed` or `archived`, defaulting to `draft`. EXP-001 constrains the stored values only; transitions, start/end semantics and activation preconditions belong in later work.
- **Variants:** Persist named child variants with keys unique within the experiment, a JSON-object `payload` and an `is_control` marker. A partial unique index allows at most one control variant. A draft may temporarily have no variants or no control variant while it is being configured; minimum arm count and completeness are enforced when activation semantics are implemented.
- **Integrity:** Keep restrictive foreign keys for project, feature flag and variant ownership so historical experiment definitions cannot be orphaned by physical deletion. Soft archive semantics remain separate.
- **Deferred:** Traffic weights/allocation, deterministic assignment, mutual exclusion, runtime evaluation integration, assignment persistence, exposure/conversion events, reporting and statistical analysis are outside EXP-001 and are reserved for EXP-002 through EXP-005.
- **Consequences:** No API route, organization permission, queue, scheduler, event schema, production/Neon migration/write or deployment is added. The migration is applied and tested only against disposable PostgreSQL in CI.
- **References:** EXP-001 in [roadmap](DEVELOPMENT_ROADMAP.md); [Prisma schema](../apps/api/prisma/schema.prisma); [experiment schema test](../apps/api/tooling/experiment-schema.integration.mjs).


## DEC-069 — Allocate experiment variants with deterministic basis-point buckets

- **Status:** Accepted for EXP-002.
- **Context:** EXP-001 establishes project-scoped experiments and stable variant keys but does not define a reproducible way to divide eligible subjects between variants. The platform already uses a versioned, unbiased 10,000-bucket SHA-256 contract for flag rollouts.
- **Decision:** Store each variant allocation weight as an integer number of basis points from 0 through 10,000. A complete assignable experiment must have at least two variants receiving traffic, exactly one control variant receiving traffic, and weights totaling exactly 10,000 basis points. Drafts may retain the database default of zero while configuration is incomplete; allocation completeness is validated when the assignment helper is invoked, not by a cross-row database constraint.
- **Ordering:** Assign bucket intervals in stable ascending variant-key order, independent of database return order. Intervals are half-open: a variant with cumulative weight range `[start, end)` receives buckets satisfying `start <= bucket < end`.
- **Hash contract:** Derive a 0–9,999 bucket from SHA-256 over the versioned, domain-separated preimage `feature-flags/experiment-assignment/v1`, NUL, canonical lowercase experiment UUID, NUL, validated `context.userId` UTF-8 bytes, NUL, and a four-byte unsigned big-endian retry counter. Reuse the existing unbiased 64-bit rejection-sampling conversion. Do not include environment, project, variant IDs/keys, weights, attributes, time, random values or network metadata.
- **Stability:** The same experiment UUID and user ID map to the same bucket across environments and process restarts. The same allocation configuration maps the subject to the same variant. Changing weights can move a subject to a different variant because EXP-002 does not persist subject-level assignments.
- **Boundaries:** This chunk adds the allocation column and deterministic assignment primitive only. It does not add experiment management endpoints, lifecycle transitions, assignment persistence, mutual exclusion, evaluation/SDK integration, events, analytics or production/Neon writes.
- **References:** DEC-068; [experiment schema](../apps/api/prisma/schema.prisma); [assignment primitive](../apps/api/src/experiments/experiment-assignment.ts).


## DEC-070 — Attribute experiment exposures and conversions to validated assignments

- **Status:** Accepted for EXP-003.
- **Context:** ANALYTICS-001 already persists version-1 feature-flag evaluation and exposure events under environment-scoped SDK credentials. EXP-001/002 add durable experiment/variant identities and deterministic weighted assignment, but the analytics event contract does not yet capture experiment participation or conversion outcomes.
- **Event types:** Extend the existing strict version-1 analytics union with `experiment.exposed` and `experiment.converted`; existing evaluation and flag-exposure event shapes remain unchanged.
- **Exposure integrity:** An experiment exposure must name the experiment, variant key, source evaluation event and subject key. The experiment must belong to the authenticated environment's active project, match the event's feature flag, be running and contain the positively weighted variant. The source must be a successful evaluation for the same flag and subject in the same environment. Recompute the EXP-002 assignment from the same subject key and require the selected variant to match.
- **Conversion integrity:** A conversion must name its experiment/variant, a stable lowercase kebab-case conversion key and an earlier experiment exposure event. The source exposure must match environment, experiment, variant, flag and pseudonymous subject. Conversions may arrive while an experiment is running, paused or completed so late outcomes can still be attributed.
- **Privacy and storage:** Require `subjectKey` on experiment events and require it to be the same stable opaque identity used as the EXP-002 `context.userId`. The API derives the existing environment-scoped HMAC subject digest, keeps the raw key only in request memory, and persists typed experiment/variant foreign keys plus source-event references. The event table remains the canonical source.
- **Reporting boundary:** EXP-003 records conversion events but does not add conversion rollups, public reporting, experiment dashboard output, assignment persistence or lifecycle management. Existing feature-flag rollups remain limited to feature-flag evaluation and exposure event types; EXP-004 owns experiment reporting.
- **Consequences:** No new endpoint, queue, scheduler, production/Neon write or deployment is added. The existing evaluation credential is required; management JWTs remain invalid for event ingestion. CI uses disposable PostgreSQL.
- **References:** DEC-063, DEC-068/069; [analytics ingestion](../apps/api/src/analytics/analytics-ingestion.service.ts); [analytics API](ANALYTICS_API.md); [experiment assignment](../apps/api/src/experiments/experiment-assignment.ts).


## DEC-071 — Report experiment conversion outcomes by exposure cohort

- **Status:** Accepted for EXP-004.
- **Context:** EXP-003 stores validated experiment exposures and conversions in canonical `public.analytics_event` rows. Feature-flag daily rollups intentionally exclude experiment events, and reporting must not reinterpret those rollups or leak the HMAC subject identifiers.
- **Endpoint and authorization:** Expose a read-only report at `GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/experiments/:experimentId/report`. Require the verified management JWT and `analytics:read`; independently resolve canonical organization membership and verify the non-archived environment/project plus experiment ownership by that project. Organization IDs are opaque Better Auth text identifiers (not product UUIDs); apply the same non-empty, 255-character identifier validation as `MembershipAuthorizationService`. The `Environment` model has no status column, so `archivedAt IS NULL` defines a reportable environment. Experiments are project-scoped (no `environmentId` column); selected environment scoping applies to the canonical event cohort. Any experiment lifecycle state remains reportable.
- **Query bounds:** Require inclusive UTC `from`/`to` dates and one strict lowercase kebab-case `conversionKey`. Limit each request to 31 calendar days and reject unknown query properties, invalid dates, reversed ranges and malformed keys.
- **Cohort and attribution:** Define the exposure cohort as `experiment.exposed` rows whose `occurred_at` lies in the requested range. Count only matching `experiment.converted` rows whose conversion key and event time are within that same range and whose `source_exposure_event_id` points to a cohort exposure with the same environment, experiment, variant and subject digest. Conversions outside the selected time range are not counted in that report.
- **Metrics:** Return all configured variants, including empty arms. For each variant and overall, return decimal-string event counts and distinct HMAC-subject counts; calculate conversion rate as distinct converted subjects divided by distinct exposed subjects, expressed as a percentage rounded to two decimals. Use `null` when there are no exposed subjects. Overall distinct-subject totals are calculated across the experiment, not summed from variant-level distinct counts.
- **Privacy and data source:** Aggregate directly from canonical analytics events using the existing experiment/time/source indexes. Never return event rows, payloads, raw subject keys or HMAC subject IDs. No report table or subject-level export is created.
- **Consequences and boundaries:** No migration, write path, daily-rollup change, queue, scheduler, SDK auto-emission, dashboard UI or production/Neon write is added. The report is descriptive only; EXP-005 owns statistical assumptions, significance testing and interpretation. CI verifies the endpoint with disposable PostgreSQL.
- **References:** DEC-063/064/070; [analytics ingestion and event contract](ANALYTICS_API.md); [experiment reporting service](../apps/api/src/analytics/experiment-reporting.service.ts); [roadmap](DEVELOPMENT_ROADMAP.md).

## DEC-072 — Withhold inferential experiment claims until assignment history is retained

- **Status:** Accepted for EXP-005.
- **Context:** EXP-004 reports conversion outcomes from canonical exposure/conversion events. EXP-002 derives deterministic assignments but does not persist subject-level assignment records. Variant allocation weights are mutable configuration, and EXP-003 exposure events do not snapshot the weights or configuration version that applied when they were emitted.
- **Decision:** Keep experiment reports descriptive-only. Return an explicit analysis-readiness diagnostic object; do not calculate or display p-values, confidence intervals, significance labels or causal-effect claims while historical assignment and allocation cannot be verified for the report cohort.
- **Observable cohort checks:** Treat each distinct HMAC subject as the analysis unit for binary conversion outcome (at least one matching conversion versus none). Count subjects with exposure events in more than one variant inside the selected environment and report-time window. Mark the single-variant check failed when that count is nonzero; do not infer stability from a zero count.
- **Unverifiable assumptions:** Mark stable assignment unverifiable until historical assignments/configuration versions can be reconstructed. Mark subject independence unverifiable because distinct pseudonymous IDs do not establish independence or rule out interference.
- **Not evaluated:** Do not run sample-ratio-mismatch checks against current `allocationWeightBasisPoints`, because the current value is not historical allocation evidence. Do not run multiple-comparison procedures while no hypothesis tests are performed.
- **Blocking reasons:** Always include `HISTORICAL_ASSIGNMENT_AND_ALLOCATION_NOT_RETAINED`; also include `SUBJECT_APPEARS_IN_MULTIPLE_VARIANTS` when cross-variant exposure is observed.
- **Consequences and boundaries:** Return the diagnostic alongside descriptive metrics, but no inferential statistic. Do not add assignment persistence, allocation-history snapshots, a new table, migration, dashboard UI, scheduler, queue, Neon/production write or deployment in EXP-005. A future design may revisit inference only after it can establish assignment and allocation history for the full exposure cohort and document a defensible experiment analysis protocol.
- **References:** DEC-069/070/071; [analysis readiness helper](../apps/api/src/analytics/experiment-analysis-readiness.ts); [reporting API](ANALYTICS_API.md).

## DEC-073 — Define a tenant-scoped append-oriented audit event envelope

- **Status:** Accepted for AUDIT-001.
- **Context:** Management changes are currently authorized and persisted by project, environment and feature-flag services, but no shared audit event contract exists. Later AUDIT chunks will add mutation recording and tenant-scoped reads.
- **Event identity:** Every audit event belongs to one canonical Better Auth organization and has a UUID event ID plus a database-generated `occurred_at` timestamp. Project and environment context are optional; an environment context requires a project context.
- **Tenant integrity:** `organization_id` references `auth.organization.id`. A composite project/organization FK prevents attaching a project from another tenant. A composite environment/project FK prevents attaching an environment from another project. All parent FKs use restrictive deletion.
- **Actor model:** `user` actors store the verified Better Auth JWT `sub`/`ApplicationPrincipal.subject`; `service` actors store a stable application-owned service identifier. Actor IDs remain opaque text without a foreign key to `auth.user`, preserving historical attribution independently of user-profile lifecycle. No email, display name, token or secret is stored as actor identity.
- **Action and target:** Store a normalized action key, resource type and opaque resource ID, with an optional request correlation ID. Action keys use lowercase dotted/underscore/hyphen segments; resource types use lowercase snake_case.
- **Snapshots and metadata:** Reserve nullable JSON-object `before_state` and `after_state` snapshots for AUDIT-002. `metadata` is a non-null JSON object defaulting to `{}` and is limited to non-secret, non-sensitive context. Snapshot and metadata payloads are not written by AUDIT-001.
- **Query access paths:** Add indexes for organization chronology, project chronology, resource history and actor history. The table is not yet exposed through an API.
- **Consequences and boundaries:** This chunk adds the Prisma model, SQL constraints, shared actor type and disposable-PostgreSQL schema tests only. It does not write audit events from management mutations, expose a read API, or introduce approvals. No Neon/production migration or deployment is performed. AUDIT-002 owns transactional before/after mutation logging; AUDIT-003 owns tenant-scoped retrieval.
- **References:** [audit actor contract](../packages/contracts/src/audit/audit-actor.ts); [audit schema migration](../apps/api/prisma/migrations/20261124170000_create_audit_event/migration.sql); [roadmap](DEVELOPMENT_ROADMAP.md).


## DEC-074 — Record management mutations atomically with bounded audit snapshots

- **Status:** Accepted for AUDIT-002.
- **Context:** AUDIT-001 defines the tenant-scoped audit event envelope. Management mutations must not succeed without their corresponding audit record, and audit payloads must not become a second store for unstructured or sensitive request content.
- **Decision:** Project, environment, feature-flag, per-environment flag-configuration and evaluation-credential issue/revoke operations write an audit event through the same Prisma interactive transaction client as the domain mutation. The audit writer accepts only a `Prisma.TransactionClient`; it does not expose a root-client write path.
- **Actor:** Persist the verified `ApplicationPrincipal.subject` as a `user` actor. Ignore optional profile claims. Service actors remain available for future explicitly identified non-user workflows.
- **Snapshots:** Use explicit allowlists: project name/slug/archive timestamp; environment name/key/archive timestamp; feature-flag key/name/archive timestamp; configuration enabled/rollout percentage plus a Boolean indicating whether targeting rules/segments are configured; and evaluation-credential name/revocation timestamp. Never store the one-time evaluation token or its hash in audit records. Never persist descriptions, targeting documents/values, profile claims, authorization material, secrets or raw request bodies in snapshots or audit metadata.
- **Metadata:** Record changed field names only. Omit audit writes for updates whose submitted values equal the persisted values. Archive is idempotent; only the first transition emits an event. Failed authorization, validation, target lookup or mutation creates no event.
- **Atomicity:** An audit insert failure must abort and roll back the domain mutation. Real-time configuration refresh notifications remain post-commit best-effort side effects.
- **Boundaries:** No retrieval API, approval model, outbox, queue, production/Neon migration or deployment is added. AUDIT-003 owns tenant-scoped retrieval.
- **References:** [audit writer](../apps/api/src/audit/audit.service.ts); [roadmap](DEVELOPMENT_ROADMAP.md).


## DEC-075 — Expose audit history through a least-privilege tenant-scoped read API

- **Status:** Accepted for AUDIT-003.
- **Context:** AUDIT-001 defines restrictive organization/project/environment ownership; AUDIT-002 writes before/after snapshots atomically. Audit history is sensitive administrative evidence and must be readable without exposing another tenant's events or granting ordinary members access by default.
- **Route:** Add read-only `GET /organizations/:organizationId/audit-events`. Require a verified management JWT and the distinct `audit:read` organization permission. Only owner/admin roles receive this permission; members retain analytics read access but cannot read audit history.
- **Authorization:** Use the existing BearerAuthGuard then OrganizationPermissionGuard. The service independently calls canonical `auth.member` membership authorization for `audit:read` and applies the returned organization ID to every Prisma query. Never trust body/query organization selectors.
- **Filters:** Support optional project/environment UUID, actor type/ID, normalized action, resource type/ID, request ID, inclusive UTC `from` and exclusive UTC `to`. Reject unknown or malformed query properties and inverted time ranges.
- **Pagination:** Sort by `occurred_at DESC, id DESC`; return bounded keyset pages with default 50 and maximum 100. A cursor is valid only if its event belongs to the authorized organization and matches all current filters, preventing cross-tenant cursor probing and filter-switch pagination.
- **Response:** Return event identity/scope, actor discriminator and opaque actor ID, action/resource identity, optional request ID, timestamp, before/after snapshots and metadata. Do not join user profiles, return emails/display names, return credentials, or widen scope based on a supplied project/environment selector.
- **Boundaries:** Read-only endpoint only; no schema migration, export, bulk download, approval flow, retention/deletion policy, Neon/production write or deployment. AUDIT-004 remains future work.
- **References:** [audit API controller](../apps/api/src/audit/audit-events.controller.ts); [audit API service](../apps/api/src/audit/audit-events.service.ts); [roadmap](DEVELOPMENT_ROADMAP.md).


## DEC-076 — Require independent approval for flag environment configuration changes

- **Status:** Accepted for AUDIT-004.
- **Context:** AUDIT-001 through AUDIT-003 establish tenant-scoped event integrity and retrieval. Environment-specific flag configuration can directly alter evaluation behavior. The initial approval slice therefore requires a second organization administrator before management API changes are applied.
- **Scope:** The existing owner/admin `PATCH /organizations/:organizationId/projects/:projectId/flags/:flagId/environments/:environmentId` becomes a proposal operation. It returns HTTP 202 with a pending approval request and does not mutate `flag_environment_config`. The request captures a fully validated desired state for `enabled`, `rolloutPercentage` and targeting.
- **Two-person rule:** Only a different organization owner/admin may approve or reject the request. Owners/admins can list requests. Organization members remain unable to submit, list or decide approvals under the current product permissions.
- **Stale-state protection:** Store a SHA-256 fingerprint of the current effective configuration (including targeting). Approval recomputes the fingerprint and returns 409 if the target changed after submission. Only one pending request is allowed for each organization/flag/environment target.
- **Atomicity:** The approval status transition, configuration upsert, configuration audit event and approval decision audit event share one Prisma transaction. Failure to write either audit event rolls back both the approval decision and configuration mutation. Rejection updates only request status and its audit event. Environment refresh notifications are post-commit best-effort effects.
- **Data protection:** Approval request payloads are visible only to owners/admins. Audit snapshots record `enabled`, `rolloutPercentage` and a Boolean `targetingConfigured`; raw targeting values and user profile claims are not copied into audit events.
- **Boundaries:** This first approval scope covers feature-flag environment configuration only. It does not introduce approvals for project, environment, credential, organization or flag metadata lifecycle operations; no automated expiry, cancellation, quorum or production/Neon writes/deployment is included.
- **References:** [approval service](../apps/api/src/approvals/approval.service.ts); [approval controller](../apps/api/src/approvals/approvals.controller.ts); [migration](../apps/api/prisma/migrations/20261124180000_create_approval_request/migration.sql).


## DEC-077 — Verify tenant isolation and role enforcement at every organization API boundary

- **Status:** Accepted for SEC-001.
- **Context:** Management routes span project, environment, feature flag, evaluation credential, audit, approval and analytics/report resources. Guard presence alone is insufficient: authorization must select canonical membership from the verified principal and every service query must remain constrained to that membership's trusted organization and the route's parent-resource hierarchy.
- **Route policy:** Every organization-scoped controller route must declare one operation-specific permission and use `BearerAuthGuard` before `OrganizationPermissionGuard`. A CI metadata test enumerates every route to make missing permissions or reordered/omitted guards a regression.
- **Role policy:** Owners receive the complete organization permission set; admins receive all except organization deletion; members retain only organization/project/environment/flag read and analytics read. Credential management, writes, audit history and approval read/decision remain denied to members.
- **Service policy:** Services repeat canonical `auth.member` membership authorization even behind route guards and use the returned organization ID in predicates. Child resources are additionally pinned to validated parent project/environment/flag IDs. Body, query and active-session organization selectors are not evidence of membership.
- **Credential trust boundary:** Evaluation and analytics ingestion/stream APIs derive the only environment scope from an active environment-scoped evaluation credential. No request selector can widen that scope. Credential issue/revoke routes retain management JWT authorization plus organization/project/environment hierarchy checks.
- **Verification:** The route metadata matrix and signed-JWT two-organization credential ID-substitution regression run in CI. Existing project/environment, flag, audit, approval, analytics statistics and experiment-report integration suites provide complementary cross-tenant/role coverage.
- **Review result:** No critical/high tenant-isolation or RBAC defect was identified in the reviewed organization-scoped HTTP API. Internal injectable services that accept a pre-resolved environment ID remain trusted application contracts, not independent HTTP authorization entrypoints; new routes must continue to be guarded and call the appropriate service authorization boundary.
- **Boundaries:** This decision does not assert that the full platform is production-ready or cover credential rotation/secret storage, endpoint-specific abuse/rate-limit tuning, exhaustive validation/data-protection review or external penetration testing; these remain in SEC-002 through SEC-005.
- **References:** [route authorization test](../apps/api/tooling/security-tenant-authorization.test.mjs); [evaluation API integration](../apps/api/tooling/evaluation-api.integration.mjs); [organization permission guard](../apps/api/src/organizations/organization-permission.guard.ts); [membership authorization service](../apps/api/src/organizations/membership-authorization.service.ts).


## DEC-078 — Protect bearer-token transport and bound management JWT age

- **Status:** Accepted for SEC-002.
- **Context:** Management JWTs and SDK evaluation credentials are bearer secrets used on separate trust paths. A credential leak through plaintext transport, automatic redirect forwarding, or caching of a one-time issuance response would bypass otherwise-correct tenant and permission checks.
- **Transport policy:** Remote SDK API origins must use HTTPS; HTTP is permitted only for the exact localhost, 127.0.0.1 and [::1] loopback development hosts. Every SDK request carrying an evaluation bearer token (evaluation and SSE refresh) and every server-side management request rejects redirects. Credential-issuance responses carrying the one-time raw evaluation token set Cache-Control: no-store; server-side management fetches retain cache: no-store.
- **Management JWT policy:** Better Auth issues EdDSA JWTs with 15-minute expiry. The issuer and API verifier both use the shared MANAGEMENT_JWT_MAX_AGE contracts constant, avoiding drift between configuration values. The API verifies EdDSA, issuer, audience, required registered claims and that maximum token age. Only the verified sub becomes the domain principal. Management JWTs are sent only by server-side web code and are not exposed to browser components.
- **SDK credential policy:** Each ff_eval_ token is generated from 32 cryptographically random bytes; only its SHA-256 digest is persisted. The raw value is returned once and excluded from audit snapshots. The credential remains environment-bound and active only while its row and environment/project are active.
- **Rotation and revocation:** Credentials have no automatic expiry or rotation in the current schema. Operators rotate by issuing a replacement, deploying it to all consumers, then revoking the old token. New evaluations fail immediately after revocation; active SSE sessions close on the next 30-second batch revalidation. A client without an active stream may retain a cached result for up to the 30-second cache TTL.
- **Residual boundary:** JWT validation is stateless with respect to Better Auth session revocation, so an already-issued management JWT can remain valid until its 15-minute expiry. Automatic credential expiry/rotation, a credential listing/reveal UX, shorter cache freshness, and external penetration testing remain outside SEC-002.
- **Verification:** SDK tests pin HTTPS/loopback URL policy and redirect rejection for evaluation and SSE requests; API integration asserts one-time issuance responses are non-cacheable; token-verifier tests reject stale-but-unexpired JWTs.
- **References:** SDK client; SDK refresh subscription; evaluation credential service; token verifier; credential API integration.
\n\n## DEC-079 — Apply endpoint-specific process-local abuse budgets

- **Status:** Accepted for SEC-003.
- **Context:** Evaluation, analytics ingestion, refresh-stream creation and management reads/writes have different costs and abuse profiles. A single shared quota would allow expensive ingestion or report requests to starve evaluation; per-endpoint scopes are needed.
- **Evaluation:** Preserve 60 evaluation POST requests per minute per verified active evaluation credential digest.
- **Credential-authenticated ingestion and streams:** Limit analytics event ingestion to 30 requests/minute per credential and SSE connection starts to 20/minute per credential. These are independent buckets. The ingestion body remains bounded to at most 100 events. Active SSE concurrency remains bounded to five connections per credential and 1,000 process-wide.
- **Management operations:** Limit evaluation credential issuance to 10 requests/10 minutes per verified JWT subject; revocation to 30/minute; audit reads to 60/minute; approval reads to 60/minute; approval decisions to 10/minute; analytics statistics reads to 30/minute; experiment reports to 20/minute. Policies are endpoint-scoped and share a principal's budget across organization routes for that operation.
- **Identity and ordering:** Evaluation/analytics/SSE budgets use the SHA-256 digest attached only after a valid environment credential resolves. Management budgets use a SHA-256 hash of the verified JWT subject; raw tokens and raw subjects are not used as map keys. Management order is BearerAuthGuard, endpoint limiter, then organization membership/permission. Evaluation order validates the evaluation credential before endpoint limiting.
- **Response semantics:** Over-budget requests return HTTP 429 and a Retry-After header. No rate-limit count is persisted. No IP address, user-agent or request body is retained for the limiter.
- **Resource bounds:** The fixed-window map is capped at 10,000 tracked endpoint/identity buckets and prunes expired buckets when capacity is reached. If the map remains full, new buckets are denied rather than allocating unbounded memory.
- **Residual boundaries:** State is process-local and resets on restart. In multi-replica deployments, the effective aggregate budget can multiply by replica count; a shared gateway/Redis-backed limiter is required before relying on cluster-wide quotas. Because these guards run after credential/JWT authentication, they do not protect invalid-bearer attempts, Better Auth sign-in endpoints or other pre-authentication surfaces. Those need edge/auth-specific controls with a correctly configured trusted proxy boundary. Fixed windows may permit boundary bursts.
- **Verification:** Unit tests cover namespace/identity isolation, fixed-window reset, bounded bucket behavior, identity requirements and 429/Retry-After. HTTP integration tests cover credential issuance, analytics ingestion and SSE handshake limits. Route metadata tests pin management policy and guard order.
- **References:** rate-limit service and policies; endpoint rate-limit guard; evaluation credential guard; organization permission decorator; evaluation API integration tests.



## DEC-080 — Bound request parsing and retry Serializable conflicts safely

- **Status:** Accepted for SEC-004.
- **Validation boundary:** Keep management body and query validation at the service boundary with strict Zod objects and static BadRequestException messages. Keep the dedicated shared parsers for evaluation requests, targeting configuration and analytics events. Do not apply a global transform/whitelist pipe that could silently coerce or strip fields and alter established API contracts.
- **HTTP body protection:** Configure Fastify's JSON body limit explicitly to 256 KiB. The current evaluation context and 100-event analytics batch contracts are bounded below this ceiling. Parser/body-limit failures remain HTTP 4xx; response bodies must not echo the submitted payload, bearer credentials or parser snippets.
- **Serializable transactions:** Retry Prisma P2034 serialization/deadlock conflicts by opening a fresh Serializable transaction and replaying its complete callback. Limit to three attempts with 10 ms then 20 ms backoff. Retrying statements inside a failed transaction is not permitted. The callback may contain database mutation and transactional audit writes only; streams, one-time secrets and other external effects remain post-commit.
- **Failure mapping:** P2034 after the final attempt becomes a sanitized HTTP 409 with a retry instruction and no Prisma message/constraint metadata. Unique-constraint P2002, domain conflicts, validation errors and unrelated failures are not automatically retried or rewritten by this helper.
- **Idempotency/data integrity:** Existing no-op updates and repeated archive/revoke operations remain no-op/no-duplicate-audit paths. Analytics ingestion continues exact-content event-ID deduplication and returns 409 on event-ID/content mismatch. The retried mutation and its audit event commit or roll back together.
- **Verification:** Unit tests cover retry attempts, successful commit after transient conflicts, no retries for P2002/domain/unknown failures and sanitized retry exhaustion. The disposable-PostgreSQL HTTP integration checks oversized/malformed JSON status and non-reflection of marker/credential values. Existing mutation/audit/approval/analytics integration suites continue to validate atomicity and replay behavior.
- **Residuals:** The retry helper is used only for the reviewed Serializable mutation transactions; it is not a generic retry policy for reads or external side effects. JSON bodies larger than 256 KiB are intentionally rejected; future bulk APIs require a separately bounded streaming/batch contract. Default Nest/Fastify handling of unexpected 5xx remains generic and does not expose raw database messages; no custom global exception envelope is introduced.
- **References:** apps/api/src/prisma/serializable-transaction.ts; apps/api/src/http/api-http-options.ts; core management mutation services; apps/api/tooling/serializable-transaction.test.mjs; evaluation HTTP integration coverage.

## DEC-081 — Pin security regression coverage and maintain a residual-risk register

- **Status:** Accepted for SEC-005.
- **Context:** SEC-001 through SEC-004 add security behavior tests across authentication, tenant authorization, credential handling, rate limiting, request parsing, transactional writes, audit/approval workflows and SDK transport/error handling. Those tests provide little long-term assurance if a future package or workflow edit silently removes them from pull-request CI.
- **Decision:** Add a CI coverage-contract test that asserts the reviewed API security suites remain present in their package scripts, their named test modules still exist, and CI invokes each suite. Pin the aggregate SDK test command and its transport/resilience regression modules as well. Pin the explicit 256 KiB Fastify JSON body ceiling to its application-startup adapter wiring.
- **Risk register:** Maintain `docs/SECURITY_POSTURE.md` as the canonical distinction between verified repository controls and residual operational/product risks. It records process-local and post-authentication rate-limit boundaries, manual evaluation-credential rotation, management JWT revocation delay, SDK cache/stream freshness, trusted internal service contracts, audit-retention policy, infrastructure assurance and external testing gaps.
- **Consequences:** The CI contract test detects removal or disconnection of the named suites; it does not replace their behavioral assertions or constitute penetration testing. SEC completion is not a production-readiness claim. No new dependency, schema migration, Redis change, Neon/production database write or deployment is part of SEC-005.
- **References:** [security regression coverage contract](../apps/api/tooling/security-regression.test.mjs); [security posture and residual risk register](SECURITY_POSTURE.md); [CI workflow](../.github/workflows/ci.yml).


## DEC-082 — Emit structured API logs with validated request correlation

- **Status:** Accepted for OBS-001.
- **Context:** The API needs a consistent request-level diagnostic signal before metrics and distributed tracing are introduced. Automatically logging raw request targets, headers or bodies would create avoidable query-string and credential disclosure risk.
- **Decision:** Use Fastify's built-in Pino logger as the API request logger. Emit machine-readable JSON to stdout and configure the level through validated `API_LOG_LEVEL`, defaulting to `info`. Disable the Nest console logger in API startup so the API's stdout remains structured.
- **Request correlation:** Accept `x-request-id` only when it is a single string matching the bounded ASCII pattern `[A-Za-z0-9][A-Za-z0-9._:-]{0,127}`. Generate a UUID for missing, repeated or malformed values. Echo the effective identifier in the `x-request-id` response header and use it as Fastify's request-log ID. The value is untrusted diagnostic metadata and never an identity, authorization or tenant selector.
- **Log minimization:** Request records contain method and URL path without query parameters; they omit request headers and bodies. Response records contain status only. Serialized errors retain their type, replace the raw message with a fixed generic string and blank the stack. Do not add credentials, cookies, request payloads or raw error messages to request logs.
- **Consequences and scope:** The API now has a predictable JSON request log stream that can be collected by its runtime. No external collector, metrics, OpenTelemetry spans, readiness endpoint, database instrumentation or deployment changes are included.
- **Verification:** A real-process HTTP integration test checks accepted/generated response IDs, the request-log correlation key, JSON records, status/method/path fields and omission of query, bearer and cookie sentinels. API log-level parsing is covered by environment unit tests and CI.
- **References:** `apps/api/src/http/api-fastify-adapter.ts`; `apps/api/src/http/request-correlation.ts`; `apps/api/tooling/api-observability.integration.mjs`; `apps/api/tooling/auth-environment.test.mjs`.


## DEC-083 — Separate API liveness from database readiness

- **Status:** Accepted for OBS-002.
- **Context:** An API process can remain healthy while a dependency such as PostgreSQL is temporarily unavailable. If the liveness probe depends on the database, an outage can trigger unnecessary process restarts and amplify recovery pressure.
- **Decision:** Keep public `GET /health` as a cheap process-liveness response that does not call PostgreSQL. Add public `GET /health/ready` as a database readiness probe that runs `SELECT 1` through the existing Prisma service. Bound each response to one second, coalesce concurrent probes, cache healthy results for one second and cache failed results for 250 ms.
- **Failure contract:** A successful readiness query returns HTTP 200 with `{ status: "ok" }`. A failed or timed-out query returns HTTP 503 with only `{ status: "error" }`; do not expose Prisma errors, hostnames, usernames, credentials or connection strings. Emit one generic structured warning on transition to unavailable, without raw dependency details.
- **Abuse/load boundary:** Both probes remain public platform endpoints. The short success/failure cache and shared in-flight query prevent each concurrent caller from creating a separate database query; failed state is cached only briefly to allow recovery to become visible.
- **Security and tenancy:** These probes are operational endpoints, not tenant data surfaces. They do not require a user JWT and do not accept tenant selectors. Existing Fastify request-ID correlation remains in force.
- **Verification:** Unit tests cover healthy readiness, short success/failure caching, the bounded timeout, generic warning/503 behavior and liveness independence. A real-process HTTP test exercises both endpoints against disposable PostgreSQL; startup polling, individual HTTP requests and child-process cleanup are bounded/race-safe.
- **Consequences and scope:** Orchestration should use `/health` for liveness and `/health/ready` for readiness. No schema change, new dependency, metrics, tracing, external probe configuration, Neon/production write or deployment is included.
- **References:** `apps/api/src/app.controller.ts`; `apps/api/tooling/health-readiness.test.mjs`; `apps/api/tooling/health-readiness.integration.mjs`; `apps/api/package.json`; `.github/workflows/ci.yml`.


## DEC-084 — Add opt-in bounded API HTTP metrics; defer tracing until an export destination exists

- **Status:** Accepted for OBS-003.
- **Context and decision:** The API has structured logs and health checks but no selected OTel collector, trace destination or network policy. Add dependency-free, process-local HTTP counters, duration histograms and active-request gauge, exposed as Prometheus text on `GET /metrics`.
- **Access and privacy:** Metrics are disabled by default (route absent/404). Enabling them requires `API_METRICS_ENABLED=true` and a 32–256 character `API_METRICS_TOKEN`; protect scrapes with a constant-time Bearer comparison and `Cache-Control: no-store`. Rate-limit to 60 scrapes per source IP per minute and return `Retry-After`; emit one generic warning per minute after ten unauthorized attempts, without recording the supplied credential or source IP. Labels are normalized method, registered route template and status only; never include URLs, queries, request IDs, credentials or tenant/resource IDs.
- **Cardinality and operations:** Cap series at 250 with one overflow series. Scrapes are excluded, and disconnected requests release the active gauge without incrementing completed-request counters. Metrics reset on restart and are per replica. Operators must keep the endpoint off public ingress or restrict it to trusted scrapers; no remote push, persistence or Grafana is included.
- **OpenTelemetry boundary:** Defer SDK, automatic tracing and exporters until the collector, endpoint, protocol, sampling and access policy are chosen; avoid installing instrumentation with no trace destination.
- **Consequences:** No new runtime dependency, schema migration, database query, Neon/production write or deployment. CI tests exposition, auth, label minimization and cardinality against disposable PostgreSQL.

## DEC-085 — Index the cross-environment daily analytics rollup date window

- **Status:** Accepted for OBS-004.
- **Context:** `AnalyticsAggregationService.rebuildDailyRollups` rebuilds a UTC time window across all environments. Its original query filtered only on `occurred_at`, while the existing `analytics_event` indexes lead with `environment_id`, making them unsuitable for this global time predicate. The rollup table stores only evaluation, enabled, disabled and exposure counts.
- **Decision:** The existing analytics_event check constraint already limits stored event types to `feature_flag.evaluated` and `feature_flag.exposed`; both contribute to daily counters. A partial predicate over those types would retain every row and would not reduce index size. Add a standard B-tree `analytics_event_rollup_occurred_idx` on `occurred_at`, declared in Prisma. Prisma `migrate deploy` runs this migration inside a transaction in the repository's pinned setup, so the migration file is a no-op history marker. The supported `db:migrate:deploy` wrapper runs Prisma migrations first (to create the table), then creates or repairs the index using `CREATE INDEX CONCURRENTLY` in a separate autocommit session. A session-level PostgreSQL advisory lock serializes concurrent wrappers; invalid remnants from interrupted concurrent builds are removed concurrently before retry.
- **Plan validation:** On disposable PostgreSQL, seed 120,000 time-distributed evaluation/exposure event rows with valid source-evaluation links, run `ANALYZE`, then assert `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for the same global date-window/grouping query uses `analytics_event_rollup_occurred_idx`. The CI service pins PostgreSQL 18.7; review the plan fixture if the PostgreSQL major is upgraded. The integration also calls the actual rebuild service and compares per-day/per-flag counter values with an independent reference aggregation.
- **Trade-offs:** The additional B-tree increases index storage and write work for every analytics event. The test validates planner choice on a controlled fixture, not actual production cardinality or a universal latency improvement. Reassess index size, ingest overhead and plans with representative operational data.
- **Consequences and scope:** The Prisma model and migration history stay aligned. The concurrent preflight allows writes to continue during index construction, is idempotent, and repairs invalid remnants from interrupted builds. CI and the Render development build both use the supported wrapper; the OBS-004 plan check runs after the migration/preflight step. No new runtime dependency, data rewrite, Neon/production database write, deployment or external metrics service.
- **References:** `apps/api/src/analytics/analytics-aggregation.service.ts`; `apps/api/prisma/migrations/20261127133000_add_analytics_rollup_time_index/migration.sql`; `apps/api/tooling/analytics-rollup-index.integration.mjs`; `.github/workflows/ci.yml`.


## DEC-086 — Establish a bounded evaluation HTTP performance baseline

- **Status:** Accepted for OBS-005.
- **Context:** The platform has bounded API request metrics and a verified analytics rollup index plan, but no repeatable measurement of the hot evaluation HTTP path. A CI baseline makes future regressions comparable without a public benchmark endpoint or production traffic.
- **Decision:** Add a Node `node:test` harness that seeds an isolated organization, project, environment, enabled feature flag/configuration and temporary environment-scoped evaluation credentials in disposable PostgreSQL. Start the real NestJS `AppModule` with the same Fastify adapter used by `main.ts`, bind it to loopback on an ephemeral port, and submit requests to `POST /evaluation`.
- **Workload:** Run concurrency profiles 1, 4 and 8. Each profile uses 8 warm-up and 120 measured requests plus 4 dedicated random evaluation credentials. Round-robin distribution gives each credential 32 total requests, below the fixed-window limit of 60 requests per minute. The request shape is stable: one enabled 100%-rollout flag and one scalar user attribute.
- **Measurements:** Record Node/PostgreSQL versions, GitHub Actions run ID/number and commit SHA, status/error counts, throughput, and min/mean/p50/p95/p99/max latency. Emit a machine-readable JSON record and GitHub Actions step summary. Use a configurable request timeout (default 30 seconds); only successful, semantically valid responses enter latency percentiles, while timeout/HTTP/parse failures are counted separately. Credentials and user-context identifiers are never written to output.
- **Interpretation and limits:** The API runs as one process on loopback; metrics are disabled and request logging is silent. CI enforces correct response semantics and workload completion, not a wall-clock latency threshold. Results are specific to the GitHub-hosted runner, single process and disposable PostgreSQL fixture; they are not an SLO, production capacity estimate or Neon performance claim.
- **Consequences and scope:** No external load generator, runtime dependency, public endpoint, schema migration, production/Neon write or deployment is introduced. The fixture is deleted in a cleanup path.
- **References:** `apps/api/tooling/evaluation-load-baseline.integration.mjs`; `apps/api/package.json`; `.github/workflows/ci.yml`; `docs/PERFORMANCE_BASELINE.md`.


## DEC-087 — Define production configuration and secret boundaries before deployment

- **Status:** Accepted for DEPLOY-001 as an operational configuration contract; provider and production topology remain undecided.
- **Context:** The repository has two runtime services, separate Better Auth `auth` and Prisma `public` schemas, pooled runtime connections, direct schema-operation connections, and multiple independent secret classes. The existing `render.yaml` defines development only. A production environment must not be inferred from development values or from successful CI.
- **Decision:** Document web and API runtime configuration independently. Keep `BETTER_AUTH_URL` equal to `AUTH_JWT_ISSUER`, `AUTH_JWKS_URL` on the same HTTPS origin at `/api/auth/jwks`, and `AUTH_JWT_AUDIENCE` identical in both services. Keep server-only dashboard API origin `FEATURE_FLAGS_API_URL` out of browser bundles. Keep email disabled until the Resend sender and key are verified/configured; keep metrics disabled until a trusted scraper path exists.
- **Database and release boundary:** Runtime services consume pooled `AUTH_DATABASE_URL` and `DATABASE_URL`. Schema tooling consumes direct `AUTH_DATABASE_URL_DIRECT` and `DIRECT_URL`. Run Better Auth schema migration and integrity constraints first, then Prisma migrations and the concurrent OBS-004 index check, in one serialized release/migration task. Direct URLs are not request-time API inputs. Production migrations require separate DEPLOY-003 review, backup/recovery and approval; this decision does not authorize them.
- **Secret handling:** Use the selected host's protected secret facility, unique values per environment, high-entropy purpose-specific values, least-privilege readers and rotation procedures. Do not commit/populate environment files, expose values through `NEXT_PUBLIC_*`, bake them into image artifacts or log them. The current development examples reuse an owner database role; separate least-privilege runtime and migration principals must be designed/tested before production.
- **Rotation implications:** Better Auth cookie secret rotation may require users to authenticate again. EdDSA JWT signing keys are persisted and published via JWKS, separate from `BETTER_AUTH_SECRET`; key rollover needs a tested overlap. HMAC secret rotation changes pseudonymous subject IDs and breaks cross-period linkage; no versioned/dual-key rotation is implemented. Evaluation credentials are manually rotated by replacement issuance then old-token revocation. Metrics and Resend keys require coordinated protected-store/provider updates.
- **Consequences and non-goals:** This is documentation only. No hosting provider, domain, production database, database role, production secret, migration, backup, monitoring collector or deployment is selected or provisioned. It is not a production-readiness assertion.
- **References:** `docs/PRODUCTION_CONFIGURATION.md`; `docs/ENVIRONMENT_VARIABLES.md`; `render.yaml`; `apps/api/src/config/environment.ts`; `apps/web/lib/auth-environment.ts`; `apps/api/tooling/migrate-deploy.mjs`.

## DEC-088 — Pin container build and runtime contracts

- **Status:** Accepted for DEPLOY-002.
- **Context:** The repository has independently started Next.js web and NestJS/Fastify API applications in one pnpm workspace. The production host is not selected.
- **Decision:** Build both images from the repository root with Node.js 26.13.1 and pnpm 12.21.0. The web image uses Next.js standalone output; the API image runs the compiled NestJS entry point. Runtime processes use the unprivileged `node` account, listen on configurable ports and expose HTTP health checks. Runtime secrets are supplied only at container start, never through Docker build arguments.
- **Consequences:** Docker image builds and container HTTP smoke tests are part of CI. The initial API runtime image retains the workspace installation to preserve pnpm workspace package resolution and generated Prisma client; dependency pruning/image-size optimization is deferred until a verified deploy target and artifact contract exist. No provider, deployment or production secret is selected.


## DEC-089 — Select Render and Neon as the production deployment targets

- **Status:** Accepted for DEPLOY-004. This records the provider selection and candidate topology only; no production resources are provisioned.
- **Context:** The platform already runs independent Next.js/Better Auth and NestJS/Fastify applications as Docker images. Its existing Render workspace hosts the development pair in Singapore, while the checked-in Render Blueprint is development-only. Better Auth owns schema `auth`; Prisma owns `public`; product rows reference canonical organizations in the same PostgreSQL database.
- **Decision:** Use Render for the production web and API services, each as a separately deployed Docker web service in Singapore. Use Render's paid `starter` instance candidate for each service, subject to current plan/cost review before approval. Keep automatic deployment disabled and promote only reviewed commits/images. Use Neon for a new, separate production PostgreSQL project in Singapore; retain both `auth` and `public` in one database and do not reuse development project/branch/credentials.
- **Configuration contract:** Keep production configuration in a separate `render.production.yaml`; leave the development `render.yaml` unchanged. Use the existing non-root images and HTTP probes; the API's health probe is `/health/ready`. Generate the Better Auth cookie secret at the host, keep database and public-origin inputs protected/manual, bind API `AUTH_JWT_ISSUER` to the web `BETTER_AUTH_URL`, and derive `AUTH_JWKS_URL` from that issuer when it is not explicitly set. Keep metrics and invitation delivery disabled until their operational prerequisites exist.
- **Database and release boundary:** Web/API services receive only pooled runtime `AUTH_DATABASE_URL`/`DATABASE_URL`. Direct `AUTH_DATABASE_URL_DIRECT` and `DIRECT_URL` belong only in a serialized DEPLOY-003 migration task; they are not present in the application Blueprint. Configure separate least-privilege runtime and migration roles after a reviewed grants design. Do not run migrations from image builds or service startup.
- **Consequences and non-goals:** A candidate manifest and CI contract test are checked in, but no Render Blueprint is created/synced/approved, no Neon production project/database is created, no domain or secret is configured, and no database migration, write or deployment is run. Verify current plan availability/cost, database pricing/limits, backup/PITR, restore and regional compatibility in the provider plans before approval. This is not a production-readiness assertion.
- **References:** `render.production.yaml`; `docs/DEPLOYMENT_TARGET.md`; `docs/PRODUCTION_CONFIGURATION.md`; `apps/api/src/config/environment.ts`; `tooling/deployment-target.test.mjs`.


## DEC-090 — Add production synthetic monitoring and a Neon backup/recovery policy

- **Status:** Accepted for DEPLOY-005. This records the operational contract; production services, notification destinations and database settings remain unprovisioned.
- **Monitoring:** Add a 15-minute GitHub Actions synthetic check for the web homepage, API liveness and API database readiness. The workflow activates only when the production web/API HTTPS origins are set as repository variables; it uses no bearer credentials or customer data and fails visibly on non-2xx responses, malformed health payloads or timeouts.
- **Render observability:** Use Render service metrics and the project/environment log explorer as the provider-native operational view. Configure workspace failure notifications to an owner-controlled email and/or approved Slack destination before production. The API prefers Render's `Rndr-Id` for correlation and echoes the matched identifier as `x-request-id`; raw headers, query strings, bodies and exception stacks are excluded. External error grouping and durable log export remain explicit follow-up gates because no destination/credentials have been selected.
- **Neon data protection:** Production requires a paid Launch-or-higher plan, seven-day point-in-time history, daily scheduled branch snapshots with 30-day retention, manual snapshots before schema-changing releases and quarterly isolated restore drills. Verify the schedule by reading it back and observing a completed snapshot. Restore to a new, unfinalized branch, validate both `auth` and `public`, and require explicit operator approval before any production cutover or finalization.
- **Operational thresholds:** Record starting warning thresholds (5xx >=1%, API p95 >2s, memory >=85%, CPU >=80%) and critical thresholds (5xx >=5%, API p99 >5s, memory >=95%, CPU >=95%). These are review thresholds, not automatically paging alerts; recalibrate against the first week of production data. The synthetic monitor checks readiness every 15 minutes.
- **Consequences and boundaries:** Machine-readable policy/tests and the operations runbook are checked in. No production origins are configured; the synthetic workflow remains dormant. The observed Neon development project remains unchanged (Free plan, six-hour history, no scheduled snapshots). No paid resource, schedule, snapshot, Sentry/OTel endpoint, cross-provider archive, notification destination, database write or deployment is created. A second independently administered backup copy and external exception grouping remain open for DEPLOY-006.
- **References:** `ops/production-operations-policy.json`; `tooling/production-healthcheck.mjs`; `.github/workflows/production-monitor.yml`; `docs/OPERATIONS_RUNBOOK.md`; `apps/api/src/http/api-fastify-adapter.ts`; `apps/api/src/http/request-correlation.ts`.


## DEC-091 — Keep production release readiness evidence-based and fail-closed

- **Status:** Accepted for DEPLOY-006. The release decision is **BLOCKED** until every mandatory production gate has current, timestamped evidence and a named human approver records go/no-go.
- **Evidence boundary:** Repository CI, disposable-PostgreSQL integration tests, the production Blueprint contract, health-check tests and documented security controls verify repository behavior only. They do not prove that production infrastructure exists, provider settings are applied, or data recovery and alert delivery work.
- **Provider observation (2026-12-01):** The connected Render workspace showed only this repository's development web/API services (Free plan, Singapore) and no Render PostgreSQL instance. The matching Neon project was `feature-flags-platform-dev` (Free, six-hour history); its default branch was unprotected, with no scheduled snapshots or listed snapshots. No separate production Neon project for this platform appeared in the connected project inventory.
- **Release gates:** `ops/release-readiness.json` records verified evidence and twelve blocking gates for hosting, database/network, least-privilege roles/secrets, TLS/auth origins, migration/promotion, monitoring/alerts, external log/error tracking, backup/restore, independent security assurance, SLO/capacity, production smoke/tenant validation, and operational ownership/approval.
- **Enforcement:** `tooling/release-readiness.test.mjs` runs in CI. If any blocking gate remains open, the decision must remain `BLOCKED` and go-live authorization false. A future GO decision additionally requires explicit human approval and attached production evidence.
- **Consequences and non-goals:** This is a repository-only assessment. No production resource, paid plan, secret, domain, notification, backup schedule, snapshot, migration, deployment or production traffic was created or changed. The assessment is not a security certification or production-ready claim.
- **References:** `docs/RELEASE_READINESS.md`; `ops/release-readiness.json`; `tooling/release-readiness.test.mjs`; `docs/SECURITY_POSTURE.md`; `docs/OPERATIONS_RUNBOOK.md`.


## DEC-092 — Add decision-ineligible Bayesian summaries to experiment reports

- **Status:** Accepted for ADV-001 exploratory analysis.
- **Context:** EXP-004 reports distinct exposed and converted subjects by experiment variant. EXP-005 correctly withholds inferential claims because assignments are computed rather than persisted, allocation weights are not snapshotted at exposure time, and independence between subjects cannot be established from the event data. A Bayesian summary must not bypass those validity gates or be mistaken for a causal treatment comparison.
- **Decision:** Extend the existing experiment report with independent per-variant Beta–Binomial posterior summaries. Use a fixed Beta(1,1) prior. The observation unit is a distinct exposed subject with a binary outcome: at least one matching conversion for the selected conversion key versus none. For s converted subjects among n exposed subjects, return posterior Beta(s + 1, n - s + 1), the exact decimal-string shape parameters and a posterior mean conversion percentage. Return an equal-tailed 95% Bayesian credible interval as percentage strings when n <= 1,000,000.
- **Numeric boundary:** Counts and posterior shapes remain BigInt/decimal strings; mean formatting is integer-only. Above the explicit per-variant interval limit, return exact posterior shapes and mean but omit the numerical credible interval with a null value and a numeric_limit_exceeded status. No floating-point conversion is used for count values or posterior mean formatting.
- **Inference and decision boundary:** Mark the entire object exploratory_only with decisionEligible: false. Do not calculate arm-to-arm superiority probabilities, winner probabilities, p-values, frequentist confidence intervals, significance labels or ship/stop recommendations. Keep EXP-005's analysis.status at descriptive_only, its historical-assignment blocker, and all unverifiable readiness checks unchanged. The independent-outcome assumption, cohort selection and fixed prior must be documented as limitations.
- **Consequences and non-goals:** This provides transparent model-conditional posterior summaries, not decision-grade experimentation or causal inference. Decision-grade comparisons require durable assignment/allocation history and a reviewed plan for independence, sample-ratio checks and multiple comparisons. No schema migration, dependency, event mutation, production/Neon write or deployment is introduced.
- **References:** apps/api/src/analytics/experiment-bayesian-analysis.ts; apps/api/src/analytics/experiment-reporting.service.ts; apps/api/tooling/experiment-bayesian-analysis.test.mjs; docs/ANALYTICS_API.md; apps/api/tooling/experiment-analysis-readiness.test.mjs.


## DEC-093 — Preserve single-writer semantics for a future multi-region evaluation plane

- **Status:** Accepted for ADV-002 study/prototype only; no live multi-region topology is approved.
- **Context:** The current evaluation API reads the authoritative PostgreSQL configuration for each request. Its SSE refresh service is process-local and best-effort, so a horizontally scaled or multi-region deployment would not fan out configuration updates across processes. Asynchronous regional read replicas add a second consistency boundary: publishing a refresh before replica replay completes can cause an SDK to re-evaluate stale state.
- **Decision:** Keep one fenced control-plane writer and one authoritative database. Every evaluation-affecting mutation must increment a per-environment configuration revision and insert a durable outbox event in the same transaction. Publish the committed event to a durable at-least-once broker keyed by environment. The internal envelope contains only type/version, writer epoch and environment revision; environment scope remains in the broker routing key and no configuration, tenant identifiers, credentials or user data is included in the payload.
- **Regional fence:** Each region tracks the highest published (writerEpoch, revision) tuple and compares it with the version applied by its read replica. Duplicate/stale messages are ignored; a lagging replica delays refresh publication; a revision gap requires a full snapshot; a writer epoch change requires full resynchronization. Only after the regional data path has caught up may the region publish the existing public `evaluation.refresh` v1 hint.
- **Failover:** A new primary requires a monotonically higher writer epoch from a durable fencing/lease authority that is not rolled back by database restore. If the epoch cannot be proven, the control plane remains read-only. Active-active writes and conflict resolution are out of scope.
- **Consistency policy:** Do not silently serve stale evaluation results after an announced refresh. If regional lag exceeds a future approved freshness budget, route to a caught-up primary/region or return a retryable unavailable response. Bounded stale serving would require a separate product decision and explicit per-environment contract.
- **Prototype and limits:** `packages/contracts/src/realtime/index.ts` defines a strict PostgreSQL-BIGINT-bounded decimal-string envelope and a pure ordering/replica-fence classifier, with tests for duplicates, reordering, lag, gaps, epoch change and large counters. This is not an outbox, broker, replica monitor, migration or deployment. The rollout study is in `docs/MULTI_REGION_REPLICATION.md`.
- **Consequences and non-goals:** No provider, broker, regional service, replica, schema migration, secret, paid resource, database write, production deployment or stale-serving mode is provisioned or enabled. A live pilot requires a separately approved transport, migration design, failover/restore test, measured freshness SLO, RPO/RTO, cost/security review and explicit human approval.
- **References:** `packages/contracts/src/realtime/index.ts`; `apps/api/tooling/region-replication.test.mjs`; `docs/MULTI_REGION_REPLICATION.md`; `docs/PROJECT_ARCHITECTURE.md`.


## DEC-094 — Extend flag approvals with owner-managed quorum policy and durable distinct votes

- **Status:** Accepted for ADV-003.
- **Context:** AUDIT-004 provides one independent owner/admin decision per flag/environment configuration request. A single reviewer is insufficient for organizations that require a larger separation-of-duties threshold, while letting each requester choose the threshold would allow policy bypass.
- **Policy:** expose an organization-scoped approval policy with a required quorum from one through five. Owners alone may change it via `approval:policy`; owners/admins retain read and decision permissions. An absent policy row means one independent approval, preserving the existing workflow.
- **Capacity and immutability:** validate that the organization has enough distinct owner/admin members besides the requester when a policy is set and again when a request is submitted. Snapshot `required_approvals` onto each request; later policy changes never reduce or increase a pending request's threshold.
- **Voting:** persist one `approval_decision` per request and actor, enforced by a unique key. Requesters cannot vote. Each distinct approval vote is auditable. Intermediate votes leave the request pending and do not update the flag configuration. The final vote applies the fingerprint-checked desired state and marks the request approved in the same serializable transaction as configuration and audit writes. Any audit/configuration failure rolls back the final vote and state transition.
- **Veto:** one independent owner/admin rejection ends the request immediately; a rejection is persisted as the actor's one decision. A voter cannot subsequently cast a second vote.
- **Data protection:** audit events record quorum counts, status and actor only. Raw targeting values/configuration are not included in decision audit snapshots. Policy changes are also audited with before/after quorum values.
- **Non-goals:** this increment does not add expirations, cancellation, delegation, staged approver groups, per-resource policies, conditional routing or a dashboard. It does not migrate or write the linked Neon database, provision provider resources or deploy production.
- **References:** `apps/api/src/approvals/approval.service.ts`; `apps/api/src/approvals/approvals.controller.ts`; `apps/api/prisma/migrations/20261202120000_add_approval_quorum_policy/migration.sql`; `apps/api/tooling/approval-workflow.integration.mjs`; `apps/api/tooling/security-tenant-authorization.test.mjs`.


## DEC-095 — Bound and tenant-scope server-side analytics read caching

- **Status:** Accepted for ADV-004.
- **Context:** Daily statistics read a precomputed rollup range, while experiment reports execute two aggregate SQL queries over canonical events. Repeated identical management reads can repeat these database operations. Both endpoints are tenant-protected and may run on more than one API process in a future deployment.
- **Decision:** Add one dependency-free, process-local TTL/LRU cache shared by the daily-statistics and experiment-report services. Bound it to 128 entries and a five-second TTL. Accept only JSON-compatible read-model values at the TypeScript boundary and clone values on write and read so consumers cannot mutate cached state. A failed loader is never cached.
- **Authorization and keying:** Every request must complete canonical membership authorization and active project/environment/experiment checks before the cache is consulted. Keys include a versioned endpoint namespace, trusted organization ID, complete resource scope, validated date range and all report filters. Experiment-report keys also include the current experiment and ordered variant definition so metadata/weight changes select a new entry. Do not include or retain JWTs, actor IDs, subject keys, event payloads or credentials.
- **Freshness and topology:** Successful analytics event ingestion invalidates cached experiment reports for the affected environment after commit in the current API process. The five-second TTL bounds staleness from out-of-band event writes and rollup rebuilds per process. This is not a distributed cache or cross-process invalidation protocol; separate API processes may hold different entries for at most the same TTL. Do not add browser, CDN or shared-proxy caching for these authenticated endpoints. No background timer, worker, Redis, external service, schema migration or persistent cache is introduced.
- **Concurrency:** Track in-flight loader promises by cache key so concurrent same-key misses share one database read. Bound the in-flight map to the same 128-key capacity; additional distinct-key misses at capacity load directly without entering the cache. Environment invalidation removes both completed entries and matching in-flight keys; an older loader cannot repopulate an invalidated entry. The promise is removed after either success or failure; failures are not retained or cached. This is single-flight deduplication within one process, not cross-process coordination.
- **Consequences:** Repeated identical reads in one process avoid the rollup `findMany` or the report's two aggregate SQL queries while membership and resource-scope checks still run on every request. Same-key concurrent misses share one loader. A small per-process memory bound and short freshness window trade a modestly stale analytics response for lower repeated-query load.
- **Verification:** Unit/service tests cover TTL expiry, LRU eviction, clone isolation, failed-loader behavior, tenant/filter/definition cache-key separation, per-request membership and resource checks, and cache hits on both read paths. The tests run in permanent CI.
- **References:** `apps/api/src/analytics/analytics-read-cache.ts`; `apps/api/src/analytics/analytics-stats.service.ts`; `apps/api/src/analytics/experiment-reporting.service.ts`; `apps/api/tooling/analytics-read-cache.test.mjs`; `docs/ANALYTICS_API.md`.

## DEC-096 — Add credential-safe React bindings through an application-owned evaluator

- **Status:** Accepted for the first ADV-005 React integration.
- **Context:** The core TypeScript SDK retains an environment evaluation credential in private client state and sends it as a Bearer token. The existing SDK contract and security documentation explicitly prohibit placing that raw credential in browser bundles. React UI still needs a typed integration with loading/default/error state and a refresh lifecycle.
- **Decision:** Add a separate private @feature-flags/react package with a React 18/19 peer dependency. Its provider accepts a serializable-request evaluator function supplied by the application (normally a Next.js Server Action or same-origin authenticated proxy); hooks never import or construct the credential-bearing SDK client. The application adapter must authenticate every call, derive the authoritative user identity from the session and validate/allow-list client attributes.
- **Hook semantics:** useFeatureFlag renders the caller default during SSR, evaluates after hydration, exposes value, isLoading, error and a manual refresh(). A stale async result is ignored when inputs change or the hook unmounts. A provider-level optional refresh adapter is application-owned and closed on unmount/change.
- **Data boundary:** Only the requested flag key, validated evaluation context and caller default cross the app adapter boundary; only a Boolean response returns to the UI. The raw ff_eval_ credential, management JWT, server SDK instance and transport headers never enter React props or browser state. The server must not trust a browser-provided userId.
- **Non-goals:** This increment does not ship a browser-side SDK client, direct browser SSE connection, built-in Next.js route/auth policy, framework-specific attribute trust policy or automatic browser refresh transport. No API/schema/migration, runtime dependency, provider resource, production write or deployment is added.
- **Hook semantics:** `useFeatureFlag().refresh()` refreshes only that flag; `useFeatureFlags().refresh()` and the optional provider subscription refresh all mounted flags. Subscription notifications are coalesced within one microtask. The last known Boolean remains visible during re-evaluation and after a failed refresh; the caller default is retained until the first successful evaluation.
- **Lifecycle:** Evaluator callbacks are held behind a stable provider function, the optional refresh adapter should be referentially stable (wrap it in `useCallback`), and callback refs are published after commit. Refresh cleanup and consumer callbacks are isolated from unhandled exceptions.
- **Browser request contract:** React requests accept only optional scalar targeting attributes and deliberately omit `userId`; the server action derives identity from the verified session.
- **Dependency-resolution note:** The former root `package.json` `pnpm.overrides` field was ignored by the pinned pnpm 12.21.0 toolchain. The committed lockfile continues to resolve Better Auth's `better-call` dependency to `1.4.5`; the frozen-lockfile install passed in CI run [#47055646659](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47055646659). Any future override must use supported workspace configuration and regenerate the lockfile.
- **Verification:** Strict TypeScript, SSR tests and client-root tests verify default-state SSR, post-mount evaluation, per-flag/provider refresh, value retention, stale/unmounted fencing, error handling and subscription cleanup. CI runs the package tests and full workspace checks.
- **References:** packages/react/src/index.ts; packages/react/tooling/react-sdk-ssr.test.mjs; packages/react/tooling/react-sdk-client.test.mjs; docs/SDK_API.md.

## DEC-097 — Server-side allowlisted operator operations dashboard

- **Status:** Accepted for ADV-006.
- **Context:** Operators need one authenticated view of existing API liveness, database readiness and opt-in HTTP metrics. Global operational signals must not be granted to every organization owner/admin or exposed to ordinary signed-in users.
- **Decision:** Add a dynamic, read-only Next.js `/operations` page guarded by a Better Auth session and an exact user-ID allowlist in server-only `PLATFORM_OPERATOR_USER_IDS`. An empty or malformed allowlist grants no access. Unauthorized signed-in users receive a not-found response.
- **Metrics boundary:** The web server may scrape the existing bearer-protected API `/metrics` endpoint only when `OPS_DASHBOARD_API_METRICS_TOKEN` is configured; it must match API `API_METRICS_TOKEN`. The credential is server-only, requests use bounded timeouts and no-store semantics, and raw Prometheus exposition is parsed on the server and never sent to the browser.
- **Presentation:** Show only aggregate request count, 5xx count/share, active-request gauge and estimated p95 histogram bucket. Display disabled/unconfigured/failed scrape states explicitly rather than treating missing measurements as zero. Do not show metric labels, route templates, tenant IDs, request IDs or secrets.
- **Limitations:** HTTP metrics are process-local and cumulative since process start; restart resets them and replicas are not combined. The p95 is a finite histogram bucket upper bound rather than an exact percentile. The dashboard is a diagnostic snapshot, not an alert/paging system, provider-metrics replacement, SLO report or production-readiness declaration.
- **Consequences:** No new API route, database schema, runtime package, external telemetry provider, alert integration or provider resource is introduced. Existing production release-readiness gates remain unchanged.
- **Verification:** Unit tests cover exact allowlist behavior, fail-closed malformed configuration, aggregate 5xx calculations, histogram p95 bucket selection, oversized exposition and missing/invalid samples; CI executes the suite and normal web typecheck/build.
- **References:** `apps/web/app/operations/page.tsx`; `apps/web/lib/operations-dashboard.ts`; `apps/web/lib/operations-dashboard-data.mjs`; `apps/web/tooling/operations-dashboard.test.mjs`.

## DEC-098 — Add automated static and dependency security analysis

- **Status:** Accepted for SEC-006.
- **Context:** SEC-005 protects security regression tests from workflow drift, but the repository has no automated source analysis or dependency vulnerability gate. Review and CI tests alone do not detect every source-level or disclosed third-party dependency issue.
- **Decision:** Add a dedicated least-privilege GitHub Actions workflow. Run CodeQL JavaScript/TypeScript analysis with the `security-extended` query suite on pull requests, pushes to `main`, and a weekly schedule. Use CodeQL's interpreted-language `build-mode: none`; do not execute a custom build script for analysis.
- **Dependency controls:** Run `pnpm audit --audit-level high` against the committed workspace lockfile on pull requests, pushes to `main`, and the same weekly schedule. Keep its output visible but use step-level `continue-on-error` during this increment because the baseline currently contains existing high/critical advisories; do not represent the audit as clean or as a passing vulnerability gate. GitHub Dependency Review was tested but is currently unavailable: the action fails because this repository's GitHub Dependency Graph is disabled. Do not keep a guaranteed-failing job or enable repository settings without separate authorization. Revisit Dependency Review after the repository owner enables the Dependency Graph. Configure Dependabot weekly updates for GitHub Actions.
- **Supply-chain controls:** Pin every third-party workflow action to a full commit SHA and retain a human-readable release comment. Dependabot proposals remain subject to ordinary review and CI; they do not auto-merge or bypass branch rules.
- **Verification:** A node:test configuration-contract suite checks workflow triggers, scanner languages/query set, action SHA pins, dependency-audit threshold, the fail-closed omission of unsupported Dependency Review, visible non-blocking baseline audit, weekly Dependabot configuration and permanent CI wiring.
- **Limitations:** Static analysis and public advisory databases are point-in-time signals. They do not replace manual review, secret scanning, dynamic testing, infrastructure assessment, penetration testing, incident monitoring or dependency license approval. Pull-request Dependency Review remains deferred until GitHub Dependency Graph is enabled; the lockfile audit evaluates the workspace snapshot. The current baseline audit reported five vulnerabilities (one critical, two high and two moderate); the critical/high findings are tracked in GAP-021 and must be remediated before changing the audit step to a blocking gate. A clean result is not a production-security or readiness certification.
- **Consequences:** No application runtime code, dependency, package lock, database/schema, provider resource, secret, migration or deployment changes. Existing 12 production release gates remain open.
- **References:** `.github/workflows/security.yml`; `.github/dependabot.yml`; `tooling/security-workflow.test.mjs`; `.github/workflows/ci.yml`.


## DEC-099 — Remediate workspace dependency advisories and enforce the audit gate

- **Status:** Accepted for SEC-007.
- **Context:** SEC-006's first pinned-toolchain audit found five advisories in transitive workspace dependencies: one critical, two high and two moderate. The temporary non-blocking audit was a documented baseline exception, not an acceptable steady state.
- **Decision:** Use supported path-specific dependency overrides in `pnpm-workspace.yaml` rather than the ineffective root `package.json` `pnpm.overrides` field described in the dependency-resolution note above. Pin `foreground-child>cross-spawn` to `7.1.0`, `@prisma/config>effect` to `3.22.1`, and `@nestjs/cli>minimatch` to `11.0.8`; regenerate `pnpm-lock.yaml` with the pinned Node.js 26.13.1 / pnpm 12.21.0 toolchain.
- **Gate:** Remove `continue-on-error` from the permanent `pnpm audit --audit-level high` step. Keep the threshold and visible output unchanged. The helper run [#47070979374](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47070979374) reported no known vulnerabilities at both high and full-severity thresholds after lockfile regeneration.
- **Regression coverage:** Update the security workflow contract suite to assert the high-severity audit is blocking and the scoped workspace overrides plus patched lockfile versions remain committed.
- **Limitations:** The registry audit is a point-in-time snapshot, not a guarantee against future disclosures. It does not enable GitHub Dependency Review because the repository Dependency Graph remains disabled; it also does not replace DAST, secret scanning, license governance, infrastructure review or penetration testing.
- **Consequences:** No application runtime code, schema or migration, production database, provider resource, secret or deployment is changed. Existing 12 production release gates remain open.
- **References:** `pnpm-workspace.yaml`; `pnpm-lock.yaml`; `.github/workflows/security.yml`; `tooling/security-workflow.test.mjs`; GAP-021.


## DEC-100 — Surface existing flag metadata and archive operations in the dashboard

- **Status:** Accepted for FLAG-007.
- **Context:** FLAG-006 provides project/flag create and read surfaces, but owners/admins still have to use the API directly to rename flags or archive them. The API already exposes tenant-scoped metadata PATCH and soft-archive DELETE routes with independent owner/admin checks and audit records.
- **Decision:** Add server-action-backed dashboard forms for flag display-name/description updates and soft archival. Use the existing server-only Better Auth JWT/API client; validate exact mutation fields on the web server; do not accept key, project or organization ownership changes. Keep the flag key immutable. Require a distinct two-step archive confirmation before wiring DELETE; after success, revalidate and redirect to a dashboard-level notice. Cache-refresh errors are logged but do not turn a completed API write/delete into a failed mutation result.
- **Approval boundary:** Environment state is not directly editable in FLAG-007. The pre-existing API PATCH route submits a configuration approval request; the dashboard continues to display environment state as read-only until a separately scoped approval-request workflow is implemented.
- **Authorization:** UI controls do not carry or trust role claims. The API remains authoritative and independently enforces canonical membership, tenant/project predicates and owner/admin permissions; a 403 is shown as an action error.
- **Consequences:** No API/runtime behavior, schema/migration, dependency, production database, provider setting, secret or deployment is changed.
- **References:** `apps/web/app/dashboard/page.tsx`; `apps/web/app/dashboard/actions.ts`; `apps/web/components/dashboard-forms.tsx`; `apps/web/lib/feature-api.ts`; `apps/web/lib/feature-dashboard-input.mjs`; `apps/web/lib/feature-dashboard-mutations.mjs`; `apps/web/tooling/feature-dashboard-input.test.mjs`.

## DEC-101 — Surface the existing approval workflow in the web dashboard

- **Status:** Accepted for APPROVAL-UI-001.
- **Context:** AUDIT-004 and ADV-003 already provide organization-scoped configuration proposals, a snapshotted independent approval quorum, distinct durable votes, requester self-approval denial, audit events and atomic application. The API exposes policy, list, approve/reject and proposal endpoints, but the web dashboard had no approval inbox or proposal controls.
- **Decision:** Add a dynamic, session-authenticated `/dashboard/approvals` server page and link it from the management dashboard. The page reads the active organization from the verified Better Auth session and uses the existing server-only management JWT client. It must not accept an organization selector or expose JWT material to browser code.
- **Presentation:** Show a bounded page of pending/all/approved/rejected requests, quorum progress and safe configuration summaries. Do not display targeting predicates, user attributes, profile data or raw actor identifiers. The requester is labelled only as “You” or “Another organization member”.
- **Mutations:** Dashboard controls submit an enable/disable proposal through the existing environment configuration PATCH route; they do not mutate active evaluator configuration directly. Separate approve/reject server actions call the existing approval endpoints. The API remains authoritative for tenant scope, canonical membership, owner/admin permissions, self-approval denial, duplicate votes, stale baseline checks, audit atomicity and quorum completion. Environment configuration applies only when the API confirms the required distinct approvals.
- **Boundaries:** Approval policy editing, request expiry, requester cancellation, delegation, escalation, staged approver groups and conditional routing remain out of scope. No API/service behavior, schema/migration, dependency, provider resource, secret, production database write or deployment is changed.
- **Verification:** Deterministic web tests cover filter/cursor parsing, safe summaries, identity masking, proposal validation/payload, API error mapping and post-mutation cache-refresh isolation. Permanent CI invokes the suite; API approval integration coverage remains unchanged.
- **References:** `apps/web/app/dashboard/approvals/page.tsx`; `apps/web/app/dashboard/actions.ts`; `apps/web/components/dashboard-forms.tsx`; `apps/web/lib/approval-dashboard.mjs`; `apps/web/lib/feature-api.ts`; `apps/web/tooling/approval-dashboard.test.mjs`; GAP-018.
## DEC-102 — Expose owner-managed approval quorum settings in the dashboard

- **Status:** Accepted for APPROVAL-UI-002.
- **Context:** ADV-003 already implements an audited, serializable owner-only API for the per-organization approval quorum. APPROVAL-UI-001 displays the current quorum and applies it to new requests, but organization owners still need direct API access to change the setting.
- **Decision:** Add an approval-policy form to the authenticated `/dashboard/approvals` page. Submit only `requiredApprovals` through the existing server-only API client to `PATCH /organizations/:organizationId/approval-requests/policy`. The server derives the active organization and Better Auth JWT from the verified session; the browser cannot select the tenant or supply role/identity claims.
- **Validation and authorization:** The dashboard accepts only the integer options 1–5. The API remains the security authority: `approval:policy` is owner-only, and its serializable transaction checks that enough distinct owner/admin accounts remain to approve requests other than the submitter. Map 403, insufficient-approver 409 and invalid-input responses to actionable, non-sensitive UI messages.
- **Snapshot semantics:** A successful update affects future requests only. Requests already submitted retain their captured `requiredApprovals` value; do not rewrite pending request rows when policy changes.
- **Audit and concurrency:** Reuse the existing API policy transaction and `approval.policy.updated` before/after audit event. Do not add web-side policy persistence, optimistic database writes or a second audit path. Revalidate the server-rendered approval inbox after success; a cache-refresh failure must not report a completed policy update as failed.
- **Boundaries:** This increment does not add request expiry, cancellation, delegation, escalation, staged approver groups, conditional routing or approval-policy history. No API/service, schema/migration, dependency, production database, provider resource, secret or deployment change.
- **Verification:** Extend the permanent web `test:approvals` suite to cover form-value parsing, API payload/revalidation, owner-only and insufficient-capacity errors, unexpected error redaction and revalidation isolation. Existing API approval integration tests continue to prove owner-only enforcement, quorum bounds, eligible-approver capacity and transactional audit.
- **References:** `apps/web/app/dashboard/approvals/page.tsx`; `apps/web/app/dashboard/actions.ts`; `apps/web/components/dashboard-forms.tsx`; `apps/web/lib/feature-api.ts`; `apps/web/lib/approval-dashboard.mjs`; `apps/web/tooling/approval-dashboard.test.mjs`; `apps/api/src/approvals/approval.service.ts`; GAP-018.

## DEC-103 — Allow requesters to cancel pending approval requests

- **Status:** Accepted for APPROVAL-API-001.
- **Context:** Approval requests are durable, tenant-scoped proposals for flag-environment configuration. A requester needs a safe way to withdraw a proposal that is no longer needed, without converting withdrawal into an approver rejection or bypassing the approval quorum.
- **Decision:** Add `POST /organizations/:organizationId/approval-requests/:approvalRequestId/cancel`. The API requires the existing `flag:update` permission and checks the verified principal subject equals the request's immutable `requested_by` value. A database trigger rejects reassignment of `requested_by` after insertion. Only a pending request can be cancelled; other owners/admins cannot cancel someone else's request.
- **State model:** Add terminal status `cancelled` and nullable `cancelled_by` / `cancelled_at` fields. A cancelled row must have `cancelled_by = requested_by`, a non-null cancellation timestamp, and null `decided_by` / `decided_at`. Approved/rejected state invariants remain unchanged. The quorum snapshot and existing decision rows are retained.
- **Mutation and audit:** A serializable transaction conditionally changes only the request status/cancellation metadata, records `approval.cancelled` with the lifecycle transition and quorum progress, and returns the request. Audit insertion failure rolls back cancellation. No active flag configuration is read-modified or applied by this operation. The partial unique pending-target index naturally releases the target for a future request after cancellation.
- **Read behavior:** The organization list filter accepts `status=cancelled`; cancelled requests remain visible in historical listing. Cancellation is rate limited with a dedicated management-principal policy.
- **Boundaries:** No automatic expiry, worker/scheduler, requester dashboard control, vote deletion, delegation, escalation, staged approver group, conditional routing, production migration or provider change is included. The migration is exercised only in disposable PostgreSQL CI until a separately authorized deployment/migration plan exists.
- **References:** `apps/api/src/approvals/approval.service.ts`; `apps/api/src/approvals/approvals.controller.ts`; `apps/api/prisma/migrations/20261204123000_add_approval_request_cancellation/migration.sql`; `apps/api/tooling/approval-workflow.integration.mjs`; GAP-018.

## DEC-104 — Expose requester cancellation in the approval dashboard

- **Status:** Accepted for APPROVAL-UI-003.
- **Context:** APPROVAL-API-001 provides a requester-only cancellation endpoint and an explicit cancelled request state. The approval dashboard currently has no way for the requester to withdraw a pending proposal or view cancelled history through a dedicated filter.
- **Decision:** Add a two-step confirmation affordance only on a pending card when the verified server-side session subject matches the request's immutable `requestedBy`. The UI helper gates presentation, but the API remains authoritative for `flag:update`, tenant scope, requester identity and pending-state checks.
- **Server boundary:** A server action validates the canonical request UUID and calls the existing active-organization API client. The browser submits only the request ID; tenant ID, role and management token are derived server-side. On success, revalidate `/dashboard` and `/dashboard/approvals`; cache-refresh failure must not change the result of the committed cancellation.
- **History:** Add a bounded `status=cancelled` filter and show the cancellation timestamp. The All filter remains inclusive of all request terminal states. Do not display actor IDs or raw targeting payloads.
- **Errors:** Render safe messages for non-requester/permission denial, missing request, stale or terminal request, and service unavailability. Cancellation remains distinct from rejection.
- **Boundaries:** No API/service change, schema/migration, expiry scheduler, delegation, escalation, dependencies, provider resource, secret, production database write or deployment.
- **References:** `apps/web/app/dashboard/approvals/page.tsx`; `apps/web/app/dashboard/actions.ts`; `apps/web/components/dashboard-forms.tsx`; `apps/web/lib/feature-api.ts`; `apps/web/lib/approval-dashboard.mjs`; `apps/web/tooling/approval-dashboard.test.mjs`; DEC-103; GAP-018.

## DEC-105 — Expire approval requests after a fixed review window

- **Status:** Accepted for APPROVAL-API-002; the fixed lifetime is superseded for future requests by DEC-107, which keeps seven days as the default and permits a bounded organization override.
- **Context:** Approval requests are durable proposals with a snapshotted quorum and immutable individual votes. Requester cancellation is available, but a proposal that is abandoned without a decision or cancellation would otherwise occupy its flag/environment pending-target slot indefinitely.
- **Decision:** Give each new request a fixed seven-day lifetime. Persist `expires_at` and nullable `expired_at`; backfill existing rows to `created_at + 7 days`. A database default supplies the initial value and a `BEFORE INSERT` trigger derives the final deadline from that row's actual `created_at`, avoiding app-clock and transaction-start drift. The lifetime is not organization-configurable in this increment.
- **State model:** Add terminal `expired`, separate from `rejected` and `cancelled`. An expired row has only `expired_at` populated among decision/cancellation/expiry terminal metadata; approver and requester identities remain unchanged. Preserve the quorum snapshot and existing `approval_decision` rows. The partial unique pending-target index releases the flag/environment slot when the state changes.
- **Decision cutoff:** Approve/reject operations compare the persisted deadline to PostgreSQL `clock_timestamp()` while holding the request row lock. Requester cancellation includes the deadline predicate in the same conditional SQL update as the state transition. A request past its deadline cannot be decided or cancelled, even if the periodic sweeper has not yet run.
- **Sweeper:** A Nest lifecycle-managed API worker runs at startup and every 60 seconds. Each pass processes at most 100 due pending requests in deadline order using `FOR UPDATE SKIP LOCKED`; this supports multiple API instances without intentionally claiming the same row. PostgreSQL owns cutoff and terminal timestamp precision. Repeated passes are idempotent and failed rows remain eligible for retry.
- **Audit/atomicity:** Each transition writes `approval.expired` with the stable service actor `approval-expiry-sweeper` in the same serializable transaction as the state update. Audit insertion failure rolls back the affected batch. Expiry never applies or modifies flag configuration, deletes votes or lowers the quorum.
- **Boundaries:** No configurable retention/expiry policy, user-facing expiry control, dedicated worker deployment, delegation, escalation, staged approver groups or conditional routing. The Prisma migration is exercised only in disposable PostgreSQL CI; no Neon/production migration, provider write or deployment is authorized.
- **References:** `apps/api/src/approvals/approval-expiry-scheduler.service.ts`; `apps/api/src/approvals/approval.service.ts`; `apps/api/prisma/migrations/20261204140000_add_approval_request_expiry/migration.sql`; `apps/api/tooling/approval-workflow.integration.mjs`; GAP-018.


## DEC-106 — Expose expired approval history in the dashboard

- **Status:** Accepted for APPROVAL-UI-004.
- **Context:** APPROVAL-API-002 makes expiry a durable terminal state and exposes the original deadline and actual expiry timestamp. The API can list expired requests, but the inbox previously surfaced them only through All.
- **Decision:** Add a dedicated `Expired` filter backed by the existing `status=expired` list query. Keep `All` unfiltered so every current and future terminal state remains available in history.
- **Presentation:** Show the stored expiry deadline on each request card and the actual `expired_at` timestamp when the row is expired. Explain that expiry occurs without applying the proposed configuration and preserves earlier votes and the request's quorum snapshot.
- **Authorization/safety:** Do not add mutation controls for expired requests. Continue to rely on API tenant authorization; display no actor identifiers or targeting predicate data.
- **Boundaries:** Dashboard-only. No API/service behavior, migration, scheduler, dependency, production database, provider resource, secret or deployment change.
- **References:** `apps/web/app/dashboard/approvals/page.tsx`; `apps/web/lib/approval-dashboard.mjs`; `apps/web/tooling/approval-dashboard.test.mjs`; APPROVAL-API-002; GAP-018.


## DEC-107 — Organization-configurable approval request lifetime

- **Status:** Accepted for APPROVAL-API-003.
- **Context:** APPROVAL-API-002 established a fixed seven-day request lifetime. Organizations need a bounded way to choose a review window without weakening the cutoff checks, bounded sweeper, immutable request history or quorum snapshot.
- **Decision:** Add `requestExpiryDays` to the existing organization approval policy, bounded to integer values 1 through 30. The default remains seven days when no policy row exists and on newly created policy rows.
- **Authorization and API:** Reuse the owner-only `approval:policy` permission and existing `PATCH /organizations/:organizationId/approval-requests/policy` endpoint. Preserve compatibility with quorum-only updates; accept either policy field independently or both together. Return the effective expiry value from the policy read/write endpoints.
- **Deadline semantics:** The PostgreSQL insert trigger reads the organization's current policy and anchors each new deadline to that row's actual `created_at`. Existing requests retain their persisted `expires_at`; changing the policy is forward-only.
- **Audit:** Extend the existing serializable `approval.policy.updated` event to contain both previous and new quorum/expiry values. No-op updates do not create duplicate audit records. Policy mutation and its audit remain atomic.
- **Boundaries:** This is an API/database policy increment. The dashboard control is separate. No retroactive expiry rewrite, scheduler cadence setting, delegation, escalation, staged approver groups or conditional routing. Migration verification uses disposable PostgreSQL CI only; no Neon/production migration, provider write or deployment is authorized.
- **References:** `apps/api/src/approvals/approval.service.ts`; `apps/api/prisma/schema.prisma`; `apps/api/prisma/migrations/20261204150000_add_approval_request_expiry_policy/migration.sql`; `apps/api/tooling/approval-workflow.integration.mjs`; GAP-018.


## DEC-108 — Expose organization request expiry policy in the dashboard

- **Status:** Accepted for APPROVAL-UI-005.
- **Context:** APPROVAL-API-003 makes the approval request lifetime owner-configurable from one to thirty days while keeping already-submitted requests immutable. The API is ready, but owners currently have to update the policy outside the dashboard.
- **Decision:** Extend the existing Approval policy form with a numeric `requestExpiryDays` input (integer 1–30) alongside the existing required-approvals selector (integer 1–5). Prefill both values from the active organization's effective policy and submit both together through the existing owner-authorized server action and API endpoint.
- **Presentation/semantics:** Show the effective quorum and expiry window in the policy panel. Explain that new requests use the updated settings while pending requests retain their captured quorum and expiry deadline. A success message must distinguish future requests from existing ones.
- **Validation/security:** Validate both fields in the server-action helper before the API call. Keep the API's `approval:policy` owner-only check as the authorization boundary; no client-supplied role or organization ID is trusted.
- **Boundaries:** Dashboard-only consumption of APPROVAL-API-003. No new API endpoint, authorization rule, database migration, retroactive deadline rewrite, delegation, escalation or conditional routing. No production database, provider or deployment changes.
- **References:** `apps/web/components/dashboard-forms.tsx`; `apps/web/app/dashboard/approvals/page.tsx`; `apps/web/app/dashboard/actions.ts`; `apps/web/lib/approval-dashboard.mjs`; `apps/web/tooling/approval-dashboard.test.mjs`; APPROVAL-API-003; GAP-018.


## DEC-109 — Scope time-bounded approval delegation

- **Status:** Accepted for APPROVAL-ARCH-001 and APPROVAL-API-004.
- **Context:** The existing workflow limits direct approval decisions to owners/admins and stores one decision per actual actor. GAP-018 requires delegation to preserve identity, immutable request snapshots, quorum integrity, tenant scope and transactional audit guarantees.
- **Decision:** Support explicit, accepted, same-organization, single-hop delegation for future approval requests. A delegate votes under their own verified identity; delegation is not impersonation or a role mutation. A grant lasts 1–30 days (default 30); pending and active grants reserve one outgoing slot per delegator and one incoming slot per delegate. The grantor or an organization owner can revoke; an owner can revoke another person's grant. Revocation blocks uncast delegated votes immediately; committed decisions remain immutable.
- **Opt-in:** Delegation is disabled by default. Only an organization owner can enable or disable it through the existing approval-policy endpoint. Disabled organizations cannot create grants and future requests do not snapshot delegates; already-created snapshots are not rewritten by a policy toggle.
- **Authorization:** The member role does not receive global `approval:decide` or `approval:read`. Approve/reject routes require only the existing organization member `flag:read` gate, then `ApprovalService` checks current membership and immutable request-snapshot eligibility. Delegated decisions additionally require the live accepted grant, unexpired deadline and current delegator owner/admin role. Direct owner/admin voting remains distinct.
- **Quorum and snapshot:** Snapshot each eligible human subject once at request creation, excluding the requester. Later grants never change existing request snapshots. Count distinct eligible subjects when checking quorum capacity. Preserve the request's quorum and expiry snapshots.
- **Persistence and audit:** Use `ApprovalDelegation` and `ApprovalRequestApprover`, unique incoming/outgoing indexes, database-enforced organization binding and delegate/actor consistency, and nullable delegation context on `ApprovalDecision`. Audit grant lifecycle transitions and delegated decisions transactionally, identifying the actual delegate actor plus grant/delegator context. No free-form reason is stored in the initial release.
- **Boundaries:** API/data only in APPROVAL-API-004. Dashboard management, notifications, escalation, staged approver groups and conditional routing are separate chunks. No production/Neon migration or writes, provider/secret changes or deployment.
- **References:** `docs/APPROVAL_DELEGATION_DESIGN.md`; APPROVAL-ARCH-001; GAP-018; `ApprovalDelegationService`; `ApprovalService`.


## DEC-110 — Refresh the transitive cross-spawn security override (SEC-008)

- **Status:** Implemented — SEC-008 / PR #114 merged as `0bfbf97125d801f16f85cde88f853fe0df3ceb85`; exact-head and post-merge CI/Security passed.
- **Context:** The blocking post-merge Security run [#47482185233](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47482185233) on PR #113 merge `e0d31f3fae8085a20164eecb500e17de4785d2ae` reported `GHSA-w3gc-668g-rf8f` against the existing transitive `cross-spawn@7.1.0` pin. The advisory identifies versions below 7.1.1 as affected; the blocking `pnpm audit --audit-level high` job failed while CodeQL succeeded.
- **Decision:** Update the supported pnpm workspace override `foreground-child>cross-spawn` to `7.1.2` and update the lockfile package resolution, integrity and dependency snapshot consistently. Keep `effect@3.22.1`, `minimatch@11.0.8` and the audit threshold unchanged.
- **Regression coverage:** Extend `tooling/security-workflow.test.mjs` to require the 7.1.2 workspace override, lockfile resolution/integrity and absence of the vulnerable 7.1.0 entry. Keep the audit job blocking.
- **Boundaries:** Dependency resolution, lockfile, deterministic CI contract and documentation only. No application runtime, schema/migration, production database, provider, secret or deployment change.
- **Acceptance:** Frozen install and the security configuration contract passed within PR-head CI [#47483089147](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089147); Security [#47483089133](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089133) passed the blocking audit and CodeQL. Post-merge main CI [#47483620767](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620767) and Security [#47483620782](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620782) passed.
- **References:** GAP-021; `pnpm-workspace.yaml`; `pnpm-lock.yaml`; `tooling/security-workflow.test.mjs`; GHSA-w3gc-668g-rf8f.


## DEC-111 — Dashboard management for scoped approval delegation (APPROVAL-UI-006)

- **Status:** Complete — PR #115 merged as `05bd877717a44518ffea252f32b6bcfb24164cf4`; exact-head CI/Security and post-merge CI/Security passed.
- **Context:** PR #113 delivers the tenant-scoped delegation API and PR #112 / DEC-109 accepts the explicit-consent, one-hop, time-bounded delegation model. Users need a secure authenticated interface to manage grants without expanding the authorization surface.
- **Decision:** Reuse the existing approval policy and delegation endpoints. Add the existing owner-only `approvalDelegationEnabled` policy field to the current quorum/expiry form and submit all three effective values together. Allow owner/admin grant creation only for a current active member of the active organization; the web server resolves the member's email to their verified subject using Better Auth server APIs. Do not create invitations or memberships.
- **Lifecycle UX:** Show tenant-scoped incoming/outgoing grant history. The intended delegate may accept or decline a pending grant; the grantor or organization owner may revoke pending/active grants. Use the existing API routes as the final authorization boundary and confirm revocation before submission.
- **Privacy:** Subject fields are compared only on the server to determine the current user's perspective and permitted actions. Return a minimal display model without raw grantor/delegate subjects, emails or organization IDs. Never accept browser-supplied role, organization or actor identity.
- **Compatibility:** Preserve the existing quorum (1–5) and request expiry (1–30 days) fields and send them alongside the delegation opt-in setting. Policy changes affect only newly created requests and never rewrite existing voter snapshots.
- **Boundaries:** Dashboard/web only; no new endpoint, permission, schema/migration, notification, external invitation, escalation, staged group, conditional routing, production database, provider, secret or deployment change.
- **References:** DEC-109; APPROVAL-ARCH-001; APPROVAL-API-004; GAP-018; PR #115.


## DEC-112 — Dependency-free Chromium regression for authenticated approval UI (QA-001)

- **Status:** Complete — PR #116 merged as `13dbec2cac4e378b8a08192cdd3f45638104e85c`. Exact-head CI [#47490731249](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47490731249) and Security [#47490731314](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47490731314) passed; post-merge CI [#47491173360](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47491173360) and Security [#47491173349](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47491173349) passed.
- **Context:** The approval dashboard gained an authenticated organization workflow, but CI previously covered helper/server integration without exercising actual browser interactions. GAP-005 calls for incremental browser/E2E coverage while avoiding an unnecessary dependency addition.
- **Decision:** Use the Chrome binary supplied by the GitHub-hosted Ubuntu runner and Node.js' built-in WebSocket implementation to drive the Chrome DevTools Protocol. Do not add Playwright, Selenium, a runtime package or a second lockfile solely for this bounded flow.
- **Coverage:** Signed-out route protection, owner/secondary-admin registration, explicit owner sign-in, protected profile, authenticated organization creation/activation and owner-only delegation opt-in. The second admin membership is seeded only in disposable CI PostgreSQL to satisfy the actual quorum prerequisite; no invitation, grant or real email is created.
- **Test environment:** Use disposable CI PostgreSQL, the actual Next.js and API services, local loopback Better Auth/JWKS/API origins and stub email delivery. Run Next.js in development mode only for this browser test so its server-side API client can call the loopback HTTP API; production build and Docker image checks remain separately in CI.
- **Boundaries:** Do not create invitations or delegation grants, send real email, access Neon/production databases, run production migrations, configure providers/secrets or deploy. The initial Chromium journey is not full cross-browser certification and does not close the need for broader workflow coverage or lint.
- **References:** GAP-005; QA-001; `.github/workflows/ci.yml`; `tooling/smoke-apps.sh`; `apps/web/tooling/approval-dashboard.browser-e2e.mjs`.


## DEC-113 — Browser verification of owner/admin approval-policy boundary (QA-002)

- **Status:** Complete — PR #117 merged as `c639ff7aad025985c78d1abb0520bc0f0a5dd3cf`; final-head CI [#47493667516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47493667516) and Security [#47493667506](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47493667506) passed; post-merge CI [#47494226222](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494226222) passed all 59 steps and Security [#47494226193](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494226193) passed audit/CodeQL.
- **Context:** QA-001 proves the owner can enable delegation and access the management form, but does not verify the owner-only policy boundary for a non-owner organization admin. GAP-005 calls for role-denial browser coverage.
- **Decision:** Extend the same dependency-free Chromium CDP journey. After the owner saves policy, sign out, sign in as the test admin, activate the same organization using the supported UI, and open the approvals dashboard.
- **Assertions:** The admin can reach approval requests/inbox and the delegation-management area. The owner-only policy panel, policy form and delegation opt-in checkbox must not be present. The admin's allowed delegation controls must remain present.
- **Environment:** Use the two UI-registered test accounts and membership seed in disposable CI PostgreSQL already required by QA-001. Do not create an invitation, delegation grant or email. No product permission, endpoint, schema, provider or deployment changes.
- **Acceptance:** Exact-head CI, including the browser journey and existing integration/build/container/Compose checks, plus Security audit/CodeQL must pass. This is not comprehensive lifecycle or multi-browser coverage.


## DEC-114 — Browser regression for requester cancellation and independent approval (QA-003)

- **Status:** Complete — PR #118 merged as `34e620918b6bcf4a9ed0f6664058d9ae4e27f614`. Final-head CI [#47494945352](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494945352) and Security [#47494945298](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494945298) passed; post-merge main CI [#47495985887](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47495985887) and Security [#47495985860](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47495985860) passed.
- **Context:** QA-001 verifies the signed-out/authenticated owner journey and QA-002 verifies the organization-admin policy boundary. GAP-005 and GAP-018 still call for browser-level coverage of the actual approval-request lifecycle.
- **Decision:** Extend the existing dependency-free Chromium CDP journey rather than add a browser framework. Prepare a project/flag/environment fixture only in disposable CI PostgreSQL; use the real dashboard server action and approval API for both requests, cancellation and approval.
- **Assertions:** The original requester can cancel their own pending proposal; the cancellation appears in terminal history and never changes active flag configuration. Cancellation releases the pending-target slot so a replacement proposal can be submitted. A separate eligible organization admin can approve that replacement; configuration changes only after the required independent decision is committed.
- **Trust boundaries:** Browser input carries only the existing resource/request identifiers. API permission, tenant, requester, quorum and transaction checks remain authoritative. The admin membership fixture and product rows exist only in disposable CI PostgreSQL; email stays stubbed.
- **Boundaries:** No new API endpoint, permission, schema/migration, browser framework/dependency, invitation, real email, Neon/production database action, provider/secret change or deployment. This is a focused Chromium regression, not full multi-browser coverage.
- **Acceptance:** Exact-head full CI including the browser journey, integration suites, builds, container/Compose and release-contract checks, plus Security audit/CodeQL.
- **References:** GAP-005; GAP-018; QA-001; QA-002; `apps/web/tooling/approval-dashboard.browser-e2e.mjs`; `.github/workflows/ci.yml`.

## DEC-115 — Browser regression for project and feature-flag lifecycle (QA-004)

- **Status:** Accepted for QA-004 on `test/qa-004-project-flag-lifecycle-browser`, based on PR #118 merge `34e620918b6bcf4a9ed0f6664058d9ae4e27f614`.
- **Context:** QA-001 through QA-003 exercise authenticated organization and approval workflows in Chromium, but the primary project/flag dashboard create/edit/archive forms were previously covered by unit/API integration suites rather than the browser.
- **Decision:** Extend the existing dependency-free Chromium CDP journey. Use the actual dashboard forms, Next.js server actions and authenticated API to create a project and flag, update its display metadata, and archive it through the confirmation UX.
- **Assertions:** Verify the project and flag persist under the current organization; edited name/description persist; archive removes the flag from active dashboard results but retains its row/key and sets `archived_at`; creating another flag with that archived key returns the existing project-scoped uniqueness conflict and does not add a row.
- **Environment:** The project/flag tested by this increment must originate from the browser flow. Database reads are permitted only against CI's disposable PostgreSQL service. Existing QA account/member and approval fixtures remain ephemeral; email stays stubbed.
- **Boundaries:** No new browser framework or dependency, product logic/permission/API/schema change, Neon/production database operation, provider/secret change or deployment. No direct SQL seeding of the management project/flag.
- **Acceptance:** Exact-head CI including Chromium, database-backed integrations, builds, containers, Compose and release-contract checks, plus Security audit/CodeQL. This is one Chromium journey, not multi-browser certification.
- **References:** GAP-005; QA-001; QA-002; QA-003; `apps/web/tooling/approval-dashboard.browser-e2e.mjs`; `.github/workflows/ci.yml`.


## DEC-116 — Establish a pinned repository lint baseline (QA-005)

- **Status:** Complete — PR #120 merged to `main` as `7476d47cdd8d41be7f0221c898709944ed79b3b4`. Final-head CI [#47500665131](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47500665131) passed all 62 steps and Security [#47500665124](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47500665124) passed; post-merge main CI [#47501630451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47501630451) passed all 62 steps and Security [#47501630418](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47501630418) passed. Lint baseline has zero blocking errors and 112 advisory warning-level diagnostics.
- **Context:** GAP-005 has strict TypeScript, integration tests, build/container smoke, CodeQL and dependency audit, but no repository-wide lint gate. The source includes JavaScript, TypeScript and JSX/TSX across applications, packages and tooling.
- **Decision:** Use Biome CLI `2.6.10`, exposed through the root `pnpm lint` script via an exact-version `pnpm dlx` invocation. Configure the recommended preset for workspace JS/TS source files; enable Git ignore integration; disable the formatter to avoid introducing a formatting change in this quality-only increment.
- **Narrow exceptions:** Disable `suspicious/noControlCharactersInRegex` because the repository deliberately matches C0/DEL ranges when rejecting invalid input. Add source-level, test-only suppressions for `noComponentHookFactories` where local hook components intentionally capture per-test state. The React SDK effect is keyed by the canonical `identityKey`/`requestKey` derived from the context fingerprint; object-reference identity is intentionally not an invalidation trigger.
- **Baseline findings addressed:** Fix implicit JOSE header typing, make effect dependencies explicit to semantic request identity, use semantic labelled dashboard wrappers for the affected ARIA labels, and restructure load-test cleanup to preserve the original failure while always closing the pool. Existing style diagnostics remain warnings and are not auto-fixed in this formatter-off chunk.
- **CI:** Run lint as a blocking step in the primary PR and main-push CI workflow. Add a Node built-in test to assert the exact CLI version, lint-only configuration, narrow regex exception and CI step.
- **Trade-off:** The standalone CLI is version-pinned in the root script but is not a workspace dependency, so the committed pnpm lockfile is unchanged. The existing frozen workspace install and lockfile security audit continue to govern application dependencies.
- **Boundaries:** No product behavior, runtime dependency, API/schema/permission, production database, provider/secret, deployment or format migration. Multi-browser certification remains separate.
- **Acceptance:** The new lint command and contract test pass, and full CI plus Security audit/CodeQL pass on the exact final PR head.
- **References:** GAP-005; QA-001 through QA-004; `biome.json`; `tooling/lint-config.test.mjs`; `.github/workflows/ci.yml`.

## DEC-117 — Cross-engine smoke for authenticated web entry (QA-006)

- **Status:** Accepted for QA-006 on `test/qa-006-cross-browser-auth-smoke`, based on `main` at PR #120 merge `7476d47cdd8d41be7f0221c898709944ed79b3b4`.
- **Context:** GAP-005 now has a blocking repository lint gate and several real-UI Chromium regressions, but browser automation has only executed the comprehensive journey in Chromium. The quality gap explicitly retains multi-browser coverage.
- **Decision:** Add an independently gated Playwright browser smoke, exact-pinned to `1.65.2`. Download the CLI and Chromium/Firefox/WebKit engines in CI only. Do not add Playwright to the workspace manifests or change the pnpm lockfile. Keep the existing dependency-free Chrome DevTools Protocol lifecycle suite intact.
- **Coverage:** Each engine runs in a fresh browser context and verifies a signed-out request to `/dashboard/approvals` redirects to `/sign-in` while preserving the callback URL; a new account can register; explicit sign-in reaches protected `/profile`; the rendered profile includes the new account's email; uncaught page errors fail the engine run.
- **Environment:** Reuse the existing local Next.js/API smoke harness, loopback-only application origin, disposable CI PostgreSQL and stub email. CI installs the browser binaries before running the existing harness; the new script is enabled separately by `MULTI_BROWSER_E2E=true`.
- **Trade-off:** The test adds a pinned CI-time browser download but no application dependency or lockfile change. It is an authentication-entry compatibility smoke, not a full cross-engine approval/project/flag lifecycle suite or visual regression program.
- **WebKit development-server diagnostic:** Next.js dev mode can emit WebKit access-control errors for the same-origin React Server Components profile resource and the `__nextjs_original-stack-frames` dev endpoint even after the authenticated profile is rendered. The smoke filters only these two exact resource patterns, only in WebKit, and reports the filtered count. All other uncaught page errors remain blocking; protected redirect, authenticated profile content and account email assertions remain required.
- **Boundaries:** No product/API/permission/schema changes, Neon/production database writes or migrations, invitations, live email, provider/secret changes or deployments.
- **Acceptance:** The three-engine smoke and Node built-in wiring contract pass; full CI and Security audit/CodeQL pass on the exact final PR head.
- **References:** GAP-005; QA-001 through QA-005; `.github/workflows/ci.yml`; `tooling/smoke-apps.sh`; `apps/web/tooling/multi-browser-auth-smoke.mjs`; `tooling/multi-browser-smoke-contract.test.mjs`.


## DEC-118 — Cross-browser approval-policy role boundary smoke (QA-007)

- **Status:** In progress on `test/qa-007-cross-browser-policy-boundary`, based on `main` at PR #121 merge `6d2a7ea2ee282755edcbf6142109d588242a3add`.
- **Context:** QA-002 already protects the owner/admin policy boundary in the deeper Chromium CDP journey. QA-006 adds a pinned Playwright lane for Chromium, Firefox and WebKit, but only verifies authenticated entry. The authorization boundary is therefore not yet exercised across engines.
- **Decision:** Add a separate Playwright smoke using the CI-only exact pin `1.65.2`. Do not change workspace dependencies or the pnpm lockfile, and do not replace or expand the long dependency-free Chromium lifecycle journey.
- **Coverage:** Register one owner/admin pair and create one organization through the authenticated UI; seed the admin membership only in disposable CI PostgreSQL. Retain that shared tenant across the full run. In each fresh Chromium, Firefox and WebKit context, sign in as owner, activate the existing organization and save a policy value derived from the rendered form; then sign in as admin and activate that same organization. Assert owner policy controls are absent for admin while permitted inbox/delegation controls remain. Using the admin JWT obtained from the local Better Auth session, assert policy GET succeeds, policy PATCH returns 403, and the persisted quorum/expiry/delegation values remain unchanged. Clean the shared organization and test accounts only after all engines complete.
- **Trust and safety:** Both web/API origins must be loopback HTTP and test data must remain in disposable CI PostgreSQL. The session JWT is transient test memory and must never be logged. Email delivery remains stubbed. No invitation, grant, product permission/endpoint/schema, production DB operation, provider/secret or deployment change.
- **Compatibility:** Preserve QA-006's authenticated-entry smoke and the existing QA-001–QA-004 Chromium regression. The only WebKit diagnostic exception is limited to known Next.js development-server access-control messages for the profile, organization and approval dashboard RSC requests plus the original-stack-frames endpoint; other page errors remain blocking.
- **Acceptance:** The new three-engine journey and wiring contract pass, and full CI plus Security audit/CodeQL pass on the exact PR head. Leave the PR open for owner review.
- **References:** GAP-005; QA-002; QA-006; `apps/web/tooling/multi-browser-approval-policy-smoke.mjs`; `tooling/multi-browser-smoke-contract.test.mjs`; `tooling/smoke-apps.sh`; `.github/workflows/ci.yml`.

## DEC-119 — Require verified email before creating email/password sessions (AUTH-010)

- **Status:** Implementation in progress on `feat/auth-010-mandatory-email-verification`, based on PR #149 / AUTH-009 merge `ea2be028ffb66fc3562bc20a49d5a069db1d03c6`. [PR #150](https://github.com/armanpreet-singh/feature-flags-platform/pull/150) is open; exact-head CI and review are pending.
- **Context:** AUTH-005 initially deferred global email verification because no transactional sender was available. ORG-006 already required verified email for invitation acceptance, and AUTH-009 added the shared server-side Resend password-recovery sender. Email/password accounts still needed a consistent rule preventing an unverified mailbox from receiving an authenticated session.
- **Decision:** Set Better Auth `emailAndPassword.requireEmailVerification=true`. Send verification mail on sign-up, use one-hour verification tokens, disable automatic sign-in after successful verification, and avoid automatic re-sends on every sign-in attempt. When Better Auth rejects sign-in with `EMAIL_NOT_VERIFIED`, show an explicit resend action. The `/email-verified` confirmation page sanitizes callback URLs with the existing same-origin allowlist and distinguishes successful verification from an invalid/expired link. Reuse the existing server-side Resend adapter and `ORGANIZATION_INVITATION_EMAIL_MODE` rather than add a provider or environment variable.
- **Delivery and availability:** The safe checked-in mode remains `disabled`; this deliberately means new email/password accounts cannot sign in until email delivery is configured and the mailbox is verified. Any environment accepting real registrations must set mode to `resend`, protect `RESEND_API_KEY`, and use a verified `RESEND_FROM_EMAIL`. CI sets `stub` and sends no external email.
- **Verification:** Disposable PostgreSQL integration must prove that unverified sign-in returns `EMAIL_NOT_VERIFIED`, issues no session cookie or persisted session, and that the public verification resend and callback set `auth.user.emailVerified` before a subsequent sign-in succeeds. Existing browser/approval/operations fixtures must verify their disposable accounts before authenticated steps. Exact-head CI and Security/review results are required before completion.
- **Boundaries:** No social-provider addition, schema migration, dependency/lockfile change, production/development secret mutation, live email send, external database mutation or deployment. Any future social provider must independently require trustworthy provider-side email verification before it is used to establish a verified identity.
## DEC-120 — Guarded, idempotent re-send for an existing organization invitation

- **Status:** Accepted and implemented in ORG-010 on `feat/org-010-safe-invitation-resend`.
- **Source of truth:** The Better Auth 1.7.25 `auth.invitation` row remains canonical. Re-send accepts only an invitation ID and derives the tenant exclusively from the authenticated session's active organization. It does not create a second invitation or permit recipient/role changes.
- **Authorization and request boundary:** The dedicated same-origin Next.js route requires a validated Better Auth session, active organization and `invitation:create` permission. It validates a strict one-field JSON body, never trusts a caller-provided organization ID, and returns private/no-store responses. The existing Better Auth `resend: true` branch remains rejected.
- **Lifecycle and concurrency:** The server selects the invitation by both invitation ID and active organization, then locks that row with `FOR UPDATE`. It accepts only `pending` invitations whose expiry is still in the future. The row lock serializes re-send against concurrent cancellation/acceptance while the provider call is in flight. The resend pool is separate from the Better Auth auth pool, capped at two connections, and uses 2-second lock, 3-second statement and 12-second idle-in-transaction timeouts.
- **Idempotency and expiry:** A PostgreSQL clock and one-hour `date_bin` generation bucket derive a deterministic SHA-256 provider idempotency key. Repeated calls in the same bucket reuse the same expiry and provider key and short-circuit without a second provider call. Successful re-send keeps the later of the existing expiry and the bucket-based seven-day refresh window; it never shortens a previously longer expiry.
- **Failure semantics:** The re-send adapter uses a preserve-on-failure mode. The existing row/expiry is updated only after the provider accepts the message, and a provider error rolls back without canceling or changing the pending invitation. If provider acceptance is known but the commit response is lost, the service makes one idempotent expiry-reconciliation attempt; a same-hour client retry reuses the same provider key. A process crash in the provider-accepted/DB-reconciliation window remains a residual risk without a durable outbox. This is intentionally different from initial invitation creation, where failed delivery compensates by canceling the newly created row. A ten-second provider timeout and generic user-safe errors remain in place.
- **Delivery switch:** Real re-send is available only when Resend mode is configured; CI stub mode can exercise the deterministic route outside production. Production cannot expose the stub as a successful delivery. No provider key/sender was added, so real delivery remains disabled until a separate protected configuration step.
- **Verification and scope:** Sender unit tests cover preserve-on-failure and idempotency reuse. Disposable-PostgreSQL auth integration covers owner/admin success, member denial, anonymous/cross-origin rejection, canceled/expired denial, persisted expiry and repeated requests. No migration, dependency, production/development DB write, live email, provider secret or deployment is part of ORG-010.
