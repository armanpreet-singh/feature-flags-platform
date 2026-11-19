# Known Issues, Gaps and Risks

Last updated: 2026-11-19

This file records observed gaps and unresolved risks. The minimal application shells exist after FOUND-007, but they do not yet implement product behavior.

## Current blockers and setup gaps

| ID | Severity | Status | Finding | Resolution path |
|---|---|---|---|---|
| GAP-001 | Resolved for foundation | Resolved 2026-11-19 | Minimal Next.js web and NestJS/Fastify API application shells, app-local manifests and app-specific TypeScript configs now exist. They are intentionally not product functionality. | Add business features only in their approved domain chunks. |
| GAP-002 | Dependency/tooling baseline | Resolved 2026-11-19 | Root workspace, lockfile, shared strict TypeScript base and root compiler smoke check are committed; app configs now extend the base. | Preserve exact workspace/compiler pins and retest on upgrades. |
| GAP-003 | Blocking for persistence work | Partially resolved 2026-11-19 | Local PostgreSQL 18.7 startup, health, connection and named-volume persistence are configured and verified. No Prisma client/schema/migrations or API database connection exists. | Add Prisma configuration, schema, migrations and a deliberate database integration in an approved persistence chunk. |
| GAP-004 | Blocking for auth completion | Partially resolved — Better Auth, principal, API verifier and sign-in UI implemented | Better Auth 1.7.25, the shared `ApplicationPrincipal`, web cookie-session resolver, EdDSA/JWKS API verifier, and email/password pages at `/sign-in` and `/sign-up` are implemented. The PostgreSQL `auth` schema/tables are not migrated, so account creation/sign-in cannot complete yet. Email verification is not required because no transactional email provider is configured. No NestJS guard/protected route, organization flow or tenant authorization exists. | Complete AUTH-006 schema migration and live account-flow verification, then AUTH-007 API route protection and subsequent tenancy work. |
| GAP-005 | Quality gate incomplete | Partially resolved 2026-11-19 | Persistent CI verifies pinned toolchain, frozen install, root/web/API typechecks, 20 focused web/API authentication and JWT-verifier/configuration tests, both production builds, API environment parsing, live API/web smoke responses and Compose config. There is still no broader unit/integration/browser test framework, lint configuration or security scan. | Introduce focused tests and linting alongside the relevant approved app/domain chunks. |
| GAP-006 | Operational risk | Open | The inspected `main` branch is not protected. | Consider branch protection and required checks after the application CI check is stable. |
| GAP-007 | Verification limitation | Known limitation | GitHub repository APIs expose committed state, not a local developer's uncommitted working tree. | Recheck the repository before each write; use local Git status when a runtime/repository checkout is available. |
| GAP-008 | Verification limitation | Known limitation | The original inspection shell used Node.js 22.16.0 and could not resolve external package hosts. This did not prevent verification after using GitHub Actions with Node.js 26.13.1. | Use the authorized Node.js 26.x environment; recorded GitHub Actions runs verify the committed toolchain. |
| GAP-009 | FOUND-002 verification blocker | Resolved 2026-11-19 | The initial inspection shell could not resolve package hosts; the lockfile had not been generated there. | Resolved using GitHub Actions with Node.js 26.13.1 and pnpm 12.21.0. |
| GAP-010 | Deferred application setup | Partially resolved 2026-11-19 | API startup validates optional `PORT` with Zod. The web server now validates `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_DATABASE_URL` and `AUTH_JWT_AUDIENCE` at auth initialization; the API `DATABASE_URL` remains unconsumed. | Continue adding typed config only when a service consumes new variables; test missing/invalid/valid values without exposing them. |

## Repository observations

- The project uses a private pnpm workspace with `apps/*` and `packages/*`; only `apps/web` and `apps/api` are currently populated.
- The root compiler remains TypeScript 7.0.2; both apps pin the TypeScript 6.0.2 compatibility alias. Both app TypeScript configs extend `tsconfig.base.json`.
- The permanent `.github/workflows/ci.yml` runs on pushes to `main` and pull requests. It pins the checkout/Node setup actions, uses Node 26.13.1 and pnpm 12.21.0, performs frozen installation, runs all typechecks, both builds, the API configuration/live app smoke script and Compose configuration validation.
- FOUND-007 PR CI [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619) passed the complete persistent job, and the post-merge main push CI [#44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448) passed as well. The earlier PR run [#44530753656](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530753656) found a wrong working directory in the smoke script; that was fixed before the passing run.
- `.env.example` is the root Compose template; `apps/api/.env.example` is a safe API-local template containing only optional `PORT=4000`. Populated local environment files are ignored and none is committed.
- Local PostgreSQL 18.7 is infrastructure only. No API database connection, Prisma schema or migration exists.
- No dedicated app unit/integration tests, browser tests or lint tooling are present. Smoke checks do not establish full behavioral or security coverage.
- Branch protection remains disabled; CI is not yet configured as a required status check.
- AUTH-001 assessed both providers; AUTH-002 selected Better Auth; AUTH-003 added the shared principal; AUTH-004 added the EdDSA/JWKS API verifier; AUTH-005 added email/password entry pages. The auth schema migration, transactional email, API guard/protected routes, organization flows and tenant authorization remain incomplete.

## Known bugs

No confirmed application bug remains after the FOUND-007 smoke-script working-directory correction. This is not evidence that future functionality is bug-free.

## Risks to manage during implementation

1. **Tenant isolation:** organization/project/environment scoping must be enforced in the API and persistence layer, including negative cross-tenant tests.
2. **Credential separation:** management credentials and SDK evaluation credentials have different trust boundaries.
3. **Rollout determinism:** hashing inputs and bucketing semantics must be stable and explicitly tested.
4. **Evaluation availability:** safe defaults and error behavior must be specified before SDK adoption.
5. **Experiment validity:** exposure/conversion definitions and statistical assumptions must be documented before presenting experiment results.
6. **Audit integrity:** sensitive management changes need trustworthy actor and before/after context.
7. **Premature infrastructure:** avoid adding queues, distributed services or monitoring stacks without a demonstrated workload.
8. **Premature production claims:** production readiness requires automated tests, security checks, documentation, operational evidence and deployment/recovery validation.

## Closure policy

Close an issue only when the relevant implementation exists and its acceptance evidence is recorded. Update this file and the development handoff in the same completed chunk where practical.
