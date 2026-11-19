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
| Branch inspected | `main` |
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
| FOUND-006 persistent CI workflow commit | `d45868513c133a653dd830f0be6d3c0e8dc78b19`
| Branch protection | Disabled on the inspected `main` branch |
| Current phase | Module 1 — Project foundation |
| Last completed chunk | FOUND-006 — Add baseline CI workflow |
| Current chunk | FOUND-007 — Scaffold the minimal web and API applications; pending user approval |
| Overall status | FOUND-006 is complete: persistent baseline CI runs on pushes to `main` and pull requests and verifies pinned Node/pnpm, frozen install, root typecheck and local Compose config; application code and application-level tests remain absent |

The repository's GitHub view exposes committed state only. It does not provide access to a local developer working tree, so local uncommitted changes cannot be assessed from this inspection.

## B. Technology stack

The root Node.js/pnpm baseline is declared in `package.json` and `pnpm-lock.yaml`. TypeScript compiler tooling is pinned in the root development dependencies. Workspace and TypeScript checks were verified on GitHub Actions in runs [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) and [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886). The remaining entries are target technologies, not installed dependencies.

| Area | Target | Current implementation |
|---|---|---|
| Runtime | Node.js 26.13.1 LTS (`>=26.13.1 <27`) | Declared in root `package.json`; Node.js `v26.13.1` verified on GitHub Actions |
| Package manager | pnpm 12.21.0 | Exact version pinned and verified on GitHub Actions (`pnpm --version` → `12.21.0`) |
| TypeScript compiler | TypeScript 7.0.2 | Exact development dependency; `pnpm typecheck` passes against strictness smoke fixture |
| Frontend | Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, React Hook Form, Zod | None |
| Backend | NestJS with Fastify adapter, TypeScript, REST APIs | None |
| Database | PostgreSQL, Prisma ORM and migrations | Local PostgreSQL 18.7 service via Compose; no Prisma schema/client or migrations |
| Authentication | Select exactly one: Clerk or Better Auth | Not selected |
| Infrastructure | Docker, Docker Compose, GitHub Actions | Local PostgreSQL Compose service and persistent baseline CI; no deployment setup |
| Background work | Redis and BullMQ when a concrete asynchronous workload is introduced | None |
| Real time | Server-Sent Events first; WebSockets only if justified | None |
| Testing | Jest or Vitest, React Testing Library, Supertest, Playwright | No test framework or tests |
| Monitoring | Structured logging, OpenTelemetry; Grafana where justified | None |
| Deployment | Select after repository and hosting requirements are known | Not selected |

Do not install the whole target stack at once. Introduce a dependency only in the chunk that needs it. Select compatible, currently supported versions when the relevant setup task is approved.

## C. Architecture and repository snapshot

### Current committed tree after FOUND-006 completion

```text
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
├── tooling/
│   └── typecheck-smoke.ts
├── .github/
│   └── workflows/
│       └── ci.yml
└── docs/
    ├── DECISIONS.md
    ├── DEVELOPMENT_HANDOFF.md
    ├── DEVELOPMENT_ROADMAP.md
    ├── ENVIRONMENT_VARIABLES.md
    ├── KNOWN_ISSUES.md
    └── PROJECT_ARCHITECTURE.md
```

The root manifest declares a private workspace, pins `pnpm@12.21.0`, requires Node.js `>=26.13.1 <27`, pins TypeScript `7.0.2` as a development dependency and exposes `pnpm typecheck`. The workspace file declares `apps/*` and `packages/*`; the generated `pnpm-lock.yaml` is committed. Shared strict compiler options are in `tsconfig.base.json`; the root `tsconfig.json` is a NodeNext/ES2022 compile-only smoke check. No app source directories, per-app TypeScript configs, Prisma schema or migrations, application tests or application services are present. A local Postgres 18.7 container is configured in `docker-compose.yml`; `.github/workflows/ci.yml` is the persistent baseline CI workflow. No application environment reader or runtime validator exists.

### Current implementation facts

