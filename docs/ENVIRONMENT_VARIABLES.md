# Environment Variables and Secret Handling

Last updated: 2026-11-28

## Current state

The repository has a Next.js web app and NestJS/Fastify API. The default development database is Neon project `feature-flags-platform-dev` (ID `hidden-rice-94345029`), AWS Singapore (`aws-ap-southeast-1`), PostgreSQL 18.7, branch `main`, database `feature_flags`. Better Auth owns identity, organization, membership and invitation records in schema `auth` through native Kysely/PostgreSQL persistence. Prisma ORM 7.10.1 owns API product tables in schema `public` and remains the selected product-domain ORM. Runtime uses pooled Neon URLs; schema operations use direct/unpooled URLs. CI continues to use disposable PostgreSQL 18.7 and never connects to Neon.

The API template [`apps/api/.env.example`](../apps/api/.env.example) and web template [`apps/web/.env.example`](../apps/web/.env.example) contain placeholder Neon connection URLs for the dedicated development project. Copy them to the ignored service-local files and replace the password with the value from Neon Console **Connect**. The root [`.env.example`](../.env.example) is only for the optional local Docker Compose PostgreSQL fallback. No real database password is stored in Git.

## Naming and ownership

- Use `UPPER_SNAKE_CASE` for environment-variable names.
- Keep each variable owned by the service that consumes it. Avoid one ambiguous variable whose meaning differs between the web app, API and tooling.
- Document each variable with its owning service, purpose, whether it is required, whether it is sensitive, its accepted format and when it becomes active.
- Keep provider variables owned by the selected provider's consuming service. Better Auth's server-only variables are owned by `apps/web`; never expose them through `NEXT_PUBLIC_*`.
- Keep service-specific configuration close to the service. When applications are scaffolded, give each service a checked-in `.env.example` containing placeholders for only the variables that service needs.

## Current variable register

