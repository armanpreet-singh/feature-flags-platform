# Development Handoff

> **Source of truth:** this document plus the actual repository state on GitHub. Read this file first when resuming work.

Last updated: 2026-11-19  
Project: Feature Flags & Experimentation Platform  
Repository: [armanpreet-singh/feature-flags-platform](https://github.com/armanpreet-singh/feature-flags-platform)

## A. Project identity and status

| Field | Current value |
|---|---|
| Project name | Feature Flags & Experimentation Platform |
| Repository | `armanpreet-singh/feature-flags-platform` (private) |
| Branch inspected | `main`; AUTH-004 PR #5 squash-merged at `caca4a45f70ea34203c111072ac20e351e114608` |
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
| Current phase | Module 2 — Authentication |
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
| Last completed chunk | AUTH-004 — Implement the API session/token verification boundary |
| Current chunk | AUTH-005 — Add login/registration entry points appropriate to Better Auth; pending explicit user approval |
| Overall status | FOUND-001 through FOUND-007 and AUTH-001 through AUTH-004 are complete. Better Auth is selected; its Next.js handler, PostgreSQL/Kysely configuration, provider-neutral principal, web session resolver and API EdDSA/JWKS verifier are present. Auth schema migration, sign-in UI, email, NestJS guard/protected routes, organization flows and tenant authorization remain incomplete |

The repository's GitHub view exposes committed state only. It does not provide access to a local developer working tree, so local uncommitted changes cannot be assessed from this inspection.

## B. Technology stack

The root Node.js/pnpm baseline is declared in `package.json` and `pnpm-lock.yaml`. The table distinguishes the runtime packages installed in FOUND-007 from target technologies still awaiting their approved setup chunks.

| Area | Target | Current implementation |
|---|---|---|
| Runtime | Node.js 26.13.1 LTS (`>=26.13.1 <27`) | Declared in root `package.json`; Node.js `v26.13.1` verified on GitHub Actions |
| Package manager | pnpm 12.21.0 | Exact version pinned and verified on GitHub Actions (`pnpm --version` → `12.21.0`) |
| TypeScript compiler | TypeScript 7.0.2 root baseline; TypeScript 6.0.2 app compiler alias | Root smoke check and both app typechecks pass; apps use tsc6 for current framework compiler-API compatibility |
| Frontend | Next.js App Router, React, TypeScript | Next.js 16.4.6, React/React DOM 19.3.1; minimal App Router home page and layout; Tailwind/shadcn/form library not added |
| Backend | NestJS with Fastify adapter, TypeScript, REST APIs | NestJS 12.5.1 + Fastify adapter; GET /health; Zod validation for PORT and JWT/JWKS config; reusable EdDSA/JWKS JWT verifier; no guards, domain modules or database access |
| Database | PostgreSQL, Prisma ORM and migrations | Local PostgreSQL 18.7 service via Compose; no Prisma schema/client or migrations |
| Authentication | Better Auth | Web handler, PostgreSQL/Kysely adapter, EdDSA JWT/JWKS plugin, web session-to-principal resolver and API JWT verifier implemented; auth migration, login UI, API guard and complete auth flow remain pending |
| Infrastructure | Docker, Docker Compose, GitHub Actions | Local PostgreSQL Compose service; persistent CI covers frozen install, typechecks, builds, API config, live app smoke checks and Compose config; no deployment setup |
| Background work | Redis and BullMQ when a concrete asynchronous workload is introduced | None |
| Real time | Server-Sent Events first; WebSockets only if justified | None |
| Testing | Jest or Vitest, React Testing Library, Supertest, Playwright | No broader app test framework yet; CI runs 20 focused Node.js `node:test` web/API auth, environment and JWT-verifier tests plus built-app HTTP smoke checks |
| Monitoring | Structured logging, OpenTelemetry; Grafana where justified | None |
| Deployment | Select after repository and hosting requirements are known | Not selected |

Do not install the whole target stack at once. Introduce a dependency only in the chunk that needs it. Select compatible, currently supported versions when the relevant setup task is approved.

## C. Architecture and repository snapshot

### Current committed tree after AUTH-004 implementation

~~~text
.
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
│   │   ├── lib/{auth-environment.ts,auth.ts,current-principal.ts,principal-mapping.ts}
│   │   ├── tooling/{auth-environment.test.mjs,principal-mapping.test.mjs}
│   │   ├── .env.example
│   │   ├── next-env.d.ts
│   │   ├── package.json
│   │   └── tsconfig.json
│   └── api/
│       ├── src/{app.controller.ts,app.module.ts,main.ts}
│       ├── src/auth/auth-token-verifier.ts
│       ├── src/config/environment.ts
│       ├── tooling/{auth-environment.test.mjs,auth-token-verifier.test.mjs}
│       ├── .env.example
│       ├── nest-cli.json
│       ├── package.json
│       ├── tsconfig.json
│       └── tsconfig.build.json
├── packages/
│   └── contracts/
│       ├── package.json
│       └── src/auth/{application-principal.ts,index.ts}
├── tooling/
│   ├── typecheck-smoke.ts
│   └── smoke-apps.sh
├── .github/workflows/ci.yml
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

- apps/web is a minimal Next.js 16.4.6 App Router application using React 19.3.1. It has a root layout, a single informational homepage and CSS; no dashboard, auth flow, API client or product components exist.
- apps/api is a minimal NestJS 12.5.1 application using the Fastify adapter. It exposes only GET /health and binds to loopback. AUTH-004 adds a reusable Better Auth JWT verifier using `jose@6.2.17`, a configured remote JWKS endpoint, EdDSA-only validation, and a subject-only shared principal mapping. No guard or protected application route is wired yet; there are no domain modules, database client, Prisma schema or migrations.
- API startup loads apps/api/.env when present and validates PORT (integer 1–65535, default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL with Zod and explicit URL/origin/path checks. Production issuer/JWKS URLs must use HTTPS. Validation errors name fields but do not echo values.
- Root scripts pnpm dev:web, pnpm dev:api, pnpm typecheck, pnpm build and pnpm smoke provide workspace entry points. Build and smoke commands expect dependencies installed; smoke expects the apps to have been built.
- .gitignore ignores dependency folders, build output and local environment files. apps/api/.env.example documents non-secret PORT, issuer, audience and JWKS endpoint values; no populated environment file is committed.
- docker-compose.yml still defines PostgreSQL 18.7 with loopback-only host binding, health check and named persistent volume. The API does not connect to it; DATABASE_URL remains planned.
- Persistent .github/workflows/ci.yml verifies the pinned toolchain, frozen install, root and app typechecks, seven web auth tests, thirteen API auth/environment tests, both production builds, API environment parsing, live API/web HTTP responses, and Compose configuration.
- No application unit/integration test framework, lint configuration, deployment configuration or product functionality has been added.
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

FOUND-001 documentation files:
- `docs/DEVELOPMENT_HANDOFF.md`
- `docs/PROJECT_ARCHITECTURE.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
- `docs/KNOWN_ISSUES.md`

The completed chunk is documented in Git history as one focused documentation commit. Verify the resulting commit from the branch history rather than relying on chat context.

## E. Current development state

### Last completed chunk
AUTH-004 — Implement the API session/token verification boundary.

### Current module and next chunk
- Module: 2 — Authentication.
- FOUND-001 through FOUND-007 and AUTH-001 through AUTH-004 are complete.
- AUTH-003 provides the provider-neutral `ApplicationPrincipal` contract and the server-only web cookie-session resolver. Its required `subject` is the Better Auth user ID; optional profile fields are not authorization inputs.
- AUTH-004 adds a reusable API verifier for Better Auth EdDSA JWTs through the remote JWKS endpoint. It verifies signature, configured issuer/audience, expiration, issued-at, subject and key ID; only the verified `sub` is mapped to `ApplicationPrincipal.subject`.
- Next task: AUTH-005 — add login/registration entry points appropriate to Better Auth; pending explicit user approval.
- AUTH-002 PR #3 merged as `1d07023240cd1dc6fa5ad1ba1e7cf2baf2697914`; final PR CI [#44540538988](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540538988) and post-merge main CI [#44540706762](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44540706762) passed.
- AUTH-003 PR #4 merged as `647fd3d339f027a7cbf793b353279351ffeb76cf`; final PR CI [#44542611473](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44542611473) and post-merge main CI [#44543028089](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44543028089) passed.
- AUTH-004 PR #5 merged as `caca4a45f70ea34203c111072ac20e351e114608`; final PR CI [#44545651227](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44545651227) and post-merge main CI [#44546402624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44546402624) passed every workflow step.

### Implemented
- The original product specification remains preserved.
- Root package.json, pnpm-workspace.yaml and pnpm-lock.yaml define the private Node.js 26 / pnpm 12 workspace.
- Root TypeScript 7.0.2 remains the shared strictness smoke compiler; web and API packages use TypeScript 6.0.2 aliases and app-specific configs extending tsconfig.base.json.
- apps/web contains the minimal Next.js App Router application (Next 16.4.6, React 19.3.1).
- apps/api contains the minimal NestJS 12.5.1 + Fastify API and exposes only GET /health; no application route is guarded yet.
- API startup validates PORT (default 4000), AUTH_JWT_ISSUER, AUTH_JWT_AUDIENCE and AUTH_JWKS_URL. Production issuer/JWKS URLs must use HTTPS and have the same origin; JWKS path is /api/auth/jwks.
- AUTH-004 adds `apps/api/src/auth/auth-token-verifier.ts` using `jose@6.2.17`. It accepts EdDSA only, requires non-empty `kid`, verifies signature, issuer, audience, expiry, `iat` and `sub`, and returns only `{ subject: payload.sub }`. Remote keys are cached for ten minutes, fetch timeout is five seconds, and unknown-kid refresh is subject to a 30-second cooldown.
- AUTH-002 explicitly pins Better Auth JWT signing to EdDSA; issuer and audience are configured on the web server, and API config points to the same-origin JWKS URL.
- AUTH-003 adds `packages/contracts` with the provider-neutral `ApplicationPrincipal` type and web-only `getCurrentPrincipal()` session resolver. Email/display name/email verification are optional profile context only; API principal currently contains subject only.
- Permanent CI runs 7 web auth tests and 13 API verifier/environment tests (20 total), root/web/API typechecks, production builds, API/web smoke checks and Compose validation.
- The lockfile preserves the pnpm minimum-release-age policy; `better-call` remains overridden to the compatible patch 1.4.5.
- Temporary lockfile bootstrap workflows were removed; only `.github/workflows/ci.yml` remains.

### Not implemented
Better Auth schema/tables have not been migrated; no registration/login UI, client auth SDK, profile/recovery UI, transactional email, NestJS guard, bearer-token extraction/request-principal injection, protected routes, Organization plugin/flows, tenant authorization, Prisma client/schema/migrations, API database connection, domain modules, feature-flag evaluation, SDK, analytics, experiments, lint configuration or deployment exists. The verifier is implemented but is not yet wired into an HTTP route. API `DATABASE_URL` remains unused.

### Known bugs and limitations
No confirmed application defect remains after the AUTH-004 test-fixture correction. CI verifies the isolated verifier using generated EdDSA keypairs and mocked JWKS responses, not a live migrated Better Auth database or deployed JWKS endpoint. The smoke script is an executable scaffold check, not a full integration/browser test suite. Branch protection remains disabled on main.

### Unresolved decisions
- Sign-in methods, mandatory email-verification policy and transactional email provider.
- Auth user/org/membership source-of-truth mapping and initial role/permission matrix.
- Session lifetime, refresh/revocation and account lifecycle behavior.
- Application unit/integration/browser test framework and lint/security tooling.
- Database/Prisma setup, schema ownership and migration workflow.
- Hosting/deployment target and production topology.
- Whether/when Redis is justified by an actual workload.

## F. Next task — pending user approval

### AUTH-005 — Add login/registration entry points appropriate to Better Auth

**Status: Not started. Await explicit user approval before beginning.**

**Current provider:** Better Auth 1.7.25 is the only selected provider. Do not add Clerk or another authentication provider.

**Objective:** introduce the first user-facing registration and sign-in entry points through the already-configured Better Auth client/server route, with explicit choices for the initial sign-in methods and safe form/error handling.

**Before coding:**
- Re-read this handoff, [PROJECT_ARCHITECTURE.md](PROJECT_ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md), [AUTHENTICATION_ASSESSMENT.md](AUTHENTICATION_ASSESSMENT.md), [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md) and the maintained continuation prompt.
- Check the current Better Auth 1.7.25 client APIs and Next.js integration against official documentation before using them.
- Revisit the auth schema migration prerequisite: no Better Auth auth tables have been created yet. Do not assume the current web login handler can complete registration/sign-in until a deliberate migration task has supplied the required tables.
- Keep credentials and session handling server-safe. Do not expose `BETTER_AUTH_SECRET` or database credentials to client bundles.
- Decide and document the intended first sign-in methods and email-verification behavior only to the extent required for this chunk; transactional email provider setup may remain separately scoped if necessary.
- Add focused tests and preserve the shared principal contract. Do not add API guards or protect routes; AUTH-006 owns that boundary.

Do not begin AUTH-005 or any later chunk until the user explicitly approves it.

AUTH-004 verifies JWTs in isolation and constructs a subject-only principal. It does not migrate auth tables, implement the login UI, extract bearer tokens from HTTP requests, protect API routes or authorize tenants.

## G. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected integration branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` as the original specification. `new_GPT+_session.md` is the live continuation prompt; update it in the repository after each chunk rather than relying on a prompt pasted into chat.
- The current application scaffold is intentionally minimal; do not mistake it for completed authentication, persistence or feature flag functionality.
- GitHub API reads do not expose local uncommitted working-tree state or run package scripts. One-time GitHub Actions verification workflows were removed after use. The permanent CI workflow validates Better Auth configuration/principal mapping and API JWT/environment tests, and runs with CI-only auth environment values for build/smoke. AUTH-002 and AUTH-003 temporary lockfile workflows were removed after lock generation; no real auth secret was committed.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.
