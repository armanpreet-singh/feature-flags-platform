# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FLAG-006 dashboard basics are merged** in [PR #31](https://github.com/armanpreet-singh/feature-flags-platform/pull/31) as `7860101ee79d5aa4a3d54f0ab6b3a13bee076451`; final PR CI [#44871476362](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44871476362) passed. The Render web service still needs the server-only `FEATURE_FLAGS_API_URL=https://feature-flags-api-dev-qskg.onrender.com` setting and a redeploy. **EVAL-001 through EVAL-005 are merged**: EVAL-004 PR #35 introduced the environment-scoped `ff_eval_` credential and `POST /evaluation` API; EVAL-005 PR #36 added deterministic Boolean response coverage, generic retryable 503 storage-failure semantics and a bounded process-local limit of 60 requests per credential per minute (429 plus `Retry-After`). PR #36 squash-merged as `234feb10c167dfa2052d21eb519c1f2fdb462358`; final PR-head CI [#44880808406](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44880808406) passed all 26 primary workflow steps. The limiter is per API process, not distributed across replicas. **ROLL-001 is complete and merged** in [PR #37](https://github.com/armanpreet-singh/feature-flags-platform/pull/37) as `e4261a3770681980f1565c4b2c1b7e56c458b546`; final PR-head CI [#44881669198](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44881669198) passed all 26 primary workflow steps. **ROLL-002 is complete and merged** in [PR #38](https://github.com/armanpreet-singh/feature-flags-platform/pull/38) as `c14f077b79670a170b805691c8c962dae958bde7`; final PR-head CI [#44902810414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44902810414) passed all 26 primary workflow steps. **ROLL-003 is complete and merged** in [PR #39](https://github.com/armanpreet-singh/feature-flags-platform/pull/39) as `1426810fdb631a5e1f4fc5a348ea34e9bc24c369`; PR-head CI [#44903997580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903997580) and post-merge main CI [#44904458861](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44904458861) passed. CI uses disposable PostgreSQL; no production migration was performed.

**Targeting (RULE) status:** RULE-001 through RULE-005 are complete and merged: atomic operators, strict predicates, ordered compound rules, reusable segments and persisted evaluation integration. RULE-005 PR #44 squash-merged as `45d3cbcb347659528485ce95aea70a766a27f6f3`; final PR-head CI [#45014357507](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014357507) and post-merge main CI [#45014770819](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014770819) passed. The migration was tested only against disposable CI PostgreSQL; no Neon/production migration or deployment was part of that PR.