| Variable | Owner | Status | Sensitivity | Format / notes |
|---|---|---|---|---|
| `POSTGRES_DB` | Local Docker Compose / PostgreSQL initialization | Active for local database setup | Non-secret | Database name; default `feature_flags`. |
| `POSTGRES_USER` | Local Docker Compose / PostgreSQL initialization | Active for local database setup | Non-secret | Initial database role; default `feature_flags`. |
| `POSTGRES_PASSWORD` | Local Docker Compose / PostgreSQL initialization | Active for local database setup | Secret | Local-only password; replace the example placeholder. It initializes a new data directory and does not rotate an already-initialized database role password. |
| `POSTGRES_PORT` | Optional local Docker Compose fallback | Optional; defaults to `5432` | Non-secret | Host loopback port mapped to container port `5432`; not needed when using Neon. |
| `DATABASE_URL` | API / Prisma 7 runtime | Required by API startup | Secret-bearing: contains database credentials | Pooled PostgreSQL URI for `public` product-domain queries. For Neon, hostname must include `-pooler`; keep `?schema=public` and TLS parameters. Percent-encode reserved characters in URI credentials. |
| `DIRECT_URL` | API / Prisma 7 CLI | Required by Prisma CLI commands loading `prisma.config.ts` | Secret-bearing: contains database credentials | Direct/unpooled PostgreSQL URI for Prisma migrations and schema operations. Hostname must not include `-pooler`. The CLI reads this variable; runtime Prisma adapter continues to consume `DATABASE_URL`. |
| `BETTER_AUTH_SECRET` | Web / Better Auth | Required by auth server configuration | Secret | Generate a unique value with `openssl rand -base64 32`; minimum 32 characters; no insecure fallback. Never expose to browser code. |
| `BETTER_AUTH_URL` | Web / Better Auth | Required by auth server configuration | Non-secret | Absolute origin (`http` or `https`); production requires HTTPS. Must match the externally visible auth origin used by the API/JWKS verifier. |
| `AUTH_DATABASE_URL` | Web / Better Auth runtime | Required by auth server configuration | Secret-bearing | Pooled PostgreSQL URI for the Better Auth Kysely/pg pool. For Neon, use the pooled hostname containing `-pooler`. |
| `AUTH_DATABASE_URL_DIRECT` | Web / Better Auth CLI and constraints | Required for Neon schema operations; optional for local PostgreSQL fallback | Secret-bearing | Direct/unpooled PostgreSQL URI. `auth:migrate`, `auth:check-schema` and `auth:apply-organization-constraints` prefer this URL; the CLI falls back to `AUTH_DATABASE_URL` for local non-pooled PostgreSQL. |
| `AUTH_JWT_AUDIENCE` | Web / Better Auth JWT plugin and API verifier | Required by both services | Non-secret | One exact audience string; configure the same value in the web and API environments. |
| `AUTH_JWT_ISSUER` | API / Better Auth JWT verifier | Required by API startup | Non-secret | Origin-only URL matching `BETTER_AUTH_URL`; production requires HTTPS. |
| `AUTH_JWKS_URL` | API / Better Auth JWT verifier | Optional; derived from required `AUTH_JWT_ISSUER` when omitted | Non-secret | When supplied, absolute URL to the same-origin `/api/auth/jwks` endpoint; production requires HTTPS. The API validates the issuer origin and derives the JWKS path if this variable is absent. |
| `PORT` | API application | Optional; defaults to `4000` | Non-secret | Integer from `1` through `65535`; parsed at API startup by Zod. API binds to `0.0.0.0` for hosted/container ingress; local development is reached through the configured local port. |
| `API_LOG_LEVEL` | API / Fastify Pino request logger | Optional; defaults to `info` | Non-secret | One of `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. Fastify emits structured JSON request logs to stdout. Request serializers omit query strings, headers and bodies; error serializers replace raw messages with a fixed generic message and blank the stack. |
| `ORGANIZATION_INVITATION_EMAIL_MODE` | Web / Better Auth account verification, password recovery and invitation email sender | Optional; defaults to `disabled` when no Resend sender configuration is present | Non-secret | `disabled`, `resend` or `stub`. Set `resend` explicitly for live delivery. `stub` is allowed only on loopback development/test servers started with the supported `pnpm dev`/`pnpm start` wrappers (do not invoke Next.js directly or override `--hostname`); production permits it only in isolated GitHub Actions with `CI=true`, `GITHUB_ACTIONS=true`, runner metadata (`GITHUB_RUN_ID`, `GITHUB_WORKFLOW`, `GITHUB_JOB`, `RUNNER_NAME`) and `ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED=true`. |
| `RESEND_API_KEY` | Web / Resend email sender | Required only when email mode is `resend` | Secret | Resend API key. Store only in an ignored local file or protected deployment secret manager; never commit it or expose it to browser code. |
| `RESEND_FROM_EMAIL` | Web / Resend email sender | Required only when email mode is `resend` | Non-secret configuration | Valid sender email, optionally `Product Name <sender@verified-domain>`. Verify the sender domain/address in Resend before enabling delivery. |
| `ORGANIZATION_INVITATION_RESEND_SINGLE_INSTANCE_CONFIRMED` | Web / invitation resend route | Required to enable real Resend in every runtime | Non-secret confirmation | Set `true` only when exactly one web instance serves resend traffic; process-local quotas/receipts are not shared across replicas. It is an operator attestation, not automatic topology detection. |
| `ORGANIZATION_INVITATION_RESEND_PREAUTH_RATE_LIMIT_CONFIRMED` | Web / invitation resend route | Required to enable real Resend in every runtime | Non-secret confirmation | Set `true` only after a trusted ingress/WAF applies per-IP/request throttling before Next.js body parsing and session lookup. The application has no local pre-auth/IP limiter; this confirmation is also required for real Resend mode in development/test. |
| `ORGANIZATION_INVITATION_RESEND_INGRESS_TOKEN` | Trusted ingress and Web / invitation resend route | Required for real Resend route in every runtime | Secret | Generate exactly 32 cryptographically random bytes with a CSPRNG and hex-encode them as 64 characters (for example, `openssl rand -hex 32`). Startup validates the 64-character hexadecimal format but cannot prove the token's entropy; do not use repeated, sequential or human-chosen values. Configure the ingress to strip any client-supplied `x-organization-invitation-resend-ingress` header and inject this secret value. The app rejects real-resend requests without the matching header before reading the body or resolving a session. Keep it out of browser code and never log it. |
| `ORGANIZATION_INVITATION_RESEND_LIFETIME_POLICY_CONFIRMED` | Web / invitation resend route | Required to enable real Resend resend in every runtime | Non-secret confirmation | Confirms the current no-cumulative-lifetime-cap policy; repeated authorized resends can keep a pending invitation alive indefinitely. |
| `ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED` | Web / invitation resend route | CI only; default false | Non-secret test confirmation | Set only by the GitHub Actions smoke workflow together with `CI=true`, `GITHUB_ACTIONS=true` and stub mode. Never set on hosting. |
| `FEATURE_FLAGS_API_URL` | Web / server-side dashboard API client | Required when using the FLAG-006 dashboard | Non-secret | API origin only, e.g. `https://feature-flags-api-dev-qskg.onrender.com`; no path, query, credentials or fragment. HTTPS is required in production. Never prefix with `NEXT_PUBLIC_`. |
| `PLATFORM_OPERATOR_USER_IDS` | Web / `/operations` access control | Optional; empty disables the page | Sensitive configuration | Comma-separated exact Better Auth user IDs (maximum 50; each 1–256 characters, no internal whitespace or control characters; ordinary spaces around separators are trimmed). Only listed signed-in users are allowed. This is a platform-operator allowlist, not an organization role; malformed configuration fails closed. Keep server-side and never use `NEXT_PUBLIC_`. |
| `OPS_DASHBOARD_API_METRICS_TOKEN` | Web / server-side `/metrics` scrape | Optional | Secret | Copy the exact API `API_METRICS_TOKEN` only when API metrics are enabled. Keep in the web secret store; it is sent only from the web server to the API and never to the browser. Never prefix with `NEXT_PUBLIC_`. |
| `NODE_ENV` | Web and API runtime | Platform-provided; hosted services must use `production` | Non-secret | Activates HTTPS-only auth-origin validation and production behavior such as rejecting invitation email `stub` mode. |
| `API_METRICS_ENABLED` | API runtime | Optional; defaults to `false` | Non-secret | Exact string `true` or `false`. Keep false until a trusted scraper/network path is configured. |
| `API_METRICS_TOKEN` | API metrics endpoint | Required only when metrics are enabled | Secret | 32–256 characters from the allowlisted base64url/safe-token alphabet. Generate independently; never reuse another secret. |
| `ANALYTICS_SUBJECT_HMAC_SECRET` | API analytics ingestion | Optional | Secret | 32–512 characters; independently generated. Required only for events carrying `subjectKey`; changing it changes subject pseudonyms and breaks linkage across the rotation boundary. |


