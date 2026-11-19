# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, and ORG-001 complete.** The Node.js/pnpm workspace, shared strict TypeScript baseline, local PostgreSQL development service, Next.js web app with Better Auth email/password entry pages, NestJS/Fastify API scaffold, canonical Better Auth organizations/membership, and persistent application CI are committed.

The workspace pins Node.js 26.13.1 and pnpm 12.21.0. The root strictness smoke project continues to use TypeScript 7.0.2; each app uses the compatibility alias @typescript/typescript6@6.0.2 and its tsc6 executable. Both app compiler configs extend the shared strict base but use framework-specific module settings.

- **Web:** Next.js 16.4.6 App Router with React 19.3.1; Better Auth email/password entry pages at `/sign-in` and `/sign-up`, plus cookie-session-protected `/profile` and sign-out.
- **API:** NestJS 12.5.1 with the Fastify adapter; public GET `/health`; protected GET `/auth/me` using a bearer guard wired to the existing Better Auth EdDSA/JWKS verifier; typed auth environment validation.
- **CI:** .github/workflows/ci.yml verifies the pinned toolchain, frozen install, Better Auth core/JWT/Organization schema migration plus membership-integrity migration against disposable PostgreSQL 18.7, live registration/sign-in/profile/session/sign-out/organization-membership/JWT/JWKS behavior, root and app typechecks, focused web/API auth tests, both production builds, application HTTP smoke checks, and Docker Compose configuration.

The web app has Better Auth 1.7.25 configured at `/api/auth/[...all]`, with PostgreSQL auth storage targeting a separate `auth` schema. ORG-001 enables the Organization plugin as the canonical source for `auth.organization` and `auth.member`; `auth.member.userId` references the existing Better Auth user ID and is the same value exposed as `ApplicationPrincipal.subject`. No duplicate `public.user`, `public.organization` or `public.member` tables are created. AUTH-003 adds the shared `ApplicationPrincipal` contract and web cookie-session resolver; AUTH-004 adds the API EdDSA/JWKS verifier; AUTH-005 adds email/password registration and sign-in pages; AUTH-006 adds pinned schema migration/check commands and verifies live registration, persistence, sign-in cookie/session, JWT/JWKS issuance and API token verification against disposable PostgreSQL 18.7. AUTH-007 wires the verifier into `BearerAuthGuard`: a valid bearer JWT establishes a subject-only principal for protected GET `/auth/me`, while GET `/health` remains public. AUTH-008 adds a server-rendered `/profile` page that requires the Better Auth cookie session, shows allowlisted name/email/verification context, and offers sign-out. CI verifies anonymous redirection, authenticated profile rendering, sign-out and persisted session deletion against disposable PostgreSQL. The developer-managed Compose database is not automatically migrated: run the documented commands against `AUTH_DATABASE_URL` before local account operations. Public self-service organization creation and deletion are disabled until controlled lifecycle services exist. The database enforces one membership per organization/user pair and indexes user membership lookups. Organization UI/management services, invitation delivery, project/environment ownership, RBAC and tenant authorization remain outstanding. Email verification remains disabled because no transactional sender is configured. `DATABASE_URL` remains planned API/Prisma configuration and is not read by the API. Do not interpret this setup or green CI as production readiness.

## Local application development

For Better Auth, create `apps/web/.env.local` from `apps/web/.env.example`, generate a unique secret with `openssl rand -base64 32`, and align `AUTH_DATABASE_URL` with the local PostgreSQL credentials in the root `.env`. After exporting the four Better Auth variables from that file in your local shell, run `pnpm --filter @feature-flags/web auth:migrate`, then `pnpm --filter @feature-flags/web auth:apply-organization-constraints`, and finally `pnpm --filter @feature-flags/web auth:check-schema`. This migrates and verifies the local `auth` schema; CI migrations run only against disposable PostgreSQL and do not change your local data. For the API, create `apps/api/.env` from `apps/api/.env.example`; set `DATABASE_URL` to the local PostgreSQL database with `?schema=public`, keep `AUTH_JWT_ISSUER` equal to `BETTER_AUTH_URL`, `AUTH_JWKS_URL` equal to `<BETTER_AUTH_URL>/api/auth/jwks`, and `AUTH_JWT_AUDIENCE` identical in both services. After the Better Auth schema/constraint commands above, run `pnpm --filter @feature-flags/api db:generate` and `pnpm --filter @feature-flags/api db:migrate:deploy` to apply the project migration. Prisma manages `public.project` only; it references Better Auth's canonical `auth.organization.id` and restricts organization deletion while projects exist.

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

ORG-001 merged in [PR #14](https://github.com/armanpreet-singh/feature-flags-platform/pull/14) as `c91844788a75cb5a93854b2525cba2e479d008d0`; final PR CI [#44580513369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44580513369) and post-merge `main` CI [#44581217975](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44581217975) passed. ORG-002 is implemented in [PR #15](https://github.com/armanpreet-singh/feature-flags-platform/pull/15); its initial complete CI run [#44587363814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44587363814) passed on the code head. Final docs PR CI and merge verification are pending. The next planned task is **ORG-003 — Add environments under projects** (pending explicit approval). ORG-001 establishes Better Auth's organization and membership tables as canonical in the `auth` schema; ORG-002 adds `public.project` with an FK to `auth.organization.id`. Project service methods are organization-scoped, but no HTTP controller or membership authorization is exposed in this chunk. Transactional email and mandatory verification also remain outstanding.
