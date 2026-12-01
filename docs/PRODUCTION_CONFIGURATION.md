# Production Configuration and Secret Management

Last reviewed: 2026-12-01

## Status and boundary

The current go/no-go decision is recorded in [Production Release Readiness Assessment](RELEASE_READINESS.md). Do not treat a configured environment profile or passing CI as release approval.

This document records the production configuration contract (DEPLOY-001), migration/backup/recovery runbook (DEPLOY-003), and selected Render/Neon deployment target (DEPLOY-004). The target architecture and candidate Blueprint are described in [Production Deployment Target](DEPLOYMENT_TARGET.md). Provider selection does **not** mean resources have been provisioned: there is no production Render Blueprint sync, Neon production database, production domain, protected secret set or migration job. The DEPLOY-006 [Production Release Readiness Assessment](RELEASE_READINESS.md) records a BLOCKED decision and the evidence required to change it. This document does not add secret values, run migrations, or deploy services.

The checked-in `render.yaml` currently defines a **development** environment only. The Neon database referenced by the service examples is the development project. Neither is a production target. Do not copy its development hostnames, credentials, region, or database into a production environment.

The current system has two independently started applications:

- **Web:** Next.js App Router and Better Auth. Better Auth uses PostgreSQL/Kysely and owns identity, session, organization, membership, invitation and JWKS records in schema `auth`.
- **API:** NestJS/Fastify. Prisma with `@prisma/adapter-pg` owns product-domain records in schema `public`; the API verifies Better Auth EdDSA/JWKS management tokens.

The services may use the same PostgreSQL database while retaining distinct schemas and migration owners. The external web origin is the canonical authentication issuer. The API needs to reach that origin's JWKS endpoint over HTTPS.

## Environment separation

Use separate, independently generated configuration and secrets for local development, hosted development, staging (if created), and production. Never promote a populated development `.env` file or development secret value into production.

| Context | Configuration source | Database policy | Purpose |
|---|---|---|---|
| Local development | Ignored `apps/web/.env.local`, `apps/api/.env`, and root `.env` for optional Compose PostgreSQL | Development Neon or loopback-only disposable local PostgreSQL | Developer workstation only |
| CI | Workflow-scoped dummy values and disposable PostgreSQL 18.7 | Ephemeral CI service; never Neon | Tests and builds; no live email |
| Hosted development | Protected development service variables; current development-only `render.yaml` | Neon development branch | Shared integration environment |
| Production | A future provider's protected production environment/secret facility | A separately created and reviewed production database | Not yet provisioned or selected |

Set `NODE_ENV=production` for hosted web and API runtime. Use the repository-pinned Node.js `26.13.1` toolchain for builds and runtime. Allow the hosting platform to provide the web/API `PORT`; do not bake a port into a container image. The API defaults to port 4000 when `PORT` is absent and listens on `0.0.0.0` for container ingress. The web start command also binds Next.js to `0.0.0.0`.

## Web service configuration

| Variable | Required use | Sensitivity and rules |
|---|---|---|
| `NODE_ENV` | Hosted runtime | Set to `production`; Better Auth requires an HTTPS base URL in this mode. |
| `BETTER_AUTH_SECRET` | Better Auth runtime | Secret. Generate a unique value per environment with `openssl rand -base64 32`; the application requires at least 32 characters and has no insecure fallback. |
| `BETTER_AUTH_URL` | Better Auth runtime and same-origin checks | Non-secret canonical origin, e.g. `https://auth.example.com`. HTTPS only in production; origin only, with no path, query, user-info or fragment. |
| `AUTH_DATABASE_URL` | Better Auth runtime pool | Secret-bearing PostgreSQL URI. Use the provider's TLS-enabled pooled/runtime endpoint. This application connection owns schema `auth`. |
| `AUTH_JWT_AUDIENCE` | Better Auth JWT issuer | Non-secret exact audience string; use the same value in the API service. Current default/configuration convention is `feature-flags-api`. |
| `FEATURE_FLAGS_API_URL` | Server-side dashboard API client | Non-secret API origin, HTTPS in production. Do not rename it to `NEXT_PUBLIC_*`; management bearer tokens are obtained and sent by server-side web code only. |
| `ORGANIZATION_INVITATION_EMAIL_MODE` | Optional invitation/verification delivery | Set `disabled` until a verified sender and secret are configured. Use `resend` only for live delivery. `stub` is for CI, not production. |
| `RESEND_API_KEY` | Required only when email mode is `resend` | Secret. Store in the web service's protected secret facility, never in Git or a browser bundle. |
| `RESEND_FROM_EMAIL` | Required only when email mode is `resend` | Configuration, not a secret. Use a sender identity verified by the email provider. |

