# Known Issues, Gaps and Risks

Last updated: 2026-11-20

This file records observed gaps and unresolved risks. The minimal application shells exist after FOUND-007, but they do not yet implement product behavior.

## Current blockers and setup gaps

| ID | Severity | Status | Finding | Resolution path |
|---|---|---|---|---|
| GAP-001 | Resolved for foundation | Resolved 2026-11-19 | Minimal Next.js web and NestJS/Fastify API application shells, app-local manifests and app-specific TypeScript configs now exist. They are intentionally not product functionality. | Add business features only in their approved domain chunks. |
| GAP-002 | Dependency/tooling baseline | Resolved 2026-11-19 | Root workspace, lockfile, shared strict TypeScript base and root compiler smoke check are committed; app configs now extend the base. | Preserve exact workspace/compiler pins and retest on upgrades. |
| GAP-003 | Persistence and tenant-scope foundation | Partially resolved through ORG-007 | Prisma manages `public.project` and `public.environment`; services independently enforce canonical `auth.member` permissions and organization/parent scope. ORG-007 exposes project/environment create/list/get/update/archive routes with bearer authentication and operation-specific membership guards. Real HTTP integration covers cross-organization object-ID substitution, member write denial, strict ownership payloads and lifecycle behavior. No organization lifecycle/admin UI exists. | Keep future changes delegating to the membership-enforcing services; preserve service checks even when controllers add route guards. |
| GAP-004 | Authentication and organization lifecycle incomplete | Partially resolved through ORG-007 | Better Auth email/password, verified subject-only API principals, bearer guard, canonical organization/member/invitation records, owner/admin permissions, service-level tenant enforcement, guarded project/environment lifecycle HTTP routes and verified-recipient invitations exist. Organization lifecycle/admin UI, invitation administration/resend UI, recovery, global mandatory email verification and role-management UI remain absent. Resend is disabled until a key and verified sender are configured. | Scope trusted organization creation/lifecycle and organization administration as a separate approved chunk; configure Resend only through protected secrets. |
| GAP-005 | Quality gate incomplete | Partially resolved 2026-11-20 | CI verifies pinned tooling/frozen install; Better Auth and Prisma project/environment migrations on disposable PostgreSQL 18.7; strict root/web/API typechecks; auth and Resend-adapter unit tests; project/environment lifecycle, organization role and invitation create/cancel/accept integration; both production builds; HTTP smoke and Compose validation. Broad browser/E2E coverage, lint configuration and security scanning remain absent. | Add browser coverage, linting and security checks with relevant approved chunks. |
| GAP-006 | Operational risk | Open | The inspected `main` branch is not protected. | Consider branch protection and required checks after the application CI check is stable. |
| GAP-007 | Verification limitation | Known limitation | GitHub repository APIs expose committed state, not a local developer's uncommitted working tree. | Recheck the repository before each write; use local Git status when a runtime/repository checkout is available. |
| GAP-008 | Verification limitation | Known limitation | The original inspection shell used Node.js 22.16.0 and could not resolve external package hosts. This did not prevent verification after using GitHub Actions with Node.js 26.13.1. | Use the authorized Node.js 26.x environment; recorded GitHub Actions runs verify the committed toolchain. |
| GAP-009 | FOUND-002 verification blocker | Resolved 2026-11-19 | The initial inspection shell could not resolve package hosts; the lockfile had not been generated there. | Resolved using GitHub Actions with Node.js 26.13.1 and pnpm 12.21.0. |
| GAP-010 | Deferred application setup | Resolved for currently consumed variables 2026-11-20 | Better Auth settings, Resend mode/key/sender and API `PORT`, PostgreSQL `DATABASE_URL`, JWT issuer/audience and JWKS endpoint are validated without echoing values. Resend defaults to disabled when the safe web template is used. | Keep runtime validation aligned with future service-specific variables and secret-handling requirements. |
| GAP-011 | Invitation email provider setup | Open | The Resend adapter is implemented and tested, but no live API key or verified sender is stored in the repository; delivery defaults to disabled. Built-in invitation re-send is intentionally rejected until its request path can be protected by delivery-success verification and failure compensation. | Configure the verified sender and key through the target deployment's secret manager before enabling delivery; implement re-send only with equivalent guards and tests. |

