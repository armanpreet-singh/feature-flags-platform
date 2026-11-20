# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, and ORG-001 through ORG-007 are merged.** ORG-007 exposes tenant-authorized project and environment lifecycle endpoints through the existing membership-enforcing services. PR #20 squash-merged to `main` as `0cb020365da5425f5bc64f1e9a14acac24ab4176`; PR-head CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge main CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed all workflow steps. No schema migration or dependency was needed.

The workspace pins Node.js 26.13.1 and pnpm 12.21.0. The root strictness smoke project uses TypeScript 7.0.2; each app uses the compatibility alias @typescript/typescript6@6.0.2 and its tsc6 executable.

- **Web:** Next.js 16.4.6 App Router with React 19.3.1; Better Auth email/password entry pages, cookie-session-protected `/profile`, sign-out and `/accept-invitation`. Invitation acceptance requires the verified invited recipient; Resend delivery is integrated but disabled until configured.
- **API:** NestJS 12.5.1 + Fastify; public GET `/health`; protected GET `/auth/me`; project endpoints at `/organizations/:organizationId/projects` (GET/POST and GET/PATCH/DELETE by project ID); nested environment endpoints at `/organizations/:organizationId/projects/:projectId/environments` (GET/POST and GET/PATCH/DELETE by environment ID). Every management route applies bearer authentication and its operation-specific organization permission, then delegates to services that independently recheck canonical `auth.member` membership and tenant scope.
- **CI:** `.github/workflows/ci.yml` verifies the pinned toolchain and frozen install, runs Better Auth and Prisma migrations on disposable PostgreSQL 18.7, tests auth/session/JWT, project/environment lifecycle, membership roles, invitation create/cancel/accept, Resend-adapter unit tests and project/environment management HTTP endpoints. It uses stub email in CI, then typechecks, builds both apps, runs application smoke and Compose validation.

Better Auth 1.7.25 owns user, organization, membership and invitation records in schema `auth`; there are no duplicate application user/organization/member/invitation tables. ORG-001 adds membership integrity constraints. ORG-002 adds `public.project` with an FK to the canonical `auth.organization.id`, `ON DELETE RESTRICT`, per-organization slug uniqueness and soft archive. ORG-003 adds `public.environment` with a restrictive FK to its parent project, per-project key uniqueness, validated name/key fields and soft archive. Every ProjectService and EnvironmentService operation checks the caller's verified subject, canonical organization membership and required permission before querying or mutating. ORG-007 exposes those operations through REST controllers with bearer authentication plus route-level operation permission checks; the service layer repeats authorization independently. Organization and parent-project IDs are separate service arguments, never trusted from create payloads. Tenant-scoped null results map to HTTP 404; existing validation, authorization and uniqueness errors remain 400, 403 and 409. Environment operations retain the parent-project predicate; active create/read/update require an active parent, while child archive remains possible after parent archive. Archived environment keys remain reserved.

Final ORG-002 verification: PR #15 merged as `8015ff6b86ec75e1d849a7c6b6fcbe7144f84fe9`; PR CI [#44589888963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44589888963) and post-merge main CI [#44590253961](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44590253961) passed. ORG-003 merged in PR #16 as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all workflow steps. No developer or production database was accessed or migrated; CI uses disposable PostgreSQL only.

Resend is integrated for invitation and email-verification messages but remains disabled until `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` are configured. Invitation acceptance requires a verified recipient; global sign-up verification remains disabled. Password recovery, organization lifecycle/admin UI, invitation resend/admin UI, role administration UI, flags/evaluation, SDK, analytics and experiments remain outstanding. Resend remains disabled until deployment secrets and a verified sender are configured. Green CI is not a production-readiness claim.

## Local application development