The web application's authentication configuration is evaluated server-side. Keep all Better Auth and database values on the web service; no secret belongs in a client component, public build variable, browser bundle, URL query, or application log.

## API service configuration

| Variable | Required use | Sensitivity and rules |
|---|---|---|
| `NODE_ENV` | Hosted runtime | Set to `production`; issuer and JWKS URLs are required to use HTTPS. |
| `PORT` | API listener | Platform-provided integer from 1–65535; defaults to 4000. API binds to `0.0.0.0`. |
| `DATABASE_URL` | API Prisma runtime | Secret-bearing PostgreSQL URI for product queries in schema `public`. Use the provider's TLS-enabled pooled/runtime endpoint and preserve `schema=public`. |
| `AUTH_JWT_ISSUER` | API JWT verifier | Non-secret HTTPS origin exactly equal to `BETTER_AUTH_URL`. |
| `AUTH_JWKS_URL` | API JWT verifier | Non-secret HTTPS URL exactly `<BETTER_AUTH_URL>/api/auth/jwks`; same origin as the issuer. |
| `AUTH_JWT_AUDIENCE` | API JWT verifier | Non-secret exact string equal to the web service's audience. Issuer and verifier must not drift. |
| `API_LOG_LEVEL` | Fastify/Pino logs | Optional; defaults to `info`. Use `info` or `warn` for normal production operation; structured JSON is written to stdout. |
| `API_METRICS_ENABLED` | Optional Prometheus endpoint | Keep `false` unless a trusted scraper and network policy exist. Metrics are disabled by default and `GET /metrics` is not registered when disabled. |
| `API_METRICS_TOKEN` | Required only when metrics are enabled | Secret. Must match the 32–256 character allowlist; generate an independent high-entropy token. Restrict ingress to trusted scrapers even though the endpoint also checks Bearer authentication. |
| `ANALYTICS_SUBJECT_HMAC_SECRET` | Optional subject-level analytics attribution | Secret. Generate an independent value of at least 32 characters (for example, `openssl rand -hex 32`). Do not reuse the Better Auth secret, JWT/JWKS material, database password, or metrics token. When unset, aggregate-only events remain available; events containing `subjectKey` are rejected. |

The API validates its required settings at startup and reports invalid variable names without echoing values. `FEATURE_FLAGS_API_URL` is checked by the web dashboard client when it makes a server-side API request; it must be present and valid before the dashboard is used.

## Database connections and release-time configuration

The four PostgreSQL URL variables have different consumers and must not be interchanged:

| Variable | Consumer | Connection type | Long-running runtime? |
|---|---|---|---|
| `DATABASE_URL` | API Prisma adapter | Pooled/runtime | Yes, API |
| `AUTH_DATABASE_URL` | Web Better Auth Kysely/pg pool | Pooled/runtime | Yes, web |
| `DIRECT_URL` | Prisma CLI and `apps/api/tooling/migrate-deploy.mjs` | Direct/unpooled | No; migration/build tooling only |
| `AUTH_DATABASE_URL_DIRECT` | Better Auth CLI and organization-constraint script | Direct/unpooled | No; schema tooling only |

