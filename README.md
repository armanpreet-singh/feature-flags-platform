# Feature Flags & Experimentation Platform

A full-stack feature flag management and experimentation platform inspired by LaunchDarkly. The intended product will let teams manage flags across organizations, projects and environments; evaluate flags through an API and TypeScript SDK; roll out changes progressively; define targeting; and run experiments.

## Project status

**FOUND-001 through FOUND-007 and AUTH-001 through AUTH-002 complete.** The Node.js/pnpm workspace, shared strict TypeScript baseline, local PostgreSQL development service, minimal Next.js web app, NestJS/Fastify API scaffold and persistent application CI are committed.

The workspace pins Node.js 26.13.1 and pnpm 12.21.0. The root strictness smoke project continues to use TypeScript 7.0.2; each app uses the compatibility alias @typescript/typescript6@6.0.2 and its tsc6 executable. Both app compiler configs extend the shared strict base but use framework-specific module settings.

- **Web:** Next.js 16.4.6 App Router with React 19.3.1.
- **API:** NestJS 12.5.1 with the Fastify adapter, a minimal GET /health route and Zod-backed PORT validation at startup.
- **CI:** .github/workflows/ci.yml verifies the pinned toolchain, frozen install, root and app typechecks, both production builds, API configuration and live HTTP smoke checks, and Docker Compose configuration.

The web app now has an initial Better Auth server configuration and `/api/auth/[...all]` handler, with PostgreSQL auth storage configured for a separate `auth` schema. AUTH-003 adds the shared `ApplicationPrincipal` contract and a server-only resolver that maps a validated Better Auth cookie session to that contract; `subject` is the Better Auth user ID. The auth tables have not yet been migrated; no registration/login UI, email delivery, NestJS token verification/guard, organization flows or tenant authorization are implemented. `DATABASE_URL` remains the planned API/Prisma connection and is not read by the API. Do not interpret the setup or green CI as production readiness.

## Local application development

For the initial Better Auth server configuration, create `apps/web/.env.local` from `apps/web/.env.example`, generate a unique secret with `openssl rand -base64 32`, and align `AUTH_DATABASE_URL` with the local PostgreSQL credentials in the root `.env`. The auth schema/tables still require the separate, planned database-migration step; this setup is not yet a usable sign-up flow.

Prerequisites: Node.js 26.13.1, pnpm 12.21.0, and (for the local database) Docker Engine with the Docker Compose plugin.

~~~sh
pnpm install --frozen-lockfile

# Optional local API port setting. The safe example contains no credentials.
cp apps/api/.env.example apps/api/.env

# Run each application in its own terminal.
pnpm dev:web
pnpm dev:api
~~~

The web app listens on http://127.0.0.1:3000; the API listens on http://127.0.0.1:4000 and exposes GET /health. The API defaults to port 4000 when no PORT is set. A local apps/api/.env file is optional and Git-ignored.

## Verification commands

~~~sh
pnpm typecheck
pnpm build
pnpm smoke
~~~

Run pnpm build before pnpm smoke. The smoke command checks default/valid/invalid API port parsing and starts both built applications to verify the API health response and web homepage. It is a scaffold smoke check, not a replacement for future unit, integration or browser tests.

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

The next planned task is **AUTH-004 — Implement the API session/token verification boundary** (pending explicit approval). Better Auth is selected; the shared application-principal contract and web session resolver are in place, while database migration, sign-in UI, email delivery, NestJS JWT/JWKS verification, protected routes and tenant authorization remain incomplete.