- No frontend or backend framework is present.
- A private root `package.json`, `pnpm-workspace.yaml` and generated `pnpm-lock.yaml` exist. The root package pins Node.js `>=26.13.1 <27` and `pnpm@12.21.0`; TypeScript `7.0.2` is an exact dev dependency. Shared strict compiler settings and a passing root smoke typecheck are committed. There is no app package manifest or app-specific TypeScript configuration yet.
- `docker-compose.yml` defines PostgreSQL 18.7 with a loopback-only host port, health check and named persistent volume. No database schema, Prisma ORM configuration or migration history is present.
- No authentication, API routes, flag evaluation, SDK, analytics or experiment functionality is implemented.
- No application unit/integration tests or test-runner configuration are present. `tooling/typecheck-smoke.ts` is a compile-only fixture for validating strict compiler behavior.
- A local PostgreSQL Docker Compose configuration and persistent baseline CI workflow are present and verified. No deployment configuration is present.
- The project objective and operating rules are documented in `Starting_prompt.md`; `new_GPT+_session.md` provides generic continuation guidance.

### Proposed architecture (not yet scaffolded)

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
├── docker-compose.yml       # local dependencies, introduced when needed
├── package.json
└── pnpm-workspace.yaml      # candidate workspace configuration; decision pending
```

This is a proposal, not a claim about existing files. The final workspace/tooling details are the subject of FOUND-002.

### Intended request and data flow

1. The web dashboard calls the authenticated REST API.
2. NestJS controllers validate/parse requests and delegate to application services in domain modules.
3. Domain services enforce organization/project/environment scope and authorization before accessing data.
4. Prisma is the persistence boundary for PostgreSQL.
5. SDK evaluation requests use a narrowly scoped evaluation credential and a dedicated evaluation path; management credentials must not be reused as public SDK credentials.
6. Flag changes publish configuration updates to connected clients through SSE. Redis/pub-sub should be introduced only if a concrete multi-instance delivery requirement appears.

### Authentication and tenant isolation

Clerk and Better Auth are alternatives, not complementary dependencies. Select one in a dedicated authentication setup chunk after inspecting current integration constraints. The API must validate identity/session claims and independently enforce organization membership, permissions and tenant-scoped access. A client-provided organization ID alone is never authorization.

### Important dependencies

No application/runtime packages are declared. The local database runs from the official `postgres:18.7-bookworm` container image; the root Node.js/pnpm/TypeScript toolchain remains unchanged. The PostgreSQL image and volume setup were verified in GitHub Actions run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502).

## D. Completed development chunk registry

| Chunk ID | Title | Objective | Files changed | Functionality / result | Tests and verification | Decisions |
|---|---|---|---|---|---|---|
| FOUND-001 | Repository inspection and architecture assessment | Establish a factual baseline and persistent project documentation before application work | `README.md`; the five files under `docs/` listed below | Documented repository state, proposed architecture, phased roadmap, decision log, known gaps and continuation state | GitHub repository metadata, branch list, recursive tree, README and existing prompt files inspected. No automated tests exist to run. No source code was changed. | Preserve the existing specification; modular monolith; defer auth provider and workspace implementation details |
| FOUND-002 | Root workspace and package-manager baseline | Establish reproducible Node.js/pnpm workspace tooling without application functionality | `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`; README and project docs; temporary runner workflow added and removed during execution | Committed private pnpm workspace baseline and exact lockfile; no app code or application dependencies added | GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) succeeded. Node `v26.13.1`, npm `11.20.0`, pnpm `12.21.0`. `pnpm install --lockfile-only` passed; `pnpm install --frozen-lockfile --ignore-scripts` passed (`Already up to date`); `pnpm -r list --depth -1` listed the private root package only; `package.json` and `pnpm-workspace.yaml` diff was clean. The temporary workflow was removed in the lockfile commit. | DEC-007 and DEC-011 confirmed; Node.js 26 + pnpm 12.21.0 baseline verified |
| FOUND-003 | Strict TypeScript baseline | Establish shared strict compiler conventions and a reproducible type-check command without scaffolding applications | `package.json`, `pnpm-lock.yaml`, `tsconfig.base.json`, `tsconfig.json`, `tooling/typecheck-smoke.ts`; README and project docs; temporary runner workflow added and removed during verification | Added exact TypeScript `7.0.2` dev dependency, strict shared compiler options and `pnpm typecheck`; no app runtime or product functionality added | GitHub Actions run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886) succeeded on Node `v26.13.1` / pnpm `12.21.0`. `tsc --version` → `7.0.2`; frozen install passed; `pnpm typecheck` passed; `tsc --showConfig` assertions verified `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns` and `noEmit`; `git diff --check` passed. Temporary workflow removed. | DEC-012 accepted; shared strict baseline verified; app-specific module settings deferred |
| FOUND-004 | Environment-variable conventions and safe example files | Establish safe environment-file handling and a documented typed validation strategy without scaffolding applications | `.gitignore`, `.env.example`, `docs/ENVIRONMENT_VARIABLES.md`; README, architecture, roadmap, decisions, known issues, handoff and continuation prompt; temporary runner workflow added and removed | Added `UPPER_SNAKE_CASE` and per-service ownership conventions, a future API `DATABASE_URL` placeholder, Git ignore protection and a fail-fast runtime validation strategy. No runtime parser, application code or dependency was added. | GitHub Actions run [#3](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526281184) completed the frozen install, TypeScript check and ignore-rule checks but failed at the final diff step because the default shallow checkout did not contain `HEAD^`. The temporary workflow was corrected to fetch depth 2. Run [#4](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526417953) then succeeded on Node `v26.13.1` / pnpm `12.21.0`: frozen install, `pnpm typecheck`, nested `.env` ignore assertions, `.env.example` allowlist assertion, placeholder-only content check and commit whitespace check all passed. The temporary workflow was removed after verification. | DEC-013 accepted; validation library selection and runtime schema deferred until app scaffolding |
| FOUND-005 | Add local PostgreSQL development environment | Provide a reproducible local database and prove startup, connection and persistence without introducing an ORM or application schema | `docker-compose.yml`, `.env.example`, `docs/ENVIRONMENT_VARIABLES.md`; README, architecture, roadmap, decisions, known issues, handoff and continuation prompt; temporary verification workflow added and removed | Pinned PostgreSQL 18.7 Bookworm image; host port 5432 is loopback-only by default; `pg_isready` health check; named `postgres_data` volume mounted at `/var/lib/postgresql`; documented setup, connection, stop and destructive reset commands. No Prisma dependency, schema, migration or API code was added. | Runs [#5](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527461174) and [#6](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527624425) reached a healthy database and passed authenticated `SELECT 1`, but failed on errors in the temporary persistence-test assertion (first a SQL quoting issue, then a stale grep expectation). After correcting the test harness, run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502) succeeded: `docker compose config --quiet`, health status, loopback binding, `SELECT 1`, numeric probe-row survival after `docker compose down` and container recreation, frozen install, `pnpm typecheck` and `git diff HEAD^ HEAD --check` all passed. The runner removed its temporary database and volume. | DEC-014 accepted; image patch and PG18 volume path pinned; Prisma/schema deferred |
| FOUND-006 | Add baseline CI workflow | Establish a persistent least-privilege workflow for repository checks that currently exist | `.github/workflows/ci.yml`; README, architecture, roadmap, decisions, known issues, handoff and continuation prompt | Added triggers for pushes to `main` and pull requests, read-only `contents` permission, commit-SHA-pinned checkout/setup-node actions, Node.js `26.13.1` and pnpm `12.21.0` verification, frozen dependency install, `pnpm typecheck` and local Compose config validation from a runner-local ignored `.env`. The workflow does not start PostgreSQL and does not claim tests, lint or build coverage. | The first push-triggered run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376) succeeded. Checkout and setup-node actions ran from pinned SHAs; exact toolchain assertions, frozen install, TypeScript check and `docker compose -f docker-compose.yml config --quiet` all passed. | DEC-015 accepted; future test/lint/build steps deferred until their tooling and app source exist |

FOUND-001 documentation files:
- `docs/DEVELOPMENT_HANDOFF.md`
- `docs/PROJECT_ARCHITECTURE.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
- `docs/KNOWN_ISSUES.md`

