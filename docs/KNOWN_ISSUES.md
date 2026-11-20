# Known Issues, Gaps and Risks

Last updated: 2026-11-20

This file records observed gaps and unresolved risks. The minimal application shells exist after FOUND-007, but they do not yet implement product behavior.

## Current blockers and setup gaps

| ID | Severity | Status | Finding | Resolution path |
|---|---|---|---|---|
| GAP-001 | Resolved for foundation | Resolved 2026-11-19 | Minimal Next.js web and NestJS/Fastify API application shells, app-local manifests and app-specific TypeScript configs now exist. They are intentionally not product functionality. | Add business features only in their approved domain chunks. |
| GAP-002 | Dependency/tooling baseline | Resolved 2026-11-19 | Root workspace, lockfile, shared strict TypeScript base and root compiler smoke check are committed; app configs now extend the base. | Preserve exact workspace/compiler pins and retest on upgrades. |
| GAP-003 | Persistence foundation | Partially resolved through ORG-003 | Prisma ORM 7.10.1 with PostgreSQL adapter, API `DATABASE_URL` validation/connection, and checked-in migrations/models for `public.project` and `public.environment` are implemented. Better Auth remains the external owner of `auth.organization`; cross-schema and parent FKs enforce ownership. Project/environment services provide scoped lifecycle operations, but HTTP controllers, membership authorization, RBAC and tenant middleware remain absent. | Expose management routes only after authenticated membership/RBAC and tenant enforcement are designed and tested. |
| GAP-004 | Authentication and organization lifecycle incomplete | Partially resolved through ORG-001 | Better Auth email/password, shared principal, EdDSA/JWKS API verifier, NestJS bearer guard, protected GET `/auth/me`, protected web `/profile`, current-session sign-out, and the Organization plugin are implemented. `auth.organization` and `auth.member` are canonical in schema `auth`; membership references the existing Better Auth user ID, has a composite unique constraint and reverse lookup index, and CI tests foreign keys, create denial (403), deletion denial (404 with row retained) and membership uniqueness. No duplicate public user/org/member tables exist. Public self-service organization creation and deletion are disabled. Transactional email/mandatory verification, recovery, invitation delivery, organization management UI/services, RBAC and tenant authorization remain incomplete. | Build controlled organization lifecycle APIs, invitations after email delivery, role authorization and tenant-scoped query enforcement in later approved chunks; keep the local auth and custom integrity migrations explicit. |
| GAP-005 | Quality gate incomplete | Partially resolved 2026-11-19 | Persistent CI verifies the pinned toolchain, frozen install, root/web/API typechecks, focused web/API auth tests, Better Auth schema migration and check on disposable PostgreSQL 18.7, the live registration/sign-in/session/JWT/JWKS integration, both production builds, HTTP smoke responses and Compose config. There is still no broader browser test suite, lint configuration or security scan. | Introduce broader browser coverage, linting and security checks alongside the relevant approved app/domain chunks. |
| GAP-006 | Operational risk | Open | The inspected `main` branch is not protected. | Consider branch protection and required checks after the application CI check is stable. |
| GAP-007 | Verification limitation | Known limitation | GitHub repository APIs expose committed state, not a local developer's uncommitted working tree. | Recheck the repository before each write; use local Git status when a runtime/repository checkout is available. |
| GAP-008 | Verification limitation | Known limitation | The original inspection shell used Node.js 22.16.0 and could not resolve external package hosts. This did not prevent verification after using GitHub Actions with Node.js 26.13.1. | Use the authorized Node.js 26.x environment; recorded GitHub Actions runs verify the committed toolchain. |
| GAP-009 | FOUND-002 verification blocker | Resolved 2026-11-19 | The initial inspection shell could not resolve package hosts; the lockfile had not been generated there. | Resolved using GitHub Actions with Node.js 26.13.1 and pnpm 12.21.0. |
| GAP-010 | Deferred application setup | Partially resolved 2026-11-19 | API startup validates optional `PORT` with Zod. The web server now validates `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `AUTH_DATABASE_URL` and `AUTH_JWT_AUDIENCE` at auth initialization; the API `DATABASE_URL` remains unconsumed. | Continue adding typed config only when a service consumes new variables; test missing/invalid/valid values without exposing them. |

## Repository observations

- The project uses a private pnpm workspace with `apps/*` and `packages/*`; only `apps/web` and `apps/api` are currently populated.
- The root compiler remains TypeScript 7.0.2; both apps pin the TypeScript 6.0.2 compatibility alias. Both app TypeScript configs extend `tsconfig.base.json`.
- The permanent `.github/workflows/ci.yml` runs on pushes to `main` and pull requests. It pins the checkout/Node setup actions, uses Node 26.13.1 and pnpm 12.21.0, performs frozen installation, migrates and validates Better Auth 1.7.25 against a disposable PostgreSQL 18.7 service, exercises live account/session/JWT/JWKS behavior, runs all typechecks and both builds, then performs application HTTP smoke checks and Compose configuration validation.
- FOUND-007 PR CI [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619) passed the complete persistent job, and the post-merge main push CI [#44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448) passed as well. The earlier PR run [#44530753656](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530753656) found a wrong working directory in the smoke script; that was fixed before the passing run.
- `.env.example` is the root Compose template; `apps/api/.env.example` is a safe API-local template containing only optional `PORT=4000`. Populated local environment files are ignored and none is committed.
- Local PostgreSQL 18.7 is the shared development store. The API Prisma service manages `public.project` and `public.environment`; developer-local migrations remain an explicit operator action.
- No dedicated app unit/integration tests, browser tests or lint tooling are present. Smoke checks do not establish full behavioral or security coverage.
- Branch protection remains disabled; CI is not yet configured as a required status check.
- AUTH-001 assessed both providers; AUTH-002 selected Better Auth; AUTH-003 added the shared principal and cookie-session resolver; AUTH-004 added the EdDSA/JWKS API verifier; AUTH-005 added email/password entry pages; AUTH-006 migrated and validated the schema and live account/JWT flow in disposable PostgreSQL CI; AUTH-007 protected GET `/auth/me`; AUTH-008 added protected profile rendering and sign-out with persisted session revocation. The persistent local DB needs an explicit migration; transactional email, mandatory verification, password recovery, organizations and tenant authorization remain incomplete.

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
