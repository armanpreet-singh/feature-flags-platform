# Development Handoff

> **Source of truth:** this document plus the actual repository state on GitHub. Read this file first when resuming work.

Last updated: 2026-11-20  
Project: Feature Flags & Experimentation Platform  
Repository: [armanpreet-singh/feature-flags-platform](https://github.com/armanpreet-singh/feature-flags-platform)

## A. Project identity and status

| Field | Current value |
|---|---|
| Project name | Feature Flags & Experimentation Platform |
| Repository | `armanpreet-singh/feature-flags-platform` (private) |
| Branch inspected | `org-004-membership-authorization` at code head `7abb98d783fb72844baa10180f6df151b1bb33f2`; PR #17 is open as draft. Implementation CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed all steps; documentation-head CI, merge and post-merge `main` verification remain pending. Base `main`: `99ff4e73a3ce794bfb85c4a63a9328502d6736dd` |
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
| Branch protection | Disabled on the inspected `main` branch |
| Current phase | Module 3 — Organization and project management; initial authentication/profile/session lifecycle is implemented |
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
| Last completed chunk | ORG-003 — Add environments under projects; PR #16 squash-merged as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR CI #44694930839 and post-merge `main` CI #44695220756 passed |
| Current chunk | ORG-004 implementation in PR #17 on `org-004-membership-authorization`; implementation commit `7abb98d783fb72844baa10180f6df151b1bb33f2`. Code CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed every workflow step. Documentation commit, final PR-head CI, merge and post-merge `main` CI pending |
| Overall status | ORG-001 through ORG-003 are merged on `main`. ORG-004 implementation is in PR #17; code CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed migrations, strict types, auth/project/environment tests, the new membership authorization integration, builds, smoke and Compose validation. Final docs-head CI, merge and post-merge verification pending. CI used disposable PostgreSQL only; no developer/production DB was touched. |

The repository's GitHub view exposes committed state only. It does not provide access to a local developer working tree, so local uncommitted changes cannot be assessed from this inspection.

## B. Technology stack

The root Node.js/pnpm baseline is declared in `package.json` and `pnpm-lock.yaml`. The table distinguishes the runtime packages installed in FOUND-007 from target technologies still awaiting their approved setup chunks.

| Area | Target | Current implementation |
|---|---|---|
| Runtime | Node.js 26.13.1 LTS (`>=26.13.1 <27`) | Declared in root `package.json`; Node.js `v26.13.1` verified on GitHub Actions |
| Package manager | pnpm 12.21.0 | Exact version pinned and verified on GitHub Actions (`pnpm --version` → `12.21.0`) |
| TypeScript compiler | TypeScript 7.0.2 root baseline; TypeScript 6.0.2 app compiler alias | Root smoke check and both app typechecks pass; apps use tsc6 for current framework compiler-API compatibility |
| Frontend | Next.js App Router, React, TypeScript | Next.js 16.4.6, React/React DOM 19.3.1; homepage, `/sign-in`, `/sign-up`, protected `/profile` and client sign-out; Tailwind/shadcn/form library not added |
| Backend | NestJS with Fastify adapter, TypeScript, REST APIs | NestJS 12.5.1 + Fastify adapter; public GET /health and bearer-protected GET /auth/me; Zod validation for PORT and JWT/JWKS config; EdDSA/JWKS JWT verifier wired through `BearerAuthGuard`; no domain modules or database access |
| Database | PostgreSQL, Prisma ORM and migrations | Local PostgreSQL 18.7 service via Compose; no Prisma schema/client or migrations |
| Authentication | Better Auth | Web handler, PostgreSQL/Kysely adapter, EdDSA JWT/JWKS plugin, web session-to-principal resolver, API JWT verifier/guard, email/password entry pages, bearer-protected GET /auth/me, protected `/profile` and current-session sign-out implemented; transactional email, account recovery, organization authorization and tenant isolation remain pending |
| Infrastructure | Docker, Docker Compose, GitHub Actions | Local PostgreSQL Compose service; persistent CI covers frozen install, typechecks, builds, API config, live app smoke checks and Compose config; no deployment setup |
| Background work | Redis and BullMQ when a concrete asynchronous workload is introduced | None |
| Real time | Server-Sent Events first; WebSockets only if justified | None |
| Testing | Jest or Vitest, React Testing Library, Supertest, Playwright | No broader app test framework yet; CI runs 27 focused Node.js `node:test` web/API auth, environment, form-policy and JWT-verifier tests plus built-app HTTP smoke checks |
| Monitoring | Structured logging, OpenTelemetry; Grafana where justified | None |
| Deployment | Select after repository and hosting requirements are known | Not selected |

Do not install the whole target stack at once. Introduce a dependency only in the chunk that needs it. Select compatible, currently supported versions when the relevant setup task is approved.

## C. Architecture and repository snapshot

### Current committed tree after ORG-003 implementation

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
│   │   ├── app/{sign-in,sign-up,profile}/page.tsx
│   │   ├── components/{auth-form.tsx,sign-out-button.tsx}
│   │   ├── lib/{auth-client.ts,auth-config.ts,auth-environment.ts,auth-form-validation.ts,auth-methods.ts,auth.ts,current-principal.ts,principal-mapping.ts}
│   │   ├── migrations/0001_organization_membership_constraints.sql
│   │   ├── tooling/{apply-organization-constraints.mjs,auth-environment.test.mjs,auth-entry-points.test.mjs,auth-flow.integration.mjs,principal-mapping.test.mjs}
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
│       │   ├── environments/environment.service.ts
│       │   ├── organizations/{membership-authorization.service.ts,organization-permission.guard.ts}
│       │   ├── prisma/prisma.service.ts
│       │   ├── projects/project.service.ts
│       │   ├── app.controller.ts
│       │   └── main.ts
│       ├── tooling/{auth-environment.test.mjs,auth-guard-http.test.mjs,auth-token-verifier.test.mjs,environment-lifecycle.integration.mjs,project-lifecycle.integration.mjs,organization-authorization.integration.mjs}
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

- apps/web is a minimal Next.js 16.4.6 App Router application using React 19.3.1. It has a root layout, homepage account links, `/sign-in` and `/sign-up` routes and a shared client auth form. AUTH-008 adds a server-rendered `/profile` route requiring the verified Better Auth cookie session and rendering allowlisted profile details, plus a client sign-out control that navigates only after successful revocation. There is no dashboard or product UI.
- apps/api is a NestJS 12.5.1 application using the Fastify adapter. It exposes public GET `/health` and protects GET `/auth/me` with `BearerAuthGuard`. AUTH-004's Better Auth JWT verifier (`jose@6.2.17`, EdDSA/remote JWKS) is injected through `AUTH_TOKEN_VERIFIER`; AUTH-007 attaches only the verified subject-only `ApplicationPrincipal`. Prisma ORM 7.10.1 uses `@prisma/adapter-pg` and `pg`; Prisma owns `public.project` and `public.environment` through migrations. `ProjectService` and `EnvironmentService` implement internal create/list/get/update/soft-archive operations with parent/organization predicates. ORG-004 adds `MembershipAuthorizationService`, `OrganizationPermissionGuard` and `@RequireOrganizationPermission(...)`. The guard requires verified subject plus `:organizationId` path parameter, checks canonical `auth.member`, and attaches membership context only after permission success. No project/environment HTTP management controller currently uses the decorator.
- API startup loads apps/api/.env when present and validates PORT (integer 1–65535, default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL with Zod and explicit URL/origin/path checks. Production issuer/JWKS URLs must use HTTPS. Validation errors name fields but do not echo values.
- Root scripts pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke provide workspace entry points. Build and smoke commands expect dependencies installed; smoke expects the apps to have been built.
- .gitignore ignores dependency folders, build output and local environment files. apps/api/.env.example documents non-secret PORT, issuer, audience and JWKS endpoint values; no populated environment file is committed.
- docker-compose.yml defines PostgreSQL 18.7 with loopback-only host binding, health check and named persistent volume. API startup validates `DATABASE_URL` and `PrismaService` connects through `@prisma/adapter-pg`; local migrations remain an explicit operator action.
- Persistent .github/workflows/ci.yml verifies the pinned toolchain and frozen install; Better Auth and Prisma schema/migrations; strict root/web/API typechecks; auth tests; project/environment lifecycle plus organization membership/role integration against disposable PostgreSQL 18.7; both production builds; API/web smoke; and Compose configuration.
- Focused `.mjs` tests and disposable-PostgreSQL integration scripts cover auth, project/environment lifecycle and organization membership/role authorization. A broad browser/E2E suite, lint configuration, security scan, deployment configuration and feature-flag product behavior have not been added.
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
| ORG-004 | Implement membership roles and authorization guards | Reusable permission boundary derived from Better Auth membership and verified API identity | `apps/api/src/organizations/{membership-authorization.service.ts,organization-permission.guard.ts}`, `apps/api/tooling/organization-authorization.integration.mjs`, `apps/api/src/app.module.ts`, `apps/api/package.json`, `.github/workflows/ci.yml`, docs | Maps owner/admin/member roles to organization/project/environment permissions; normalizes Better Auth comma-separated roles; reads canonical `auth.member` by exact verified subject plus organization; adds `OrganizationPermissionGuard` and `@RequireOrganizationPermission(...)` after bearer auth. 401 missing identity, 403 non-member/insufficient role. Ignores `activeOrganizationId` and body/query organization values. No product routes are added; ORG-005 handles systematic tenant enforcement. | Implementation CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed migrations, strict typechecks, auth tests, project/environment integrations, new membership integration, builds, app smoke and Compose validation. Final docs-head PR CI, merge and post-merge `main` verification pending. | DEC-029; PR #17 |

FOUND-001 documentation files:
- `docs/DEVELOPMENT_HANDOFF.md`
- `docs/PROJECT_ARCHITECTURE.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
- `docs/KNOWN_ISSUES.md`

The completed chunk is documented in Git history as one focused documentation commit. Verify the resulting commit from the branch history rather than relying on chat context.

## E. Current development state

### Last completed chunk
ORG-003 — Add environments under projects. PR #16 squash-merged to `main` as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`. Final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge `main` CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed every workflow step.

### Current in-progress chunk
ORG-004 — membership roles and authorization guards. PR #17 is open on `org-004-membership-authorization` at code head `7abb98d783fb72844baa10180f6df151b1bb33f2`; implementation CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed every workflow step. Documentation-head CI, merge and post-merge verification remain pending.

### Current module and next chunk
- Module: 3 — Organization and project management.
- FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, ORG-001, ORG-002 and ORG-003 are implemented and merged on `main`.
- AUTH-003 defines the provider-neutral `ApplicationPrincipal`; its `subject` is the stable Better Auth user ID. Optional profile fields are not authorization inputs.
- AUTH-004 verifies Better Auth EdDSA/JWKS tokens and maps only the verified JWT `sub` into `ApplicationPrincipal.subject`.
- AUTH-005 adds Better Auth email/password entry pages. Email verification remains disabled until a transactional sender exists.
- AUTH-006 pins Better Auth CLI to runtime `1.7.25`; `auth:migrate` and `auth:check-schema` manage/verify the dedicated `auth` schema. ORG-001 adds `auth:apply-organization-constraints` for composite membership uniqueness and reverse user lookup.
- AUTH-007 protects GET `/auth/me` with NestJS `BearerAuthGuard`; GET `/health` remains public. AUTH-008 provides cookie-session-protected `/profile` and current-browser sign-out.
- ORG-001 selects Better Auth Organization as the single source for `auth.organization` and `auth.member`. `auth.member.userId` references `auth.user.id`, the same value exposed as `ApplicationPrincipal.subject`. No duplicate application user, organization or membership tables exist.
- ORG-002 adds Prisma ORM 7.10.1 with `@prisma/adapter-pg` and `pg`. Prisma manages only `public.project`; its `organization_id TEXT` FK references Better Auth's `auth.organization.id` with `ON DELETE RESTRICT` and `ON UPDATE CASCADE`. Project slug uniqueness is per organization; archive is soft and idempotent.
- ORG-003 adds `public.environment` under `public.project`. The environment FK uses `ON DELETE RESTRICT`; key uniqueness is scoped to `(project_id, key)`, and archived keys remain reserved. Names/keys are validated in service and database. `EnvironmentService` implements create/list/get/update/soft-archive and scopes every operation using the parent project plus a trusted organization ID. Active environment create/list/get/update are blocked when the parent project is archived; archiving an existing child remains possible after parent archive. No default environments are seeded.
ORG-004 now provides a reusable membership/permission guard, but no project/environment controller currently uses it. Service-level membership context and systematic tenant query/mutation enforcement are reserved for ORG-005; client-supplied organization/project identifiers remain untrusted.
- **Local database operations:** no developer or production database was accessed or migrated. Configure `apps/web/.env.local` and `apps/api/.env`. Run Better Auth `auth:migrate`, `auth:apply-organization-constraints`, `auth:check-schema`, then Prisma `db:generate` and `db:migrate:deploy`. Prisma applies the project migration before the environment migration; Better Auth `auth.organization` must exist first.
- Final PR-head CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge `main` CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed every workflow step. Both CI runs used disposable PostgreSQL 18.7 only.

### Implemented
- Original product specification, strict workspace, PostgreSQL Compose service and persistent CI.
- Next.js/Better Auth sign-in/sign-up, server-side cookie session resolver, protected profile and sign-out.
- NestJS/Fastify API, public health route, bearer-protected `/auth/me`, Better Auth EdDSA/JWKS verifier/guard.
- Canonical Better Auth organization/membership schema and ORG-001 membership integrity constraints.
- Prisma 7.10.1 API persistence; `public.project` and `public.environment` migrations with restrictive parent ownership FKs.
- ProjectService and EnvironmentService with organization-scoped lifecycle operations and disposable-PostgreSQL integration.
- CI applies Better Auth and Prisma schemas in sequence, then tests account/project/environment lifecycle, typechecks, builds, HTTP smoke and Compose validation.

### Not implemented
No transactional email sender, mandatory email verification, password recovery, social login, MFA, account editing, multi-device session UI, custom organization-management UI/service, invitation delivery, role administration UI, project/environment HTTP controllers, systematic tenant-wide query enforcement, feature flags, evaluation, SDK, analytics, experiments, lint configuration or deployment exists. ORG-004 provides a reusable owner/admin/member permission map and guard, but no product route currently applies it and the lifecycle services have not yet been refactored to require verified membership context. Better Auth plugin endpoints do not replace product authorization. Public organization creation/deletion remain disabled. Prisma manages `public.project` and `public.environment` only.

### Known bugs and limitations
No confirmed application defect remains after ORG-004 implementation CI. The permission guard is available for annotated routes, but no project/environment controller uses it yet and service-level tenant enforcement remains incomplete. CI verifies disposable PostgreSQL only; no developer/production DB was migrated. Email verification is disabled pending a sender. Branch protection remains disabled on `main`.

### Unresolved decisions
- Transactional email provider and when mandatory email verification becomes required.
- Password recovery, account editing, session lifetime/revocation and multi-device management UX.
- Additional fine-grained permissions beyond the ORG-004 default role map.
- Systematic tenant query/mutation enforcement (ORG-005).
- Membership authorization and tenant query enforcement.
- Additional product-domain schema expansion as future approved models are introduced.
- Browser-test framework, lint/security tooling, hosting/deployment target and whether Redis is justified.

## F. Next task — pending user approval

### ORG-004 — Implement membership roles and authorization guards

**Status: Implementation is in PR #17 and code CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed. Final docs-head CI, PR merge and post-merge `main` CI remain pending.**

**Status: Not started. Await explicit user approval. ORG-003 is merged and its final PR and post-merge main CI are green.**

**Existing ownership boundary:** Better Auth owns `auth.organization` and `auth.member`. Membership references the existing Better Auth user ID, which is also `ApplicationPrincipal.subject`. Prisma owns `public.project` and `public.environment`; projects reference canonical organizations and environments reference projects. Do not introduce duplicate user, organization or membership tables.

**ORG-004 implementation:** resolve membership from verified `ApplicationPrincipal.subject` and canonical Better Auth `auth.member` for the requested organization. The permission decorator composes `BearerAuthGuard` followed by `OrganizationPermissionGuard`; only `params.organizationId` selects the membership. Body/query values and `activeOrganizationId` cannot grant access.

**Scope guardrails:** inspect the Better Auth Organization plugin configuration, membership role/permission schema, current `ApplicationPrincipal`, NestJS `BearerAuthGuard`, and ProjectService/EnvironmentService before designing role rules. Implement only the ORG-004 role and membership authorization boundary; ORG-005 handles systematic tenant query enforcement, ORG-006 invitations. Do not add project/environment HTTP controllers or feature-flag behavior unless ORG-004 acceptance explicitly requires the smallest protected sample route.

**Acceptance evidence:** documented canonical membership source and owner/admin/member role map; verified subject and `auth.member` lookup; 401 absent identity; 403 non-member/insufficient role; body/query/active-organization values cannot create membership; same-user/different-org and cross-org negative tests. Implementation CI [#44699818789](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44699818789) passed. No management routes added; ORG-005 remains systematic service tenant enforcement.

**Database operations:** local operators continue to run Better Auth `auth:migrate`, `auth:apply-organization-constraints`, `auth:check-schema`, then Prisma `db:generate` and `db:migrate:deploy` against local-only connection strings. Do not touch developer/production databases without separate authorization.

ORG-004 is approved and implementation CI is green. Do not begin ORG-005 or any later chunk without separate explicit user approval.

AUTH-005's `requireEmailVerification: false` remains temporary until transactional email exists. Account recovery/multi-device management remain future work. Organization management UI, invitation delivery and product authorization remain incomplete.



## G. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected integration branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` as the original specification. `new_GPT+_session.md` is the live continuation prompt; update it in the repository after each chunk rather than relying on a prompt pasted into chat.
- The current application scaffold is intentionally minimal; do not mistake it for completed authentication, persistence or feature flag functionality.
- GitHub API reads do not expose local uncommitted working-tree state or run package scripts. The permanent CI workflow validates Better Auth 1.7.25 migrations/schema against a disposable PostgreSQL 18.7 service and runs the live account/session/JWT/JWKS integration using CI-only credentials, alongside focused tests, typechecks, builds, app smoke and Compose config. CI does not connect to or mutate a developer/production database. AUTH-002 and AUTH-003 temporary lockfile workflows were removed after lock generation; no real auth secret was committed.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.
