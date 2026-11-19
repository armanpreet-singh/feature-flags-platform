# Environment Variables and Secret Handling

Last updated: 2026-11-19

## Current state

The repository now has a minimal Next.js web app and NestJS/Fastify API scaffold, but no Prisma client or authentication integration. The API reads its local configuration through a Zod-backed typed boundary at startup. A local PostgreSQL 18.7 container is configured in `docker-compose.yml`; this is development infrastructure, not an application database integration.

The root [`.env.example`](../.env.example) is the safe local development template used by [`docker-compose.yml`](../docker-compose.yml). Copy it to a Git-ignored root `.env` file and replace the development-only password placeholder before starting PostgreSQL. The API has a separate safe template at [`apps/api/.env.example`](../apps/api/.env.example); copy it to `apps/api/.env` only when you need a local API port override. Neither template contains credentials.

## Naming and ownership

- Use `UPPER_SNAKE_CASE` for environment-variable names.
- Keep each variable owned by the service that consumes it. Avoid one ambiguous variable whose meaning differs between the web app, API and tooling.
- Document each variable with its owning service, purpose, whether it is required, whether it is sensitive, its accepted format and when it becomes active.
- Do not add variables for undecided infrastructure or integrations. In particular, provider-specific authentication variables remain undefined until Clerk or Better Auth is selected.
- Keep service-specific configuration close to the service. When applications are scaffolded, give each service a checked-in `.env.example` containing placeholders for only the variables that service needs.

## Current variable register

| Variable | Owner | Status | Sensitivity | Format / notes |
|---|---|---|---|---|
| `POSTGRES_DB` | Local Docker Compose / PostgreSQL initialization | Active for local database setup | Non-secret | Database name; default `feature_flags`. |
| `POSTGRES_USER` | Local Docker Compose / PostgreSQL initialization | Active for local database setup | Non-secret | Initial database role; default `feature_flags`. |
| `POSTGRES_PASSWORD` | Local Docker Compose / PostgreSQL initialization | Active for local database setup | Secret | Local-only password; replace the example placeholder. It initializes a new data directory and does not rotate an already-initialized database role password. |
| `POSTGRES_PORT` | Local Docker Compose | Optional; defaults to `5432` | Non-secret | Host loopback port mapped to container port `5432`. Update `DATABASE_URL` when changing it. |
| `DATABASE_URL` | Future API / Prisma | Planned; not read by code today | Secret-bearing: a real value can contain database credentials | PostgreSQL connection URI for an API running on the host. Use `postgres` as hostname only for a future API container on the same Compose network. Percent-encode reserved characters in URI credentials. |
| `PORT` | API application | Optional; defaults to `4000` | Non-secret | Integer from `1` through `65535`; parsed at API startup by Zod. API listens on `127.0.0.1`. |

The Compose service requires `POSTGRES_DB`, `POSTGRES_USER` and `POSTGRES_PASSWORD`; `POSTGRES_PORT` has a safe local default of `5432`. `DATABASE_URL` documents the planned host-side database connection but remains unread by the scaffold API. The API currently consumes only `PORT`.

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

The API implementation uses Zod in `apps/api/src/config/environment.ts` to validate `PORT` once before Nest starts listening. It accepts integer values 1–65535 and defaults to 4000; an invalid value produces an error naming `PORT` without echoing the supplied value. The API loads `apps/api/.env` through dotenv when present. The web scaffold currently consumes no environment variables, so it has no runtime config parser. Add typed validation in the owning app whenever new variables are introduced; in particular, `DATABASE_URL` and provider-specific auth variables are not yet consumed.

## Adding a variable in a future chunk

When a service needs a new variable, update that service's example file and this register in the same change. The API-local safe template is `apps/api/.env.example`; copy it to the ignored `apps/api/.env` for local use. Record its owner, purpose, required/optional status, sensitivity, format, safe local placeholder and validation rule. Add an appropriate test for missing, malformed and valid values when runtime validation is implemented. Keep real developer and production values out of Git.