Use provider-issued PostgreSQL URLs with TLS enabled; preserve the provider's TLS parameters and percent-encode reserved characters in credentials. A pooled hostname (Neon host includes `-pooler`) is for runtime application connections. Use the matching direct/unpooled endpoint for schema operations. Do not put credentials in command-line arguments, source files, CI logs, generated artifacts or support tickets.

The current development templates use the same database owner role in their example URLs. That is a development convenience, not a reviewed least-privilege production role design. Before production exposure, provision and test dedicated application and migration principals with the minimum grants required by each schema and migration. The repository does not yet provision those roles or include a production grants script; do not invent a role name and assume its privileges.

Apply schema changes through one controlled, serialized release/migration task—not independently from every web/API replica and not as an unreviewed side effect of a routine build. The required order is:

1. Run `pnpm --filter @feature-flags/web auth:migrate` against the intended database/schema.
2. Run `pnpm --filter @feature-flags/web auth:apply-organization-constraints`.
3. Run `pnpm --filter @feature-flags/web auth:check-schema` as a read-only verification.
4. Run `pnpm --filter @feature-flags/api db:generate`.
5. Run `pnpm --filter @feature-flags/api db:migrate:deploy`. This invokes Prisma migration deploy through the direct `DIRECT_URL`, then creates or repairs the OBS-004 rollup index with PostgreSQL `CREATE INDEX CONCURRENTLY` outside the Prisma migration transaction.

The release task therefore needs `AUTH_DATABASE_URL_DIRECT` and `DIRECT_URL` while running schema tooling. Grant those values only to the controlled task that needs them; the web/API runtime processes do not read them at request time. The current development Render Blueprint runs migration commands from its API build command and exposes direct URLs to that development service. Treat that as the existing development workflow, not as the production release pattern. DEPLOY-003 defines the provider-neutral release procedure above. Render is selected for application hosting under DEPLOY-004; the provider-specific one-shot migration job, Neon production database, least-privilege roles, protected secrets and release sequencing remain unprovisioned.

## DEPLOY-003 — Migration, backup and recovery runbook

This is a provider-neutral procedure for a future, explicitly approved production release. It is not an instruction to run migrations now. No production database, backup policy, hosting provider, production migration job or recovery target is currently provisioned or verified.

### Release ownership and approval

- Run schema changes from one controlled, one-shot release task using the exact reviewed repository commit and pinned toolchain (Node.js 26.13.1 and pnpm 12.21.0).
- Serialize the entire migration sequence for a database. Do not allow web/API replicas, parallel deployment builds or two operators to run schema changes concurrently. Prisma's migration lock and the rollup-index advisory lock protect their respective operations; they do not replace a release-wide single-run gate across Better Auth, its custom constraints and Prisma.
- Keep schema operations out of production web/API image builds and application startup. The current Render Blueprint invokes migrations from the API build command only for the development environment; it is not the production release pattern.
- Require a reviewed change record identifying the commit, application image versions, migration files/Better Auth version, expected locks or long-running operations, backup/restore point, operator, independent approver, verification steps and recovery decision. Stop when any item is unknown.
- Exercise the same committed migration sequence against disposable PostgreSQL 18.7 in CI and against a production-like staging database before production. CI's disposable database is evidence for the migration scripts, not a backup, restore rehearsal or production compatibility test.

### Pre-migration checks

1. Confirm the target using the provider console and a read-only connection. Verify the expected environment, database, PostgreSQL version, schemas and migration identity; never infer the target from a branch name or a copied connection string. A safe identity query is:

   ```sql
   SELECT current_database() AS database_name,
          current_user AS migration_role,
          current_setting('server_version') AS server_version;
   ```

