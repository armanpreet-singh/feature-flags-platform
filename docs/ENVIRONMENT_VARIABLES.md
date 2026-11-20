# Environment Variables and Secret Handling

Last updated: 2026-11-20

## Current state

The repository has a Next.js web app and NestJS/Fastify API. Better Auth owns identity, organization, membership and invitation records in dedicated schema `auth`; the API uses Prisma ORM 7.10.1 for product tables in `public`. ORG-002 creates `public.project` with an FK to `auth.organization.id`; ORG-003 adds `public.environment` with an FK to `public.project.id`. ORG-006 reuses Better Auth's existing invitation/member schema and adds Resend delivery settings without a migration or dependency. CI verifies schema, product lifecycle and invitation behavior against disposable PostgreSQL 18.7. The developer Compose database is not automatically migrated; operators must apply Better Auth schema/constraints and then Prisma project/environment migrations.

The root [`.env.example`](../.env.example) is the safe local development template used by [`docker-compose.yml`](../docker-compose.yml). Copy it to a Git-ignored root `.env` file and replace the development-only password placeholder before starting PostgreSQL. The API has a separate safe template at [`apps/api/.env.example`](../apps/api/.env.example); copy it to `apps/api/.env` when running the API locally, and set `DATABASE_URL` for the `public` schema. Neither template contains credentials.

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
| `POSTGRES_PORT` | Local Docker Compose | Optional; defaults to `5432` | Non-secret | Host loopback port mapped to container port `5432`. Update `DATABASE_URL` when changing it. |
| `DATABASE_URL` | API / Prisma 7 | Required by API startup and Prisma CLI | Secret-bearing: contains database credentials | PostgreSQL connection URI for `public` product-domain tables. For a host-running API use `127.0.0.1` (or `localhost`), database `feature_flags` and `?schema=public`. Use `postgres` as hostname only for an API container on the same Compose network. Percent-encode reserved characters in URI credentials. |
| `BETTER_AUTH_SECRET` | Web / Better Auth | Required by auth server configuration | Secret | Generate a unique value with `openssl rand -base64 32`; minimum 32 characters; no insecure fallback. Never expose to browser code. |
| `BETTER_AUTH_URL` | Web / Better Auth | Required by auth server configuration | Non-secret | Absolute origin (`http` or `https`); production requires HTTPS. Must match the externally visible auth origin used by the API/JWKS verifier. |
| `AUTH_DATABASE_URL` | Web / Better Auth | Required by auth server configuration | Secret-bearing | PostgreSQL connection URI for the Better Auth Kysely/pg pool. Local template uses the same PostgreSQL service as Compose but does not reuse the API's planned `DATABASE_URL` variable. |
| `AUTH_JWT_AUDIENCE` | Web / Better Auth JWT plugin and API verifier | Required by both services | Non-secret | One exact audience string; configure the same value in the web and API environments. |
| `AUTH_JWT_ISSUER` | API / Better Auth JWT verifier | Required by API startup | Non-secret | Origin-only URL matching `BETTER_AUTH_URL`; production requires HTTPS. |
| `AUTH_JWKS_URL` | API / Better Auth JWT verifier | Required by API startup | Non-secret | Absolute URL to the same-origin `/api/auth/jwks` endpoint; production requires HTTPS. |
| `PORT` | API application | Optional; defaults to `4000` | Non-secret | Integer from `1` through `65535`; parsed at API startup by Zod. API listens on `127.0.0.1`. |
| `ORGANIZATION_INVITATION_EMAIL_MODE` | Web / Better Auth email sender | Optional; defaults to `disabled` when no Resend sender configuration is present | Non-secret | `disabled`, `resend` or `stub`. Set `resend` explicitly for live delivery. `stub` is for CI only and is rejected for production outside CI. |
| `RESEND_API_KEY` | Web / Resend email sender | Required only when email mode is `resend` | Secret | Resend API key. Store only in an ignored local file or protected deployment secret manager; never commit it or expose it to browser code. |
| `RESEND_FROM_EMAIL` | Web / Resend email sender | Required only when email mode is `resend` | Non-secret configuration | Valid sender email, optionally `Product Name <sender@verified-domain>`. Verify the sender domain/address in Resend before enabling delivery. |

