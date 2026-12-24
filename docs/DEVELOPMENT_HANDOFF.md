| Overall status | ORG-009/010, QA-023 and QA-024 are merged. PR #166 merge `8e8f5d63fcecf0af953525283b47c65e45c11fc3` passed exact-head CI/Security and post-merge main CI/Security. GAP-006 enforcement remains pending manual repository-settings application and fresh ruleset read-back. Older PRs #153/#154/#157 remain stale/diverged. DEPLOY-006 production release remains BLOCKED with 12 gates open. |
> **Source of truth:** this document plus the actual repository state on GitHub. Read this file first when resuming work.

Last updated: 2026-12-15
Project: Feature Flags & Experimentation Platform  
Repository: [armanpreet-singh/feature-flags-platform](https://github.com/armanpreet-singh/feature-flags-platform)

## A. Project identity and status

| Field | Current value |
|---|---|
| Project name | Feature Flags & Experimentation Platform |
| Repository | `armanpreet-singh/feature-flags-platform` (public) |
| Branch inspected | `main` at PR #166 merge `8e8f5d63fcecf0af953525283b47c65e45c11fc3`. QA-024 exact-head CI/Security and post-merge main CI/Security passed. GAP-006 policy is approved but live enforcement still awaits manual repository-settings application and fresh read-back. |
| Branch head before FOUND-002 | `47eb57869f4dae1b3563325e9c246dd7499351a2` |
| FOUND-002 lockfile + verification commit | `bf874ab7f24d395d1cc26581231ac030a91f5734` |
| Branch head before FOUND-004 | `df0e675a37f718991bf97a75ab6e6237670a5f95` |
| FOUND-004 environment files + initial verification commit | `4ac67d9cdf9833539721aa22e1030d191876869f` |
| FOUND-004 verification workflow correction commit | `1cff0c95535ae0300bf387bf5068f266b3657fe1` |
| Branch head before FOUND-005 | `39a8fde17712fecaabf6a9a3c3f7137b77ae5006` |
| FOUND-005 PostgreSQL setup commit | `5aab3988b986bcb5c09f207d68873141f5f708dc` |
| FOUND-005 persistence probe correction | `4a704e0d368fa42c50d3fe2c4ae7788cb11cab70` |
| FOUND-005 persistence assertion correction | `9312ab902679d61867a88ef683b738c20bfdf2d0` |
| Branch head before FOUND-006 | `7095c0627e94f736b11aaacefc50473b27ebd66e` |
| FOUND-006 persistent CI workflow commit | `d45868513c133a653dd830f0be6d3c0e8dc78b19` |
| Branch protection | `main` is governed by the repository `Protect main` ruleset. |
| Current phase | ORG-009/010, QA-023 and QA-024 are merged. QA-024 adds three-engine browser coverage for invitation cancellation confirmation, persisted `canceled` state and refresh behavior. GAP-006 enforcement remains pending manual repository-settings application/read-back; production remains BLOCKED with 12 open gates. |
| FOUND-007 implementation PR | [PR #1](https://github.com/armanpreet-singh/feature-flags-platform/pull/1) merged by squash into `main`; implementation commits include `273c33e1fe1d8ac95440653e542996e93559c07b`, lockfile generation, CI update `25055006b162bbf46800424923d9ab4433266e20` and smoke fix `029f052b9bce79fa15f3e5f42d8cdc3745b60b9e` |
| FOUND-007 squash merge commit | `878d514d09167e108382d0b8a618e764cf724fdb` |
| AUTH-001 assessment PR #2 squash merge commit | `83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3` |
| AUTH-001 PR CI | [Run #44534147853](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44534147853) — passed |
| AUTH-001 post-merge main CI | [Run #44534309576](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44534309576) — passed |
| AUTH-002 PR | [PR #3](https://github.com/armanpreet-singh/feature-flags-platform/pull/3) — squash-merged |
| AUTH-002 squash merge commit | `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914` |
| AUTH-002 final PR CI | [Run #44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) — passed on final PR head |
| AUTH-002 post-merge main CI | [Run #44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) — passed |
| AUTH-003 PR | [PR #4](https://github.com/armanpreet-singh/feature-flags-platform/pull/4) — squash-merged |
| AUTH-003 squash merge commit | `647fd3d339f027a7cbf793b353279351ffeb76cf` |
| AUTH-003 final PR CI | [Run #44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) — passed on final PR head |
| AUTH-003 post-merge main CI | [Run #44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) — passed |
| AUTH-004 PR | [PR #5](https://github.com/armanpreet-singh/feature-flags-platform/pull/5) — squash-merged |
| AUTH-004 squash merge commit | `caca4a45f70ea34203c111072ac20e351e114608` |
| AUTH-004 final PR CI | [Run #44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) — passed on final PR head |
| AUTH-004 post-merge main CI | [Run #44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) — passed |
| AUTH-004 documentation PR | [PR #6](https://github.com/armanpreet-singh/feature-flags-platform/pull/6) — squash-merged |
| AUTH-004 documentation merge commit | `31c9eee0681ccc601164a5ea624cf45c048c0893` |
| AUTH-004 documentation PR CI | [Run #44547520868](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44547520868) — passed |
| AUTH-004 documentation post-merge main CI | [Run #44547755028](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44547755028) — passed |
| AUTH-005 code PR | [PR #8](https://github.com/armanpreet-singh/feature-flags-platform/pull/8) — squash-merged |
| AUTH-005 code squash merge commit | `a503ed4d3070b661f0da5e3f7f7f52547278f9b9` |
| AUTH-005 final PR CI | [Run #44550486689](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550486689) — passed on final PR head |
| AUTH-005 post-merge main CI | [Run #44550716936](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550716936) — passed |
| AUTH-006 code PR | [PR #10](https://github.com/armanpreet-singh/feature-flags-platform/pull/10) — squash-merged |
| AUTH-006 code squash merge commit | `509412c651b3d63caa6af5806e08c121ce637158` |
| AUTH-006 final PR CI | [Run #44559838199](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44559838199) — passed every workflow step |
| Last completed development chunk | QA-024 cross-browser invitation cancellation (PR #166), merged as `8e8f5d63fcecf0af953525283b47c65e45c11fc3`; final head `d564ff4457a986e6754e29dc33eef316679d8bfa`. Exact-head CI/Security and post-merge main CI/Security passed. |
| Current chunk | No additional implementation chunk is started in this handoff. The next external governance action is to apply and read back the approved GAP-006 `Protect main` ruleset values in GitHub repository settings; the connected integration can read rulesets but cannot write them. DEPLOY-006 remains BLOCKED with all 12 production gates open. |
| Main head | `8e8f5d63fcecf0af953525283b47c65e45c11fc3` (PR #166 merge). |
| Render web | [feature-flags-web-dev-qskg](https://feature-flags-web-dev-qskg.onrender.com) — `FEATURE_FLAGS_API_URL` is configured server-side to the development API origin; Render deploy `dep-dcbaioou01pc73fou4j0` is live and the new instance reached `Ready`. |
| Render API | [feature-flags-api-dev-qskg](https://feature-flags-api-dev-qskg.onrender.com) — last confirmed live from PR #30 merge; EVAL-001 through EVAL-005 are not deployed. |
| Neon dev bootstrap | Better Auth migrations/constraints and all three Prisma product migrations applied to branch `main` on 2026-11-21 by the API Render deploy; no production DB migrated. |
| Overall status | ORG-009/010, QA-023 and QA-024 are merged. QA-024 PR #166 exact-head CI/Security and post-merge `main` CI/Security passed. Older PRs #153/#154/#157 remain stale/diverged and are not safe merge candidates without a fresh comparison. GAP-006's approved policy still requires manual repository-settings application and read-back. GAP-013 is resolved for development only. DEPLOY-006 remains BLOCKED with all 12 production gates open; no production release, backup/restore proof, active production monitoring or independent security assessment is evidenced. |

The repository's GitHub view exposes committed state only. It does not provide access to a local developer working tree, so local uncommitted changes cannot be assessed from this inspection.

## B. Technology stack

The root Node.js/pnpm baseline is declared in `package.json` and `pnpm-lock.yaml`. The table distinguishes the runtime packages installed in FOUND-007 from target technologies still awaiting their approved setup chunks.

| Area | Target | Current implementation |
|---|---|---|
| Runtime | Node.js 26.13.1 LTS (`>=26.13.1 <27`) | Declared in root `package.json`; Node.js `v26.13.1` verified on GitHub Actions |
| Package manager | pnpm 12.21.0 | Exact version pinned and verified on GitHub Actions (`pnpm --version` → `12.21.0`) |
| TypeScript compiler | TypeScript 7.0.2 root baseline; TypeScript 6.0.2 app compiler alias | Root smoke check and both app typechecks pass; apps use tsc6 for current framework compiler-API compatibility |
| Frontend | Next.js App Router, React, TypeScript | Next.js 16.4.6, React/React DOM 19.3.1; homepage, `/sign-in`, `/sign-up`, protected `/profile`, `/accept-invitation` and client sign-out; Tailwind/shadcn/form library not added |
| Backend | NestJS with Fastify adapter, TypeScript, REST APIs | NestJS 12.5.1 + Fastify adapter; public GET /health and bearer-protected GET /auth/me; Zod configuration; EdDSA/JWKS JWT verifier and bearer guard; organization membership/permission services and guard; project/environment lifecycle services enforce membership and tenant scope on every operation |
| Database | Neon PostgreSQL 18.7 + Prisma ORM 7.10.1 for product tables; Better Auth retains native Kysely in `auth` | Neon development branch `main` has Better Auth schema/constraints and all three Prisma product migrations applied on 2026-11-21 by Render API. CI remains disposable PostgreSQL; production is unmigrated. Runtime uses pooled Neon URLs; schema operations use direct URLs. |
| Authentication | Better Auth 1.7.25 | Web handler, Kysely/PostgreSQL adapter, EdDSA JWT/JWKS, cookie-session/principal resolver, API bearer verifier/guard, email/password pages, mandatory one-hour email verification before sessions, explicit verification resend, protected profile/sign-out, canonical organization/member/invitation records, owner/admin/member permissions, seven-day member-only invitations, verified-recipient acceptance, one-hour password recovery and the shared server-side Resend adapter. Real email remains disabled without configured sender credentials. Invitation resend/admin UI and organization management UI remain outstanding |
| Infrastructure | Neon, Docker/Compose, GitHub Actions | Neon development project provisioned; Compose PostgreSQL remains optional; CI uses disposable PostgreSQL. No production deployment setup. |
| Background work | Redis and BullMQ when a concrete asynchronous workload is introduced | None |
| Real time | Server-Sent Events first; WebSockets only if justified | None |
| Testing | Node.js `node:test`, disposable PostgreSQL integration tests and browser E2E | CI runs focused API/web tests, authorization and lifecycle integration, builds, HTTP smoke, Chromium and pinned Playwright 1.65.2 Chromium/Firefox/WebKit journeys. QA-001–QA-004 cover authentication, policy boundaries, approval lifecycle and project/flag UI; QA-005 adds Biome; QA-006–QA-014 extend cross-browser auth, policy, approval, project/flag, delegation, rejection, two-admin quorum and approval-request expiry. QA-015 adds delegated approval voting and actor attribution through the actual dashboard. |
| Monitoring | Structured logs; opt-in bearer-protected HTTP metrics in progress; OTel tracing/collector deferred pending an export destination; Grafana only if justified | API metrics are disabled by default; no external collector or Grafana deployment |
| Deployment | Select after repository and hosting requirements are known | Not selected |

Do not install the whole target stack at once. Introduce a dependency only in the chunk that needs it. Select compatible, currently supported versions when the relevant setup task is approved.

## C. Architecture and repository snapshot

### Current committed repository tree (includes FLAG-005; paths below reflect the current Prisma-backed implementation)

~~~text
.
├── .github/workflows/ci.yml
├── .env.example
├── .gitignore
├── README.md
├── Starting_prompt.md
├── new_GPT+_session.md
├── docker-compose.yml
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json
├── tsconfig.json
├── apps/
│   ├── web/
│   │   ├── app/api/auth/[...all]/route.ts
│   │   ├── app/{globals.css,layout.tsx,page.tsx}
│   │   ├── app/{sign-in,sign-up,profile,accept-invitation,email-verified}/page.tsx
│   │   ├── components/{auth-form.tsx,sign-out-button.tsx,accept-invitation-button.tsx,send-verification-email-button.tsx}
│   │   ├── lib/{auth-client.ts,auth-config.ts,auth-environment.ts,auth-form-validation.ts,auth-methods.ts,auth.ts,current-principal.ts,principal-mapping.ts,organization-invitation-email.ts}
│   │   ├── migrations/0001_organization_membership_constraints.sql
│   │   ├── tooling/{apply-organization-constraints.mjs,auth-environment.test.mjs,auth-entry-points.test.mjs,auth-flow.integration.mjs,email-verification-fixture.mjs,principal-mapping.test.mjs,organization-invitation-email.test.mjs}
│   │   ├── .env.example
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── api/
│       ├── prisma.config.ts
│       ├── prisma/
│       │   ├── schema.prisma
│       │   └── migrations/
│       │       ├── 20261119190000_create_project/migration.sql
│       │       ├── 20261120120000_create_environment/migration.sql
│       │       └── migration_lock.toml
│       ├── src/
│       │   ├── auth/{auth-token-verifier.ts,bearer-auth.guard.ts}
│       │   ├── config/environment.ts
│       │   ├── environments/{environment.service.ts,environments.controller.ts}
│       │   ├── organizations/{membership-authorization.service.ts,organization-permission.guard.ts}
│       │   ├── prisma/prisma.service.ts
│       │   ├── projects/{project.service.ts,projects.controller.ts}
│       │   ├── app.controller.ts
│       │   └── main.ts
│       ├── tooling/{auth-environment.test.mjs,auth-guard-http.test.mjs,auth-token-verifier.test.mjs,environment-lifecycle.integration.mjs,project-lifecycle.integration.mjs,organization-authorization.integration.mjs,management-api.integration.mjs}
│       ├── .env.example
│       ├── package.json
│       └── tsconfig.json
├── packages/contracts/
│   ├── package.json
│   └── src/auth/{application-principal.ts,index.ts}
├── tooling/{typecheck-smoke.ts,smoke-apps.sh}
└── docs/
    ├── DECISIONS.md
    ├── DEVELOPMENT_HANDOFF.md
    ├── DEVELOPMENT_ROADMAP.md
    ├── ENVIRONMENT_VARIABLES.md
    ├── KNOWN_ISSUES.md
    └── PROJECT_ARCHITECTURE.md
~~~

The root manifest remains private and pins Node.js >=26.13.1 <27, pnpm 12.21.0 and root TypeScript 7.0.2. The workspace globs remain apps/* and packages/*; the committed lockfile contains the app dependencies. Both apps extend tsconfig.base.json with environment-specific compiler settings. Each app uses @typescript/typescript6@6.0.2 through the tsc6 executable; the root compiler remains TypeScript 7.0.2.

### Current implementation facts

- apps/web is a minimal Next.js 16.4.6 App Router application using React 19.3.1. It has `/sign-in`, `/sign-up`, cookie-session-protected `/profile`, sign-out and `/accept-invitation`. ORG-006 adds recipient-only acceptance, same-origin callback preservation and a verification-email action for unverified recipients. There is no organization administration dashboard or product UI.
- apps/api is a NestJS 12.5.1 application using the Fastify adapter. It exposes public GET `/health`, bearer-protected GET `/auth/me`, project routes at `/organizations/:organizationId/projects` (GET/POST, GET/PATCH/DELETE `:projectId`) and nested environment routes at `/organizations/:organizationId/projects/:projectId/environments` (GET/POST, GET/PATCH/DELETE `:environmentId`). Each route composes `BearerAuthGuard` then `OrganizationPermissionGuard` with the operation's permission. Controllers pass only the verified `ApplicationPrincipal` and route IDs to ProjectService/EnvironmentService; those services independently repeat canonical `auth.member` authorization and tenant/parent-scoped Prisma queries. Strict service payloads reject client-supplied organization/project ownership IDs. Tenant-scoped null results map to HTTP 404; existing service exceptions retain 400/403/409. No organization create/delete or administration routes are included.
- API startup loads apps/api/.env when present and validates PORT (integer 1–65535, default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL with Zod and explicit URL/origin/path checks. Production issuer/JWKS URLs must use HTTPS. Validation errors name fields but do not echo values.
- Root scripts pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke provide workspace entry points. Build and smoke commands expect dependencies installed; smoke expects the apps to have been built.
- .gitignore ignores dependency folders, build output and local environment files. apps/api/.env.example documents non-secret PORT, issuer, audience and JWKS endpoint values; no populated environment file is committed.
- Neon is the default managed development database; API Prisma runtime retains `@prisma/adapter-pg` and consumes pooled `DATABASE_URL`, while Prisma CLI uses direct `DIRECT_URL`. Better Auth runtime consumes pooled `AUTH_DATABASE_URL`, and CLI migration/constraint commands prefer direct `AUTH_DATABASE_URL_DIRECT`.
- docker-compose.yml still defines PostgreSQL 18.7 with loopback-only host binding, health check and named persistent volume as an optional fallback. CI continues to run against disposable PostgreSQL 18.7.
- Persistent .github/workflows/ci.yml verifies the pinned toolchain and frozen install; Better Auth and Prisma schema/migrations; strict root/web/API typechecks; auth and Resend-adapter unit tests; project/environment lifecycle, organization membership/role and invitation lifecycle integration against disposable PostgreSQL 18.7; management HTTP integration using signed EdDSA JWTs and local JWKS; both builds; app smoke; and Compose configuration. Invitation tests use CI stub delivery and send no real email.
- Focused `.mjs` tests and disposable-PostgreSQL integration scripts cover auth, project/environment lifecycle, organization membership/role authorization and the real HTTP management routes. A broad browser/E2E suite, lint configuration, security scan, deployment configuration and feature-flag product behavior have not been added.
- Starting_prompt.md remains the original specification; new_GPT+_session.md is the maintained continuation prompt.

### Target architecture beyond the current scaffold

Use a **modular monolith**: one cohesive NestJS API application with explicit domain modules and a Next.js web application as its client. Keep shared packages limited to genuinely shared contracts and the SDK when those boundaries are needed.

Proposed high-level layout:

```text
.
├── apps/
│   ├── web/                 # Next.js App Router dashboard
│   └── api/                 # NestJS + Fastify modular API
│       ├── src/
│       │   └── modules/     # auth, organizations, projects, flags, evaluation, etc.
│       └── prisma/          # schema and migrations
├── packages/
│   ├── contracts/           # shared request/response schemas, if needed
│   └── sdk/                 # public TypeScript SDK (introduced later)
├── docs/
├── .github/workflows/
├── docker-compose.yml       # existing local PostgreSQL dependency
├── package.json
└── pnpm-workspace.yaml      # established pnpm workspace globs
```

This is a target layout beyond the current scaffold. The web and API app directories now exist; domain modules, Prisma and shared packages remain future work.

### Intended request and data flow

1. The web dashboard calls the authenticated REST API.
2. NestJS controllers validate/parse requests and delegate to application services in domain modules.
3. Domain services enforce organization/project/environment scope and authorization before accessing data.
4. Prisma is the persistence boundary for PostgreSQL.
5. SDK evaluation requests use a narrowly scoped evaluation credential and a dedicated evaluation path; management credentials must not be reused as public SDK credentials.
6. Flag changes publish configuration updates to connected clients through SSE. Redis/pub-sub should be introduced only if a concrete multi-instance delivery requirement appears.

### Authentication and tenant isolation

Clerk and Better Auth are alternatives, not complementary dependencies. The AUTH-001 assessment recommends Better Auth provisionally for database ownership, organization records and dynamic roles; Clerk remains attractive for managed sign-in and its direct Fastify verification support. No final selection has been made. See [AUTHENTICATION_ASSESSMENT.md](AUTHENTICATION_ASSESSMENT.md). The API must validate identity/session claims and independently enforce organization membership, permissions and tenant-scoped access. A client-provided organization ID alone is never authorization.

### Important dependencies

The web/API runtime packages are pinned in their app-local manifests and the complete workspace lockfile. The root Node.js/pnpm/TypeScript baseline remains intact; both app-local TypeScript compiler aliases are recorded in DEC-017. The local database runs from the official `postgres:18.7-bookworm` container image; its image and volume setup were verified in GitHub Actions run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502).

## D. Completed development chunk registry

| Chunk ID | Title | Objective | Files changed | Functionality / result | Tests and verification | Decisions |
|---|---|---|---|---|---|---|
| FOUND-001 | Repository inspection and architecture assessment | Establish a factual baseline and persistent project documentation before application work | `README.md`; the five files under `docs/` listed below | Documented repository state, proposed architecture, phased roadmap, decision log, known gaps and continuation state | GitHub repository metadata, branch list, recursive tree, README and existing prompt files inspected. No automated tests exist to run. No source code was changed. | Preserve the existing specification; modular monolith; defer auth provider and workspace implementation details |
| FOUND-002 | Root workspace and package-manager baseline | Establish reproducible Node.js/pnpm workspace tooling without application functionality | `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`; README and project docs; temporary runner workflow added and removed during execution | Committed private pnpm workspace baseline and exact lockfile; no app code or application dependencies added | GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) succeeded. Node `v26.13.1`, npm `11.20.0`, pnpm `12.21.0`. `pnpm install --lockfile-only` passed; `pnpm install --frozen-lockfile --ignore-scripts` passed (`Already up to date`); `pnpm -r list --depth -1` listed the private root package only; `package.json` and `pnpm-workspace.yaml` diff was clean. The temporary workflow was removed in the lockfile commit. | DEC-007 and DEC-011 confirmed; Node.js 26 + pnpm 12.21.0 baseline verified |
| FOUND-003 | Strict TypeScript baseline | Establish shared strict compiler conventions and a reproducible type-check command without scaffolding applications | `package.json`, `pnpm-lock.yaml`, `tsconfig.base.json`, `tsconfig.json`, `tooling/typecheck-smoke.ts`; README and project docs; temporary runner workflow added and removed during verification | Added exact TypeScript `7.0.2` dev dependency, strict shared compiler options and `pnpm typecheck`; no app runtime or product functionality added | GitHub Actions run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886) succeeded on Node `v26.13.1` / pnpm `12.21.0`. `tsc --version` → `7.0.2`; frozen install passed; `pnpm typecheck` passed; `tsc --showConfig` assertions verified `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns` and `noEmit`; `git diff --check` passed. Temporary workflow removed. | DEC-012 accepted; shared strict baseline verified; app-specific module settings deferred |
| FOUND-004 | Environment-variable conventions and safe example files | Establish safe environment-file handling and a documented typed validation strategy without scaffolding applications | `.gitignore`, `.env.example`, `docs/ENVIRONMENT_VARIABLES.md`; README, architecture, roadmap, decisions, known issues, handoff and continuation prompt; temporary runner workflow added and removed | Added `UPPER_SNAKE_CASE` and per-service ownership conventions, a future API `DATABASE_URL` placeholder, Git ignore protection and a fail-fast runtime validation strategy. No runtime parser, application code or dependency was added. | GitHub Actions run [#3](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526281184) completed the frozen install, TypeScript check and ignore-rule checks but failed at the final diff step because the default shallow checkout did not contain `HEAD^`. The temporary workflow was corrected to fetch depth 2. Run [#4](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526417953) then succeeded on Node `v26.13.1` / pnpm `12.21.0`: frozen install, `pnpm typecheck`, nested `.env` ignore assertions, `.env.example` allowlist assertion, placeholder-only content check and commit whitespace check all passed. The temporary workflow was removed after verification. | DEC-013 accepted; validation library selection and runtime schema deferred until app scaffolding |
| FOUND-005 | Add local PostgreSQL development environment | Provide a reproducible local database and prove startup, connection and persistence without introducing an ORM or application schema | `docker-compose.yml`, `.env.example`, `docs/ENVIRONMENT_VARIABLES.md`; README, architecture, roadmap, decisions, known issues, handoff and continuation prompt; temporary verification workflow added and removed | Pinned PostgreSQL 18.7 Bookworm image; host port 5432 is loopback-only by default; `pg_isready` health check; named `postgres_data` volume mounted at `/var/lib/postgresql`; documented setup, connection, stop and destructive reset commands. No Prisma dependency, schema, migration or API code was added. | Runs [#5](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527461174) and [#6](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527624425) reached a healthy database and passed authenticated `SELECT 1`, but failed on errors in the temporary persistence-test assertion (first a SQL quoting issue, then a stale grep expectation). After correcting the test harness, run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502) succeeded: `docker compose config --quiet`, health status, loopback binding, `SELECT 1`, numeric probe-row survival after `docker compose down` and container recreation, frozen install, `pnpm typecheck` and `git diff HEAD^ HEAD --check` all passed. The runner removed its temporary database and volume. | DEC-014 accepted; image patch and PG18 volume path pinned; Prisma/schema deferred |
| FOUND-006 | Add baseline CI workflow | Establish a persistent least-privilege workflow for repository checks that currently exist | `.github/workflows/ci.yml`; README, architecture, roadmap, decisions, known issues, handoff and continuation prompt | Added triggers for pushes to `main` and pull requests, read-only `contents` permission, commit-SHA-pinned checkout/setup-node actions, Node.js `26.13.1` and pnpm `12.21.0` verification, frozen dependency install, `pnpm typecheck` and local Compose config validation from a runner-local ignored `.env`. The workflow does not start PostgreSQL and does not claim tests, lint or build coverage. | The first push-triggered run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376) succeeded. Checkout and setup-node actions ran from pinned SHAs; exact toolchain assertions, frozen install, TypeScript check and `docker compose -f docker-compose.yml config --quiet` all passed. | DEC-015 accepted; future test/lint/build steps deferred until their tooling and app source exist |
| FOUND-007 | Scaffold the minimal web and API applications | Establish minimal runnable Next.js and NestJS/Fastify applications without product functionality | apps/web/**, apps/api/**, root package.json, pnpm-lock.yaml, .gitignore, tooling/smoke-apps.sh, .github/workflows/ci.yml, README and project docs/prompt | Added Next.js 16.4.6 + React 19.3.1 web scaffold; NestJS 12.5.1 + Fastify API scaffold with GET /health; Zod startup validation for API PORT; app-specific TypeScript configs extending the shared base; per-app TypeScript 6.0.2 aliases while preserving root TypeScript 7.0.2; workspace dev/typecheck/build/smoke scripts and persistent CI build + smoke coverage. No authentication, Prisma, database access, domain behavior or flag features. | One-time branch verification [#44530499278](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530499278) passed lockfile generation, frozen install, all typechecks, both builds, app HTTP smoke tests, Compose config and diff checks. First persistent PR CI [#44530753656](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530753656) exposed a smoke-script working-directory bug; after correction, persistent PR run [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619) passed every step. The merged main push also passed the same workflow in [run #44532240448](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44532240448). | DEC-016 framework pins; DEC-017 app compiler compatibility; DEC-015 CI extended to build/smoke |
| AUTH-001 | Inspect current authentication requirements and integration options | Compare the two permitted identity providers against the actual Next.js App Router + NestJS/Fastify + PostgreSQL architecture before selecting or installing one | `docs/AUTHENTICATION_ASSESSMENT.md`, `docs/DECISIONS.md`, `docs/PROJECT_ARCHITECTURE.md`, `docs/DEVELOPMENT_ROADMAP.md`, `docs/KNOWN_ISSUES.md`, `README.md`, `docs/DEVELOPMENT_HANDOFF.md`, `new_GPT+_session.md` | Completed official-doc comparison of Clerk and Better Auth. Better Auth is provisionally recommended for self-owned PostgreSQL identity/organization data, dynamic roles and the JWT/JWKS external API path. Clerk is the lower-effort managed alternative, with first-party Next.js and Fastify integration; production custom roles require its B2B Authentication add-on. No provider selected, installed or configured; no app behavior/dependencies changed. | Reviewed official provider docs on 2026-11-19, linked in `docs/AUTHENTICATION_ASSESSMENT.md`. No app tests were applicable because this chunk changed docs only. The full existing PR CI passed in [#44534147853](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44534147853), and post-merge `main` CI passed in [#44534309576](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44534309576). Documentation readback confirms AUTH-001 complete, AUTH-002 pending approval, and no provider installed. | PR #2 merged as `83f5fb1d2a80ab920d9b60ca6e03cfdcd04b62b3`; DEC-006 remains provisional/open; DEC-018 records the recommendation without selecting a provider |
| AUTH-002 | Select and configure exactly one authentication provider | Configure only the user-approved provider in the web server, define the database boundary and add focused setup verification | `apps/web/package.json`, `apps/web/lib/auth.ts`, `apps/web/lib/auth-environment.ts`, `apps/web/app/api/auth/[...all]/route.ts`, `apps/web/.env.example`, CI, lockfile and auth documentation | Selected Better Auth 1.7.25; added PostgreSQL/Kysely adapter with the dedicated `auth` schema target, JWT/JWKS plugin (issuer/audience, 15-minute expiry, minimal user payload), Next.js GET/POST handler, server-only env validation, a safe example and five focused tests. Kept the pnpm release-age policy intact using `better-call` 1.4.5 override. No auth migration, UI, email, Nest guard, organization flows or tenant authorization. | Clean lockfile generation [#44538004810](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44538004810) passed. The final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) passed on PR head `8f59ddc21e949eb14568e8087ae410e1597c2fb8`: frozen install, typechecks, five tests, web/API builds, app smoke checks and Compose validation. PR #3 squash-merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; post-merge `main` CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed all the same checks. | DEC-006 selected Better Auth; DEC-019 isolates the `auth` schema; PR #3 opened against `main` |
| AUTH-003 | Implement the minimal user/principal integration | Define the provider-neutral application identity contract and map a server-validated Better Auth web session to it without adding duplicate user/org tables or API token verification | `packages/contracts/**`, `apps/web/lib/{principal-mapping.ts,current-principal.ts}`, focused mapping tests, web package/lockfile, CI and auth documentation | Added type-only `@feature-flags/contracts/auth` with required `subject` (Better Auth user ID) and optional profile context. Added a typed allowlist mapper and server-only `getCurrentPrincipal()` which calls `auth.api.getSession` with current Next.js request headers; returns null when no valid session exists. Tests prove identity mapping and exclusion of role/organization/permission-like extensions. No database table/migration, sign-in UI, API JWT verification, guard, organization flow or tenant authorization. | Lockfile generation passed in [run #44541731095](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44541731095). PR #4 was squash-merged to `main` as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed frozen install, typechecks, seven tests, production builds, app smoke tests and Compose validation. | DEC-020 defines the shared provider-neutral principal; AUTH-004 now maps verified JWT `sub` to `subject`; PR #4 merged |

| AUTH-004 | Implement the API session/token verification boundary | Verify Better Auth bearer JWTs through JWKS and map only the verified identity subject to the shared application principal | `apps/api/src/auth/auth-token-verifier.ts`, API auth/environment tests, API config and `.env.example`, direct `jose@6.2.17` + shared contracts dependencies, Better Auth EdDSA config, lockfile, CI/smoke changes and auth documentation | Added a reusable `jose` remote-JWKS verifier restricted to EdDSA and non-empty `kid`; validates signature, exact issuer/audience, expiry, `iat` and `sub`; creates `{ subject: verifiedSub }` only. JWKS cache is ten minutes with five-second timeout and 30-second unknown-key refresh cooldown. API startup validates issuer, audience and the exact same-origin `/api/auth/jwks` URL; production requires HTTPS. No guard or route protection. | Initial PR run [#44545542352](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545542352) exposed a missing-subject test-fixture defaulting issue; the fixture was corrected. Final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) passed all steps. PR #5 squash-merged as `caca4a45f70ea34203c111072ac20e351e114608`; post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed all steps. | DEC-020 principal contract; DEC-021 EdDSA/JWKS verifier policy; PR #5 merged |

| AUTH-005 | Add Better Auth email/password sign-in and registration entry points | Provide the initial account entry UX using the selected provider without assuming the auth database schema has been migrated | `apps/web/app/{sign-in,sign-up}/page.tsx`, `apps/web/components/auth-form.tsx`, `apps/web/lib/{auth-client.ts,auth-form-validation.ts,auth-methods.ts,auth.ts}`, homepage/CSS, web auth tests and auth docs | Enabled Better Auth email/password sign-in and registration; set a 12–128 character password policy; disabled automatic sign-in for generic duplicate-email response behavior; left email verification disabled because no transactional sender exists. Added a shared accessible form, client-side validation, generic error responses, and homepage account links. The UI calls Better Auth's standard client methods through the existing Next.js route. **No PostgreSQL migration was run; auth tables remain absent/unverified, so live registration/sign-in is not yet available.** | PR #8 squash-merged as `a503ed4d3070b661f0da5e3f7f7f52547278f9b9`; final PR CI [#44550486689](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550486689) and post-merge main CI [#44550716936](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44550716936) passed frozen install, root/web/API typechecks, 14 web auth/entry-point tests, 13 API auth/environment tests, builds, app smoke checks and Compose validation. | DEC-022 email/password policy; AUTH-006 is the planned schema migration and live account-flow check; PR #8 merged |
| AUTH-006 | Migrate the Better Auth schema and verify account flows | Apply and validate the pinned Better Auth 1.7.25 schema in dedicated PostgreSQL schema `auth`, then prove actual email/password registration, session and JWT/JWKS behavior | `apps/web/lib/{auth-config.ts,auth.ts}`, pinned CLI scripts in `apps/web/package.json`, `apps/web/tooling/auth-flow.integration.mjs`, CI PostgreSQL service, `tooling/smoke-apps.sh`, auth/architecture/environment/handoff docs | Extracted the shared Better Auth configuration so the application runtime and CLI load identical settings. Added `auth:migrate` and read-only `auth:check-schema` commands pinned to `auth@1.7.25`, matching runtime `better-auth@1.7.25`; `database.schemaName: "auth"` scopes the built-in Kysely migration and runtime to the dedicated schema. CI applies and checks core plus JWT/JWKS schema in disposable PostgreSQL 18.7, then verifies signup, persisted user, signin cookie, persisted session, cookie-session lookup, JWT/JWKS endpoints, persisted signing key and cryptographic verification through the existing API verifier. No user-managed persistent database was changed. | PR #10 squash-merged as `509412c651b3d63caa6af5806e08c121ce637158`; final PR CI [#44559838199](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44559838199) passed all steps, including migration/check, root/web/API typechecks, auth tests, builds, live account/JWT integration smoke and Compose validation. | DEC-023 pinning and shared migration configuration; DEC-019 dedicated schema; AUTH-007 is completed in PR #12; see the AUTH-007 registry entry |
| AUTH-007 | Connect verified JWT authentication to the first API route | Apply the existing EdDSA/JWKS verifier in NestJS/Fastify request handling; establish a trusted subject-only principal and protect one API route | `apps/api/src/auth/{auth-token-verifier.ts,bearer-auth.guard.ts}`, `apps/api/src/{app.module.ts,app.controller.ts}`, `apps/api/tooling/auth-guard-http.test.mjs`, API package script and auth/project docs | Added the verifier injection token and a `BearerAuthGuard`; accept one `Authorization: Bearer <JWT>` credential and attach the principal only after verifier success. Missing/malformed/invalid credentials return generic HTTP 401. Protected GET `/auth/me` returns only `{ subject }`; GET `/health` remains public. No organization/membership authorization, tenant scoping, profile/session UX, email delivery or database integration. | Final PR #12 CI [#44568728814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44568728814) and post-merge `main` CI [#44569001312](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44569001312) passed frozen install, Better Auth schema migration/check, root/web/API typechecks, focused auth tests including the real NestJS/Fastify HTTP guard suite, production builds, app smoke checks and Compose validation. | DEC-024; PR #12 |
| AUTH-008 | Add profile/session handling and focused integration tests | Provide the initial signed-in account profile and current-browser session sign-out using Better Auth's cookie session and the provider-neutral principal | `apps/web/app/{page.tsx,profile/page.tsx}`, `apps/web/components/sign-out-button.tsx`, `apps/web/lib/{current-principal.ts,principal-mapping.ts}`, `apps/web/tooling/{principal-mapping.test.mjs,auth-flow.integration.mjs}`, README and auth/architecture/handoff docs | Added server-rendered `/profile` using `getCurrentPrincipal()`; signed-out requests redirect to `/sign-in`; page displays only allowlisted name/email/verification context. Added Better Auth client sign-out with pending and generic-error states. Home page links to profile; mapping tests cover present/absent sessions. CI verifies anonymous redirect, authenticated profile HTML, sign-out, persisted session-row deletion and invalidation of the old cookie. No account editing, multi-device sessions, password recovery, email delivery, organizations or tenant authorization. | Final PR #13 CI [#44573729636](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44573729636) and post-merge `main` CI [#44574122347](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44574122347) passed frozen install, auth-schema migration/check, root/web/API typechecks, focused auth tests, both builds, profile/session/sign-out HTTP smoke and Compose validation. | DEC-025; PR #13 merged as `f7d7e1a22122fb20b0af7e9050f739f5478013e4` |
| ORG-001 | Model organizations and membership | Establish one canonical organization/member source of truth without duplicating Better Auth user records | `apps/web/lib/auth-config.ts`, `apps/web/migrations/0001_organization_membership_constraints.sql`, `apps/web/tooling/apply-organization-constraints.mjs`, `apps/web/tooling/auth-flow.integration.mjs`, package script, CI and organization/auth documentation | Enables Better Auth Organization plugin 1.7.25 in `auth`; member.userId references auth.user.id and equals ApplicationPrincipal.subject. No public duplicate user/organization/member tables or mapping rows. Adds unique `(organizationId,userId)`, reverse user lookup index, restricts public create/delete, and tests FK/unique constraints, multi-org membership, create denial (403) and delete denial (404 with row retained). | PR #14 squash-merged as `c91844788a75cb5a93854b2525cba2e479d008d0`; final PR CI [#44580513369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44580513369) and post-merge main CI [#44581217975](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44581217975) passed every workflow step. | DEC-026; PR #14; completion contingent on final CI and post-merge verification |
| ORG-002 | Add project ownership and lifecycle | Establish project records/lifecycle under the one canonical organization source without duplicating Better Auth organization/user data | `apps/api/package.json`, `apps/api/prisma/{schema.prisma,prisma.config.ts,migrations/**}`, `apps/api/src/{config/environment.ts,prisma/prisma.service.ts,projects/project.service.ts,app.module.ts}`, API tests, `.github/workflows/ci.yml`, `tooling/smoke-apps.sh`, `.gitignore`, `pnpm-lock.yaml`, project/docs/handoff | Adds Prisma 7.10.1 + PostgreSQL driver adapter; Prisma manages only `public.project`. A cross-schema FK links `organization_id` to `auth.organization.id` with RESTRICT delete. PostgreSQL enforces name/slug constraints, per-org slug uniqueness and organization/archive lookup index. ProjectService supports create/list/get/update/soft/idempotent archive; archived slugs remain reserved. No project HTTP controller, membership check, RBAC or tenant middleware is added. | PR #15 merged as `8015ff6b86ec75e1d849a7c6b6fcbe7144f84fe9`; final PR CI [#44589888963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44589888963) and post-merge main CI [#44590253961](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44590253961) passed all steps, including migrations, typecheck, auth tests, project lifecycle/FK integration, builds, smoke and Compose validation. | DEC-027; PR #15 |
| ORG-003 | Add environments under projects | Model environments as lifecycle-managed children of projects, enforce per-project keys and preserve parent ownership | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261120120000_create_environment/migration.sql`, `apps/api/src/environments/environment.service.ts`, `apps/api/src/app.module.ts`, `apps/api/tooling/environment-lifecycle.integration.mjs`, `apps/api/package.json`, CI and documentation | Adds Prisma model and migration for `public.environment`; FK `project_id` to `project.id` uses RESTRICT. PostgreSQL checks name/key format, unique `(project_id, key)` and indexes `(project_id, archived_at)`. EnvironmentService implements create/list/get/update/soft archive, and scopes every operation through parent project plus trusted organization ID. Active operations require an unarchived parent; archival remains possible after parent archive. Archived keys remain reserved. No environment HTTP controller, membership authorization, RBAC or tenant middleware is added. | PR #16 merged as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all steps, including Better Auth/Prisma migrations, strict typechecks, auth tests, project/environment lifecycle integration, builds, app smoke and Compose validation. | DEC-028; PR #16 |
| ORG-004 | Implement membership roles and authorization guards | Reusable permission boundary derived from Better Auth membership and verified API identity | `apps/api/src/organizations/{membership-authorization.service.ts,organization-permission.guard.ts}`, `apps/api/tooling/organization-authorization.integration.mjs`, `apps/api/src/app.module.ts`, `apps/api/package.json`, CI and docs | Maps owner/admin/member roles to organization/project/environment permissions; normalizes Better Auth comma-separated roles; reads canonical `auth.member` by verified subject plus organization; adds `OrganizationPermissionGuard` and `@RequireOrganizationPermission(...)` after bearer authentication. 401 absent identity, 403 non-member/insufficient role; active-org and body/query IDs are not authorization evidence. No product management routes added. | PR #17 merged as `a044226d13f287bbc1284d14cb81e65858307ec4`; final PR CI [#44702657372](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44702657372) and post-merge CI [#44703000521](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44703000521) passed all steps. | DEC-029; PR #17 |
| ORG-005 | Enforce tenant isolation in project/environment service operations | Make canonical membership and per-operation permissions mandatory at the persistence/service boundary | `apps/api/src/projects/project.service.ts`, `apps/api/src/environments/environment.service.ts`, project/environment PostgreSQL integration scripts, handoff and architecture docs | Every operation requires `ApplicationPrincipal`, target organization and operation permission; authorization resolves canonical `auth.member` per call and uses returned organization ID in all Prisma scopes. Environment operations also enforce parent-project ownership. Strict create payloads reject organization/project IDs. No controller, migration or dependency added. | PR #18 squash-merged as `85ff1d5039a396972f874537b06aa6d57e7df788`; final PR-head CI [#44715808948](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715808948) and post-merge main CI [#44716202330](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44716202330) passed all steps, including cross-org role/object-ID tests. | DEC-030; PR #18 |
| ORG-006 | Implement secure organization invitations and acceptance | Use Better Auth canonical invitation/member records with least-privilege roles, verified-recipient acceptance and safe email-delivery failure behavior | Better Auth config/client/environment, Resend email adapter/tests, invitation acceptance page/components, auth callback validation, profile notice and CI integration (22 files) | Adds seven-day invitations restricted to `member`; Better Auth owner/admin invitation permission remains the authorization boundary. Acceptance is limited to the invited account and requires verified email. Resend sends invitation and verification messages when configured; delivery defaults disabled. Failed delivery cancels the persisted pending invitation and an awaited post-create hook rejects undelivered invitations. Re-send is rejected until guarded. Same-origin sign-in/sign-up callbacks preserve the destination. No schema migration or new dependency. | PR #19 squash-merged as `8dd780c8ea4a1291dc10900e88503fafa8d71705`; PR-head CI [#44725757222](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44725757222) and post-merge main CI [#44727931346](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44727931346) passed every step, including disposable-PostgreSQL invitation lifecycle tests. CI uses stub delivery; no live email or developer/production DB access. | DEC-031; PR #19 |
| ORG-007 | Expose project/environment management HTTP controllers | Publish the already-secured project/environment lifecycle operations through authenticated, permission-checked REST routes | `apps/api/src/{app.module.ts,projects/projects.controller.ts,environments/environments.controller.ts}`, `apps/api/tooling/management-api.integration.mjs`, `apps/api/package.json`, CI and docs | Adds project GET/POST/list/detail/PATCH/archive routes and nested environment GET/POST/list/detail/PATCH/archive routes. Every route applies BearerAuthGuard then operation-specific OrganizationPermissionGuard. Controllers delegate to existing services; services independently re-check canonical membership and tenant/parent predicates. Null tenant-scoped operations map to 404; service errors retain 400/403/409. No migration or dependency. | PR #20 squash-merged as `0cb020365da5425f5bc64f1e9a14acac24ab4176`; PR-head CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge main CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed every step, including real NestJS/Fastify HTTP tests against disposable PostgreSQL with signed EdDSA JWTs and local JWKS. | DEC-032; PR #20 |

| FLAG-002 | Create physical flag configuration schema and same-project constraints | Add the forward-only flag/configuration migration and prove project integrity at the database boundary | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261120133000_create_feature_flag_configuration/migration.sql`, `apps/api/tooling/feature-flag-schema.integration.mjs`, CI and project documentation | Creates `public.feature_flag` and `public.flag_environment_config`, project-scoped keys, disabled config defaults, validated keys/names, supporting indexes and composite same-project foreign keys with restrictive deletes. | PR #24 squash-merged as `1e94179d532362b147e8df26502768410a6b894a`; PR-head CI [#44747012128](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747012128) and post-merge main CI [#44747728805](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747728805) passed. Migration tests ran only against disposable PostgreSQL. | DEC-036; PR #24 |
| FLAG-003 | Implement project-scoped feature flag create/read API | Expose authenticated creation, collection read and detail read with independent service-level membership checks | `apps/api/src/flags/{feature-flag.service.ts,feature-flags.controller.ts}`, `apps/api/src/app.module.ts`, `apps/api/src/organizations/membership-authorization.service.ts`, feature flag and authorization integration suites, package scripts, CI and docs | Owner/admin can create; owner/admin/member can read. Strict create payload normalizes kebab-case keys. Creation runs in one transaction, creating disabled config rows for each active environment. List/detail responses include active environment config summaries and scope to the verified organization/project. | Implementation commit `1f3160b60145ad8fd83e30c9a701856facfcedde` passed CI [#44749260730](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44749260730): strict typecheck, database-backed signed-JWT/Fastify HTTP tests, existing suites, both builds, smoke and Compose validation. PR #25 is open and unmerged; no schema migration or new dependency. | DEC-037; PR #25 |

| FLAG-004 | Update flag metadata and environment-specific Boolean state | Add narrowly scoped update endpoints while preserving immutable flag keys and same-project environment integrity | `apps/api/src/flags/{feature-flag.service.ts,feature-flags.controller.ts}`, `apps/api/src/organizations/membership-authorization.service.ts`, feature-flag/authorization integration tests, handoff and project docs | Owner/admin-only `flag:update`; metadata PATCH for name/description; environment PATCH for enabled Boolean; strict validation; independent service-level membership/tenant checks; config upsert for environments created after a flag. No migration or dependency. | Implementation commit `aa529a220cf5259b89b2a048896121ca0a10996e` passed CI [#44751724572](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44751724572), including role authorization and signed-JWT/Fastify HTTP integration on disposable PostgreSQL, strict typecheck, both builds, smoke and Compose. PR #26 open and unmerged. | DEC-038; PR #26 |

FOUND-001 documentation files:
- `docs/DEVELOPMENT_HANDOFF.md`
- `docs/PROJECT_ARCHITECTURE.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
- `docs/KNOWN_ISSUES.md`

The completed chunk is documented in Git history as one focused documentation commit. Verify the resulting commit from the branch history rather than relying on chat context.

## E. Historical development-state snapshot (superseded by Section A)

This section is retained as an earlier project snapshot. For current phase, completed chunk, active owner decisions and production status, use Section A and the latest close-out at the end of this document.

### Earlier completed chunk — FLAG-005
FLAG-005 — feature flag archive lifecycle. PR #27 merged into `main` using regular two-parent merge commit `5ddf0a3ff6d02b1986054ebd375afd6c999686c8`. The three original PR commits are preserved. Final PR-head CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed.

FLAG-003 — project-scoped flag create/list/detail API. PR #25 merged as `f5de3c3fd199495b1ef3c65894cb01fb5dee6ee3`; final PR-head CI [#44750324972](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750324972) and post-merge main CI [#44750912960](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750912960) passed.

### Earlier completed chunk — EVAL-004
EVAL-004 — credential-protected evaluation HTTP API, merged in PR #35. It introduces random per-environment `ff_eval_` bearer credentials, stores only SHA-256 hashes, and supports explicit revocation. Owners/admins with `environment:update` issue credentials for one active environment; the dedicated evaluation guard resolves that environment server-side and never accepts caller-provided tenant/environment selectors. The public route is `POST /evaluation`.

### Historical module and next-chunk snapshot
- Module 12 — Audit logs and approvals. AUDIT-001 schema and AUDIT-002 transactional mutation recording are merged; AUDIT-003 tenant-scoped read API is active; AUDIT-004 approvals remain deferred until audit read integrity is established.
- Last completed: EXP-005 — PR #68 merged to `main` as `3cfd362ca2a7f9ba23e27f2080b6a7774304103b`; final PR-head CI [#45350943431](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45350943431) passed all 32 substantive steps.
- Current chunk: AUDIT-001 — `feat/audit-001-event-schema`, based on the PR #68 merge. It establishes `public.audit_event`, tenant-scope constraints, `user`/`service` actor contract, action/resource identifiers, optional request correlation and before/after snapshots, and CI schema coverage.
- This chunk is schema/contracts only. It does not write audit events from management mutations, expose an audit API, or add approvals. No Neon/production write or deployment is in scope.
### Implemented
- Original specification, strict workspace, PostgreSQL Compose service and persistent CI.
- Next.js/Better Auth authentication pages, server-side cookie session, protected profile/sign-out and trusted organization provisioning/list/switch.
- NestJS/Fastify API, bearer/JWKS verification, project/environment lifecycle and service-level organization/tenant authorization.
- Current Prisma-backed product models and physical migrations for projects, environments and feature flags; create/list/detail routes, owner/admin metadata and environment-state updates, and owner/admin soft archive. This remains the chosen persistence implementation.
- Database-backed API integration covers authorization, strict validation, project/environment scope, config lifecycle, archive idempotence, retained configurations and archived-key reservation.

### Not implemented
ROLL-003 percentage allocation is not yet merged into `POST /evaluation`; attribute targeting, TypeScript SDK, dashboard flag-edit/archive/environment-toggle controls, analytics, experiments, audit history, distributed rate limiting, lint configuration and production deployment. EVAL-005 process-local rate limiting is implemented and merged; this does not provide a shared quota across API replicas.

### Known bugs and limitations
PR CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed. Both used disposable PostgreSQL 18.7; neither touched Neon or production.

### Operator-owned actions and remaining decisions
- Neon development schema bootstrap is complete for Better Auth and product tables; production remains unmigrated. Keep CI isolated on disposable PostgreSQL.
- Configure the Resend key and verified sender in the intended deployment; decide when global sign-up verification and password recovery become required.
- Password recovery, account editing, session lifetime/revocation and multi-device management UX.
- Organization lifecycle/admin UI, invitation administration/re-send and role-management UI.
- Browser-test framework, lint/security tooling, hosting/deployment target and whether Redis is justified.

## F. Latest completed feature chunk — EVAL-002 Boolean evaluation service merged

**Status:** Complete and merged in [PR #33](https://github.com/armanpreet-singh/feature-flags-platform/pull/33) as squash merge commit `fa2d41c0c036fe27593403fe9183a53b748154bc`. Final PR-head CI [#44874494186](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44874494186) passed all 25 workflow steps.

**Implemented:**
- Registered the internal `EvaluationService.evaluate(environmentId, flagKey)` in NestJS.
- Scoped one Prisma query to the exact active environment, active parent project and active flag; selected only the matching configuration's Boolean `enabled` value.
- Preserved explicit configured `false` as `CONFIGURED`; unknown/archived/inactive/missing configurations share `false` / `DEFAULT`.
- Rejected malformed flag keys with HTTP 400 before database access and propagated persistence failures.
- Added mocked-Prisma scope/result tests, package command and permanent CI verification.

**Boundary:** No public endpoint, credential issuance/verification, user context, targeting, schema migration, Neon write or Render configuration/deployment change was part of EVAL-002.

## G. Previous completed feature chunk — EVAL-001 evaluation contract merged

**Status:** Complete and merged in [PR #32](https://github.com/armanpreet-singh/feature-flags-platform/pull/32) as squash merge commit `5fae0e57f41a55dcbd46a3d3026d4718a9bbea22`. Final PR-head CI [#44872801162](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44872801162) passed all 24 workflow steps.

**Implemented:**
- Shared `@feature-flags/contracts/evaluation` request/response types and stable `CONFIGURED` / `DEFAULT` reason values.
- Configured Boolean result contract and common fail-closed `false` / `DEFAULT` semantics for unknown/archived flags and missing configuration.
- Canonical flag-key predicate, response helpers, focused Node tests and permanent CI verification step.
- Roadmap, architecture, decision, handoff, README, known-issues and continuation documentation.

**Boundary:** No evaluation endpoint, credential issuance/verification, user context, database migration, Neon write or Render configuration change was part of EVAL-001.

## H. Previous completed feature chunk — FLAG-006 dashboard basics merged

**Status:** Complete and merged in [PR #31](https://github.com/armanpreet-singh/feature-flags-platform/pull/31) by squash commit `7860101ee79d5aa4a3d54f0ab6b3a13bee076451`. Final PR-head GitHub Actions CI [#44871476362](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44871476362) passed every workflow step.

**Implemented:**
- Signed-in, server-rendered `/dashboard` scoped to the active Better Auth organization.
- Project list/create and selected-project flag list/create.
- Read-only enabled/disabled state for each active environment.
- Server-to-server API requests using a Better Auth JWT created from the validated cookie session. The browser does not receive the bearer token; NestJS continues to verify identity, membership, permission and tenant/project scope independently.
- Input parsing tests and roadmap/handoff/README/environment documentation updates.

**Deployment boundary:** No Render environment mutation was included. The Render web service still needs `FEATURE_FLAGS_API_URL=https://feature-flags-api-dev-qskg.onrender.com` and a redeploy before the live web deployment can call the API. No Neon or production schema change was part of this chunk.

## I. Previous completed feature chunk — FLAG-005 merged

### FLAG-005 — Feature flag archive lifecycle

**Status:** Complete and merged in [PR #27](https://github.com/armanpreet-singh/feature-flags-platform/pull/27) using regular two-parent merge commit `5ddf0a3ff6d02b1986054ebd375afd6c999686c8`. The PR contains three original commits; the merge commit preserves them as the second parent. The `main` branch now points to this merge commit.

**Implemented:**
- Added owner/admin-only `flag:archive`; members retain read access but cannot archive flags.
- Exposed `DELETE /organizations/:organizationId/projects/:projectId/flags/:flagId` as a soft-archive action. The route applies bearer authentication and organization permission checks; FeatureFlagService independently checks canonical membership.
- Scoped archive operations to the authorized organization, route project and flag ID. Child flag archival remains possible after its parent project has been archived.
- Made archival idempotent; repeated requests preserve the original `archivedAt` timestamp.
- Hid archived flags from list/detail reads and blocked metadata/configuration updates. Archived keys remain reserved and configuration rows are retained. Physical deletion is not exposed.

**Verification passed:** Final PR-head CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed. The workflow included schema checks/migrations and API HTTP integration against disposable PostgreSQL 18.7, strict TypeScript, auth/JWT and authorization tests, both application builds, smoke tests and Compose validation.

**Database boundary:** These CI runs used disposable PostgreSQL only. No Neon or production application migration was applied.

Historical continuation note: EVAL-001 through EVAL-005 are complete and merged. Current phase and next approved task are recorded in Section Q below.

## J. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected integration branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` as the original specification. `new_GPT+_session.md` is the live continuation prompt; update it in the repository after each chunk rather than relying on a prompt pasted into chat.
- The current application has working authentication, organization/project/environment management, flag-management APIs through archive and the first dashboard slice. Evaluation behavior, SDK, rollouts, targeting, analytics, experiments and production operation remain incomplete.
- The permanent CI workflow validates Better Auth 1.7.25 and Prisma product migrations against disposable PostgreSQL 18.7. Neon development migrations were applied on 2026-11-21; production remains unmigrated.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.




## Historical implementation note — ROLL-003 percentage-rollout evaluation integration (2026-11-21)

Working branch: `feat/roll-003-percentage-rollout-evaluation`, based on ROLL-002 PR #38 squash merge `c14f077b79670a170b805691c8c962dae958bde7`. Review PR: [#39](https://github.com/armanpreet-singh/feature-flags-platform/pull/39).

- Adds `FlagEnvironmentConfig.rolloutPercentage`, a non-null PostgreSQL `SMALLINT` defaulting to 100 with a database check constraint limiting values to 0–100. Existing rows preserve full rollout behavior.
- The existing owner/admin-only PATCH route for one flag/environment accepts `enabled` and/or `rolloutPercentage`. At least one property is required. Percentage-only updates preserve `enabled`; creating a config through a percentage-only update remains disabled by default. New configs start at 100%.
- Evaluation keeps `enabled=false` as a hard off switch. Enabled configurations at 100% retain the existing `CONFIGURED` response. Percentages below 100% use `getRolloutBucket(flag.id, userId)` and the v1 threshold `bucket < rolloutPercentage * 100`; those responses use reason `ROLLOUT`. Unknown/missing configurations remain false/`DEFAULT`.
- Tests cover 0%, 52%/53% around a known bucket 5207, 100%, disabled override, cross-environment stability, configuration validation/preservation, default 100%, and the database range constraint.
- CI run [#44903720271](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903720271) passed all 30 workflow steps on implementation commit `858e1f97d6c9ef9cdc06be40d123f53e64fe869c`. The final PR-head CI run [#44903997580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903997580) later passed all 30 workflow steps before PR #39 was squash-merged.
- CI migrations/integration tests use disposable PostgreSQL. No Neon/production migration or Render deployment was part of this PR.


## K. Latest completed chunk — ROLL-003 percentage rollout evaluation

**Status:** Complete and merged in [PR #39](https://github.com/armanpreet-singh/feature-flags-platform/pull/39) as squash merge `1426810fdb631a5e1f4fc5a348ea34e9bc24c369`.

**Verification:** Final PR-head CI [#44903997580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903997580) completed successfully with all 30 workflow steps. The workflow applied migrations and ran integration tests against disposable PostgreSQL. The merge commit currently has no separate workflow run surfaced by the commit-run lookup; do not describe a post-merge main CI run as confirmed.

**Implemented:**
- Added the per-environment `rollout_percentage` SMALLINT, default 100 and database constraint 0–100.
- Extended the owner/admin configuration endpoint with optional `enabled` and `rolloutPercentage` partial updates; percentage-only updates preserve enabled state.
- Integrated the ROLL-002 deterministic bucket into evaluation while retaining disabled override, 100% CONFIGURED behavior and fail-closed missing-config defaults.
- Tests cover allocation cutoffs, 0%/100%, missing/invalid user context, disabled override, same flag/user bucket across environments, management authorization/validation and database constraints.

**ROLL-004 disposition:** Its roadmap verification criteria (allocation boundaries, missing identifiers and consistency with automated tests) were exercised in the ROLL-003 evaluation, contract and management integration suites. ROLL-004 is recorded as covered by ROLL-003; no duplicate chunk is needed.

**Boundary:** No Neon or production migration and no Render deployment was performed.

## L. Latest completed chunk — RULE-001 targeting contract

**Status:** Complete and merged in [PR #40](https://github.com/armanpreet-singh/feature-flags-platform/pull/40) as squash merge `2a427d3047817b8069596fc62dd7006e352c9f4c`. Final PR-head CI [#44905057215](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44905057215) passed all 30 workflow steps.

- Published the shared atomic operator vocabulary: `exists`, `equals`, `notEquals`, `in`, `notIn`, `contains`, `startsWith`, `endsWith`, `greaterThan`, `greaterThanOrEqual`, `lessThan` and `lessThanOrEqual`.
- Typed each operand by operator: Boolean for `exists`; scalar string/finite number/Boolean/null for equality; a 1–50 scalar tuple for membership; string for string matching; finite number for numeric ordering.
- Recorded missing-key, type-mismatch, null and case-sensitivity semantics in DEC-048.
- The existing evaluation contract CI test asserts the exact operator registry and membership limit. Predicate execution, rule composition/order, persistence and API management were explicitly deferred to later RULE chunks.
- No database migration or dependency is required.

**Next task:** RULE-002 — implement atomic attribute predicates and runtime condition validation. This is now the current chunk on `feat/rule-002-attribute-predicates`.

## M. Completed chunk — RULE-002 atomic attribute predicates

**Status:** Complete and merged in [PR #41](https://github.com/armanpreet-singh/feature-flags-platform/pull/41) as squash merge `1e26a0c945c02db3b95f39e67d768f2bf21abfdd`. Final PR-head CI [#45009427811](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45009427811) and post-merge main CI [#45010802791](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45010802791) passed all 30 workflow steps.

- Added strict `parseEvaluationAttributeCondition(input)` validation for `{ attribute, operator, value }` and all DEC-048 operator operand constraints.
- Added pure `evaluateEvaluationAttributeCondition(attributes, input)` for all 12 operators; conditions are revalidated at evaluation time and invalid inputs fail closed.
- Preserved own-property presence, missing-versus-null behavior, type-aware scalar comparison, case-sensitive string matching and numeric-only ordering.
- Tests cover accepted/rejected operand types, sparse and oversized membership arrays, all operator result paths, negative type mismatch, missing/null, own properties and malformed attribute containers.
- No schema migration, dependency, Neon/production write or deployment.

## N. Completed chunk — RULE-003 ordered targeting rules

**Status:** Complete and merged in [PR #42](https://github.com/armanpreet-singh/feature-flags-platform/pull/42) as squash merge `a1e01be7d0f0cbe858c1be0ddb83b1011c36d2f4`. Final PR-head CI [#45011492650](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45011492650) and post-merge main CI [#45012426935](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45012426935) passed all 30 workflow steps.

- Added strict bounded ordered targeting rule parsing with 1–10 atomic conditions per rule and 0–100 rules per set.
- Added explicit all/any composition and deterministic first-match-wins precedence, including false-result short-circuit.
- Valid empty/no-match sets return `{ matched: false }`; invalid input returns `null`; fallback remains caller-owned.
- Tests cover invalid shapes/bounds, all/any behavior, no-match and conflicting matching rules.
- No schema migration, dependency, Neon/production write or deployment.

## O. Completed chunk — RULE-004 reusable user segments

**Status:** Complete and merged in [PR #43](https://github.com/armanpreet-singh/feature-flags-platform/pull/43) as squash merge `3d2510e1c2fe72e8568f41fc16d74d5cbd10cde1`. Final PR-head CI [#45013121624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013121624) and post-merge main CI [#45013437369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013437369) passed all 30 workflow steps.

- Added strict reusable segment definitions with unique keys, bounded all/any atomic predicates and a dense registry.
- Extended ordered targeting rules with positive `segment` and negative `notSegment` references; unknown references and malformed attributes fail closed.
- Segment definitions cannot nest; the same segment can be reused across rules.
- Tests cover strict/duplicate/bounded definitions, all/any membership, positive/negative reuse and unknown refs.
- No schema migration, persistence, Neon/production write or deployment.

## P. Completed chunk — RULE-005 persisted targeting and evaluation integration

**Status:** Complete and merged in [PR #44](https://github.com/armanpreet-singh/feature-flags-platform/pull/44) as squash commit `45d3cbcb347659528485ce95aea70a766a27f6f3`. Final PR-head CI [#45014357507](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014357507) and post-merge main CI [#45014770819](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014770819) passed.

- Added non-null per-environment JSONB targeting with strict shared validation and default `{ rules: [], segments: [] }`.
- Extended the authorized environment config PATCH with partial-update preservation.
- Integrated ordered targeting/segments before percentage-rollout fallback while preserving disabled hard-off and missing-config defaults.
- Invalid persisted targeting and unresolved references fail closed.
- CI migration/schema tests use disposable PostgreSQL only. No Neon/production migration or Render deployment.

## Q. Completed chunk — SDK-001 public TypeScript SDK API

**Status:** Complete and merged in [PR #45](https://github.com/armanpreet-singh/feature-flags-platform/pull/45) as squash commit `7cc97913c89653e294a02d7ebd2df45bb34177cb`. Final PR-head CI [#45015702210](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45015702210) and post-merge main CI [#45016166436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45016166436) passed all 30 workflow steps.

- Added type-only `@feature-flags/contracts/sdk` exports for client options, evaluation context, Boolean evaluation and factory signature.
- Reused the stable EVAL request/context contract; required an explicit Boolean caller default and excluded tenant/environment selectors from options/context.
- Added compile-time consumer checks and `docs/SDK_API.md` plus DEC-052.
- No runtime SDK package, HTTP client, cache, dependency or deployment was included.

## R. Completed chunk — SDK-002 SDK package and build configuration

**Status:** Complete and merged in [PR #46](https://github.com/armanpreet-singh/feature-flags-platform/pull/46) as squash commit `8e03a8335b700cff7e8d7a7a68022cfd7e9bcc86`. Final PR-head CI [#45017036892](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45017036892) and post-merge main CI [#45017722138](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45017722138) passed all workflow steps.

- Added the private `@feature-flags/sdk` workspace package with explicit ESM exports, strict NodeNext/ES2022 build output, declaration/source maps and SDK-001 type re-exports.
- Integrated frozen workspace install, package typecheck/build, root scripts and the permanent CI build step.
- Kept the package private because generated declarations still depend on the private contracts workspace.
- No runtime factory, HTTP request, credential handling, cache/error semantics, migration, Neon/production write or deployment was included.

## S. Completed chunk — SDK-003 client initialization and scoped credential handling

**Status:** Complete and merged in [PR #47](https://github.com/armanpreet-singh/feature-flags-platform/pull/47) as squash commit `320ec3ea44e040fdf13993e176827e514fa956f3`. Final PR-head CI [#45018319288](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45018319288) and post-merge main CI [#45024911756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45024911756) passed all 30 workflow steps.

- Exported synchronous `createFeatureFlagsClient` from the SDK package.
- Strictly validated the absolute HTTP(S) API base and own-data-only `{ apiUrl, credential }` options; rejected tenant/environment selectors, inherited/accessor values, and URL credentials/query/fragment.
- Required the exact raw `ff_eval_[A-Za-z0-9_-]{43}` credential; stored it and the normalized URL in private instance fields.
- Added initialization tests and a persistent CI step. No runtime dependency, database migration, Neon/production write or deployment.

## T. Completed chunk — SDK-004 authenticated Boolean evaluation (2026-11-22)

- PR #48: https://github.com/armanpreet-singh/feature-flags-platform/pull/48
- Squash merge: `10d1227883c5eed106c78da0c7e608dd98e5559d`.
- Final PR-head CI [#45025390318](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45025390318) passed all 31 workflow steps on the exact reviewed head.
- Post-merge main CI [#45025743035](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45025743035) passed all 31 workflow steps on the squash merge commit.
- Implemented authenticated `POST {apiUrl}/evaluation`, exact response validation, caller-default mapping for `DEFAULT`, and request/body credential isolation.
- No runtime dependency, DB migration, Neon/production write or deployment.

## U. Completed chunk — SDK-005 cache, error and lifecycle semantics (2026-11-22)

- PR #49: https://github.com/armanpreet-singh/feature-flags-platform/pull/49
- Squash merge: `1c6f1bf830a0eaa7bfc7bbd7781bd29f81fc23ac`.
- Final PR-head CI [#45026849516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45026849516) and post-merge main CI [#45027241173](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027241173) passed all 31 workflow steps.
- Added bounded per-client caching, caller-specific default mapping, safe in-flight coalescing, bounded retries with Retry-After, per-call timeout/abort and typed error classifications.
- Added deterministic SDK tests for cache expiry, coalescing, retry, HTTP/rate-limit errors, invalid responses, timeout, abort and error sanitization.
- No runtime dependency, Redis, API/database schema change, migration, Neon/production write or deployment.

## V. Completed chunk — SDK-006 documentation and Node.js integration example

- PR #50: https://github.com/armanpreet-singh/feature-flags-platform/pull/50
- Squash merge: `b260e5186ab9e9ec1f8bb5ce7f8a890700528337`.
- Final PR-head CI [#45027705688](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027705688) and post-merge main CI [#45028167525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45028167525) passed all 31 workflow steps.
- Added the server-side SDK quickstart, credential issue/revoke and secret-storage guidance, executable Node.js example, package runner and deterministic Fetch-stub tests.
- The SDK package remains private pending a public contracts/declaration strategy. No new runtime dependency, schema change, migration, Neon/production write or deployment.

## W. Completed chunk — LIVE-001 authorized, refresh-only SSE contract

- PR #51: https://github.com/armanpreet-singh/feature-flags-platform/pull/51
- Squash merge: `2082acd15868c3c7a214da65a3562d134d17776f`.
- Final PR-head CI [#45029206602](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45029206602) and post-merge main CI [#45160229032](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45160229032) passed all 32 workflow steps.
- Defined `@feature-flags/contracts/realtime`, strict versioned refresh-only event payload, environment-scoped credential authorization, no replay semantics, and bounded-lifecycle protocol. Added contract tests and DEC-057.
- No stream controller, publisher, schema migration, Redis, Neon/production write or deployment.

## X. Completed chunk — LIVE-002 authenticated SSE server stream and bounded lifecycle

- PR #52: https://github.com/armanpreet-singh/feature-flags-platform/pull/52
- Squash merge: `d7239cf5fa25a9c5f9f61e4c087a41aec8b4c0ba`.
- Final PR-head CI [#45162902103](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45162902103) and post-merge main CI [#45163512906](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45163512906) passed all 32 workflow steps.
- Added authenticated `GET /evaluation/events`, five-per-credential and 1,000-total connection caps, comment heartbeats, batch digest/environment revalidation, revocation/disconnect cleanup, and the process-local refresh publisher seam.
- Added unit and disposable-PostgreSQL HTTP integration tests. No database schema change, Redis, Neon/production write or deployment.

## Y. Completed chunk — LIVE-003 process-local configuration refresh publisher

- PR #53: https://github.com/armanpreet-singh/feature-flags-platform/pull/53
- Squash merge: `4a51cac0b802ba024cc11dfba91e27647c3e5b35`.
- Final PR-head CI [#45165295658](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45165295658) and post-merge main CI [#45166085999](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45166085999) passed all 32 workflow steps.
- Added post-commit environment-scoped notification publication after flag creation, per-environment configuration upserts and first-time flag archival. Metadata-only updates do not publish; failed subscribers are isolated.
- Added a write-error unit test and disposable-PostgreSQL/Fastify integration with two environment streams covering create, scoped updates, no-event metadata changes, archive broadcast and credential cleanup.
- No schema migration, Redis, Neon/production write or deployment.

## Z. Completed chunk — LIVE-004 SDK refresh subscriptions and reconnect recovery

- PR #55: https://github.com/armanpreet-singh/feature-flags-platform/pull/55
- Squash merge: `e8ec29d7644f7ccdb90d4ed53def8e2d441d8188`.
- Exact PR head `e126284f9664c3a80091e088908b2ff1f9c2ad5b` passed final PR-head CI [#45168637031](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45168637031); post-merge main CI [#45171672525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45171672525) passed all 32 workflow steps.
- Added authenticated SDK Fetch streaming, strict refresh-event parsing, cache/in-flight invalidation, reconnect catch-up and bounded lifecycle controls.
- No runtime dependency, Redis, schema change, migration, Neon/production write or deployment.

## AA. Completed chunk — LIVE-005 end-to-end refresh and credential-revocation verification

**Branch:** `feat/live-005-refresh-e2e-verification`, based on LIVE-004 PR #55 squash merge `e8ec29d7644f7ccdb90d4ed53def8e2d441d8188`.

**Objective:** Exercise the public SDK and API together to prove refresh catch-up, live stale-state invalidation and fail-closed behavior after environment credential revocation.

**Implementation scope:**
- Use the built public SDK against the actual Nest/Fastify API backed only by disposable PostgreSQL.
- Simulate a transient initial stream connection failure, mutate the flag while disconnected, then verify the reconnect callback re-evaluates and observes the latest configuration despite no durable replay.
- Mutate configuration with the stream connected and prove a valid refresh event invalidates cached evaluation state before the callback re-evaluates.
- Revoke the active environment credential through the authorized management route; force server stream revalidation; prove the SDK receives terminal 401 and does not retry indefinitely.
- Invalidate SDK cache and in-flight work on terminal 401/403 so a subsequent `evaluateBoolean` request reaches the API and returns an authentication error instead of serving a pre-revocation cached result.
- Add deterministic SDK unit coverage for terminal-auth cache invalidation and make the API integration command build the SDK before importing it.

**Acceptance:** SDK and API integration tests plus full exact-final-head CI pass strict typecheck, disposable PostgreSQL suites, SDK/web/API builds, smoke tests and Compose validation.

**Completion evidence:** PR #56 squash merge `88cd581a1e0c6134fe26b532b2df475994ced489`; final PR-head CI [#45176638800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45176638800) and post-merge main CI [#45177547771](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45177547771) passed all 32 workflow steps.

**Boundaries:** no production/Neon writes, migration, Render deployment, Redis, event persistence/replay, package publication or runtime dependency.

## AB. Completed chunk — ANALYTICS-001 evaluation and exposure event contracts

- PR #57 squash-merged as `3b8613cced70c859f7e33e3d6e2d3d669e31cc77`.
- Final PR-head CI [#45179443248](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45179443248) and post-merge main CI [#45180309451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45180309451) passed all 33 steps.
- Added strict evaluation/exposure v1 contracts, parser, privacy boundaries, compile/runtime tests and DEC-062.
- No ingestion endpoint, database table or migration was added in ANALYTICS-001.

## AC. Completed chunk — ANALYTICS-002 authenticated ingestion and idempotency

**Branch:** `feat/analytics-002-authenticated-ingestion`, based on ANALYTICS-001 squash merge `3b8613cced70c859f7e33e3d6e2d3d669e31cc77`.

**Objective:** Add a credential-authenticated event ingestion endpoint that derives environment scope server-side, validates and normalizes batches, pseudonymizes optional subjects and persists events idempotently.

**Implementation scope:**
- Add `POST /analytics/events` guarded by the existing environment-scoped `ff_eval_` credential.
- Accept batches of 1–100 version-1 evaluation/exposure events; reject raw identity/context, client-computed subject IDs, unknown fields and tenant/environment selectors.
- Accept optional non-PII `subjectKey` only when a dedicated `ANALYTICS_SUBJECT_HMAC_SECRET` (minimum 32 characters) is configured; derive an HMAC-SHA-256 digest with environment domain separation. Aggregate-only events remain available without this secret.
- Validate exposure references against an evaluation event in the same environment, flag and subject.
- Persist normalized events with environment/event uniqueness, indexes and database constraints. Identical replays are safe; conflicting ID reuse returns 409 with an atomic rollback.
- Add disposable-PostgreSQL HTTP integration tests, optional secret configuration tests, DEC-063, API documentation and roadmap/handoff updates.

**Boundaries:** no Neon or production migration/write, deployment, Redis/BullMQ, queue/worker, aggregation, reporting or retention job. CI applies the migration only to disposable PostgreSQL.

**Completion evidence:** PR #58 squash merge `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`; final PR-head CI [#45182762437](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45182762437) and post-merge main CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed all 33 steps. The migration ran only against disposable PostgreSQL in CI.


## AD. ANALYTICS-002 merge and verification evidence

- PR #58 squash-merged to `main` as `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`.
- Branch: `feat/analytics-002-authenticated-ingestion`; implementation head before this documentation update: `281f9620c99f9b3a09efc617da567f0623cdc396`.
- Initial full-head CI [#45181970605](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45181970605) passed all 33 workflow steps, including Prisma migration, analytics HTTP/DB integration, strict typecheck, SDK/web/API builds, smoke checks and Compose validation.
- Final PR-head CI [#45182762437](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45182762437) and post-merge main CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed all 33 workflow steps.
- The migration was exercised only against disposable PostgreSQL in CI. No Neon/production migration/write or Render deployment occurred.


## AE. ANALYTICS-003 queue assessment — deferred by DEC-064

- No asynchronous analytics consumer, scheduler, external side effect or long-running transformation currently exists. ANALYTICS-002 validates 1–100 events and synchronously persists them in one PostgreSQL transaction.
- Redis/BullMQ would add an operational dependency without serving current work. No Redis package, service, secret, worker or hosted resource is added.
- Keep ingestion synchronous and PostgreSQL authoritative. Reassess when ANALYTICS-004 demonstrates measured aggregation/backfill latency, volume or retry/backpressure needs that bounded SQL cannot meet.
- When a queue is justified, bridge committed DB state with a transactional outbox, deterministic jobs, idempotent consumers, bounded retry/dead-letter behavior and queue lag/health metrics.
- DEC-064 records the gate. Next active implementation: ANALYTICS-004, database-native aggregation.
- Base `main` commit: `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`; post-merge CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed 33/33.


## ANALYTICS-004 — bounded UTC daily rollups (review pending)

- Canonical event storage remains authoritative in `public.analytics_event`.
- Added `public.analytics_daily_rollup` with environment/flag/UTC-date identity and 64-bit evaluation, enabled, disabled and exposure counts; no event payload or subject pseudonym is copied.
- `AnalyticsAggregationService.rebuildDailyRollups(startInclusive, endExclusive)` accepts only complete UTC-day boundaries and a 1–31 day window. It serializes rebuilds with a transaction advisory lock and atomically replaces buckets from a grouped SQL query over canonical `occurred_at` values.
- The `analytics:aggregate` operator command accepts `YYYY-MM-DD YYYY-MM-DD` (end exclusive) after the API package has been built. Run it only with the intended API environment/database configuration.
- Integration coverage exercises the existing authenticated ingest fixtures, exact daily counts, UTC/end-exclusive boundaries, late arrival, repeated/concurrent rebuilds and range validation against disposable PostgreSQL.
- ANALYTICS-003 remains deferred by DEC-064. No queue, scheduler, public stats endpoint, Neon/production migration/write or deployment was added. ANALYTICS-005 is next.


## ANALYTICS-005 completion — PR #62 merged

- Added management route `GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/analytics/stats`; authentication uses the verified management JWT, not an `ff_eval_` SDK credential.
- Added explicit `analytics:read` organization permission for owner/admin/member roles; the service independently verifies membership and active environment/project ownership against the canonical organization ID.
- Required inclusive UTC `from` and `to`, enforced 31 calendar days, optionally filtered a valid `flagKey`, and rejected unknown query parameters.
- Reads only `analytics_daily_rollup`, returns decimal-string BIGINT totals and daily rows, and omits raw event data/subject pseudonyms.
- Disposable-PostgreSQL integration covers management auth, member access, SDK credential rejection, tenant/environment scope, filters, invalid dates, range bounds and empty results.
- PR #62 squash-merged as `9ccc7ca41bc42a3d4c605d806f81aaa7add363eb`; final PR-head CI [#45194152545](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45194152545) and post-merge main CI [#45196506414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45196506414) passed all 33 steps.

## ANALYTICS-006 current implementation status

- Branch: `feat/analytics-006-dashboard`, based on PR #62 merge commit `9ccc7ca41bc42a3d4c605d806f81aaa7add363eb`.
- Adds `/dashboard/analytics` as a server-rendered consumer of the existing ANALYTICS-005 stats endpoint and membership-scoped project/environment list routes.
- Keeps the Better Auth management JWT on the server, restricts environments to the selected project, defaults to seven UTC days, caps inclusive filters at 31 days and validates optional flag keys.
- Shows aggregate totals and daily rows while retaining BIGINT counters as decimal strings. Empty rollup rows are explained; the view never triggers the operator aggregation command.
- Adds deterministic filter tests and a dedicated web CI step. No schema, API, production/Neon, migration or deployment work.

## EXP-001 completion — PR #64 merged

- PR #64: https://github.com/armanpreet-singh/feature-flags-platform/pull/64
- Branch: `feat/exp-001-experiment-variant-model`; based on ANALYTICS-006 PR #63 merge `b3b0644621d123b7e098f931f8bedc12495a059e`.
- Adds project-scoped Prisma `Experiment` and `ExperimentVariant` models, same-project flag FK, checked lifecycle, JSON-object payload, experiment-scoped variant keys, restrictive FKs and a partial unique index for at most one control.
- PR #64 was regular-merged to `main` as `7e81da5c769e928394ef4d48326f9e3c068eaeb5`. Post-merge CI [#45207574029](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45207574029) succeeded. Migration verification runs only against disposable PostgreSQL.

## EXP-002 completion — PR #65 merged

- PR #65: https://github.com/armanpreet-singh/feature-flags-platform/pull/65
- Branch: `feat/exp-002-traffic-allocation-assignment`, based on PR #64 merge commit `7e81da5c769e928394ef4d48326f9e3c068eaeb5`.
- Adds `ExperimentVariant.allocationWeight`, persisted as PostgreSQL SMALLINT basis points (0–10,000), with a zero default and database range check.
- Adds a pure deterministic assignment primitive. A versioned SHA-256 hash over experiment UUID and validated user ID produces an unbiased 0–9,999 bucket. Variant-key-sorted half-open intervals allocate that bucket according to weights.
- The helper rejects incomplete allocation, fewer than two traffic-receiving variants, missing/multiple positively allocated control arms, duplicate identifiers/keys and invalid experiment/user inputs. Subject assignments are computed, not persisted.
- PR #65 regular-merged as `243efa28f5b7f5f85a90a3af665fdca4d818f9dd`; final PR-head CI [#45342346314](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45342346314) and post-merge main CI [#45344101020](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45344101020) succeeded.



## EXP-003 completion — PR #66 merged

- PR #66: https://github.com/armanpreet-singh/feature-flags-platform/pull/66
- Branch: `feat/exp-003-exposure-conversion-events`, based on the EXP-002 merged tree.
- Extends the version-1 analytics event contract with `experiment.exposed` and `experiment.converted` events. Exposure ingestion verifies the running project experiment, positively weighted variant, successful same-flag/same-subject evaluation and EXP-002 deterministic assignment.
- Conversion ingestion requires an earlier same-environment exposure with matching experiment, variant, flag and pseudonymous subject. Late conversions remain valid while an experiment is paused or completed.
- Adds typed experiment/variant event references and source exposure references to canonical `analytics_event`; raw `subjectKey` is HMACed and never stored.
- PR #66 merged to `main` as `8d891c4039f8ac85aa275c5bbbf2d41cccca9285`. Final PR-head CI [#45344853963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45344853963) passed all 32 workflow steps.
- No conversion rollup, report, SDK auto-emission, assignment persistence, lifecycle API, Neon/production migration/write or deployment was added. EXP-004 owns reporting.
 
## EXP-004 completion — PR #67 merged

- PR #67: https://github.com/armanpreet-singh/feature-flags-platform/pull/67
- Adds the read-only management endpoint `GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/experiments/:experimentId/report`, requiring a verified management JWT and `analytics:read`.
- Service-level checks validate opaque Better Auth organization IDs, canonical membership, non-archived environment/project scope and experiment ownership by the selected project. Experiments are project-scoped; metrics are filtered by selected environment.
- Requires inclusive UTC `from`/`to` dates (maximum 31 calendar days) and one strict lowercase kebab-case `conversionKey`. Conversions count only when they reference exposures inside the same report cohort/time window.
- Returns every configured variant and privacy-safe decimal-string event/unique-subject counts with a two-decimal descriptive conversion rate. No raw event, payload or subject identifier is returned.
- PR #67 merged to `main` as `5dd7984f44c166d51b7badc0a6bfc4b8649a7527`; final PR-head CI [#45348429823](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45348429823) passed all 32 substantive steps.

## EXP-005 completion — PR #68 merged

- PR #68 merged to `main` as `3cfd362ca2a7f9ba23e27f2080b6a7774304103b`; final PR-head CI [#45350943431](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45350943431) passed all 32 substantive steps.
- Adds statistical-readiness diagnostics to the EXP-004 report, detects cross-variant subjects and explicitly withholds inferential claims while historical assignment/allocation cannot be verified. See DEC-072.

## AUDIT-001 current implementation — audit event schema and actor model

- Branch: `feat/audit-001-event-schema`, based on PR #68 merge commit `3cfd362ca2a7f9ba23e27f2080b6a7774304103b`.
- Adds Prisma `AuditEvent` and `public.audit_event` with canonical organization ownership, optional project/environment context, actor type/ID, action, resource type/ID, optional request ID, database event time, optional before/after JSON-object snapshots and safe metadata.
- Adds composite database FKs so project context must belong to the event organization and environment context must belong to that project. Actor type is `user` or `service`; user actor ID is the verified Better Auth JWT subject, while service IDs are stable application-owned identifiers.
- Actor IDs intentionally remain opaque text without an `auth.user` FK, avoiding coupling audit history to profile lifecycle. No email, display name or credential material is captured as actor identity.
- Adds shared `AuditActor` contract, indexes for organization/project chronology and resource/actor lookups, and disposable-PostgreSQL schema tests in CI.
- This chunk does not write records from management mutations or expose a read API. AUDIT-002 owns mutation recording; AUDIT-003 owns tenant-scoped retrieval. No Neon/production write or deployment is in scope.


## AUDIT-002 completion — PR #70 merged

- Merge commit: `3141602942622a7856c371ab446dcf273b943dc9`; final PR-head CI [#45359245759](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45359245759) passed all 38 workflow steps.
- Adds a transaction-client-only `AuditService` for project, environment, feature-flag, environment-configuration and evaluation-credential lifecycle writes. Each event is committed atomically with its mutation.
- Safe snapshots omit free-form descriptions, targeting content, evaluation tokens and token hashes; metadata lists changed field names only. Verified JWT subject is the sole user actor identifier.
- Disposable-PostgreSQL integration verifies successful events, no-op/archive/revocation idempotency, denied writes and rollback on audit-failure. No Neon/production writes, migrations or deployments.


## AUDIT-003 completion — PR #71 merged

- Merge commit: `12b0ccfcf93e625b24a21d615a9e338e97af6866`; final PR-head CI [#45364577482](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45364577482) passed all 39 workflow steps.
- Adds read-only `GET /organizations/:organizationId/audit-events`, service-layer canonical membership verification, owner/admin-only `audit:read`, strict tenant-bound filters, UTC time bounds and validated keyset pagination.
- The API exposes only allowlisted event fields, snapshots and metadata without profile joins or cross-tenant access. DEC-075 records the contract.



## AUDIT-004 completion — PR #72 merged

- Merge commit: `4ce996a55bc180eca50a1a410b056286448d7f6e`; final PR-head CI [#45367369371](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45367369371) passed all 40 workflow steps.
- The environment configuration PATCH now creates pending proposals; a separate organization owner/admin must approve before the complete validated state is committed. Stale proposals and self-approval are rejected.
- Approval, configuration and audit writes are transactional; the environment refresh is post-commit. DEC-076 documents the initial two-person approval scope.



## SEC-001 completion — PR #73 merged

- Merge commit: c0b6f11f5178fd9939396803f846189790ffe91e; final PR-head CI [#45661566850](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45661566850) passed all 41 workflow steps.
- The route authorization metadata matrix, explicit owner/admin/member role tests and two-tenant credential issue/revoke isolation regressions are on main.
- No critical/high tenant-isolation or RBAC issue was identified in the reviewed organization-scoped HTTP API. Trusted internal environment-ID service contracts remain a documented boundary in DEC-077.

## SEC-002 completion — PR #74 merged

- Merge commit: 55aec19a88e7ccdd9e8a44ac40c8ed2f26a7c46d; final-head CI [#45666262118](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45666262118) passed all 41 workflow steps.
- Remote SDK API origins require HTTPS apart from exact loopback development hosts; SDK and server-side management bearer requests reject redirects. One-time credential issue responses are non-cacheable. Better Auth and API verification share MANAGEMENT_JWT_MAX_AGE.
- SEC-002 review residuals remain: evaluation credentials have no automatic expiry/rotation; management JWTs can remain valid until their 15-minute expiry after session revocation; an SDK without an active refresh stream can retain cached results until its 30-second TTL.

## SEC-003 completion — PR #75 merged

- Merge commit: 6b299fde773bbc937b7049580c33e554ea610180; final PR-head CI [#45671650436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45671650436) passed all 41 workflow steps.
- Evaluation, analytics ingestion, SSE connection starts, credential management, audit, approvals and analytics reads/reports now have independent endpoint-specific limits. Hashed identities, bounded process-local buckets, 429/Retry-After behavior and pre-authentication/multi-replica boundaries are recorded in DEC-079.
- No Redis, schema change, production DB write or deployment was part of SEC-003.

## Current chunk — SEC-004 validation, error handling, idempotency and data protection

Branch: feat/sec-004-validation-errors-idempotency-data-protection  
Base: SEC-003 PR #75 merge commit 6b299fde773bbc937b7049580c33e554ea610180.

- Preserve existing service-level Zod strict-object parsing and shared evaluation/analytics contract parsers. Avoid a blanket global ValidationPipe that would change current body/query semantics.
- Review confirms the five core mutation services use PostgreSQL Serializable transactions with audit writes in the same transaction. Add a bounded retry for Prisma P2034 serialization/deadlock conflicts by replaying the entire transaction, not an individual failed statement. Max three attempts with a small bounded backoff; exhausted conflicts become sanitized HTTP 409. Other Prisma/domain errors are not retried.
- Keep mutation, audit write and any state transition atomic; SSE refresh publication and one-time credential return stay after a successful commit. Existing idempotent no-op/archive/revoke and exact analytics event-ID replay semantics remain intact.
- Set an explicit 256 KiB Fastify JSON body limit. Add HTTP coverage for oversized (413) and malformed (400) JSON and assert responses do not reflect attacker-controlled request content or credential material.
- Test serializable retry success, non-retry of unique/domain failures and sanitized retry exhaustion. No schema migration, Neon/production DB writes or deployments are part of this slice.

## SEC-004 completion — PR #76 merged

- Merge commit: `4c5e6b82fb9d920bd959335e1c3e9929bc0526fc`; final PR-head CI [#45674049764](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45674049764) passed all 42 workflow steps.
- The API now retries only Prisma P2034 Serializable conflicts by replaying the complete transaction at most three times with bounded backoff. Exhaustion is sanitized to HTTP 409; unique/domain/unknown errors are not retried.
- Fastify has an explicit 256 KiB JSON body limit. HTTP regressions cover malformed/oversized bodies and non-reflection of submitted markers/credentials. Transactional audit writes and post-commit-only side effects remain intact.
- No migration, Redis, Neon/production DB write or deployment was part of SEC-004. See DEC-080.

## SEC-005 completion — PR #77 merged

- Merge commit: `9fc4e96d4dca8de5b3ac435843d1244bcb7fe2bf`; final PR-head CI [#45676424760](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45676424760) passed all 43 workflow steps and post-merge main CI [#45678014360](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45678014360) succeeded.
- The security regression coverage contract is wired into CI, SDK security/resilience suites and the Fastify 256 KiB body ceiling are pinned, and `docs/SECURITY_POSTURE.md` records verified controls and residual risks. See DEC-081.
- No schema migration, dependency, Redis, Neon/production DB write or deployment was part of SEC-005.

## OBS-001 completion — PR #78 merged

- Merge commit: `7f5b5cb4d0c289fc5a530d2fd250ba75493bc272`; final PR-head CI [#45680401273](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45680401273) passed all 44 workflow steps.
- Fastify/Pino emits structured JSON request logs at the validated `API_LOG_LEVEL`; bounded `x-request-id` values are accepted or generated and echoed in responses.
- Request/response/error serializers prevent query, header, body, cookie, bearer and raw exception details from entering API request logs. See DEC-082.
- No metrics, OpenTelemetry, collector, schema change, production database write or deployment was part of OBS-001.

## OBS-002 completion — PR #79 merged

- Merge `10dc5306c4dd59d1b55ebbd538077761ca89d6ae`; PR-head CI #45682820638 and post-merge CI #45684036436 both passed 45 steps.
- `/health` is dependency-independent; `/health/ready` is a bounded, cached PostgreSQL probe with sanitized 503 failures (DEC-083).

## OBS-003 completion — PR #80 merged

- Merge commit: `36fcd9dce97b0dd178680e16086b219bb73da61a`; final PR-head CI [#46005493719](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46005493719) and post-merge `main` CI [#46006356864](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46006356864) both passed all 46 workflow steps.
- Added process-local Prometheus HTTP counters, duration histograms and active-request gauge; `/metrics` is disabled by default, bearer-protected when enabled, rate-limited and excluded from its own traffic series. See DEC-084.
- Robin review findings were incorporated; all eight review threads were resolved. The final re-review could not run because its 50,000-character diff ceiling was exceeded; CI passed independently.
- No runtime dependency, schema migration, Neon/production write or deployment was part of OBS-003.

## OBS-004 completion — PR #81 merged

- Merge commit: `c8a1ad107ecdd953c8682a9807bc2cd3f99cd6b7`; final PR-head CI [#46011897723](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46011897723) and post-merge `main` CI [#46013677699](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46013677699) both succeeded.
- Adds the global `analytics_event.occurred_at` B-tree and a concurrent, advisory-lock-protected migration wrapper. Disposable PostgreSQL 18.7 plan validation selects the index for the daily rollup window and real aggregation counters match an independent reference query (DEC-085).
- No Neon/production migration, write or deployment.

## OBS-005 completion — PR #82 merged

- Merge commit: `9a70c134cf066e45351c583d50df3eeb83d2afc0`; final PR-head CI [#46134911039](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46134911039) and post-merge `main` CI [#46135354840](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46135354840) both passed all 48 workflow steps.
- The real `POST /evaluation` HTTP path has a bounded disposable-PostgreSQL baseline across concurrency 1/4/8. The final-head run completed 360 measured and 24 warm-up requests with no failures. p50 was 2.511/6.711/12.034 ms and throughput was 369.08/535.97/600.46 req/s at concurrency 1/4/8. These are CI-runner/fixture measurements, not an SLO or production capacity estimate; see `docs/PERFORMANCE_BASELINE.md` and DEC-086.
- Automated review's one medium and two low findings were fixed; all three inline threads are resolved. No schema change, production write or deployment.


## DEPLOY-001 completion — PR #83 merged

- Merge commit: `ec51ed7fa896d7a7ea20b27966ba37205383cc24`.
- `docs/PRODUCTION_CONFIGURATION.md` records web/API runtime variables, Better Auth issuer/JWKS/audience, pooled runtime versus direct migration URLs, serialized auth-before-Prisma migration ownership, secret storage/rotation and production preflight.
- Production provider/domain/database/secrets remain unselected and unprovisioned; current Render blueprint is development-only. No production migration or deployment.

## DEPLOY-002 completion — PR #84 merged

- Merge commit: `769934ea5d7712583212228385441babf243db97`.
- Added separate root-context Docker builds for the Next.js web app and NestJS/Fastify API using Node.js 26.13.1 and pnpm 12.21.0.
- Both runtime images use the unprivileged `node` account, configurable listener ports and HTTP health checks. The web image uses Next.js standalone output; runtime secrets are supplied at container start, not through build arguments.
- CI builds both images and checks the API liveness endpoint and web homepage. No provider deployment or production credentials were added.

## DEPLOY-003 completion — PR #91 merged

- Merge commit: `658be78870068b96f81211f3fffe4c0a9774290f`.
- `docs/PRODUCTION_CONFIGURATION.md` now defines the serialized Better Auth/Prisma migration sequence, preflight identity and duplicate-membership checks, whole-database backup/restore gates for `auth` and `public`, post-migration checks, expand-and-contract compatibility, forward repair and full-restore recovery paths.
- Final PR-head CI [#46433991672](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46433991672) passed; Robin review [#46433992390](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46433992390) reported no issues.
- Documentation only. No database backup, migration, Neon/production write, production secret, provider resource or deployment was executed.

## DEPLOY-004 completion — PR #92 merged

- Merge commit: `34b9d9f61113e0a3d454d23307294bb74d1f586d`.
- Render is selected for two separate Singapore Docker web services; Neon is selected for a separate production PostgreSQL project in Singapore. The production Render Blueprint is isolated from the development manifest and disables auto-deploy.
- API `AUTH_JWKS_URL` can be derived from the validated Better Auth issuer. Runtime services use pooled URLs only; direct URLs remain migration-task-only.
- Final-head CI [#46438770158](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46438770158) passed all 53 workflow steps. No production Blueprint sync, Neon project, secret, migration or deployment occurred.

## DEPLOY-005 completion — PR #93 merged

- Merge commit: `7892988f7447d6db6e5517c3a371062baec3ddc0`.
- Final PR-head CI [#46618841661](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46618841661) passed all 54 workflow steps.
- The 15-minute synthetic monitor, bounded health-check client, Render request correlation, operations runbook and Neon PITR/snapshot/restore policy are committed and CI-tested.
- Monitoring is conditional on production origins. No production Render services, Neon project, notifications, external exception grouping/log export, production backup schedule, snapshots or restore drills were provisioned or activated.

## DEPLOY-006 completion — PR #94 merged

- Merge commit: e6d0d74020c28b1d5ca2073dfa3538654e664fc3.
- Final PR-head CI #46624753796 passed all 55 workflow steps. Post-merge main CI #46627031368 passed.
- The evidence-based release assessment remains **BLOCKED** with 12 open production gates. No production resources, secrets, domains, notifications, snapshots, backups, migrations, deployments or traffic changes were authorized or performed.

## ADV-001 completion — PR #95 merged

- Merge commit: a25e4d2bf9f93897570e0149a34bcc15f174a3c7.
- Final PR-head CI [#46822467172](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46822467172) passed all 55 workflow steps. Post-merge main CI [#46823317118](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46823317118) passed.
- Per-variant Beta(1,1)-prior summaries are explicitly exploratory and decision-ineligible. No assignment-history, significance or causal inference claim is made.

## ADV-002 completion — PR #96 merged

- Merge commit: `dbc1522c44c9a0447609dd494e534b799970cb15`.
- Final PR-head CI [#46834000898](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46834000898) passed all 55 workflow steps, including the realtime protocol contract suite (15/15).
- The internal region invalidation envelope and replica-fence classifier remain a protocol prototype only. No outbox, broker, replica, regional cache, schema migration, production resource or deployment was enabled.

## Current chunk — ADV-003 configurable approval quorum workflows

Branch: adv/adv-003-approval-quorum-workflows  
Base: main at ADV-002 merge `dbc1522c44c9a0447609dd494e534b799970cb15`.

- Add an owner-managed organization approval policy (one through five independent approvals); default remains one.
- Snapshot the policy threshold into each request and require distinct owner/admin votes. Intermediate approvals do not mutate flag configuration; the final vote applies the fingerprint-checked state transactionally with audit events.
- Rejection remains an immediate veto. Requesters cannot vote; policy administration is owner-only; insufficient distinct approvers prevent policy configuration/proposal submission.
- Include schema/migration, tenant/RBAC/API/integration tests, decision and architecture docs. No Neon/production migration or deployment.

## ADV-003 completion — PR #97 merged

- Merge commit: `ee4cec6bda3b4f56a7383ee4b6e7d6755cd5daca`.
- Final PR-head CI [#46850037575](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46850037575) and post-merge `main` CI [#46852299154](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46852299154) passed.
- Organization-owned approval quorum (one through five), immutable request snapshots, durable distinct-person votes, threshold-only transactional application and rejection veto are merged. No production database write or deployment occurred.

## Current chunk — ADV-004 bounded analytics read caching

- Baseline: `main` at ADV-003 merge `ee4cec6bda3b4f56a7383ee4b6e7d6755cd5daca`.
- Cache daily rollup statistics and expensive experiment-report aggregate reads for five seconds in a 128-entry per-process LRU.
- Keep canonical organization membership and active resource checks on every request before cache lookup. Keys include trusted organization/resource scope, filters and current experiment/variant definition.
- Cache only successful JSON-compatible cloned response objects; concurrent same-key misses share one loader. Successful analytics ingestion invalidates affected environment reports after commit. No auth decisions, failures, event payloads, subject identifiers or credentials are cached.
- No browser/CDN/shared cache, Redis, schema change, provider write, Neon/production migration or deployment.

## GitHub Actions automation verification

This entry was generated by the one-time GitHub Actions contributor-registration workflow.

- Workflow run: https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46253530971
- Run attempt: 1
- Source commit: 823fe2c0b7eaf30df2963676e82f6f838e09faaa
- Generated at (UTC): 2026-11-29 10:41:20
- Commit identity: github-actions[bot] <41898282+github-actions[bot]@users.noreply.github.com>

The workflow creates a non-empty, bot-authored documentation commit and dispatches the repository's standard CI workflow against that commit before opening a pull request. No application code, dependencies, or runtime configuration are changed.

## ADV-004 completion — PR #98 merged

- Merge commit: 59d5e366605cc92112cd11fbbadcbf2167d11471.
- Final PR-head CI [#47039678857](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47039678857) passed all 52 substantive steps. Post-merge main CI [#47041493810](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47041493810) passed.
- Added a bounded five-second analytics read cache with tenant/resource-scoped keys, same-key single-flight, successful-ingestion invalidation and per-request authorization/resource checks. No production DB write or deployment.

## ADV-005 completion — PR #99 merged

- Merge commit: `2a209558447164af16d8ace45efc8a2d8129add9`.
- Final PR-head CI [#47057621974](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47057621974) passed 57/57 workflow steps; post-merge `main` CI [#47061184425](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47061184425) passed.
- The private `@feature-flags/react` package provides React 18/19 provider/hooks with deterministic default SSR, post-hydration evaluation, per-flag/provider refresh and stale-result/unmount fencing. Browser requests omit user identity; the consuming server derives it from the verified session.
- All 14 inline review threads were resolved. Robin's final automated pass could not run because the PR diff exceeded its configured 50,000-character limit; this is not recorded as an approval.
- No production database change or deployment.

## ADV-006 completion — PR #100 merged

- Merge commit: `a6cf0edba1fcd4066a97d9f1b3f73a5ba017f778`.
- Post-merge `main` CI [#47065208231](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47065208231) passed all 58 workflow steps.
- Added the server-side allowlisted, read-only `/operations` dashboard, bounded liveness/readiness probes and optional aggregate-only protected metrics view. The panel is not alerting, an SLO report or a production-readiness signal.
- No production database change, secret update, provider change or deployment.

## SEC-006 completion — PR #101 merged

- Merge commit: `fedff6c79d9ecb2f430b6833a1fffcafb4127b65`.
- Post-merge `main` CI [#47069740655](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47069740655) passed all 59 workflow steps. Security scanning [#47069740638](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47069740638) completed; its audit step remained non-blocking until SEC-007.
- CodeQL JavaScript/TypeScript `security-extended` and weekly Dependabot updates are active. Pull-request Dependency Review remains deferred because GitHub Dependency Graph is disabled.
- No production database change, secret update, provider change or deployment.

## Current chunk — SEC-007 workspace dependency advisory remediation

- Baseline: `main` at SEC-006 merge `fedff6c79d9ecb2f430b6833a1fffcafb4127b65`; branch: `sec/sec-007-remediate-dependency-advisories`.
- GAP-021 originally tracked five findings (one critical, two high, two moderate) in transitive `cross-spawn`, `effect` and `minimatch` versions.
- Added supported, path-specific workspace overrides: `foreground-child>cross-spawn` 7.1.0; `@prisma/config>effect` 3.22.1; `@nestjs/cli>minimatch` 11.0.8. Regenerated `pnpm-lock.yaml` with Node.js 26.13.1 and pnpm 12.21.0. A full-severity audit and the high-severity audit both reported “No known vulnerabilities found” in helper run [#47070979374](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47070979374).
- The permanent security workflow removes `continue-on-error`; the high-severity audit becomes blocking. Configuration tests now assert blocking behavior, override values and patched lockfile versions.
- Removed the temporary lockfile-regeneration helper workflow; it is not part of the proposed product change.
- Final PR validation and review are pending. Do not merge until the exact PR head passes the full CI and security workflows.
- No application runtime source, database schema/migration, production DB, provider resource, secret or deployment change.
## APPROVAL-UI-001 completion — PR #104 merged

- Merge commit: `32651cf0763729c034047c6fc7051c4fd4d78f5b`.
- Final PR-head CI [#47328610623](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47328610623) and security [#47328610356](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47328610356) passed.
- Added the authenticated `/dashboard/approvals` inbox, safe request summaries, approve/reject actions and environment enable/disable proposal controls through the existing approval API.
- Post-merge security [#47330098945](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47330098945) passed; post-merge main CI [#47330098962](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47330098962) was still running at this handoff update.
- No API/service, schema/migration, dependency, production database, provider, secret or deployment change.

## APPROVAL-UI-002 implementation details — merged

- **Baseline:** `main` at PR #104 merge `32651cf0763729c034047c6fc7051c4fd4d78f5b`.
- **Branch:** `feat/approval-ui-002-quorum-policy`.
- **Scope:** expose the existing organization approval policy mutation in `/dashboard/approvals`. Owners can set the quorum to one through five; existing pending requests retain the quorum snapshot captured at submission.
- **Trust boundary:** server-only Better Auth session/API client derives the active organization and management JWT. The browser sends only the selected quorum. `approval:policy` permission and eligible-approver capacity are checked by the API.
- **Implementation:** add typed PATCH client, strict form parser, policy-update helper/server action, controlled client form and policy settings panel. Distinguish owner-only 403, insufficient-approver 409 and invalid-input errors.
- **Audit:** reuse the API's existing serializable policy transaction and `approval.policy.updated` before/after event. Web revalidation is not a second persistence or audit path.
- **Tests:** extend the existing `test:approvals` suite with form-value parsing, API payload, successful revalidation, owner-only/insufficient-capacity failures, unexpected error redaction and cache-refresh isolation. Full PR CI/security must pass on the exact final head.
- **Docs:** DEC-102, architecture section 73, roadmap, GAP-018 and this handoff.
- **Out of scope:** expiry, requester cancellation, delegation, escalation, staged groups, conditional routing, API/service changes, schema/migration, dependencies, production writes, provider resources, secrets and deployment.
- **Merge policy:** open PR and stop for review; do not merge without explicit approval.


## APPROVAL-UI-002 completion — PR #105 merged

- Merge commit: `14728f84e46f69165d12ca5a4be3e5064d40557f`.
- Final PR-head CI [#47330918794](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47330918794) and security [#47330918790](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47330918790) passed.
- Post-merge main CI [#47332738693](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47332738693) and security [#47332738661](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47332738661) passed.
- Owner-managed quorum settings from one through five now use the existing owner-only audited policy endpoint; pending requests retain their captured quorum.
- Robin AI Review [#47330919515](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47330919515) completed with a separate workflow failure; CI and security workflows passed. No review findings or threads were present in the last PR review inspection.
- No production database write/migration, provider change, secret update or deployment.

## APPROVAL-API-001 completion — PR #106 merged

- **Baseline:** `main` at PR #105 merge `14728f84e46f69165d12ca5a4be3e5064d40557f`.
- **Branch:** `feat/approval-api-001-requester-cancellation`, created directly from that merge commit.
- **Scope:** add requester-only `POST /organizations/:organizationId/approval-requests/:approvalRequestId/cancel` for pending requests. The route uses the existing tenant-scoped `flag:update` permission and the service independently verifies the request's original requester.
- **State and audit:** introduce `cancelled`, `cancelled_by` and `cancelled_at`; preserve `decided_by` / `decided_at` for approvals/rejections. Keep prior votes and quorum snapshot. The same serializable transaction updates cancellation metadata and records `approval.cancelled`; failed audit insertion must roll back the transition. Cancellation never mutates active flag configuration.
- **Read and safety behavior:** list filtering includes `status=cancelled`; the terminal status releases the existing pending-target uniqueness slot. A dedicated cancellation rate limit is applied.
- **Tests:** extend API `test:approvals` integration coverage for ownership/RBAC, retained votes, unchanged configuration, terminal-state behavior, cancelled listing, replacement submissions, SQL state constraints and audit-failure rollback. Forward-only Prisma migration is run only by disposable PostgreSQL CI.
- **Out of scope:** dashboard cancellation control, automatic expiry, background jobs, delegation, escalation, staged approver groups and conditional routing.
- **Verification:** full CI and security must pass on the exact PR head before this chunk is presented as ready. No Neon/production migration, provider resource, secret or deployment.

## APPROVAL-API-001 completion — PR #106 merged

- Merge commit: `4cbfcfcc780294d23d2ab8f40d5bc22211e62168`; `main` was verified identical to this SHA.
- Final PR-head CI [#47337246240](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47337246240) and Security [#47337246247](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47337246247) passed.
- Post-merge main CI [#47338459759](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47338459759) and Security [#47338459724](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47338459724) passed.
- The API now permits the original requester to cancel only their own pending request; requester identity is immutable in PostgreSQL; cancellation is a separate terminal state and audit event, preserving prior votes/quorum without changing active flag configuration.
- All six automated review threads were answered and resolved before merge. No production/Neon migration, provider change, secret update or deployment.

## APPROVAL-UI-003 completion — PR #107 merged

- Merge commit: `3d7312aa97ec982eb902d760096c8b66fe7c802a`; `main` was verified identical to this SHA.
- Post-merge main CI [#47341717566](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47341717566) and Security [#47341717541](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47341717541) both passed.
- The approval dashboard now exposes a two-step cancellation control only to the original requester on their own pending request, includes a Cancelled filter and displays cancellation timestamps. The API remains authoritative for tenant/permission/requester checks.
- No production/Neon database migration, provider change, secret update or deployment.

## APPROVAL-API-002 completion — PR #108 merged

- Merge commit: `5c98fe4e4c7fa67f3d4a9754a9d4541063bc3fef`; `main` was verified identical to this SHA.
- Post-merge main CI [#47348263206](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47348263206) and Security [#47348263047](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47348263047) both passed.
- Pending requests now have a fixed seven-day expiry, a distinct audited terminal `expired` state, database-clock decision cutoffs, and a bounded multi-instance-safe sweeper. Votes and quorum snapshots remain intact; expiry never applies flag configuration.
- No Neon/production migration, provider change, secret update or deployment.

## APPROVAL-UI-004 completion — PR #109 merged

- Merge commit: `a43ffbfc9bbad7a787558f98acb597b70439d9cc`; `main` was verified identical to this SHA.
- Post-merge main CI [#47351346913](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47351346913) and Security [#47351346643](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47351346643) both passed.
- The approval inbox now has a dedicated Expired filter. All remains inclusive of all statuses; cards show expiry deadlines and actual expiry timestamps and explain that expiry did not apply the proposal and retained votes/quorum history.
- No production/Neon migration, provider change, secret update or deployment.

## APPROVAL-API-003 completion — PR #110 merged

- Merge commit: `3bc524e41a546fd6de59b9586940b3f8916320cd`; this is the verified main head.
- Final PR head `42c0ee75abe3bd317873375b9eb9b9ae4e4b66b6) passed all 60 CI steps [#47358914953](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47358914953) and Security [#47358914932](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47358914932).
- Adds an owner-managed request expiry window from 1–30 days (default seven), policy-aware PostgreSQL insert trigger, before/after audit fields and a typed web response. Existing requests keep their persisted deadlines and quorum snapshots.
- The API is the authorization boundary; only organization owners may update the policy. The dashboard control was intentionally left to the following UI increment.
- No production/Neon migration, provider write, secret change or deployment.

## APPROVAL-UI-005 completion — dashboard control for configurable approval expiry (PR #111 merged)

- **PR:** https://github.com/armanpreet-singh/feature-flags-platform/pull/111 (merged).
- **Merge commit:** `1c72fc0751db1f16528cc100d17244846c7975a2`; verified as the `main` head.
- **Post-merge evidence:** CI [#47366064351](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47366064351) and Security [#47366064338](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47366064338) passed on the exact merge SHA.
- **Baseline:** `main` at PR #110 merge `3bc524e41a546fd6de59b9586940b3f8916320cd`. PR-head CI and Security passed; post-merge main CI and Security both passed.
- **Branch:** `feat/approval-ui-005-expiry-policy-control`, created directly from the PR #110 merge commit.
- **UI:** Extend the existing `ApprovalPolicyForm` with a numeric expiry-days input constrained to whole numbers 1–30. Keep the existing 1–5 quorum select. Show the effective quorum and expiry window in the approval policy panel.
- **Mutation path:** Reuse the existing `updateApprovalPolicyAction`, `performApprovalPolicyUpdate` helper and `updateApprovalPolicyForActiveOrganization` API client. Validate both fields at the server-action boundary, then submit both settings together. API ownership/tenant authorization remains authoritative.
- **Semantics:** Successful feedback explains that the settings apply to new requests and existing requests retain their captured quorum and deadline. Revalidate the approval dashboard only after a successful API mutation; cache revalidation failures do not turn a saved policy into an error.
- **Tests:** web `test:approvals` now covers both field bounds, rejects blank/fractional/out-of-range values without an API call, verifies the combined policy payload and success message, owner/quorum/validation error mapping and safe revalidation behavior.
- **Docs:** DEC-108, architecture section 79, roadmap, GAP-018 and this handoff.
- **Boundaries:** web-only form/page/server-action/helper/style/test/docs. No API endpoint, auth rule, schema/migration, production DB write, provider resource, secret or deployment.
- **Completion:** merged after owner review. No production/Neon migration, provider write, secret change or deployment.

## APPROVAL-ARCH-001 completion — organization-scoped approval delegation design (PR #112 merged)

- **Merge commit:** `1bed792be1f896c1601f81d5c7545ae724c9dbce`; verified as the `main` head.
- **Post-merge evidence:** CI [#47369099214](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47369099214) and Security [#47369099027](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47369099027) passed on the exact merge SHA.
- Added `docs/APPROVAL_DELEGATION_DESIGN.md`, proposed DEC-109 and architecture section 80. The approved model is same-organization, explicit acceptance, one-hop and 1–30 day (default 30) delegation.
- Accepted choices: grantor or organization-owner revocation, one active/pending incoming and outgoing grant per subject, immediate invalidation of uncast delegated votes, owner-controlled opt-in default false, no free-form reason.
- The delegate votes as their own verified identity; do not add global `approval:decide` to the member role. Requester self-approval denial, distinct-human quorum, immutable voter/request snapshots, request expiry, transactional audit/application and prior decision retention remain mandatory.
- Escalation, staged approver groups, conditional routing, dashboard grant management and notifications remain separately deferred.
- No production/Neon migration, provider write, secret change or deployment.

## Completed chunk — APPROVAL-API-004 API and persistence for scoped approval delegation

- **PR:** [#113](https://github.com/armanpreet-singh/feature-flags-platform/pull/113), merged 2026-12-05 05:07:20 UTC.
- **Merge commit / main baseline:** `e0d31f3fae8085a20164eecb500e17de4785d2ae`.
- **Final PR head:** `21830197f470756548c1cafa3d1f8c6d1b19f25d`.
- **Final PR-head validation:** CI [#47386222945](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47386222945) and Security [#47386222932](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47386222932) passed.
- Adds owner-managed opt-in (default false), same-organization accepted grants, one-in/one-out limits, 1–30 day database-clock expiry, owner/grantor revocation, immutable request-level voter snapshots, actual delegate identity attribution and transactional audit.
- Members retain no global `approval:decide` or `approval:read`; request-scoped eligibility and live membership/grant/delegator checks remain authoritative. Later grants and policy changes do not rewrite existing request snapshots.
- **Next quality chunk:** QA-002 — authenticated approval policy owner/admin role-denial browser regression. Scope and acceptance criteria are in `docs/DEVELOPMENT_ROADMAP.md`.

## Completed chunk — SEC-008 transitive cross-spawn advisory remediation

- **PR:** [#114](https://github.com/armanpreet-singh/feature-flags-platform/pull/114), merged 2026-12-05 05:23:52 UTC.
- **Merge commit / main baseline:** `0bfbf97125d801f16f85cde88f853fe0df3ceb85`.
- **Final PR head:** `60cc54263cadd1d5eecf2643fc1486e25350c2b5`.
- **Validation:** PR-head CI [#47483089147](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089147) and Security [#47483089133](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089133) passed. Post-merge main CI [#47483620767](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620767) and Security [#47483620782](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620782) passed.
- Updates the supported `foreground-child>cross-spawn` override and lockfile to `cross-spawn@7.1.2`, retains the blocking high-severity audit, and adds regression checks for the lockfile version and integrity. The only remaining audit finding is low severity, below the blocking threshold.
- No application runtime change, database migration/write, provider or secret change, or deployment.

## Completed chunk — APPROVAL-UI-006 authenticated approval delegation dashboard management

- **PR:** [#115](https://github.com/armanpreet-singh/feature-flags-platform/pull/115) — merged 2026-12-05 06:02:59 UTC as `05bd877717a44518ffea252f32b6bcfb24164cf4`.
- **Branch/base:** `feat/approval-ui-006-delegation-management`, based directly on PR #114 SEC-008 merge `0bfbf97125d801f16f85cde88f853fe0df3ceb85`.
- **Final PR head:** `58e3f7058d4046bd6cc3493c4b362579f5ade05d`.
- **Final-head validation:** CI [#47485090548](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47485090548) passed all 60 steps; Security [#47485090523](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47485090523) passed the blocking dependency audit and CodeQL. Post-merge main CI [#47486900862](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47486900862) and Security [#47486900754](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47486900754) passed.
- **UI:** Existing owner-only policy form now submits delegation opt-in together with quorum and expiry. Existing active members are selected by email, resolved to Better Auth member subjects server-side and sent to the existing API. No invitation or membership is created.
- **Lifecycle:** Tenant-scoped delegation history, incoming/outgoing labels, intended-delegate accept/decline, grantor/owner revoke with confirmation, safe errors and dashboard cache revalidation. The view model omits raw subjects, user emails and organization IDs.
- **Tests:** Permanent web `test:approvals` coverage validates all three policy fields, member email/duration input, server-side resolution, self-delegation denial, API error mapping, accept/decline/revoke, privacy-safe presentation and revalidation-failure isolation. The exact CI job passed.
- **Review automation:** Robin's review did not run because its filtered diff is 107,642 characters and the configured single-shot maximum is 50,000. The cap was not raised; this created no review findings or threads. Advisory only; required CI and Security passed.
- **Boundaries:** Web/dashboard only; no new API routes, roles/permissions, schema/migration, invitations, notifications, escalation, staged groups, conditional routing, production DB actions, provider, secret or deployment changes.
- **Merge policy:** merged by the repository owner on 2026-12-05; no further merge action required.

## Standing constraints

- Do not merge without explicit owner instruction.
- Do not mutate Neon/production databases, deploy Render, create provider resources or alter secrets.
- Keep CI PostgreSQL disposable and stop for owner review after one bounded chunk.


## Completed chunk — QA-001 authenticated approval dashboard browser regression

- **Baseline:** `main` at `13dbec2cac4e378b8a08192cdd3f45638104e85c`, PR #116 QA-001 merge; post-merge CI and Security passed.
- **Branch / PR:** `test/qa-001-approval-dashboard-browser-e2e`, PR [#116](https://github.com/armanpreet-singh/feature-flags-platform/pull/116) open; base `main` at `05bd877717a44518ffea252f32b6bcfb24164cf4`.
- **Scope:** A dependency-free Chromium/Chrome DevTools Protocol journey covers signed-out approval-route protection, registration, sign-in, protected profile, authenticated organization creation/activation and owner-managed delegation opt-in.
- **CI wiring:** `pnpm smoke` starts the real API plus a local Next.js development server only when `APPROVAL_BROWSER_E2E=true`; the workflow supplies local Better Auth/JWKS/API origins, isolated PostgreSQL and stub email delivery. Existing production builds and Docker image smoke tests remain in the same workflow.
- **Safety:** no real email, invitations, delegation grants, Neon/production database writes, migrations, provider/secret changes or deployments.
- **Validation:** Implementation head `69d21cb2f4ab9702d12d98dd465970deb85ef14b` passed full CI [#47490731249](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47490731249) and Security [#47490731314](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47490731314). Post-merge main CI [#47491173360](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47491173360) and Security [#47491173349](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47491173349) passed.


## Completed chunk — QA-002 approval policy owner/admin browser boundary

- PR #117 merged to `main` as `c639ff7aad025985c78d1abb0520bc0f0a5dd3cf`.
- Final PR head `96bf466af505a3dd285390cc42351424b25c4367` passed CI [#47493667516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47493667516) and Security [#47493667506](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47493667506). Post-merge CI [#47494226222](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494226222) and Security [#47494226193](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494226193) passed.
- Admin session reaches inbox/delegation controls but does not receive owner-only policy form/panel/toggle. Dashboard only fetches editable policy for verified owners.

## Completed chunk — QA-003 approval request lifecycle browser regression

- **Baseline:** `main` at PR #117 merge `c639ff7aad025985c78d1abb0520bc0f0a5dd3cf`.
- **Branch / PR:** `test/qa-003-approval-request-lifecycle`, PR [#118](https://github.com/armanpreet-singh/feature-flags-platform/pull/118), merged to `main` as `34e620918b6bcf4a9ed0f6664058d9ae4e27f614`.
- **Scope:** Owner submits and cancels a pending enable proposal through the actual UI; the stored configuration remains disabled. A replacement proposal is approved by a separate organization admin, after which the stored configuration becomes enabled. QA-002 owner/admin visibility assertions remain in the journey.
- **Validation:** Final PR head `7f3fc5ce30a8633e1ca692b1c578c0c5a50f093a` passed CI [#47494945352](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494945352) (60 steps) and Security [#47494945298](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494945298). Post-merge CI [#47495985887](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47495985887) and Security [#47495985860](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47495985860) passed.
- **Safety:** Product fixtures and account/membership records stay in disposable CI PostgreSQL. No real email, production DB writes/migrations, providers/secrets or deployments.

## Completed chunk — QA-004 project and feature-flag browser lifecycle

- **Baseline:** `main` at PR #118 QA-003 merge `34e620918b6bcf4a9ed0f6664058d9ae4e27f614`.
- **Branch / PR:** `test/qa-004-project-flag-lifecycle-browser`, PR [#119](https://github.com/armanpreet-singh/feature-flags-platform/pull/119), merged to `main` as `02095d601b3dc5ba41bd0b046ef6f31ab3e0587e`.
- **Scope:** Authenticated browser UI creates project and flag, edits flag metadata, archives with a confirmation, verifies soft-archive persistence and rejects key reuse. Existing QA-001 through QA-003 flows remain in the same Chromium journey.
- **Validation:** Exact-head CI [#47497553409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47497553409) passed all 60 steps; Security [#47497553344](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47497553344) and Robin [#47497553668](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47497553668) passed. Post-merge Security [#47498235429](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47498235429) passed; post-merge CI [#47498235331](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47498235331) was running at handoff start.
- **Safety:** Product test records are created only via the browser UI and run against disposable CI PostgreSQL. No Neon/production write/migration, provider, secret or deployment.

## Completed chunk — QA-005 repository lint baseline

- **Baseline:** `main` at PR #119 merge `02095d601b3dc5ba41bd0b046ef6f31ab3e0587e`.
- **Branch / PR:** `chore/qa-005-lint-baseline`, PR [#120](https://github.com/armanpreet-singh/feature-flags-platform/pull/120), merged to `main` as `7476d47cdd8d41be7f0221c898709944ed79b3b4`.
- **Scope:** Exact-pinned Biome 2.6.10 root lint command, repository-wide JS/TS lint config, blocking CI gate, contract test and focused correctness/accessibility/cleanup fixes.
- **Validation:** Final-head CI [#47500665131](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47500665131) passed all 62 steps; Security [#47500665124](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47500665124) passed audit/CodeQL. Post-merge main CI [#47501630451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47501630451) passed all 62 steps and Security [#47501630418](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47501630418) passed audit/CodeQL.
- **Baseline:** Zero blocking lint errors; 112 existing advisory warning-level diagnostics. Formatter remains disabled. No runtime dependency or lockfile change.
- **Safety:** No production DB change/migration, provider, secret or deployment.

## Completed chunk — QA-006 cross-browser authenticated-entry smoke

- **PR:** [#121](https://github.com/armanpreet-singh/feature-flags-platform/pull/121), merged 2026-12-05 as `6d2a7ea2ee282755edcbf6142109d588242a3add`.
- **Base:** `main` at PR #120 QA-005 merge `7476d47cdd8d41be7f0221c898709944ed79b3b4`.
- **Final PR head:** `be4ae919430245fbdf2858027a0bbb9a00990551`.
- **Validation:** Final-head CI [#47504819579](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47504819579) and Security [#47504819552](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47504819552) passed. Post-merge Security [#47505528551](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47505528551) passed. Post-merge CI [#47505528514](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47505528514) passed on attempt 2 after a targeted retry of the failed job.
- **Coverage:** Pinned Playwright 1.65.2 CI-only smoke across Chromium, Firefox and WebKit checks protected-route redirect/callback preservation, account registration, explicit sign-in and authenticated profile rendering in fresh contexts.
- **Boundaries:** No workspace runtime dependency/lockfile changes, product/API/permission/schema changes, production DB operation, migration, live email, provider/secret change or deployment.

## Completed chunk — QA-007 cross-browser approval-policy owner/admin authorization

- **PR:** [#122](https://github.com/armanpreet-singh/feature-flags-platform/pull/122), merged 2026-12-05 as `7f22f2bc8bf1bfa868256ab42a2c960024c85db7`.
- **Base:** `main` at PR #121 QA-006 merge `6d2a7ea2ee282755edcbf6142109d588242a3add`.
- **Final PR head:** `da6a39998f06dd1ff82e4d5a88d9a002f7bb9b20`.
- **Validation:** Final-head CI [#47511742186](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47511742186) passed all 64 steps; Security [#47511742154](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47511742154) passed dependency audit/CodeQL. Post-merge CI [#47512452379](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47512452379) and Security [#47512452332](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47512452332) passed.
- **Coverage:** Owner can save owner-only policy controls; admin retains approved inbox/delegation access while owner-only controls are absent. Across Chromium, Firefox and WebKit, admin policy read returned HTTP 200, direct PATCH returned HTTP 403, and persisted policy remained unchanged.
- **Review follow-up:** Cleanup errors are visible, expected policy values are derived from the form submission, and client auth controls wait for hydration. PR was merged; stale review handoff text was corrected in QA-008 documentation.

## Completed chunk — QA-008 cross-browser approval request lifecycle smoke

- **PR:** [#123](https://github.com/armanpreet-singh/feature-flags-platform/pull/123), merged 2026-12-05 as `98589a7aedf7115352203f6aa72584f709ab2552`.
- **Base:** `main` at QA-007 merge `7f22f2bc8bf1bfa868256ab42a2c960024c85db7`.
- **Final PR head:** `61f51f109658ad8db2d4000c64532c149d2f67e5`.
- **Validation:** Exact-head CI [#47517407057](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47517407057) passed all 65 steps; Security [#47517407066](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47517407066) passed dependency audit and CodeQL. Post-merge Security [#47518374435](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47518374435) passed; post-merge CI [#47518374378](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47518374378) was still in progress at QA-009 kickoff.
- **Coverage:** In Chromium, Firefox and WebKit, the owner submits an enable proposal, cancels it without creating a decision or changing the disabled config, submits a replacement, then a distinct admin approves and persists exactly one approval decision before the config becomes enabled.
- **Boundaries:** Test harness/CI/docs only. No product permission/route/schema/migration or runtime dependency changes; no Neon/production DB actions, live email, provider/secret changes or deployments.

## Completed chunk — QA-009 cross-browser project and feature-flag lifecycle

- **PR:** [#124](https://github.com/armanpreet-singh/feature-flags-platform/pull/124), merged 2026-12-05 as `7817ee04d7a0ae5f144dd9be7d11fef8a4e43266`.
- **Base:** `main` at QA-008 merge `98589a7aedf7115352203f6aa72584f709ab2552`.
- **Final PR head:** `d8d866f6afda59363fc8883657cef9c1d76b31ca`.
- **Validation:** Exact-head CI [#47519669282](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47519669282) passed all 65 steps; Security [#47519669280](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47519669280) passed dependency audit/CodeQL. QA-009 project/flag lifecycle passed independently in Chromium, Firefox and WebKit.
- **Coverage:** In each engine, an owner creates a project and flag through the authenticated dashboard, edits persisted flag metadata, archives the flag, checks retained row/key/archive timestamp and confirms the archived key cannot be reused.
- **Post-merge note:** Security [#47520435895](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47520435895) passed; post-merge CI [#47520435898](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47520435898) failed in the existing QA-007 policy smoke because the test changed a React-controlled checkbox before client hydration. QA-010 includes a targeted hydration wait and a contract to prevent the race.

## Completed chunk — QA-010 cross-browser approval delegation lifecycle smoke

- **PR:** [#125](https://github.com/armanpreet-singh/feature-flags-platform/pull/125), merged 2026-12-05 as `7c702d4dcf0758746ee8b83a36ceb71d056db779`.
- **Base:** `main` at QA-009 merge `7817ee04d7a0ae5f144dd9be7d11fef8a4e43266`.
- **Final PR head:** `3b10a632630c684c0e76b9c6bacc9abbf76dbe36`.
- **Validation:** CI [#641](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47525635958) passed all 65 steps; Security [#214](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47525635988) passed dependency audit and CodeQL.
- **Coverage:** Cross-browser pending → accepted → revoked lifecycle with persisted state, creation/acceptance/revocation audit actors, plus prior auth, policy, approval-request and project/flag journeys in Chromium, Firefox and WebKit.
- **Follow-up:** Three inline review threads resolved. Shared SELECT helper, independent resource cleanup, all-engine failure aggregation, roadmap newline and real browser mouse checkbox input were added. PR #127 was closed as superseded with its fix retained in PR #125.

## Completed chunk — QA-011 cross-browser approval delegation decline and expiry

- **PR:** [#128](https://github.com/armanpreet-singh/feature-flags-platform/pull/128), merged to `main` on 2026-12-05 as `e9b3aa9c8f693b1396f19208d040ba7013bb2a3c`.
- **Base:** QA-010 merge `7c702d4dcf0758746ee8b83a36ceb71d056db779`.
- **Final PR head:** `ddcc8a09edb6030be73c93b78821d16065d2c1ff`.
- **Validation:** Exact-head CI [#47542258376](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47542258376) passed all 65 steps; Security [#47542258367](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47542258367) passed dependency audit/CodeQL. Post-merge main CI [#47543515091](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47543515091) and Security [#47543515103](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47543515103) also passed.
- **Coverage:** Chromium, Firefox and WebKit verify pending → accepted → revoked, pending → declined and expired → replacement → revoked. Persisted transition timestamps, grant-slot reuse, UI actions and user/service audit actors are asserted.
- **Reliability:** Each engine receives isolated owner/admin users; organization and memberships are seeded transactionally in disposable CI PostgreSQL with one checked-out connection. Browser authentication, active-org selection, policy management and delegation transitions remain real UI/API interactions.
- **Boundaries:** Test harness, source contract and QA docs only. No product runtime, permissions, routes, schema/migration or runtime dependency changes. No Neon/production DB operations, live email, provider/secret changes or deployments.

## Completed chunk — QA-012 cross-browser approval request rejection

- **PR:** [#129](https://github.com/armanpreet-singh/feature-flags-platform/pull/129), merged to `main` on 2026-12-06 as `5333705c703306653250c6f63ea51003f399992d`.
- **Base:** QA-011 merge `e9b3aa9c8f693b1396f19208d040ba7013bb2a3c`.
- **Final PR head:** `4bb9d783b7706094582ceeef6a5cc380a25927ba`.
- **Validation:** Exact-head CI [#673](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47611817656) passed all 61 steps; Security [#246](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47611817616) passed dependency audit and CodeQL. Post-merge main CI [#674](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47612942976) was still running at the browser smoke step at QA-013 kickoff; post-merge Security [#247](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47612943007) passed audit and CodeQL.
- **Coverage:** Chromium, Firefox and WebKit verified submit → requester cancellation → replacement submission → independent admin approval, then owner disable proposal → distinct-admin rejection. Persisted pending/rejected state, decider/timestamp, one rejection decision, admin audit actor, terminal UI controls, Rejected filter link and unchanged enabled configuration are asserted.
- **Boundaries:** Browser runner, source/wiring contract and QA docs only. No product runtime, permissions, routes, schema/migration or dependency changes. No Neon/production DB operations, live email, provider/secret changes or deployments.

## Completed chunk — QA-013 cross-browser two-admin approval quorum

- **Baseline:** `main` at QA-012 PR #129 merge `5333705c703306653250c6f63ea51003f399992d`.
- **Branch / PR:** `test/qa-013-cross-browser-approval-quorum`, PR [#130](https://github.com/armanpreet-singh/feature-flags-platform/pull/130), merged to `main` on 2026-12-06 as `9125818eca78d742b03a49bb313af380eff59c91`.
- **Final PR head:** `e36b4bbfc3ad8aff25a68aeed29d9e19b482dd67`.
- **Validation:** Exact-head CI [#676](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47613668113) passed; Security [#249](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47613668176) passed dependency audit and CodeQL; Robin [#176](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47613668327) passed. No inline review threads remain unresolved. Post-merge CI [run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47615722656) was still running the browser smoke step at QA-014 kickoff; post-merge Security [run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47615722652) passed.
- **Coverage:** Each engine registered an owner and two distinct admins, captured the original two-admin voter snapshot, persisted the first vote without changing config, retained the original quorum/snapshot after reducing future policy, and applied the proposed config only after the second admin vote.
- **Boundaries:** Runner, workflow wiring, source/wiring contract, bounded review config and QA docs only. No product runtime, permissions, routes, schema/migration or runtime dependency changes. Disposable CI PostgreSQL, loopback browser/API and stub email only. No Neon/production DB operation, live email, provider/secret change or deployment.

## Completed chunk — QA-014 cross-browser approval-request expiry lifecycle

- **Baseline:** `main` at QA-013 PR #130 merge `9125818eca78d742b03a49bb313af380eff59c91`.
- **Branch / PR:** `test/qa-014-cross-browser-approval-expiry`, PR [#132](https://github.com/armanpreet-singh/feature-flags-platform/pull/132), merged to `main` as `c6a3e6fae2270054fb574e32812892b90b5a2dff`.
- **Final PR head:** `7bbd82e842ebc30e40b01cbb87e97b1bd453833d`.
- **Validation:** Exact-head CI [#694](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47628045225), Security [#267](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47628045255) and Robin [#193](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47628045786) passed; all 11 inline review threads were resolved. Post-merge main CI [#695](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47629157779) and Security [#268](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47629157719) passed.
- **Coverage:** The Chromium, Firefox and WebKit journey verifies first-vote pending state, the real API expiry scheduler, retained quorum/snapshot/vote history, service audit attribution, terminal-action suppression and unchanged configuration.
- **Boundaries:** Browser runner, source contract and QA docs only. No API runtime, permission, route, schema, migration or dependency change. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes/migrations, live email, provider/secret changes or deployments.

## Completed chunk — QA-015 cross-browser delegated approval voting and actor attribution

- **Baseline:** `main` at QA-014 PR #132 merge `c6a3e6fae2270054fb574e32812892b90b5a2dff`.
- **Branch / PR:** `test/qa-015-cross-browser-delegated-voting`, PR [#134](https://github.com/armanpreet-singh/feature-flags-platform/pull/134), merged to `main` on 2026-12-06 as `791afb51b29863c95801d7334ba92a7cab0f4018`.
- **Final PR head:** `df471442e1560b62e75bf9ab666c80f2ac685288`.
- **Validation:** Exact-head CI [#703](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47633189998) and Security [#275](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47633190030) passed. Post-merge main CI [#705](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47634189032) passed all 65 steps; Security [#278](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47634189110) passed dependency audit and CodeQL. All 20 inline review threads were resolved. Robin [#202](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47633190250) did not complete because the review provider returned an incomplete response at its 8,192-token output ceiling; no new findings were posted.
- **Coverage:** Chromium, Firefox and WebKit verify pending grants do not authorize pre-acceptance requests, acceptance is forward-only, a delegate casts a real dashboard vote, the request remains pending at 1 of 2, actual delegate identity and delegation context are persisted/audited, and the distinct grantor vote completes quorum before configuration changes.
- **Boundaries:** Browser runner, existing source/wiring contract, CI lint input and QA docs only. No product runtime, permission, route, schema/migration or runtime dependency changes. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.

## QA-016 completion — cross-browser live revocation of uncast delegated votes

- **Baseline:** `main` at QA-015 PR #134 merge `791afb51b29863c95801d7334ba92a7cab0f4018`.
- **Branch / PR:** `test/qa-016-cross-browser-revoked-delegate-vote`, PR [#135](https://github.com/armanpreet-singh/feature-flags-platform/pull/135), merged to `main` on 2026-12-06 as `b03e8cc931897f7e47f1713d321b0fda010482aa`.
- **Final PR head:** `219801c6eab9f1ff489f10a74ea6282492422f11`.
- **Validation:** Exact-head CI [#717](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47642211817) passed all 65 steps. Security [#290](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47642211824) passed dependency audit and CodeQL. Post-merge Security [#291](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47643601130) passed; post-merge main CI [#718](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47643601160) was still running at QA-017 kickoff. All 7 inline review threads were resolved. Robin [#216](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47642212040) did not complete because the provider exhausted its 8,192-token output budget and produced no review text.
- **Coverage:** Chromium, Firefox and WebKit verify revocation blocks an uncast delegated vote without rewriting the pending request snapshot; the owner and second admin still complete the original quorum and only then apply the proposed configuration.
- **Boundaries:** Browser runner, source/wiring contract and QA docs only. No product runtime, API, permissions, routes, schema/migrations or runtime dependencies. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.

## Completed chunk — QA-017 cross-browser preservation of committed delegated votes after revocation

- **Baseline:** `main` at QA-016 PR #135 merge `b03e8cc931897f7e47f1713d321b0fda010482aa`.
- **Branch / PR:** `test/qa-017-preserve-committed-delegated-votes`, PR [#136](https://github.com/armanpreet-singh/feature-flags-platform/pull/136), merged to `main` on 2026-12-06 as `7592d68027f9b7353958b8857d1db3e923c6e042`.
- **Final PR head:** `ed80ef0dbaf02a93fc86517d6e95d83f20b44194`.
- **Validation:** Exact-head CI [#722](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47644111127) passed. Security [#295](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47644111147) passed dependency audit and CodeQL. Robin [#221](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47644111234) reported no issues. All 5 inline review threads were resolved. Post-merge Security [#296](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47645483749) passed; post-merge main CI [#723](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47645483728) was still running at QA-018 kickoff.
- **Coverage:** Chromium, Firefox and WebKit verify revocation is prospective: the earlier committed delegated vote, completed request, original voter snapshot, delegate actor/delegator audit attribution and applied configuration remain unchanged. QA-016's uncast-vote denial remains covered.
- **Boundaries:** Existing browser runner, source/wiring contract and QA documentation only. No product runtime, API, permissions, routes, schema/migrations or runtime dependencies. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.


## Completed chunk — QA-018 cross-browser denial of delegated votes after grant expiry

- **PR:** [#137](https://github.com/armanpreet-singh/feature-flags-platform/pull/137), merged to `main` on 2026-12-06 as `b5aea6c39dddecb88a4b7905e251843170940798`.
- **Final PR head:** `9b0f99edc586bc8f5bc7a34e48ec44cf7157defd`.
- **Validation:** Exact-head CI [#47682578642](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47682578642), Security [#47682578701](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47682578701) and Robin [#47682579206](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47682579206) passed. All 18 inline review threads were resolved.
- **Coverage:** Chromium, Firefox and WebKit prove database-clock grant expiry denies an uncast delegated vote even while the grant's persisted status remains active and the request snapshot still includes the delegate. The request/snapshot are preserved, no vote or decision is recorded, configuration stays unapplied, lazy expiry emits one service-attributed audit, and the direct owner/admin voters can still complete the original quorum.
- **Boundaries:** Browser runner, source contract and QA docs only; accelerated expiry is confined to disposable CI PostgreSQL. No product runtime, permissions, routes, schema/migrations, dependencies, Neon/production DB writes, live email, provider/secret changes or deployments.

## Completed chunk — approval dashboard read-rate-limit isolation

- **PR:** [#139](https://github.com/armanpreet-singh/feature-flags-platform/pull/139), merged to `main` on 2026-12-07 as `7ac494c2946a46270bdeb086fdc2bea57f78da50`.
- **Final PR head:** `e394f12e66f86ef3b83cbf8a2331b06abfd2e6fa`.
- **Validation:** Exact-head CI [#47814426796](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47814426796), Security [#47814426844](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47814426844) and Robin [#47814427257](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47814427257) passed. All 26 inline review threads were resolved. Post-merge Security [#47816930629](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47816930629) passed; post-merge main CI [#47816930458](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47816930458) was in progress at this update.
- **Change:** Approval inbox, approval-policy read and approval-delegation list each use a separate 60-request/60-second management-principal rate-limit scope. The actual route metadata and shared guard/limiter are exercised to prove one read cannot consume another read's budget.
- **Boundaries:** Rate-limit policies/controllers and regression test only. No approval authorization, vote/delegation semantics, schema, migration, dependency or production configuration changes.

## Completed chunk — DOCS-001 merged-work closeout

- **PR:** [#140](https://github.com/armanpreet-singh/feature-flags-platform/pull/140), merged to `main` as `20cab0abe810c2409a56eea549beb9786b9b0856`.
- **Change:** Reconciled the roadmap, handoff and known-issues register with merged QA-018 / PR #137 and approval read-rate-limit isolation / PR #139, while retaining the BLOCKED production release decision and 12 open production gates.
- **Validation:** Exact-head CI [#47818787855](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47818787855), Security [#47818787879](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47818787879) and Robin [#47818788221](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47818788221) succeeded.

## Completed chunk — GAP-013 development dashboard API origin

- **Change:** Set server-only `FEATURE_FLAGS_API_URL` on Render development web service `feature-flags-web-dev-qskg` to the development API's HTTPS origin. Existing environment keys were preserved; no `NEXT_PUBLIC_*` variable or credential was added.
- **Deployment evidence:** Render deploy `dep-dcbaioou01pc73fou4j0` is `live`; build `bld-dcbaioou01pc73fou4k0` succeeded, and the new Next.js instance logged `Ready` on 2026-12-07. The environment-key read-back confirms `FEATURE_FLAGS_API_URL` is present.
- **Verification limit:** An independent public HTTP/browser smoke request was not completed in this session. Render deployment and process-readiness evidence is verified; production remains untouched and BLOCKED.

## Completed chunk — QA-019 cross-browser operations dashboard access denial

- **Branch / PR:** `test/qa-019-operations-dashboard-access`, PR [#142](https://github.com/armanpreet-singh/feature-flags-platform/pull/142), merged to `main` as `841a06c00cd7e8fcfe7854f1ff401ec8d7ce10ad`.
- **Final PR head:** `0369f54cb6a0240c2a9abb3cefd4c05f39a6e476`.
- **Validation:** Exact-head CI [#47829707468](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47829707468), Security [#47829707476](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47829707476) and Robin [#47829708008](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47829708008) passed; no inline threads remained. Post-merge main CI [#47832536648](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47832536648) and Security [#47832536800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47832536800) passed.
- **Coverage:** Chromium, Firefox and WebKit verify anonymous redirect with callback preservation and authenticated regular-user HTTP 404 without protected operations content. The structural contract asserts the operator gate precedes health/metrics probes; CI uses a malformed allowlist to prove fail-closed behavior.
- **Boundaries:** Disposable CI user/database only; no production operator identity, scrape credential, runtime authorization, provider configuration, migration or deployment.

## Completed chunk — QA-020 operations snapshot upstream boundary tests

- **Branch / PR:** `test/qa-020-operations-snapshot-boundaries`, PR [#143](https://github.com/armanpreet-singh/feature-flags-platform/pull/143), merged to `main` on 2026-12-07 as `0b5cdc29c84e36cdd56efc00974ac1d0b4ec4717`; final PR head `74e7ee243fb05277288d1ae56292a581dc0088d2`.
- **Validation:** Exact-head CI [#47850613722](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47850613722) and Security [#47850613713](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47850613713) passed. Five inline review threads were resolved. Robin [#47850614112](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47850614112) did not complete because the provider exhausted its output budget; no review text was returned. Post-merge main CI [#47854422814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47854422814) and Security [#47854422580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47854422580) passed.
- **Coverage:** Extracted the operations snapshot loader behind an injectable data module while retaining the `server-only` facade. Deterministic tests cover invalid API origins, scrape-token isolation, metrics status mapping, response byte/line limits and independent health/metrics transport failures. Oversized metrics bodies are cancelled while streaming at the 512 KiB ceiling. The same PR added an explicit auth-form hydration marker and made both browser smoke harnesses wait for React hydration before form submission, addressing the WebKit CI race.
- **Boundaries:** Fake fetch responses, fixed test inputs and disposable CI browser identities only. No production/development provider calls, credentials, schema/migration, permission changes or deployments.


## QA-021 completion — allowlisted operator operations dashboard positive-path smoke (PR #144 merged)

- Branch / PR: test/qa-021-operations-dashboard-operator-access, [PR #144](https://github.com/armanpreet-singh/feature-flags-platform/pull/144), merged to main on 2026-12-08 as 9a004800609e0901e0737e3a5cb94e3888b20102; final PR head 556c661931536d6377ee5c0edc5abb60d6873640.
- Validation: Exact-head CI [#48061174607](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48061174607) and Security [#48061174576](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48061174576) passed. All six inline review threads were resolved. Robin [#48061175938](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48061175938) failed after the review provider returned no review text. Post-merge CI [#48064061329](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48064061329) and Security [#48064061414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48064061414) both passed.
- Coverage: A disposable loopback Better Auth operator identity is allowlisted by its exact server-side user ID. Chromium, Firefox and WebKit each complete sign-in and verify /operations returns HTTP 200 with healthy liveness/readiness, the explicit not-configured metrics state and safe empty-metrics copy. CI also preserves QA-019's anonymous/non-operator denial checks.
- Boundaries: Loopback-only disposable CI identity, API, web server and PostgreSQL. No real operator identity, external provider request, production/development secret, runtime permission, schema/migration, deployment or email delivery. The WebKit exception remains limited to two exact Next.js development diagnostics; all other uncaught page errors remain fatal.

## Completed chunk — QA-022 configured metrics rendering and scrape-credential isolation (PR #145 merged)

- **Branch / PR:** `test/qa-022-operations-dashboard-configured-metrics`, [PR #145](https://github.com/armanpreet-singh/feature-flags-platform/pull/145), merged to `main` on 2026-12-08 as `25269b1f65e24080e2418f5b9dcdbef8d0b509ad`.
- **Final PR head:** `4c17c81036df66f720dcd49bbf49ffe17177e0c2`.
- **Validation:** Exact-head CI [#48074987800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48074987800) passed; Security [#48074987765](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48074987765) passed dependency audit and CodeQL. All 10 inline review threads were resolved. Robin [#48074988335](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48074988335) failed because the provider returned empty content after five attempts. Post-merge Security [#48078842059](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48078842059) passed. Post-merge main CI [#48078842030](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48078842030) was still in progress at handoff update.
- **Coverage:** Chromium, Firefox and WebKit verify configured metrics render as five aggregate dashboard fields in the Available state, with a non-zero request count. Browser HTML/text contain no server-side scrape token, bearer material or raw Prometheus exposition, and the browser issues no `/metrics` request. The QA-021 unconfigured path is retained.
- **Credential boundary:** The API metrics endpoint is enabled only in the disposable CI fixture with a test-only bearer token. The configured web process receives only the matching server-side scrape token; it does not receive the API bearer token. The unconfigured web process receives neither.
- **Boundaries:** Browser runner, CI workflow wiring, source contract and QA documentation only. No product runtime, route, authorization, schema/migration, runtime dependency, provider secret, deployment or Neon/production database change.

## Completed chunk — DOCS-002 QA-022 merged-work closeout (PR #146 merged)

- **Branch / PR:** `docs/qa-022-closeout`, [PR #146](https://github.com/armanpreet-singh/feature-flags-platform/pull/146), merged to `main` on 2026-12-08 as `358cd4559edd2bb29e4e0f117940562351faf34a`.
- **Final PR head:** `951ff921ea4e92bfe84a23d7045eea57bba36840`.
- **Validation:** Exact-head CI [#48079617046](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48079617046), Security [#48079619552](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48079619552) and Robin [#48079617761](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48079617761) passed. No unresolved inline review threads. Post-merge Security [#48084691641](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48084691641) passed; post-merge main CI [#48084691277](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48084691277) remains in progress at this update.
- **Change:** Reconciled roadmap, handoff and known-issues status with QA-022 / PR #145 and its verified CI/security/review evidence.
- **Boundary:** Documentation only. Production remains BLOCKED with all 12 production gates open.

## Completed read-only chunk — GAP-006 Protect main ruleset read-back (PR #147)

- **Baseline:** `main` at DOCS-002 merge `358cd4559edd2bb29e4e0f117940562351faf34a`.
- **Verified ruleset:** Repository ruleset `Protect main` (ID `27913437`) is active for the default branch. It blocks branch deletion and non-fast-forward updates, requires pull requests, requires review-thread resolution, dismisses stale reviews, permits only merge commits, and strictly requires CI context `Verify workspace and local infrastructure config`. The PR rule enables extra approval for unattributed changes. No bypass actors are configured and the authenticated user cannot bypass the ruleset.
- **Policy limits:** Required approving review count is zero; Code Owner review and approval of the last push are not required; Security scanning is not a required status check. The branch-protection REST endpoint returned 403 to this integration, but the repository ruleset endpoint exposed the active ruleset and its full rule configuration.
- **Scope:** Read-only policy verification and documentation. No branch-protection setting or merge policy was changed.


## Completed chunk — AUTH-010 mandatory email verification (PR #150 merged)

- **Branch / merge:** `feat/auth-010-mandatory-email-verification`, [PR #150](https://github.com/armanpreet-singh/feature-flags-platform/pull/150), merged to `main` as `350527f545502b90686172099d51ac2cfe3607e7`.
- **Policy:** Better Auth email/password sign-in requires `emailVerified`; sign-up sends a one-hour verification link. Successful verification does not automatically create a session. A sign-in error with `EMAIL_NOT_VERIFIED` exposes an explicit resend action. The confirmation route preserves only a normalized same-origin callback and gives a separate invalid/expired-link message.
- **Delivery:** The server-only Resend sender is shared by account verification, password recovery and invitations. CI uses the deterministic mail stub and sends no external email.
- **Verification:** Exact-head CI [#48239434359](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48239434359) and Security [#48239434400](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48239434400) passed. Robin [#48239434716](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48239434716) exhausted its output-token limit and emitted no review text.
- **Boundaries:** No provider/secret changes, live email, schema migration, dependency/lockfile change, Neon/production database operation or deployment. Future social providers must also require provider-side verified email before linking a trusted identity.

## Completed chunk — ORG-009 invitation administration and hardening (PRs #152, #162 and #163 merged)

- Permission checks use Better Auth's canonical organization capabilities. Only `invitation:create` callers receive email-bearing pending-invitation rows; cancel-only roles receive a redacted projection, and callers with neither capability receive no invitation rows.
- The list is bounded and supported by the composite `auth.invitation_org_status_created_id_idx` access path. The concurrent-index apply tool runs outside the transactional constraint migrations, serializes concurrent executions, validates PostgreSQL catalog metadata, repairs invalid build artifacts, and fails closed on a valid but mismatched definition.
- Disposable-PostgreSQL coverage includes owner/admin/member and cancel-only permission cases, bounded query planning, idempotent apply, simultaneous apply processes, invalid-index repair and wrong-definition rejection.
- PR #162 merge `9126e3310bcd1463e7d6b34754aa0799d4863a5c`: CI [#48842061859](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48842061859) and Security [#48842061878](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48842061878) passed.
- PR #163 merge `86693723ee66900a0f6599ba5bbcfd92ff3d2f80`: CI [#48951728857](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48951728857) and Security [#48951728869](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48951728869) passed; 27 review threads are resolved.
- No production/Neon migration, live email, provider credential or deployment was performed.

## Completed chunk — ORG-010 safe invitation resend and durable outbox (PRs #159 and #160 merged)

- PR #159 adds the same-origin resend route, active-organization authorization, trusted-ingress verification, strict bounded JSON, pending/unexpired state checks, idempotency and fail-closed delivery. Recipient and role are preserved.
- PR #160 adds shared PostgreSQL generation claims/leases, provider-acceptance receipts, hashed UTC-hour quota windows, bounded retry/backoff and process-restart reconciliation. Provider I/O is outside the invitation-row transaction; cancellation/acceptance races cannot resurrect an invitation.
- Integration tests exercise independent Node processes against disposable PostgreSQL. The outbox health report, quota cleanup utility and operations runbook are committed. There is no autonomous delivery consumer; a subsequent resend request drives lease recovery and retry.
- PR #160 exact-head CI [#48752535608](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48752535608) and Security [#48752535728](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48752535728) passed.
- No live Resend configuration, email, Neon/production migration or deployment was performed. Keep real delivery disabled until verified sender, protected credentials, trusted ingress and deployment topology have been separately approved.

## Completed chunk — QA-023 cross-browser invitation resend verification (PR #161 merged)

- Chromium, Firefox and WebKit exercise the actual loopback resend API against disposable PostgreSQL using the deterministic mail stub. Tests cover ID-only requests, duplicate-click suppression, expired-invitation denial, pending-state retention, persisted expiry equality and full-refresh rendering.
- The journey requires explicit disposable-database acknowledgement and a loopback URL, bounds fetch completion, attempts all three engines and cleans up the temporary user/organization/invitation fixtures.
- PR #161 merge `6d151bd1ee9514a8ee93ec3ad17b16fc47c27ea9`: exact-head CI [#48782803425](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48782803425) and Security [#48782803216](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48782803216) passed. Robin review workflow failed to complete; all 15 inline review threads are resolved.
- Test-only scope; no runtime behavior, migration, live email, provider secret, production DB operation or deployment.

## GAP-006 approved policy — pending GitHub repository-settings application

- **Policy decision:** The repository administrator approved the stronger `Protect main` policy on 2026-12-15.
- **Required changes:** Set required approving reviews to **1**; require approval of the most recent reviewable push; retain `Verify workspace and local infrastructure config` and add `Audit workspace dependencies` plus `CodeQL JavaScript and TypeScript` as required status checks.
- **Code-owner review:** Keep disabled until valid `CODEOWNERS` ownership is established.
- **Preserve existing protections:** stale-review dismissal, review-thread resolution, extra approval for unattributed changes, strict status-check enforcement, pull-request-only updates, deletion/non-fast-forward blocks, merge-only method and no bypass actors.
- **Current verified enforcement:** A fresh ruleset read-back on 2026-12-15 still shows **0** required approvals, last-push approval disabled, and only `Verify workspace and local infrastructure config` required. The approved policy is therefore **not yet enforced**.
- **Application boundary:** The connected GitHub integration supports ruleset reads but exposes no ruleset-write action. No live repository setting was changed. Apply the policy in [Protect main repository settings](https://github.com/armanpreet-singh/feature-flags-platform/rules/27913437), then perform a fresh ruleset read-back and record the resulting values before treating GAP-006 as complete.
- **Release boundary:** DEPLOY-006 remains **BLOCKED** with all 12 production gates open; this policy decision does not authorize production provisioning, migration or release.


## Completed chunk — QA-024 cross-browser invitation cancellation lifecycle (PR #166 merged)

- **Branch / PR:** `test/qa-024-cross-browser-invitation-cancellation`, [PR #166](https://github.com/armanpreet-singh/feature-flags-platform/pull/166), merged as `8e8f5d63fcecf0af953525283b47c65e45c11fc3`; final PR head `d564ff4457a986e6754e29dc33eef316679d8bfa`.
- **Coverage:** Chromium, Firefox and WebKit verify Keep/Confirm cancellation, pending-state preservation, persisted Better Auth `canceled` status, canceled-row absence after refresh and continued actionability of an unrelated pending invitation.
- **Safety:** `QA_024_DISPOSABLE_DATABASE_ACK=true` supplements QA-023's disposable-database guard. Loopback PostgreSQL/web origins, deterministic stub email, exact-pinned Playwright and fixture cleanup remain in force. No runtime, permission, schema/migration, dependency, provider, production database or deployment changes.
- **Validation:** Exact-head CI [#49574327765](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49574327765) and Security [#49574334077](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49574334077) passed; post-merge main CI [#49579633145](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49579633145) and Security [#49579633299](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49579633299) passed. All 10 inline review threads are resolved. Robin AI Review failed because the provider returned incomplete output; CI and Security passed independently.

## Next operational action — GAP-006 ruleset enforcement

- Apply the owner-approved `Protect main` settings in [GitHub repository rules](https://github.com/armanpreet-singh/feature-flags-platform/rules/27913437), then perform a fresh read-back to verify one independent approval, most-recent-push approval and the three required checks.
- The connected GitHub integration exposes ruleset reads but no ruleset-write operation, so this change has not been applied. Keep Code Owner review disabled until ownership is valid.
- DEPLOY-006 remains **BLOCKED** with all 12 production gates open. The ruleset change does not authorize production provisioning or release.
