# Feature Flags Platform

[![CI](https://github.com/armanpreet-singh/feature-flags-platform/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/armanpreet-singh/feature-flags-platform/actions/workflows/ci.yml)
[![Security scanning](https://github.com/armanpreet-singh/feature-flags-platform/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/armanpreet-singh/feature-flags-platform/actions/workflows/security.yml)
[![Node.js](https://img.shields.io/badge/Node.js-26.13.1-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-12.21.0-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)

A multi-tenant feature flag and experimentation platform built as a TypeScript monorepo. It brings together organization-aware flag management, server-side evaluation, percentage rollouts, attribute targeting, environment-scoped credentials, real-time refresh, analytics, audit history and experiment reporting.

**Project status:** active development. Core application capabilities and automated verification are in place; production hosting and operational readiness remain outstanding.

## What it includes

- **Organizations and access control:** organization membership, projects, environments and role-based authorization.
- **Authentication:** Better Auth email/password registration with mandatory one-hour email verification before sign-in, one-hour single-use password recovery with active-session revocation, EdDSA management JWTs and API-side JWKS verification.
- **Feature flags:** project-scoped flag lifecycle, soft archival and independent per-environment configuration.
- **Evaluation engine:** authenticated Boolean evaluation, deterministic percentage rollouts, ordered targeting rules and reusable segments.
- **Environment-scoped credentials:** separate `ff_eval_` credentials for evaluation and event ingestion.
- **TypeScript SDK + React bindings:** authenticated server-side evaluation, bounded in-memory caching, typed errors, timeout/cancellation, SSE refresh subscriptions and credential-safe React provider/hooks via an application-owned server evaluator.
- **Analytics:** idempotent evaluation/exposure ingestion, optional subject pseudonymization, daily rollups and environment-scoped statistics.
- **Experimentation:** deterministic variant allocation, exposure/conversion events and descriptive reports with statistical-readiness diagnostics.
- **Governance:** tenant-scoped audit events and owner-configurable quorum approvals for flag configuration changes, with durable distinct-person votes.
- **Operations and security automation:** structured logs, request correlation, liveness/readiness endpoints, optional protected Prometheus metrics, an allow-listed read-only operator dashboard, Docker image verification, CodeQL source analysis and workspace dependency auditing.

## Architecture

```text
Browser
  |
  v
Next.js web app + Better Auth
  |  server-side management JWT
  v
NestJS API + Fastify <------ TypeScript SDK
  |                           evaluation + SSE
  v
PostgreSQL
  |-- auth schema: Better Auth identity and organizations
  `-- public schema: product, evaluation and analytics data
```

The web and API are independently run services. Better Auth uses PostgreSQL/Kysely and owns identity, sessions, organizations and memberships in the `auth` schema. The API uses Prisma with the PostgreSQL adapter for product data in the `public` schema. The schemas can share a PostgreSQL instance while retaining separate migration ownership.

Management requests use Better Auth-issued EdDSA JWTs. Evaluation and analytics ingestion use a separate `ff_eval_` credential bound to one environment. The API derives authorization and environment scope from verified identity or credentials rather than trusting caller-supplied scope selectors.

## Technology stack

| Area | Technology |
| --- | --- |
| Runtime and package manager | Node.js 26.13.1, pnpm 12.21.0 |
| Language | TypeScript |
| Web | Next.js 16, React 19 |
| Authentication | Better Auth, PostgreSQL/Kysely, EdDSA/JWKS |
| API | NestJS 12, Fastify |
| Persistence | PostgreSQL, Prisma 7, `@prisma/adapter-pg` |
| SDK | TypeScript, Fetch API, Server-Sent Events |
| Validation | Zod and shared runtime contracts |
| CI and testing | GitHub Actions, Node.js test runner, PostgreSQL 18.7, Biome lint gate, Chromium lifecycle regression and Playwright Chromium/Firefox/WebKit smokes |
| Containers | Docker multi-stage builds |

## Getting started

### Prerequisites

- Node.js **26.13.1**
- pnpm **12.21.0**
- Docker Engine and Docker Compose for the optional local PostgreSQL setup

Install dependencies:

```sh
pnpm install --frozen-lockfile
```

### 1. Start local PostgreSQL

The Compose file starts PostgreSQL only; it does not start the applications.

```sh
cp .env.example .env
```

Set a local-only `POSTGRES_PASSWORD` in `.env`, then run:

```sh
docker compose -f docker-compose.yml up --detach --wait
```

The database binds to loopback and persists in a named Docker volume.

### 2. Configure the applications

Create local environment files:

```sh
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
```

Replace the template database URLs with connections to a PostgreSQL database you control. For local Compose, use the local database credentials for both runtime and direct/schema-operation URLs.

Set these web variables:

- `BETTER_AUTH_SECRET` — generate a unique value with `openssl rand -base64 32`.
- `BETTER_AUTH_URL=http://127.0.0.1:3000`
- `AUTH_DATABASE_URL` and `AUTH_DATABASE_URL_DIRECT`
- `AUTH_JWT_AUDIENCE=feature-flags-api`
- `FEATURE_FLAGS_API_URL=http://127.0.0.1:4000`
- `ORGANIZATION_INVITATION_EMAIL_MODE=resend` with a verified sender and protected Resend key for registration, verification, password recovery and invitation email delivery

Set these API variables:

- `DATABASE_URL` and `DIRECT_URL`
- `AUTH_JWT_ISSUER=http://127.0.0.1:3000`
- `AUTH_JWKS_URL=http://127.0.0.1:3000/api/auth/jwks`
- `AUTH_JWT_AUDIENCE=feature-flags-api`

Keep the issuer, JWKS origin and audience consistent between services. Never commit populated environment files or expose secrets to browser code.

See [Environment Variables](docs/ENVIRONMENT_VARIABLES.md) for the complete reference and [Production Configuration](docs/PRODUCTION_CONFIGURATION.md) for the production configuration contract.

### 3. Initialize the schema

Run the Better Auth schema and integrity commands before the Prisma product migrations. Use a development database you control:

```sh
pnpm --filter @feature-flags/web auth:migrate
pnpm --filter @feature-flags/web auth:apply-organization-constraints
pnpm --filter @feature-flags/web auth:check-schema
pnpm --filter @feature-flags/api db:generate
pnpm --filter @feature-flags/api db:migrate:deploy
```

This order is required because the product schema references the canonical Better Auth organization table.

### 4. Run the applications

Start the web app and API in separate terminals:

```sh
pnpm dev:web
```

```sh
pnpm dev:api
```

Default local origins:

- Web: [http://127.0.0.1:3000](http://127.0.0.1:3000)
- API: [http://127.0.0.1:4000](http://127.0.0.1:4000)
- Liveness: [http://127.0.0.1:4000/health](http://127.0.0.1:4000/health)
- Readiness: [http://127.0.0.1:4000/health/ready](http://127.0.0.1:4000/health/ready)

## Verification and containers

The root workspace provides:

```sh
pnpm lint
pnpm typecheck
pnpm build
pnpm test:sdk
pnpm smoke
```

Run `pnpm lint`, `pnpm typecheck`, and `pnpm build` before `pnpm smoke`. The lint command uses the exact-pinned Biome 2.6.10 CLI with recommended rules, the formatter disabled, and `.gitignore` support. It checks repository JavaScript and TypeScript sources; CI runs it as a blocking pull-request and `main` check. A narrow rule exception preserves intentional control-character validation regexes, and the React hook-factory rule is explicitly suppressed only on test-local hook components. Existing warning-level style diagnostics remain advisory; formatting changes are not part of this gate. CI then provisions disposable PostgreSQL and runs API, authentication, authorization, audit, evaluation, analytics, experiment, security and application integration suites. The dependency-free Chromium journey exercises authenticated project/flag creation, metadata edits, archive and archived-key retention, plus owner/admin policy boundaries, requester cancellation without configuration mutation and independent approval before configuration is applied. A separate exact-pinned Playwright 1.65.2 smoke checks signed-out route protection, registration/sign-in and the authenticated profile in Chromium, Firefox and WebKit. The deeper approval and management lifecycle journey remains Chromium-only; the three-engine smoke is not full cross-browser lifecycle or visual certification.

Build the web and API images from the repository root:

```sh
docker build -f apps/api/Dockerfile -t feature-flags-api .
docker build -f apps/web/Dockerfile -t feature-flags-web .
```

The web image uses Next.js standalone output. Both runtime images run as the unprivileged `node` user and include HTTP health checks. Supply runtime configuration and secrets when starting containers; never bake production secrets into image layers or Docker build arguments.

## Documentation

| Document | Contents |
| --- | --- |
| [SDK API and Node.js quickstart](docs/SDK_API.md) | SDK usage, evaluation, credentials, caching and refresh subscriptions |
| [Analytics API](docs/ANALYTICS_API.md) | Event ingestion, idempotency, privacy and daily aggregation |
| [Project architecture](docs/PROJECT_ARCHITECTURE.md) | Application boundaries and persistence ownership |
| [Security posture](docs/SECURITY_POSTURE.md) | Verified controls, residual risks and release gates |
| [Production configuration](docs/PRODUCTION_CONFIGURATION.md) | Runtime configuration, database access and secret management |
| [Production deployment target](docs/DEPLOYMENT_TARGET.md) | Selected Render/Neon provider topology and provisioning gates |
| [Operations runbook](docs/OPERATIONS_RUNBOOK.md) | Synthetic monitoring, service logs/metrics, Neon backup policy and recovery drills |
| [Production release readiness](docs/RELEASE_READINESS.md) | Evidence-based go/no-go decision, blocking gates and required production proof |
| [Environment variables](docs/ENVIRONMENT_VARIABLES.md) | Variable reference and local setup |
| [Development roadmap](docs/DEVELOPMENT_ROADMAP.md) | Implementation phases and planned work |
| [Known issues](docs/KNOWN_ISSUES.md) | Current limitations and risks |
| [Architecture decisions](docs/DECISIONS.md) | Accepted engineering decisions |

## Security and current limitations

Security controls are implemented and tested, but this is not an independent security certification or a production-readiness guarantee.

- Evaluation credentials are returned once and stored as SHA-256 digests. They do not currently expire automatically; rotate by issuing a replacement, deploying it, and revoking the previous credential.
- Rate limits, active SSE connection tracking and HTTP metrics are process-local, not shared across multiple API replicas.
- Prometheus metrics are disabled by default and require a bearer token when enabled.
- Experiment reports are descriptive and include readiness diagnostics; they do not claim statistical significance when assignment assumptions cannot be established.
- Account, password-reset, invitation and verification emails use the server-side Resend adapter. Configure `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` before allowing real sign-ups; otherwise delivery remains disabled and unverified users cannot sign in. CI uses the deterministic `stub` sender and sends no external email.
- The checked-in `render.yaml` remains development-only. Render has been selected for production application hosting and Neon for a separate production database. A 15-minute synthetic monitor and a Neon backup policy are checked in, but production origins/resources, notifications, external exception tracking, scheduled snapshots, restore drills and cross-provider backups are not yet configured. The DEPLOY-006 [release-readiness assessment](docs/RELEASE_READINESS.md) remains **BLOCKED** until all production gates are verified and explicitly approved.

The TypeScript SDK and React bindings are private workspace packages and are not published to npm. See [Security Posture](docs/SECURITY_POSTURE.md) and the [development roadmap](docs/DEVELOPMENT_ROADMAP.md) for remaining work.

## Contributing

Contributions are welcome. Before opening a pull request:

1. Review the relevant architecture and security documentation.
2. Keep changes focused and preserve tenant, credential and environment boundaries.
3. Add or update tests with behavior changes.
4. Run the relevant checks and include verification details in the pull request.
5. Never commit real credentials, populated environment files or production data.

## License

This project is proprietary and all rights are reserved. See the [Proprietary Software License](LICENSE). No general permission is granted to copy, modify, redistribute, republish, commercialize, or present the project's original code as your own. Public access does not make this project open source. GitHub users may still view and fork public repositories through GitHub's built-in functionality under its Terms of Service; this license does not purport to revoke those platform-level permissions. Third-party dependencies and materials remain subject to their own licenses.