The Compose service requires `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD`; `POSTGRES_PORT` defaults to `5432`. The API consumes `DATABASE_URL` for Prisma-owned `public` tables. The web auth module consumes `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_DATABASE_URL` and `AUTH_JWT_AUDIENCE`. The API consumes `DATABASE_URL`, `PORT`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL`. ORG-006 adds web-only `ORGANIZATION_INVITATION_EMAIL_MODE`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL`; invitation and invitation-verification messages share the Resend adapter. CI explicitly selects `stub` and does not contact Resend.

## Invitation and verification email delivery

The checked-in `apps/web/.env.example` explicitly sets `ORGANIZATION_INVITATION_EMAIL_MODE=disabled` and leaves the Resend key/sender empty. To send invitations or verification links, set mode to `resend`, configure `RESEND_API_KEY`, and use a sender address whose domain is verified in Resend. Keep the key in an ignored local file or protected deployment secret manager; never commit it or expose it through `NEXT_PUBLIC_*`. CI uses a deterministic `stub` sender and sends no external email. Failed invitation delivery cancels the pending invitation. Built-in invitation re-send is deliberately rejected until equivalent delivery-success guarding and compensation are implemented. Invitations expire after seven days and acceptance requires the verified invited recipient.

## Local PostgreSQL lifecycle

Prerequisites: Docker Engine and the Docker Compose plugin.

1. Create the local environment file from the checked-in template:

   ```sh
   cp .env.example .env
   ```

   Replace `POSTGRES_PASSWORD` with a password used only for this local database. Keep `DATABASE_URL` synchronized with the same username, password, database and host port. If the password contains URI-reserved characters, percent-encode it in `DATABASE_URL`.

2. Validate the resolved Compose configuration and start the database:

   ```sh
   docker compose -f docker-compose.yml config --quiet
   docker compose -f docker-compose.yml up --detach --wait
   docker compose -f docker-compose.yml ps
   ```

   Wait mode returns only after the PostgreSQL health check succeeds. The service binds to `127.0.0.1`, so the development database port is not published on external network interfaces.

3. Check readiness and execute a real SQL query:

   ```sh
   docker compose -f docker-compose.yml exec postgres sh -c 'pg_isready --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"'
   docker compose -f docker-compose.yml exec -T postgres sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" psql --host 127.0.0.1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --no-psqlrc --tuples-only --no-align --command "SELECT 1;"'
   ```

   The SQL command should print `1`. A host-running API can use the `DATABASE_URL` value in `.env` (default host `localhost`, port `5432`).

4. Inspect database output when troubleshooting:

   ```sh
   docker compose -f docker-compose.yml logs postgres
   ```

5. Stop containers but keep database files in the named volume:

   ```sh
   docker compose -f docker-compose.yml down
   ```

   Starting again with `up --detach --wait` reuses the same volume and preserves data.

6. **Destructive reset:** remove the containers and the named database volume only when you intentionally want to delete all local database data:

   ```sh
   docker compose -f docker-compose.yml down --volumes
   ```

   The next startup creates a new database using the current `POSTGRES_*` initialization values. Changing `POSTGRES_PASSWORD` in `.env` alone does not rotate the password in an existing database volume; use SQL to change a role password or intentionally reset the local volume.

The Compose file pins the PostgreSQL 18.7 Bookworm image and stores data in the named `postgres_data` volume at `/var/lib/postgresql`. The PostgreSQL 18 Docker Official Image moved its declared volume/PGDATA layout to this parent path; do not change it to the pre-18 `/var/lib/postgresql/data` path without revisiting the image documentation. GitHub Actions run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502) verified Compose configuration, container health, authenticated `SELECT 1`, the loopback-only host port and persistence of a database row across container recreation.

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

The API implementation uses Zod in `apps/api/src/config/environment.ts` to validate `DATABASE_URL`, `PORT`, `AUTH_JWT_ISSUER`, `AUTH_JWT_AUDIENCE` and `AUTH_JWKS_URL` once before Nest starts listening. The API verifier consumes the configured JWKS URL and validates EdDSA signature, issuer, audience, expiration and required subject/time claims. The web app's `apps/web/lib/auth-environment.ts` validates the four Better Auth variables without echoing supplied values; it requires HTTPS for a production auth origin and a 32-character minimum secret. The auth module imports `server-only`, so the secret and database connection remain on the server. The API `PrismaService` consumes the validated `DATABASE_URL` through `PrismaPg`; Prisma CLI commands load it from `apps/api/.env` through `prisma.config.ts`.