2. Confirm that the release task has the direct/unpooled `AUTH_DATABASE_URL_DIRECT` and `DIRECT_URL` values, the required Better Auth configuration, and only the permissions needed to migrate schemas `auth` and `public`. Do not use a pooled runtime URL for production DDL. Keep these credentials in the provider's protected one-shot job environment; do not put them in shell arguments, logs, artifacts or Git.
3. Review the complete SQL and schema diff, not only the Prisma model diff. Confirm the Better Auth CLI remains pinned to runtime version `1.7.25`, inspect the custom `apps/web/migrations/0001_organization_membership_constraints.sql`, and inspect every pending file under `apps/api/prisma/migrations/`. Check for table rewrites, constraint validation, index builds, lock duration, data backfills and application-version compatibility.
4. Check the current migration state and known preconditions. For example, the organization-membership unique constraint cannot be created if duplicate pairs already exist:

   ```sql
   SELECT COUNT(*) AS duplicate_membership_groups
   FROM (
     SELECT "organizationId", "userId"
     FROM auth."member"
     GROUP BY "organizationId", "userId"
     HAVING COUNT(*) > 1
   ) AS duplicates;
   ```

   A non-zero result is a stop condition. Resolve duplicates through a separately reviewed, tenant-safe data repair; do not delete membership rows ad hoc during a release. Use `pnpm --filter @feature-flags/api exec prisma migrate status --config ./prisma.config.ts` to inspect Prisma's pending/applied state before changing `public`.
5. Verify a current, database-wide backup or point-in-time recovery point that covers both `auth` and `public` at one consistent timestamp. Record its provider identifier, timestamp, retention and owner. A backup that covers only one schema is insufficient because product rows reference Better Auth organization records.
6. Confirm that the recovery point can be restored to an isolated database and that the restore can be validated before relying on it. Establish the release's recovery point objective (RPO) and recovery time objective (RTO) with the service owner. If no usable recovery point or tested restore path exists, do not begin a production migration.

### Supported migration sequence

Execute the following steps once, from the reviewed repository root, in order. Stop on the first non-zero exit code; do not continue to later schema steps or deploy the new application version.

1. Apply Better Auth's schema using the repository wrapper and pinned CLI:

   ```sh
   pnpm --filter @feature-flags/web auth:migrate
   ```

   In the CLI wrapper, `AUTH_DATABASE_URL_DIRECT` is mapped to the Better Auth CLI's `AUTH_DATABASE_URL` so schema DDL uses the direct connection.

2. Apply the repository-owned organization membership constraint migration:

   ```sh
   pnpm --filter @feature-flags/web auth:apply-organization-constraints
   ```

   This script runs its SQL inside a transaction. The SQL checks for the named unique constraint and creates the user lookup index with `IF NOT EXISTS`. It is repeatable after a successful application, but it can fail when existing duplicate memberships violate the unique constraint.

3. Verify the Better Auth schema without changing it:

   ```sh
   pnpm --filter @feature-flags/web auth:check-schema
   ```

4. Generate the Prisma Client from the checked-in schema and pinned generator:

   ```sh
   pnpm --filter @feature-flags/api db:generate
   ```

   Client generation is a build step, not a database migration.

5. Apply the pending product migrations and the separately managed rollup index:

   ```sh
   pnpm --filter @feature-flags/api db:migrate:deploy
   ```

   This repository command first runs Prisma `migrate deploy` against `DIRECT_URL`, then validates or creates `public.analytics_event_rollup_occurred_idx` using `CREATE INDEX CONCURRENTLY` outside Prisma's migration transaction. The index step uses a PostgreSQL advisory lock and checks that the existing index is valid, ready and has the expected definition.

The migration task must complete all five steps successfully before deploying application images that depend on the new schema. Do not copy direct migration credentials into long-running web or API services.

### Post-migration verification and application release

- Run `auth:check-schema` again and confirm Prisma reports no pending migrations with the read-only `prisma migrate status` command above.
- Verify that the organization membership constraint and lookup index exist; verify that `analytics_event_rollup_occurred_idx` is valid and ready. Review the migration task's exit status and sanitized logs. Do not publish connection strings, user rows or raw credentials as release evidence.
- Verify database readiness through `GET /health/ready`, public JWKS retrieval, a controlled Better Auth session/sign-in check, management JWT verification and a known-good SDK evaluation using an approved test organization/environment. Use pre-created test identities and credentials; do not exercise destructive operations or expose tokens in logs.
- Deploy only an application image whose code is compatible with the resulting schema. Observe API/web health, authentication, evaluation and error/latency signals through the release window. Record the deployed image digests and the migration commit.
- Prefer an expand-and-contract sequence for changes that could break older application versions: add nullable columns/tables/indexes or compatible constraints first; deploy code that can operate with both old and new shapes; backfill in a bounded, resumable and observable job; switch reads/writes; verify; and remove obsolete columns or constraints in a later, separate release after all old code is gone. Do not combine a destructive contract migration with the first application release that stops using the old shape.