The completed chunk is documented in Git history as one focused documentation commit. Verify the resulting commit from the branch history rather than relying on chat context.

## E. Current development state

### Last completed chunk
FOUND-006 — Add baseline CI workflow.

### Current module and next chunk
- Module: 1 — Project foundation.
- Current planned chunk: FOUND-007 — Scaffold the minimal web and API applications; not started and pending user approval.
- Persistent CI is now committed in `.github/workflows/ci.yml` and runs on pushes to `main` and pull requests.
- It verifies Node.js `26.13.1`, pnpm `12.21.0`, frozen lockfile installation, `pnpm typecheck` and local Compose configuration validation.
- The first push-triggered workflow run passed: [CI run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376).

### Implemented
- The original product specification remains preserved.
- Root `package.json`, `pnpm-workspace.yaml` and `pnpm-lock.yaml` define the private Node.js 26 / pnpm 12 workspace.
- TypeScript `7.0.2`, the shared strict compiler baseline and `pnpm typecheck` are committed.
- `.gitignore` protects local `.env` and `.env.*` files while allowing `.env.example`.
- `.env.example` contains local PostgreSQL placeholders and the future API `DATABASE_URL`; no application reads `DATABASE_URL`.
- `docker-compose.yml` defines `postgres:18.7-bookworm`, loopback-only host binding, a `pg_isready` health check and the named `postgres_data` volume.
- `.github/workflows/ci.yml` persistently checks pushes to `main` and pull requests with read-only repository permissions and commit-pinned actions.
- The CI job verifies the pinned toolchain, frozen dependency install, root typecheck and Compose config using a runner-local `.env` copied from the example. It does not start PostgreSQL.
- The continuation prompt and project documentation have been updated through FOUND-006.