**TypeScript SDK status:** SDK-001 is complete and merged in [PR #45](https://github.com/armanpreet-singh/feature-flags-platform/pull/45) as `7cc97913c89653e294a02d7ebd2df45bb34177cb`; final PR-head CI [#45015702210](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45015702210) and post-merge main CI [#45016166436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45016166436) passed all 30 steps. SDK-002 is in progress on `feat/sdk-002-package-build`: a private `@feature-flags/sdk` workspace package with a strict NodeNext build and type-only entry. Runtime client initialization/evaluation remain later chunks.

**FOUND-001 through FOUND-007, AUTH-001 through AUTH-008 and ORG-001 through ORG-008 are merged.** ORG-008 PR #22 squash-merged as `45224a97388264ebde99d682932593a51dc66a64`; post-merge CI [#44742284625](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44742284625) passed.

The Neon development database connection integration entered the repository in PR #21, commit `b0bb578ac192b5d6c58e4ebc1a07ce8359d9eeb0`; its post-merge CI [#44739077909](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44739077909) passed. Prisma ORM 7.10.1 remains the selected ORM for API product tables in schema `public`, with Neon PostgreSQL as the managed development database. Better Auth retains its native PostgreSQL/Kysely persistence in schema `auth`; CI uses disposable PostgreSQL.

**FLAG-001 merged** in [PR #23](https://github.com/armanpreet-singh/feature-flags-platform/pull/23) as `3541a8f62c9db18c304c79b149f1f2b5480c5299`; its PR CI [#44744328710](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44744328710) passed. It introduced project-owned Boolean flag metadata and per-environment configuration declarations.

**FLAG-002 merged** in [PR #24](https://github.com/armanpreet-singh/feature-flags-platform/pull/24) as `1e94179d532362b147e8df26502768410a6b894a`. Final PR-head CI [#44747012128](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747012128) and post-merge `main` CI [#44747728805](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747728805) passed. The physical schema migration was applied only to disposable CI PostgreSQL; Neon and production remain untouched.

**FLAG-003 merged** in [PR #25](https://github.com/armanpreet-singh/feature-flags-platform/pull/25) as `f5de3c3fd199495b1ef3c65894cb01fb5dee6ee3`. PR-head CI [#44750324972](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750324972) and post-merge `main` CI [#44750912960](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750912960) passed. It adds project-scoped flag create/list/detail endpoints, owner/admin create permission, member read permission, strict validation and disabled configuration initialization.

**FLAG-004 merged** in [PR #26](https://github.com/armanpreet-singh/feature-flags-platform/pull/26) as regular two-parent merge commit `64f0479355129ea6ad07734c800b0d50d1019d2d`. Final PR-head CI [#44753277264](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44753277264) and post-merge `main` CI [#44755965868](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44755965868) passed.

**FLAG-005 merged** in [PR #27](https://github.com/armanpreet-singh/feature-flags-platform/pull/27) by regular two-parent merge commit `5ddf0a3ff6d02b1986054ebd375afd6c999686c8`. The PR's three original commits are preserved in Git history. It adds owner/admin-only `flag:archive` and idempotent soft archival through the flag `DELETE` route. Archived flags disappear from reads, cannot be updated/configured, keep their keys reserved and retain environment configuration rows; physical deletion is not exposed. Final PR-head CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) both passed. CI used disposable PostgreSQL only; no Neon or production migration was applied.

- **Web:** Next.js 16.4.6 App Router with React 19.3.1; Better Auth email/password entry pages, cookie-session-protected `/profile`, sign-out, `/accept-invitation`, `/organizations`, and FLAG-006 dashboard basics (merged in PR #31): active-organization project list/create, per-project feature flag list/create, and read-only environment configuration state. The Next.js server holds the Better Auth JWT and calls the API; bearer tokens are not sent to browser code. The Render web service still requires `FEATURE_FLAGS_API_URL=https://feature-flags-api-dev-qskg.onrender.com` and a redeploy to activate the dashboard.
- **API:** NestJS 12.5.1 + Fastify; public GET `/health`; protected GET `/auth/me`; project endpoints at `/organizations/:organizationId/projects` (GET/POST and GET/PATCH/DELETE by project ID); nested environment endpoints at `/organizations/:organizationId/projects/:projectId/environments` (GET/POST and GET/PATCH/DELETE by environment ID); feature flag endpoints at `/organizations/:organizationId/projects/:projectId/flags` (POST, collection GET and detail GET), metadata `PATCH` at `/:flagId`, environment-state `PATCH` at `/:flagId/environments/:environmentId`, and soft-archive `DELETE` at `/:flagId`. Flag creation initializes disabled configs for each active environment in one transaction; config updates safely upsert state for active environments created later. Owners/admins can create, update and archive flags; members can read. Archival is idempotent, reserves the key and retains configuration rows; physical deletion is not exposed. Every management route applies bearer authentication and its operation-specific organization permission, then delegates to services that independently recheck canonical `auth.member` membership and tenant scope.
- **CI:** `.github/workflows/ci.yml` verifies the pinned toolchain and frozen install, runs Better Auth and Prisma migrations on disposable PostgreSQL 18.7, tests auth/session/JWT, project/environment lifecycle, membership roles, invitation create/cancel/accept, Resend-adapter unit tests, project/environment management HTTP endpoints and feature-flag create/read/update/environment-state/archive HTTP endpoints. It uses stub email in CI, then typechecks, builds both apps, runs application smoke and Compose validation.

Better Auth 1.7.25 owns user, organization, membership and invitation records in schema `auth`; there are no duplicate application user/organization/member/invitation tables. ORG-001 adds membership integrity constraints. ORG-002 adds `public.project` with an FK to the canonical `auth.organization.id`, `ON DELETE RESTRICT`, per-organization slug uniqueness and soft archive. ORG-003 adds `public.environment` with a restrictive FK to its parent project, per-project key uniqueness, validated name/key fields and soft archive. Every ProjectService and EnvironmentService operation checks the caller's verified subject, canonical organization membership and required permission before querying or mutating. ORG-007 exposes those operations through REST controllers with bearer authentication plus route-level operation permission checks; the service layer repeats authorization independently. Organization and parent-project IDs are separate service arguments, never trusted from create payloads. Tenant-scoped null results map to HTTP 404; existing validation, authorization and uniqueness errors remain 400, 403 and 409. Environment operations retain the parent-project predicate; active create/read/update require an active parent, while child archive remains possible after parent archive. Archived environment keys remain reserved.

Final ORG-002 verification: PR #15 merged as `8015ff6b86ec75e1d849a7c6b6fcbe7144f84fe9`; PR CI [#44589888963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44589888963) and post-merge main CI [#44590253961](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44590253961) passed. ORG-003 merged in PR #16 as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all workflow steps. No developer or production database was accessed or migrated; CI uses disposable PostgreSQL only.

Resend is integrated for invitation and email-verification messages but remains disabled until `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` are configured. Invitation acceptance requires a verified recipient; global sign-up verification remains disabled. Password recovery, invitation administration/re-send UI, role administration, organization editing/deletion, dashboard flag editing/archive/environment toggles, evaluation HTTP endpoint, scoped credentials, SDK, analytics and experiments remain outstanding; EVAL-002 service work is in progress. FLAG-006 dashboard basics are merged via PR #31; Render still needs `FEATURE_FLAGS_API_URL` and a redeploy. EVAL-001 evaluation contract is merged; EVAL-002 Boolean evaluation service work is in progress. Resend remains disabled until deployment secrets and a verified sender are configured. Green CI is not a production-readiness claim.

## Managed development database (Neon)

The default development database is the dedicated Neon project [feature-flags-platform-dev](https://console.neon.tech/app/projects/hidden-rice-94345029/branches/br-dark-truth-az4hx42i), in AWS Singapore (`aws-ap-southeast-1`), PostgreSQL 18.7. Better Auth owns schema `auth` through its native PostgreSQL/Kysely integration. Prisma ORM 7.10.1 owns API product tables in schema `public` and remains the selected product-domain ORM. Render's API deployment successfully applied Better Auth schema/organization constraints and all three Prisma product migrations to Neon development branch `main` on 2026-11-21. CI continues to run the same migration chains against disposable PostgreSQL; production was not migrated.

Install the pinned workspace dependencies, then copy the service templates and replace the password placeholder with the credentials from Neon Console **Connect** for branch `main`, database `feature_flags`, role `feature_flags_owner`:

~~~sh
pnpm install --frozen-lockfile
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
openssl rand -base64 32
~~~

Use the **pooled** Neon URL (hostname contains `-pooler`) for runtime `DATABASE_URL` and `AUTH_DATABASE_URL`. Use the **direct/unpooled** URL (no `-pooler`) for `DIRECT_URL` and `AUTH_DATABASE_URL_DIRECT`. Keep the same database, role and password in both URLs. Put the generated value in `BETTER_AUTH_SECRET`; set `AUTH_JWT_ISSUER` equal to `BETTER_AUTH_URL`, `AUTH_JWKS_URL` to `<BETTER_AUTH_URL>/api/auth/jwks`, and keep `AUTH_JWT_AUDIENCE` identical in both service files. Never commit populated environment files.

After configuring both files and confirming that the direct URLs target the development Neon branch, run the following commands in order: Better Auth creates and checks its `auth` schema first, then Prisma generates its client and applies the product migrations:

~~~sh
pnpm --filter @feature-flags/web auth:migrate
pnpm --filter @feature-flags/web auth:apply-organization-constraints
pnpm --filter @feature-flags/web auth:check-schema
pnpm --filter @feature-flags/api db:generate
pnpm --filter @feature-flags/api db:migrate:deploy
~~~

The order above is intentional: Better Auth must create the canonical `auth.organization` table before Prisma applies the product migrations, because `public.project.organization_id` references it. `db:generate` generates the Prisma client; `db:migrate:deploy` applies the checked-in product migrations to the selected Neon development branch using direct `DIRECT_URL`. Confirm that both direct URLs target the intended Neon project/branch before running them. Keep pooled URLs for runtime traffic and direct URLs for schema operations. Better Auth and Prisma application migrations were applied to Neon development branch `main` by the Render API deploy on 2026-11-21. Never point these commands at production without an independently reviewed migration, backup and recovery procedure.

The web app listens on http://127.0.0.1:3000; the API listens on http://127.0.0.1:4000 and exposes public GET /health plus protected GET /auth/me (send `Authorization: Bearer <JWT>` to the latter). Start each app in a separate terminal with `pnpm dev:web` and `pnpm dev:api`.

Prerequisites: Node.js 26.13.1 and pnpm 12.21.0. Docker Engine and the Docker Compose plugin are optional when using Neon; they are needed only for the isolated local PostgreSQL fallback below.

## Verification commands

~~~sh
pnpm typecheck
pnpm build
pnpm test:sdk
pnpm smoke
~~~

Run pnpm build before pnpm smoke. pnpm test:sdk builds the SDK package and runs client initialization/credential-scope tests. The smoke command checks API port/auth configuration parsing and starts both built applications to verify the API health response and web homepage. The API auth suite compiles the Nest app and runs verifier tests plus HTTP-level tests against a real NestJS/Fastify app and a deterministic EdDSA JWKS fixture. It verifies public health, 401 responses for missing/malformed/invalid credentials, and the subject-only principal for a valid bearer token. The app smoke script remains a scaffold check, not a replacement for broader domain, tenancy or browser tests.

## Optional local PostgreSQL fallback

Neon is the default application database. The Compose PostgreSQL service remains available for offline development or isolated local work; it is not required when using the managed Neon project. To use this fallback, set `DATABASE_URL`, `DIRECT_URL`, `AUTH_DATABASE_URL` and `AUTH_DATABASE_URL_DIRECT` to the same loopback PostgreSQL URI in the appropriate service environment files.

Prerequisites: Docker Engine and the Docker Compose plugin.

~~~sh
cp .env.example .env
# Replace POSTGRES_PASSWORD in .env with a local-only password.
docker compose -f docker-compose.yml config --quiet
docker compose -f docker-compose.yml up --detach --wait
docker compose -f docker-compose.yml ps
~~~

Verify a real SQL connection:

~~~sh
docker compose -f docker-compose.yml exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql --host 127.0.0.1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align --command "SELECT 1;"'
~~~

Stop while preserving database data with docker compose -f docker-compose.yml down. To intentionally erase all local data, use docker compose -f docker-compose.yml down --volumes. See [environment variables and database lifecycle](docs/ENVIRONMENT_VARIABLES.md) for the full instructions and credential-reset behavior.

## Development documentation

- [Development handoff](docs/DEVELOPMENT_HANDOFF.md) — authoritative continuation state, completed chunks and the next task.
- [Project architecture](docs/PROJECT_ARCHITECTURE.md) — observed repository state and proposed system boundaries.
- [Development roadmap](docs/DEVELOPMENT_ROADMAP.md) — phased implementation sequence.
- [Architecture decisions](docs/DECISIONS.md) — accepted constraints, provisional choices and open decisions.
- [TypeScript SDK API and Node.js quickstart](docs/SDK_API.md) — secure environment credential issuance, runnable example and evaluation semantics.
- [Environment variables](docs/ENVIRONMENT_VARIABLES.md) — Neon pooled/direct connection variables, optional local PostgreSQL fallback, migration order and secret handling.
- [Production configuration and secret management](docs/PRODUCTION_CONFIGURATION.md) — production web/API variable matrix, migration access boundaries, secret rotation and preflight checklist; documentation only, not a deployment.
- [Authentication assessment](docs/AUTHENTICATION_ASSESSMENT.md) — Clerk vs Better Auth comparison, selected Better Auth configuration and remaining implementation constraints.
- [Known issues and gaps](docs/KNOWN_ISSUES.md) — current blockers, risks and verification limitations.
- [Original project specification](Starting_prompt.md) — full requirements and engineering rules.
- [Next-session continuation prompt](new_GPT+_session.md) — maintained in the repository after each development chunk.

## Development workflow

Work in one small, independently reviewable chunk at a time. Inspect the latest handoff before changing code, preserve existing work, run the relevant checks, record evidence and update the handoff. Prefer one focused Git commit per chunk. Stop after each chunk and wait for approval.

ORG-001 through ORG-008, FLAG-001 through FLAG-006, EVAL-001 through EVAL-005, ROLL-001 through ROLL-003, RULE-001 through RULE-005 and SDK-001 through SDK-005 are merged on `main`; ROLL-004 verification is covered by ROLL-003. SDK-005 PR #49 squash-merged as `1c6f1bf830a0eaa7bfc7bbd7781bd29f81fc23ac`; final PR-head CI [#45026849516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45026849516) and post-merge main CI [#45027241173](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027241173) passed all 31 steps. SDK-006 user documentation and the Node.js integration example are in progress on `feat/sdk-006-docs-integration-example`. The SDK package remains private until its shared-contract declaration dependency can be bundled or separately published. No production migration or deployment is included.