### Failure handling and rollback policy

The repository does not provide general down-migrations for Better Auth or Prisma. Treat applied schema migrations as forward-only unless a particular change has an independently reviewed and tested reversal. Never edit an already-applied migration file to make a deployed database appear current.

| Failure point | Required response |
|---|---|
| Target identity, backup, compatibility or precondition check fails | Stop before DDL. Correct the release record or environment and repeat preflight. |
| Better Auth migration fails or its outcome is uncertain | Stop the sequence. Inspect the actual `auth` schema and Better Auth migration state with the database owner. Do not drop auth tables, delete migration records or assume an automatic down-migration exists. Prepare a reviewed forward repair or restore plan before retrying. |
| Organization constraint step fails | The script wraps the constraint/index statements in a transaction, so the step is all-or-nothing. Check the duplicate-membership query and actual constraint state; remediate data only through a reviewed migration, then rerun the idempotent script. |
| Prisma migration fails | Do not deploy the new app. Preserve the failed migration name and sanitized error, inspect Prisma migration status and actual schema state with the database owner, and choose a reviewed forward repair or recovery. Do not hand-edit `_prisma_migrations` or mark a migration applied/rolled back unless Prisma's documented recovery procedure is selected after the database state is proven. |
| Prisma completes but the concurrent rollup-index step fails | Treat the Prisma migrations as already applied. Inspect index validity and the database error, correct the underlying resource/permission/lock issue, then rerun the supported `db:migrate:deploy` wrapper. Its index step is designed to detect and replace an invalid concurrent-build remnant under its advisory lock; do not reverse the completed Prisma migration just because the wrapper's final step failed. |
| Application deployment fails after a successful additive migration | Revert to the previous application image only when that image is known to be compatible with the expanded schema. Leave additive schema objects in place and investigate; do not automatically run destructive reverse SQL. |
| Data corruption or an incompatible destructive change cannot be repaired safely with a forward migration | Use the approved database restore/cutover plan only after comparing the data-loss window against the RPO. Restore the whole database—including both `auth` and `public`—to a consistent point, preferably into a new isolated target first. Validate the restore, authentication, tenant integrity and evaluation before redirecting services. Coordinate write suspension and the connection/secret cutover with the service owner. |

Application rollback and database rollback are separate decisions. Re-deploying an old application image does not undo schema changes. Prefer a forward-only corrective migration for additive or data-preserving changes. A snapshot/PITR restore is a last resort because it can discard legitimate writes made after the restore point.

Never use `prisma migrate reset`, `prisma db push`, manual table drops, ad hoc edits to migration history, or a guessed reverse SQL script as a production rollback. Any exceptional migration-resolution command requires a reviewed recovery record proving the exact database state and explicit database-owner approval.

### Release record and stop conditions

Retain, without secret values: the source commit and image digests; list of Better Auth and Prisma migrations; target database identifier; backup/restore-point identifier and timestamp; operator and approver; start/end time and command outcomes; index validity result; health/auth/evaluation smoke outcomes; any failure and repair; and the final application version.

Production remains blocked until the selected Render and Neon resources, least-privilege roles, protected migration job, database-wide backup/restore policy, and operator-tested recovery path are provisioned and verified. This procedure defines the required controls; it does not certify that those controls currently exist.

## DEPLOY-004 — Selected application and database providers

Render is selected for the two production application services in Singapore. Neon is selected for a separate production PostgreSQL project in Singapore. See [Production Deployment Target](DEPLOYMENT_TARGET.md) and DEC-089 for the service topology and configuration contract.