## Local Better Auth configuration

1. Start PostgreSQL using the root `.env` instructions above.
2. Copy `apps/web/.env.example` to `apps/web/.env.local`.
3. Replace the Better Auth secret placeholder with a fresh value from `openssl rand -base64 32`.
4. Set the password in `AUTH_DATABASE_URL` to match the local PostgreSQL password, percent-encoding URI-reserved characters.
5. Keep `BETTER_AUTH_URL` aligned with the exact externally visible web origin and set the stable `AUTH_JWT_AUDIENCE` value.
6. Copy `apps/api/.env.example` to `apps/api/.env`. Set `DATABASE_URL` to the Compose PostgreSQL host URL with `?schema=public`. Set `AUTH_JWT_ISSUER` to the same origin as `BETTER_AUTH_URL`, `AUTH_JWKS_URL` to `<origin>/api/auth/jwks`, and `AUTH_JWT_AUDIENCE` to exactly the same audience configured in the web environment. The API parser enforces the expected JWKS path, shared origin and HTTPS for production.

The Better Auth server, `/sign-in`, `/sign-up` and cookie-session-protected `/profile` are configured. AUTH-006 adds the pinned CLI migration and read-only schema check; AUTH-008 extends CI through profile rendering, sign-out and session revocation against disposable PostgreSQL 18.7. The developer-managed Compose database remains separate and must be migrated explicitly with the Better Auth and Prisma commands below before local account/project operations can complete. Never commit the populated `.env.local` file.


## Local project schema migration

After the Better Auth migration and membership-constraint migration above, create or update `apps/api/.env` from `apps/api/.env.example` and set `DATABASE_URL` to the same local PostgreSQL instance with `?schema=public`. Then run:

```sh
pnpm --filter @feature-flags/api db:generate
pnpm --filter @feature-flags/api db:migrate:deploy
```

Prisma 7 manages `public.project` and `public.environment`; `db:migrate:deploy` applies both checked-in product migrations. The project migration expects Better Auth's `auth.organization` table to exist first. The environment migration expects `public.project` to exist. Project slugs are unique per organization; environment keys are unique per project. Both ownership FKs use `ON DELETE RESTRICT`. CI applies these migrations only to its disposable PostgreSQL service.

## Local Better Auth schema migration

The Better Auth configuration and CLI share `apps/web/lib/auth-config.ts`. Both scripts use the application’s pinned Better Auth 1.7.25 runtime schema and explicitly select PostgreSQL schema `auth`; the CLI package is pinned to the matching `auth@1.7.25` release. The migrator is the built-in Kysely PostgreSQL migrator, so no separately maintained SQL file can drift from plugin schema. The JWT plugin’s `jwks` table is included because the same configured Better Auth instance is loaded by the CLI.

After starting PostgreSQL and populating `apps/web/.env.local`, expose the four Better Auth variables to the command shell (source the file using your normal local secret-handling process; do not commit it). Then run:

```sh
pnpm --filter @feature-flags/web auth:migrate
pnpm --filter @feature-flags/web auth:apply-organization-constraints
pnpm --filter @feature-flags/web auth:check-schema
pnpm --filter @feature-flags/api db:generate
pnpm --filter @feature-flags/api db:migrate:deploy
```

`AUTH_DATABASE_URL` must identify the intended database and a role allowed to create schema `auth` and its tables. The migration command uses `database.schemaName` to target only `auth`, creating that schema if necessary; it does not target the application’s future `public` domain schema. The schema-check command reads the configured Better Auth schema and does not modify it. The Prisma deploy command applies the checked-in `public.project` migration and expects Better Auth's `auth.organization` table to exist first. Never point either migration at production without an independently reviewed deployment/backup procedure. The CI migration runs only against a disposable service container and does not modify a developer or production database.
## Adding a variable in a future chunk

When a service needs a new variable, update that service's example file and this register in the same change. The API-local safe template is `apps/api/.env.example`; copy it to the ignored `apps/api/.env` for local use. Record its owner, purpose, required/optional status, sensitivity, format, safe local placeholder and validation rule. Add an appropriate test for missing, malformed and valid values when runtime validation is implemented. Keep real developer and production values out of Git.
