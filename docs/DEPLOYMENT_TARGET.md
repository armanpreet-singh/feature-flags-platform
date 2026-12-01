# Production Deployment Target

Last reviewed: 2026-12-01

Operational monitoring and recovery procedures are maintained in [Operations Runbook](OPERATIONS_RUNBOOK.md). The evidence-based go/no-go decision is maintained in [Production Release Readiness Assessment](RELEASE_READINESS.md).

## Decision and current state

**Application hosting target: Render. Database target: a separate Neon PostgreSQL production project.** Deploy the Next.js/Better Auth web app and NestJS/Fastify API as independent Docker web services in Render's Singapore region. Keep PostgreSQL on Neon in Singapore, using separate production database resources and credentials from development.

The provider choice is an architecture decision, not a claim that production infrastructure exists. The connected Render workspace currently contains the two development services for this repository, both on the Free plan, and no Render Postgres instance. Read-only Neon project inspection found the platform's development project but no production project for this platform. No production service, Neon production project/branch, production domain, database role, backup policy, secret set, or release job was found/provisioned in this work. Do not reuse the development Neon project or its credentials as production.

The production candidate uses Render's paid `starter` service plan for each application service. Re-check plan availability and current pricing in the Render plan before approval; CI and this file do not authorize recurring spend. Scale only from measured resource use and an approved budget.

## Render production Blueprint

The separate `render.production.yaml` is the declarative production candidate. The existing `render.yaml` remains development-only and is not changed by this chunk.

| Resource | Proposed configuration |
|---|---|
| Render project/environment | `feature-flags-platform-production` / `production` |
| API | `feature-flags-api-prod`, Docker from `apps/api/Dockerfile`, repository-root build context |
| Web | `feature-flags-web-prod`, Docker from `apps/web/Dockerfile`, repository-root build context |
| Region | Singapore for both services |
| Instance plan | Render `starter` for each service; confirm current price/capacity before approval |
| API health | `/health/ready` (database readiness) |
| Web health | `/` (homepage HTTP check) |
| Automatic deployment | Disabled (`autoDeployTrigger: off`); production releases require an operator-controlled action |
| Runtime | Node.js 26.13.1 in the checked-in non-root Docker images |

The blueprint creates only the two web services. It deliberately does not create a database, migration job, cron, metrics service, or email provider. The API is checked for database readiness, so it must not be approved/deployed until the separate production Neon database is configured and the reviewed DEPLOY-003 migration sequence is complete.

## Production database and identity

Provision a **new Neon production project** in Singapore, separate from `feature-flags-platform-dev`. It must use a PostgreSQL major compatible with the checked-in migration/CI baseline (currently PostgreSQL 18.7). Keep Better Auth `auth` and Prisma `public` in the same database so their organization foreign-key relationship and database-wide backup/restore boundary are preserved.

Create and test distinct least-privilege runtime and migration database roles before application startup. The runtime web role owns only the Better Auth operations it needs in `auth`; the API runtime role uses only required product access in `public`; the one-shot migration role receives the schema DDL permissions required by the reviewed DEPLOY-003 sequence. The repository does not yet contain a reviewed production grants script; role names and grants must not be guessed.

Use pooled Neon connection strings for the long-running services:
- Web `AUTH_DATABASE_URL` — pooled Better Auth connection.
- API `DATABASE_URL` — pooled Prisma connection.

Use direct/unpooled Neon URLs only in the protected, serialized migration task:
- `AUTH_DATABASE_URL_DIRECT`
- `DIRECT_URL`

Never add the direct URLs to the web/API runtime service groups or their image build arguments. Do not run migrations from the API image build or service startup.

## Manual service configuration

The Blueprint intentionally declares secret-bearing values as manual inputs (`sync: false`) and generates the Better Auth cookie secret at the host. Before the first production deployment, configure the following in Render's protected production environment:

| Service | Variable | Source / rule |
|---|---|---|
| Web | `BETTER_AUTH_SECRET` | Render-generated high-entropy secret; rotate only under the documented session-impact procedure |
| Web | `BETTER_AUTH_URL` | Canonical HTTPS public web origin, with no path/query/fragment; use the final approved Render or custom domain |
| Web | `AUTH_DATABASE_URL` | Neon pooled URI for the dedicated production database and `auth` schema |
| Web | `AUTH_JWT_AUDIENCE` | Shared group value `feature-flags-api` |
| Web | `FEATURE_FLAGS_API_URL` | Canonical HTTPS API origin; server-side only, never `NEXT_PUBLIC_*` |
| API | `DATABASE_URL` | Neon pooled URI for the same production database and `public` schema |
| API | `AUTH_JWT_ISSUER` | Resolved from the web service's `BETTER_AUTH_URL` |
| API | `AUTH_JWT_AUDIENCE` | Same shared group value as web |
| API | `AUTH_JWKS_URL` | Optional; API derives `/api/auth/jwks` from the validated issuer origin when omitted |
| API | `API_METRICS_ENABLED` | Kept `false` until a trusted scraper and ingress path are approved |

Set `BETTER_AUTH_URL` and `FEATURE_FLAGS_API_URL` only after Render has assigned the final service origins or a custom domain has been approved. They must be HTTPS. The API issuer is bound to the web service value, avoiding an independently drifted origin. The API derives the JWKS route from that issuer, so a duplicate public URL does not need to be stored.

Keep invitation delivery disabled until a verified sender and protected Resend key are configured. Keep subject HMAC attribution optional unless the separate HMAC secret and continuity policy have been approved. Do not enable metrics without a trusted scraper ingress.

## Release and approval gates

This chunk records the target and checks in a non-automatic candidate Blueprint. It does not create or sync a Render Blueprint, provision Neon, request domains, configure values, migrate databases, or deploy services.

Before approving a future Render Blueprint sync:
1. Review the plan and confirm exactly two Singapore Docker web services, their paid plan/cost, and no unintended resource adoption or database creation.
2. Provision and verify the separate Neon production database, version, TLS, network access, backup/PITR and isolated restore procedure.
3. Establish distinct runtime/migration roles and protected environment values. Keep all direct URLs exclusively in the migration job.
4. Complete and approve the DEPLOY-003 backup, migration and recovery preflight. Apply schema changes only through its serialized one-shot procedure.
5. Configure and verify canonical HTTPS web/API origins, issuer/audience/JWKS parity, sign-in/session, tenant isolation, API readiness and SDK evaluation before directing production traffic.
6. Keep auto-deploy disabled and promote an explicitly reviewed image/commit only after CI and release checks pass.

DEPLOY-005 defines the monitoring and recovery operating model. DEPLOY-006's current assessment is **BLOCKED** until every listed production gate has timestamped evidence and explicit human approval. A paid hosting plan, passing CI, or a reviewed Blueprint alone is not a production-readiness claim.
