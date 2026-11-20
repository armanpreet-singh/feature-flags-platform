# Known Issues, Gaps and Risks

Last updated: 2026-11-20

This file records observed gaps and unresolved risks. The minimal application shells exist after FOUND-007, but they do not yet implement product behavior.

## Current blockers and setup gaps

| ID | Severity | Status | Finding | Resolution path |
|---|---|---|---|---|
| GAP-001 | Resolved for foundation | Resolved 2026-11-19 | Minimal Next.js web and NestJS/Fastify API application shells, app-local manifests and app-specific TypeScript configs now exist. They are intentionally not product functionality. | Add business features only in their approved domain chunks. |
| GAP-002 | Dependency/tooling baseline | Resolved 2026-11-19 | Root workspace, lockfile, shared strict TypeScript base and root compiler smoke check are committed; app configs now extend the base. | Preserve exact workspace/compiler pins and retest on upgrades. |
| GAP-003 | Persistence and tenant-scope foundation | Partially resolved through ORG-004 | Prisma manages `public.project` and `public.environment`; project/parent FKs and scoped lifecycle services exist. ORG-004 adds a reusable permission guard, but no management controller exists and project/environment services do not yet receive verified membership context at each query/mutation boundary. | ORG-005 must systematically enforce membership and tenant scope throughout service reads and mutations before management routes are exposed. |
| GAP-004 | Authentication and organization lifecycle incomplete | Partially resolved through ORG-004 | Better Auth email/password, verified subject-only API principals, bearer guard, canonical `auth.organization`/`auth.member`, membership integrity constraints, protected GET `/auth/me` and web `/profile` exist. ORG-004 adds owner/admin/member permissions, DB-backed membership lookup by verified subject and organization, and a reusable NestJS permission guard/decorator. Integration tests cover insufficient roles, non-members, same user with different roles across orgs and untrusted body/query/active-org context. No project/environment controller currently uses the decorator; systematic tenant enforcement, invitations, organization UI/services, transactional email, mandatory verification and recovery remain incomplete. | Apply the guard to real management routes only after ORG-005 enforces membership/tenant context throughout data access; implement invitations after email delivery and authorization are stable. |
| GAP-005 | Quality gate incomplete | Partially resolved 2026-11-20 | Persistent CI verifies pinned tooling and frozen install; Better Auth plus Prisma project/environment migrations on disposable PostgreSQL 18.7; strict root/web/API typechecks; auth tests; project/environment lifecycle and ORG-004 membership/role integration; both production builds; application smoke and Compose validation. Broad browser/E2E coverage, lint configuration and security scanning remain absent. | Add broader browser coverage, linting and security checks alongside the relevant approved chunks. |
| GAP-006 | Operational risk | Open | The inspected `main` branch is not protected. | Consider branch protection and required checks after the application CI check is stable. |
| GAP-007 | Verification limitation | Known limitation | GitHub repository APIs expose committed state, not a local developer's uncommitted working tree. | Recheck the repository before each write; use local Git status when a runtime/repository checkout is available. |
| GAP-008 | Verification limitation | Known limitation | The original inspection shell used Node.js 22.16.0 and could not resolve external package hosts. This did not prevent verification after using GitHub Actions with Node.js 26.13.1. | Use the authorized Node.js 26.x environment; recorded GitHub Actions runs verify the committed toolchain. |
| GAP-009 | FOUND-002 verification blocker | Resolved 2026-11-19 | The initial inspection shell could not resolve package hosts; the lockfile had not been generated there. | Resolved using GitHub Actions with Node.js 26.13.1 and pnpm 12.21.0. |
| GAP-010 | Deferred application setup | Resolved for currently consumed variables 2026-11-20 | Web Better Auth settings and API `PORT`, PostgreSQL `DATABASE_URL`, JWT issuer/audience and JWKS endpoint are validated with Zod. `PrismaService` consumes the validated database URL through the PostgreSQL adapter. New settings must be added with their owning service and tested without echoing values. | Keep runtime validation aligned with future service-specific variables and secret-handling requirements. |

## Repository observations
- The permanent `.github/workflows/ci.yml` runs on pushes to `main` and pull requests. It pins checkout/Node setup actions, uses Node 26.13.1 and pnpm 12.21.0, performs frozen installation, runs Better Auth schema/constraints and Prisma project/environment migrations against disposable PostgreSQL 18.7, tests auth/session/JWT/JWKS and project/environment/member authorization, then runs typechecks, both builds, application smoke and Compose validation.

- The project uses a private pnpm workspace with `apps/*` and `packages/*`; only `apps/web` and `apps/api` are currently populated.
- The root compiler remains TypeScript 7.0.2; both apps pin the TypeScript 6.0.2 compatibility alias. Both app TypeScript configs extend `tsconfig.base.json`.
- The permanent `.github/workflows/ci.yml` runs on pushes to `main` and pull requests. It pins the checkout/Node setup actions, uses Node 26.13.1 and pnpm 12.21.0, performs frozen installation, migrates/validates Better Auth 1.7.25 and applies Prisma project/environment migrations against disposable PostgreSQL 18.7, exercises live account/session/JWT/JWKS and project/environment lifecycle behavior, runs all typechecks and both builds, then performs application HTTP smoke checks and Compose configuration validation.
- FOUND-007 PR CI [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619) passed the complete persistent job, and the post-merge main push CI [#44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448) passed as well. The earlier PR run [#44530753656](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530753656) found a wrong working directory in the smoke script; that was fixed before the passing run.
- `.env.example` is the root Compose template; `apps/api/.env.example` is a safe API-local template containing only optional `PORT=4000`. Populated local environment files are ignored and none is committed.
- Local PostgreSQL 18.7 is the shared development store. The API Prisma service manages `public.project` and `public.environment`; developer-local migrations remain an explicit operator action.
- Focused `.mjs` unit/integration tests and disposable-PostgreSQL auth, project/environment lifecycle and organization membership/role authorization scripts are present. There is no broad browser/E2E suite or lint tooling; smoke checks do not establish full behavioral or security coverage.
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