## Repository observations
- The permanent `.github/workflows/ci.yml` runs on pushes to `main` and pull requests. It pins checkout/Node setup actions, uses Node 26.13.1 and pnpm 12.21.0, performs frozen installation, runs Better Auth schema/constraints and Prisma project/environment migrations against disposable PostgreSQL 18.7, tests auth/session/JWT/JWKS, project/environment/member authorization, invitation lifecycle and real HTTP management routes, then runs typechecks, both builds, application smoke and Compose validation. Invitation integration uses stub delivery and sends no live email.

- The project uses a private pnpm workspace with `apps/*` and `packages/*`; only `apps/web` and `apps/api` are currently populated.
- The root compiler remains TypeScript 7.0.2; both apps pin the TypeScript 6.0.2 compatibility alias. Both app TypeScript configs extend `tsconfig.base.json`.
- The permanent `.github/workflows/ci.yml` runs on pushes to `main` and pull requests. It pins checkout/Node actions, uses Node 26.13.1 and pnpm 12.21.0, performs frozen installation, migrates/validates Better Auth 1.7.25 and Prisma project/environment schemas against disposable PostgreSQL 18.7, exercises account/session/JWT/JWKS, project/environment lifecycle, membership/role authorization, invitation lifecycle and project/environment management HTTP routes, runs typechecks and both builds, then performs app smoke and Compose validation. Invitation delivery is stubbed in CI.
- FOUND-007 PR CI [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619) passed the complete persistent job, and the post-merge main push CI [#44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448) passed as well. The earlier PR run [#44530753656](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530753656) found a wrong working directory in the smoke script; that was fixed before the passing run.
- `.env.example` is the root Compose template; `apps/api/.env.example` is the API template; `apps/web/.env.example` documents Better Auth and optional Resend invitation/verification settings. Populated environment files and provider secrets are ignored and none is committed.
- Local PostgreSQL 18.7 is the shared development store. The API Prisma service manages `public.project` and `public.environment`; developer-local migrations remain an explicit operator action.
- Focused `.mjs` unit/integration tests and disposable-PostgreSQL auth, project/environment lifecycle, organization membership/role and service-level tenant isolation scripts are present. The lifecycle tests cover the same principal as owner/member in different organizations and cross-tenant read/write/archive attempts. There is no broad browser/E2E suite or lint tooling; smoke checks do not establish full behavioral or security coverage.
- Branch protection remains disabled; CI is not yet configured as a required status check.
- AUTH-001 assessed both providers; AUTH-002 selected Better Auth; AUTH-003 added the shared principal and cookie-session resolver; AUTH-004 added the EdDSA/JWKS API verifier; AUTH-005 added email/password entry pages; AUTH-006 migrated and validated the schema/live account flow in disposable PostgreSQL CI; AUTH-007 protected `/auth/me`; AUTH-008 added profile/sign-out; ORG-006 added Resend invitation/verification delivery and verified-recipient invitations; ORG-007 added tenant-authorized project/environment HTTP routes. The persistent local DB still needs operator migrations; recovery, global sign-up verification and organization administration UI remain incomplete.

## Known bugs

No confirmed application defect remains after ORG-007 PR-head and post-merge CI. Real HTTP integration covers project/environment routes and authorization against disposable PostgreSQL. Invitation re-sending remains an intentional limitation: the built-in resend branch is rejected until delivery-success verification and compensation can be enforced. Resend defaults to disabled until credentials and a verified sender are configured. This is not evidence that future functionality is bug-free.

## Risks to manage during implementation

1. **Tenant isolation:** project/environment services and HTTP controllers enforce membership, operation permissions and parent/organization scope. Preserve the independent service checks and real HTTP cross-tenant negative tests when adding future routes.
2. **Credential separation:** management credentials and SDK evaluation credentials have different trust boundaries.
3. **Rollout determinism:** hashing inputs and bucketing semantics must be stable and explicitly tested.
4. **Evaluation availability:** safe defaults and error behavior must be specified before SDK adoption.
5. **Experiment validity:** exposure/conversion definitions and statistical assumptions must be documented before presenting experiment results.
6. **Audit integrity:** sensitive management changes need trustworthy actor and before/after context.
7. **Premature infrastructure:** avoid adding queues, distributed services or monitoring stacks without a demonstrated workload.
8. **Premature production claims:** production readiness requires automated tests, security checks, documentation, operational evidence and deployment/recovery validation.

## Closure policy

Close an issue only when the relevant implementation exists and its acceptance evidence is recorded. Update this file and the development handoff in the same completed chunk where practical.