Neon runtime values are `DATABASE_URL` (Prisma API) and `AUTH_DATABASE_URL` (Better Auth web). Direct schema-operation values are `DIRECT_URL` (Prisma CLI) and `AUTH_DATABASE_URL_DIRECT` (Better Auth CLI and organization-constraint script). The Prisma product variables are the current runtime and migration configuration, not transitional settings. The project uses the same Neon database for both services but keeps database schemas and migration owners separate. The optional Compose service requires `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD`; `POSTGRES_PORT` defaults to `5432`. The API also consumes `PORT`, `API_LOG_LEVEL`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL`. API request logs are structured JSON written to stdout; the `x-request-id` response header echoes an accepted bounded diagnostic ID or a server-generated UUID. The web consumes `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_JWT_AUDIENCE`, `ORGANIZATION_INVITATION_EMAIL_MODE`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `FEATURE_FLAGS_API_URL` for server-side dashboard-to-API calls. CI explicitly selects `stub` and sets `ORGANIZATION_INVITATION_RESEND_CI_STUB_CONFIRMED=true` only in its isolated GitHub Actions smoke step; it does not contact Resend. Real resend in every runtime requires a single-instance confirmation, trusted-ingress per-IP throttling confirmation, `ORGANIZATION_INVITATION_RESEND_INGRESS_TOKEN` and invitation-lifetime confirmation; the application verifies the injected ingress header and rejects non-loopback dev/test stub origins.

## Account, invitation and verification email delivery

The checked-in `apps/web/.env.example` explicitly sets `ORGANIZATION_INVITATION_EMAIL_MODE=disabled` and leaves the Resend key/sender empty. Better Auth now requires email verification before issuing an email/password session; password-reset requests also use this delivery adapter. To enable real account registration, verification resend, password recovery and invitation emails, set mode to `resend`, configure `RESEND_API_KEY`, and use a `RESEND_FROM_EMAIL` address whose domain is verified in Resend. Keep the key in an ignored local file or protected deployment secret manager; never commit it or expose it through `NEXT_PUBLIC_*`.

With mode `disabled`, sign-up does not send a verification message and newly created unverified accounts cannot sign in. Do not use that mode for an environment accepting real registrations. CI sets `stub` explicitly and exercises the actual verification endpoint with a test-only token against disposable PostgreSQL; no external email is sent. Verification tokens expire after one hour, and verification does not automatically create a session. Failed invitation delivery cancels the pending invitation. Built-in invitation re-send remains deliberately rejected until equivalent delivery-success guarding and compensation are implemented. Invitations expire after seven days and acceptance requires the verified invited recipient.

## Optional local PostgreSQL fallback

Neon is the default development database. Docker Compose remains available when an isolated local PostgreSQL instance is useful; it is not required for ordinary development against Neon.

1. Create the local fallback environment file:

   ```sh
   cp .env.example .env
   ```

   Replace `POSTGRES_PASSWORD` with a local-only password. Keep this service separate from the Neon development project.

2. Validate and start the fallback database:

   ```sh
   docker compose -f docker-compose.yml config --quiet
   docker compose -f docker-compose.yml up --detach --wait
   docker compose -f docker-compose.yml ps
   ```

3. To run the applications against this local database, set `DATABASE_URL`, `DIRECT_URL`, `AUTH_DATABASE_URL` and `AUTH_DATABASE_URL_DIRECT` to the same loopback PostgreSQL URI in the respective service environment files. For this local non-pooled server, the same URI can be used for runtime and direct settings.

4. Verify a real SQL connection:

   ```sh
   docker compose -f docker-compose.yml exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql --host 127.0.0.1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align --command "SELECT 1;"'
   ```

Stop while preserving data with `docker compose -f docker-compose.yml down`. To intentionally erase all local data, use `docker compose -f docker-compose.yml down --volumes`.

## Local files and Git rules

- Treat `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test` and other `.env.*` files as local-only and potentially sensitive.
- The root `.gitignore` ignores `.env` and `.env.*`, while allowing the root `.env.example` and `apps/api/.env.example` safe templates.
- Never place real credentials, tokens, passwords, private keys, customer data or production values in a checked-in example file. Use unmistakable placeholders such as `replace-with-local-password`.
- Do not create or commit a populated local `.env` file. Copy the example only into a Git-ignored local file as shown above.
- Git ignore rules prevent ordinary accidental additions; they are not a secret manager and do not protect a file that is already tracked or explicitly force-added. Review staged changes before every commit.
- Production and hosted environments must receive secrets through the deployment platform's protected environment/secret facility, not through repository files or source code.

## Validation strategy for application setup

Implement runtime validation inside each application when its entry point is introduced:

1. Create one typed configuration boundary per service (for example, an API config module and a web server config module). Read `process.env` there rather than scattering direct reads throughout business logic.
2. Parse and validate configuration once during startup, before the service begins accepting requests. The parsed configuration should expose typed values to the rest of that service.
3. Fail startup with a clear error naming the missing or invalid variable, but never print the supplied value. Do not silently continue with an empty string or an invented secret.
4. Define required versus optional variables explicitly. Defaults are appropriate only for safe, non-sensitive development conveniences; database credentials, authentication secrets, signing keys and API tokens must not have insecure fallback values.
5. Validate formats and ranges explicitly: URLs/connection strings, enumerated modes, booleans, ports and numeric limits must be parsed rather than trusted as arbitrary strings. Do not use JavaScript truthiness to parse strings such as `"false"`.
6. Keep secret values on the server. Only deliberately public, non-sensitive values may cross into browser bundles using the framework's explicit public-variable mechanism.
7. Do not log the full environment, configuration objects containing secrets, or secret values in exceptions.

The API uses Zod in `apps/api/src/config/environment.ts` to validate pooled `DATABASE_URL`, `PORT`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL` once before Nest starts listening. Direct `DIRECT_URL` is consumed only by Prisma CLI configuration. The web app's `apps/web/lib/auth-environment.ts` validates Better Auth runtime variables without echoing supplied values; it requires HTTPS for a production auth origin and a 32-character minimum secret. Better Auth runtime uses pooled `AUTH_DATABASE_URL`; CLI schema operations select `AUTH_DATABASE_URL_DIRECT` before loading the same config module. API `PrismaService` uses `@prisma/adapter-pg` and pooled `DATABASE_URL`; Prisma CLI loads direct `DIRECT_URL` from `apps/api/.env` through `prisma.config.ts`.