For Better Auth, create `apps/web/.env.local` from `apps/web/.env.example`, generate a unique secret with `openssl rand -base64 32`, and align `AUTH_DATABASE_URL` with the local PostgreSQL credentials in the root `.env`. After exporting the four Better Auth variables from that file in your local shell, run `pnpm --filter @feature-flags/web auth:migrate`, then `pnpm --filter @feature-flags/web auth:apply-organization-constraints`, and finally `pnpm --filter @feature-flags/web auth:check-schema`. This migrates and verifies the local `auth` schema; CI migrations run only against disposable PostgreSQL and do not change your local data. Invitation/verification email is disabled by default; enable it only by configuring `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and a Resend-verified `RESEND_FROM_EMAIL` in the local web environment. Never commit the API key. Built-in invitation re-send is currently rejected. For the API, create `apps/api/.env` from `apps/api/.env.example`; set `DATABASE_URL` to the local PostgreSQL database with `?schema=public`, keep `AUTH_JWT_ISSUER` equal to `BETTER_AUTH_URL`, `AUTH_JWKS_URL` equal to `<BETTER_AUTH_URL>/api/auth/jwks`, and `AUTH_JWT_AUDIENCE` identical in both services. After the Better Auth schema/constraint commands above, run `pnpm --filter @feature-flags/api db:generate` and `pnpm --filter @feature-flags/api db:migrate:deploy` to apply the project and environment migrations. Prisma manages `public.project` and `public.environment` only; projects reference Better Auth's canonical `auth.organization.id`, and environments reference their parent project. Both FKs use `ON DELETE RESTRICT`.

Prerequisites: Node.js 26.13.1, pnpm 12.21.0, and (for the local database) Docker Engine with the Docker Compose plugin.

~~~sh
pnpm install --frozen-lockfile

# Configure the API database connection in the safe template before startup.
cp apps/api/.env.example apps/api/.env

# Run each application in its own terminal.
pnpm dev:web
pnpm dev:api
~~~

The web app listens on http://127.0.0.1:3000; the API listens on http://127.0.0.1:4000 and exposes public GET /health plus protected GET /auth/me (send `Authorization: Bearer <JWT>` to the latter). The API defaults to port 4000 when no PORT is set, but requires `DATABASE_URL`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL` before startup. A populated local `apps/api/.env` is Git-ignored.

## Verification commands

~~~sh
pnpm typecheck
pnpm build
pnpm smoke
~~~

Run pnpm build before pnpm smoke. The smoke command checks API port/auth configuration parsing and starts both built applications to verify the API health response and web homepage. The API auth suite compiles the Nest app and runs verifier tests plus HTTP-level tests against a real NestJS/Fastify app and a deterministic EdDSA JWKS fixture. It verifies public health, 401 responses for missing/malformed/invalid credentials, and the subject-only principal for a valid bearer token. The app smoke script remains a scaffold check, not a replacement for broader domain, tenancy or browser tests.

## Local development database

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
- [Environment variables](docs/ENVIRONMENT_VARIABLES.md) — naming, safe local examples, secret handling, PostgreSQL lifecycle and API runtime configuration.
- [Authentication assessment](docs/AUTHENTICATION_ASSESSMENT.md) — Clerk vs Better Auth comparison, selected Better Auth configuration and remaining implementation constraints.
- [Known issues and gaps](docs/KNOWN_ISSUES.md) — current blockers, risks and verification limitations.
- [Original project specification](Starting_prompt.md) — full requirements and engineering rules.
- [Next-session continuation prompt](new_GPT+_session.md) — maintained in the repository after each development chunk.

## Development workflow

Work in one small, independently reviewable chunk at a time. Inspect the latest handoff before changing code, preserve existing work, run the relevant checks, record evidence and update the handoff. Prefer one focused Git commit per chunk. Stop after each chunk and wait for approval.

ORG-001 through ORG-007 are merged. ORG-007 PR #20 squash-merged as `0cb020365da5425f5bc64f1e9a14acac24ab4176`; PR-head CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge main CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed all steps, including the new real-HTTP management integration. The integration used disposable PostgreSQL and a local JWKS fixture; no developer/production DB or live email was used.