### Not implemented
No frontend, backend, Prisma client/schema/migrations, authentication provider, API, application tests, lint configuration, application build, runtime environment parser, deployment or product functionality exists. Provider-specific auth variables remain undecided.

### Known bugs
No application code exists, so no code-level bug has been established. Setup gaps and operational risks are tracked in `docs/KNOWN_ISSUES.md`.

### Unresolved decisions
- Clerk versus Better Auth.
- Which environment validation/configuration library best fits each app at scaffold time.
- Exact domain module boundaries after the API skeleton exists.
- Hosting/deployment target and production topology.
- Whether/when Redis is justified by an actual workload.

## F. Next task — pending user approval

### FOUND-007 — Scaffold the minimal web and API applications

**Status: Not started. Await explicit user approval before beginning.**

**Objective:** establish minimal runnable Next.js web and NestJS API applications without implementing product functionality.

**Roadmap exit evidence:** both applications start and build; no product feature is added.

**Scope boundary:** choose framework-compatible package/app TypeScript configurations extending the shared strict base. Keep the local PostgreSQL service and persistent CI intact. Do not implement authentication, tenant models, Prisma schema, feature flags, evaluation, SDK behavior or other domain features unless a later approved chunk requires them.

Do not begin FOUND-007 or any later chunk until the user explicitly approves it.

The persistent CI currently verifies only the root toolchain, dependency installation, root typecheck and Compose configuration. It does not establish application build/test/lint coverage, branch protection, deployment or production readiness.
## G. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` as the original specification. `new_GPT+_session.md` is the live continuation prompt; update it in the repository after each chunk rather than relying on a prompt pasted into chat.
- Do not mistake the empty application skeleton for an empty Git repository.
- GitHub API reads do not expose local uncommitted working-tree state or run package scripts. One-time GitHub Actions workflows verified FOUND-002 through FOUND-005 and were removed after success; the persistent FOUND-006 workflow now verifies available root checks on pushes and pull requests.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.