## Neon development database configuration

1. Open the [Neon development project](https://console.neon.tech/app/projects/hidden-rice-94345029/branches/br-dark-truth-az4hx42i) and select branch `main`, database `feature_flags`, and role `feature_flags_owner`.
2. Copy the pooled and direct strings from **Connect**. Place the pooled value (hostname includes `-pooler`) in API `DATABASE_URL` and web `AUTH_DATABASE_URL`. Place the direct value (no `-pooler`) in API `DIRECT_URL` and web `AUTH_DATABASE_URL_DIRECT`. Keep the same role and database across all four settings.
3. Copy `apps/web/.env.example` to `apps/web/.env.local`; generate a fresh `BETTER_AUTH_SECRET` with `openssl rand -base64 32`. Copy `apps/api/.env.example` to `apps/api/.env`. Set `BETTER_AUTH_URL`, `AUTH_JWT_ISSUER`, `AUTH_JWKS_URL` and `AUTH_JWT_AUDIENCE` consistently. Do not commit populated files or send database URLs in chat.
4. Expose Better Auth variables to your shell using your normal local secret-handling process. Runtime uses pooled URLs; schema changes use direct URLs.

## Apply the development schema

To bootstrap the Neon development database, check the target branch and configure both direct connections first. Run the Better Auth schema and constraints commands before the Prisma product migration commands:

```sh
pnpm --filter @feature-flags/web auth:migrate
pnpm --filter @feature-flags/web auth:apply-organization-constraints
pnpm --filter @feature-flags/web auth:check-schema
pnpm --filter @feature-flags/api db:generate
pnpm --filter @feature-flags/api db:migrate:deploy
```

The Better Auth migrator and constraint script prefer `AUTH_DATABASE_URL_DIRECT`; the migrator falls back to `AUTH_DATABASE_URL` for the optional local PostgreSQL fallback. Prisma CLI uses direct `DIRECT_URL`, while the API runtime adapter uses pooled `DATABASE_URL`. Better Auth creates/owns schema `auth`; Prisma manages product tables in `public`. The project migration expects `auth.organization` to exist first, and later product migrations depend on their parent tables.

The checked-in Prisma commands `pnpm --filter @feature-flags/api db:generate` and `pnpm --filter @feature-flags/api db:migrate:deploy` are the supported product-schema workflow. The `db:migrate:deploy` script first applies Prisma's migration history, then ensures the OBS-004 analytics timestamp index with a concurrent PostgreSQL build outside the migration transaction. Run the Better Auth `auth:migrate`, `auth:apply-organization-constraints` and `auth:check-schema` commands first, then run the two Prisma commands above. The product migration references `auth.organization`, so the Better Auth schema must exist first. This sequence was executed successfully by the Render API deployment against Neon development branch `main` on 2026-11-21. The commands remain documented for repeatable development bootstrap; do not use them against production without an independently reviewed migration, backup and recovery procedure. CI applies the same migration chains only to disposable PostgreSQL 18.7.

## Adding a variable in a future chunk

When a service needs a new variable, update that service's example file and this register in the same change. The API-local safe template is `apps/api/.env.example`; copy it to the ignored `apps/api/.env` for local use. Record its owner, purpose, required/optional status, sensitivity, format, safe local placeholder and validation rule. Add an appropriate test for missing, malformed and valid values when runtime validation is implemented. Keep real developer and production values out of Git.


## Production configuration

The register above describes the variables consumed by the checked-in code. For service-specific production profiles, direct-versus-pooled database URL ownership, release-time migration access, generation/rotation guidance and a production preflight checklist, see [Production Configuration and Secret Management](PRODUCTION_CONFIGURATION.md). The current Render blueprint is development-only; no production provider, domain, database or secret group has been configured.
