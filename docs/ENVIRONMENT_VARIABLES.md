# Environment Variables and Secret Handling

Last updated: 2026-11-19

## Current state

The repository has no application runtime, database client, authentication integration or code that reads environment variables. The root workspace and TypeScript tooling do not require runtime environment variables. This document establishes the conventions for the application chunks; it does not claim that runtime validation is already implemented.

The root [`.env.example`](../.env.example) is a safe planning template for the database connection that will be introduced with the PostgreSQL setup. Its password is the literal placeholder `replace-with-local-password`, not a credential. The template is not currently consumed by any command or application.

## Naming and ownership

- Use `UPPER_SNAKE_CASE` for environment-variable names.
- Keep each variable owned by the service that consumes it. Avoid one ambiguous variable whose meaning differs between the web app, API and tooling.
- Document each variable with its owning service, purpose, whether it is required, whether it is sensitive, its accepted format and when it becomes active.
- Do not add variables for undecided infrastructure or integrations. In particular, provider-specific authentication variables remain undefined until Clerk or Better Auth is selected.
- Keep service-specific configuration close to the service. When applications are scaffolded, give each service a checked-in `.env.example` containing placeholders for only the variables that service needs.

## Current variable register

| Variable | Owner | Status | Sensitivity | Format / notes |
|---|---|---|---|---|
| `DATABASE_URL` | API / Prisma | Planned for FOUND-005 and API setup; not read today | Secret-bearing: a real value can contain database credentials | PostgreSQL connection URI. The root example uses a local-only placeholder and must be replaced with developer-local connection details. |

There are no active application environment variables yet. Do not infer that the planned `DATABASE_URL` is already required by the current root tooling. Ports, public origins, authentication keys and deployment-specific values will be named when their consuming application or integration is implemented.

## Local files and Git rules

- Treat `.env`, `.env.local`, `.env.development`, `.env.production`, `.env.test` and other `.env.*` files as local-only and potentially sensitive.
- The root `.gitignore` ignores `.env` and `.env.*`, while explicitly allowing the safe `.env.example` template.
- Never place real credentials, tokens, passwords, private keys, customer data or production values in a checked-in example file. Use unmistakable placeholders such as `replace-with-local-password`.
- Do not create or commit a populated local `.env` file. Copy the example only into a Git-ignored local file when the relevant service setup documents that step.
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

The specific validation library and framework integration are intentionally deferred until the Next.js and NestJS applications are scaffolded. Choose the smallest compatible schema/configuration approach in that chunk; do not add an unused root dependency now. The strategy is schema-based validation at the service boundary, with fail-fast startup behavior and typed parsed output.

## Adding a variable in a future chunk

When a service needs a new variable, update that service's example file and this register in the same change. Record its owner, purpose, required/optional status, sensitivity, format, safe local placeholder and validation rule. Add an appropriate test for missing, malformed and valid values when runtime validation is implemented. Keep real developer and production values out of Git.