The checked-in candidate is `render.production.yaml`; it is separate from the development-only `render.yaml`. It disables automatic deployment, uses the existing non-root Docker images and checks API database readiness. Its database and public origin inputs remain manual/protected. The API issuer is bound to the web service's configured `BETTER_AUTH_URL`; the API now derives `AUTH_JWKS_URL` from the issuer if the explicit value is omitted.

No Render Blueprint has been created, synced or approved. No Neon production resource, production domain, database role, backup policy, secret or migration job has been created. Do not approve a Blueprint sync until the plan, recurring cost, separate production database, role grants, database-wide backup/restore and DEPLOY-003 migration record have been reviewed. Keep direct migration URLs out of long-running services.

## DEPLOY-005 — Operational monitoring, error investigation and database recovery

The operational policy and procedure live in [Production Operations Runbook](OPERATIONS_RUNBOOK.md), linked from the [production deployment target](DEPLOYMENT_TARGET.md), with machine-checked thresholds and Neon backup parameters in `ops/production-operations-policy.json`.

A scheduled GitHub Actions workflow probes the public web origin, API liveness and API database readiness every 15 minutes after `PRODUCTION_WEB_URL` and `PRODUCTION_API_URL` are set as repository variables. It uses no auth token or customer data. It remains dormant while production origins are absent.

Render provides the application log explorer, service metrics and configurable email/Slack notifications for failed deploys and unhealthy services. Configure the workspace notification destination and **Only failure notifications** before production; this is a dashboard setting, not a checked-in Blueprint value. The API's Pino logger correlates events using `x-request-id` while excluding request bodies, headers, query strings and raw exception stacks. Dedicated Sentry/exception grouping and durable external log export remain unconfigured and are explicit release gates.

Neon production backup target: paid Launch or higher, seven days of PITR history, daily scheduled snapshots retained 30 days, a named snapshot before each schema-changing release, and a quarterly restore drill into a new branch without automatic finalization. Scheduled snapshots are unavailable on Neon Free; the observed development project is Free and has no snapshot schedule. No schedule, snapshot or project setting has been changed by DEPLOY-005.

Production remains blocked until the monitoring origins and failure notifications are tested, the Neon policy is applied and verified on the production branch, and a restore drill records an approved recovery objective. A separately administered cross-provider backup copy remains to be selected and tested.

## Secret generation, storage and rotation

- Generate each environment's secrets independently with a cryptographically secure generator. Never copy development/CI values to staging or production.
- Store secrets in the selected provider's protected environment/secret facility. Limit who can read/change them; grant runtime services only the values they consume. Render is the selected application host, but its production environment/secret group is not provisioned or configured.
- Keep populated `.env*` files ignored. Never commit, paste into pull requests/chat, place in `NEXT_PUBLIC_*`, bake into image layers/build arguments, write to artifacts, or include in logs. Review staged files before every commit; Git ignore does not protect a previously tracked file.
- Keep secrets separate by purpose. `BETTER_AUTH_SECRET`, PostgreSQL passwords, Resend API keys, `API_METRICS_TOKEN`, `ANALYTICS_SUBJECT_HMAC_SECRET` and SDK evaluation credentials are not interchangeable.
- Rotate a database credential by creating/reviewing the replacement database principal, updating the corresponding runtime and/or direct URLs in the protected store, restarting/redeploying dependent services or migration jobs, verifying health and a real authenticated request, then revoking the old principal. Because the development templates currently reuse one owner role across all four URLs, a production role split must be designed and tested before relying on independent runtime/migration rotation.
- Rotate `RESEND_API_KEY` by creating a replacement key in the provider, updating the web service secret, verifying a controlled delivery from the verified sender, then revoking the previous key. Keep email mode `disabled` until this check passes.
- Rotate `API_METRICS_TOKEN` by coordinating the scraper and API secret update. Keep metrics disabled or ingress blocked while the change is incomplete.
- Rotating `BETTER_AUTH_SECRET` affects Better Auth's cookie/session cryptographic boundary; plan for affected users to authenticate again and verify sign-in, sign-out and session behavior. Do not confuse this secret with the EdDSA JWT signing keys: the JWT plugin exposes persisted keys through JWKS. Key rollover requires its own tested overlap procedure; do not manually edit JWKS records.
- Do not rotate `ANALYTICS_SUBJECT_HMAC_SECRET` as routine housekeeping. Changing it derives different pseudonymous subject IDs and breaks cross-period subject linkage. There is no key-version/dual-key migration in the current implementation; a compromise requires a deliberate continuity/data-governance plan.
- Evaluation credentials are environment-scoped bearer secrets. Only their SHA-256 digests are stored; plaintext is issued once. Rotate by issuing a replacement, deploying it to every consumer, verifying traffic, then revoking the old credential. Automatic expiry/scheduled rotation is not implemented.

