# Code review instructions

Prioritize correctness, security, data isolation, and regressions. Do not spend comments on formatting or subjective style when the repository's checks already enforce it.

## API, authentication, and tenancy

- For every protected management route, verify bearer-token validation, organization membership, operation-level role checks, and tenant scoping.
- Confirm service methods independently enforce authorization; controller guards are not a substitute for service-layer checks.
- Treat organization, project, environment, flag, and user identifiers supplied by callers as untrusted. Never infer tenant membership from an identifier alone.
- Check that Better Auth remains the canonical source for users, organizations, memberships, and invitations.
- Do not expose JWTs, SDK credentials, passwords, database URLs, or other secrets in responses, logs, browser bundles, or error messages.

## Feature flag evaluation and SDK

- Check environment scoping and flag-key/credential boundaries. An evaluation credential must not grant management access or another environment's data.
- Check deterministic percentage rollouts, stable hashing, targeting predicates, segment/rule ordering, and Boolean evaluation semantics.
- Look for unsafe defaults, fail-open behavior, inconsistent cache invalidation, race conditions, and unbounded evaluation or analytics work.
- For SDK changes, verify Node.js/NodeNext compatibility, public type contracts, timeouts, bounded retries, and that server credentials cannot enter browser bundles.

## Database and migrations

- Review PostgreSQL/Prisma migrations for data loss, unsafe defaults, missing constraints/indexes, broken foreign keys, tenant-boundary leaks, and non-idempotent behavior.
- Preserve canonical Better Auth tables in the `auth` schema and product-domain tables in `public`.
- Never suggest running migrations against production as part of review or CI. Tests must use disposable PostgreSQL.

## Tests and operational safety

- Request focused regression tests for changed business logic, authorization, evaluation semantics, and migration behavior.
- Prefer tests that exercise service authorization as well as HTTP/controller behavior.
- Check that CI continues to use pinned Node.js/pnpm versions, the frozen lockfile, disposable PostgreSQL, typechecks, tests, builds, and smoke checks.
- Flag N+1 queries, unbounded result sets, missing rate limits, unsafe retries, and concurrency hazards when they affect correctness or cost.
- Distinguish a confirmed defect from a question or optional improvement. State the impact and a concrete remediation.