## Network, ingress and runtime controls

- Terminate public traffic with HTTPS for both web and API; use the canonical externally visible web origin for `BETTER_AUTH_URL`, `AUTH_JWT_ISSUER` and `AUTH_JWKS_URL`.
- Allow web-to-API calls over the API's HTTPS origin. The web server attaches the short-lived management JWT server-side, disables caching and rejects redirects. Do not put management tokens in browser storage or expose them through client-side environment variables.
- Restrict database ingress to the application and controlled migration networks/identities. Restrict direct/unpooled database credentials further than pooled runtime credentials.
- Keep `/metrics` disabled or reachable only from a trusted scraper network. The metric series are process-local, reset on restart, and must be collected per replica; they do not by themselves provide durable monitoring or alerting.
- Keep `/health` available for liveness and use `/health/ready` for database readiness checks. Neither endpoint is a deployment certification.
- Use platform logs as structured stdout/stderr. Never dump process environments, connection strings, Authorization headers, raw request bodies, tokens or exception details into logs.

## Production preflight checklist

Before creating a production environment, record and review:

- [ ] Render production project and Singapore service plan/cost, service names, canonical web/API domains and TLS/ingress ownership.
- [ ] A production database/project and branch, PostgreSQL version, TLS policy, network allowlist, backup/restore owner and tested recovery path.
- [ ] Separate runtime/migration database principals and tested minimum grants for `auth` and `public`.
- [ ] Unique protected secrets/configuration for web runtime, API runtime and the one-shot migration task.
- [ ] Exact origin/audience parity: `BETTER_AUTH_URL = AUTH_JWT_ISSUER`; `AUTH_JWKS_URL = BETTER_AUTH_URL + /api/auth/jwks`; identical `AUTH_JWT_AUDIENCE` in web/API.
- [ ] Verified Resend sender and secret before setting email mode to `resend`; otherwise leave delivery `disabled`.
- [ ] An explicit decision to keep metrics disabled or a restricted scraper path with independent token management.
- [ ] A serialized migration/release plan with schema diff review, backup, forward/rollback strategy and operator approval.
- [ ] Post-deploy checks for web sign-in/session, public JWKS retrieval, protected API authentication, tenant isolation, SDK evaluation, email delivery (if enabled), `/health` and `/health/ready`.
- [ ] An owner and tested procedure for secret rotation, credential revocation, incident response and recovery.

**Not a production-readiness claim:** satisfying the environment-variable checklist alone does not close DEPLOY-004 through DEPLOY-006, the security posture residual risks, provider backup/restore validation, alerting, or independent security review. No production service or database is configured by this document.

## References

- [Environment variable register and local setup](ENVIRONMENT_VARIABLES.md)
- [Security posture and residual risks](SECURITY_POSTURE.md)
- [Analytics subject pseudonymization contract](ANALYTICS_API.md)
- [Development roadmap](DEVELOPMENT_ROADMAP.md)
- [Architecture decisions](DECISIONS.md), especially DEC-013, DEC-041, DEC-078, DEC-084 and DEC-087
