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
| Branch protection | Disabled on the inspected `main` branch |
| Current phase | Module 1 — Project foundation |
| Last completed chunk | FOUND-003 — Strict TypeScript baseline |
| Current chunk | FOUND-004 — pending user approval; environment-variable conventions not started |
| Overall status | FOUND-003 is complete: pinned workspace and strict TypeScript baseline are committed and verified on GitHub Actions; no application runtime exists |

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
| Database | PostgreSQL, Prisma ORM and migrations | None |
| Authentication | Select exactly one: Clerk or Better Auth | Not selected |
| Infrastructure | Docker, Docker Compose, GitHub Actions | None |
| Background work | Redis and BullMQ when a concrete asynchronous workload is introduced | None |
| Real time | Server-Sent Events first; WebSockets only if justified | None |
| Testing | Jest or Vitest, React Testing Library, Supertest, Playwright | No test framework or tests |
| Monitoring | Structured logging, OpenTelemetry; Grafana where justified | None |
| Deployment | Select after repository and hosting requirements are known | Not selected |

Do not install the whole target stack at once. Introduce a dependency only in the chunk that needs it. Select compatible, currently supported versions when the relevant setup task is approved.

## C. Architecture and repository snapshot

### Current committed tree after FOUND-003 completion

```text
.
├── README.md
├── Starting_prompt.md
├── new_GPT+_session.md
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json
├── tsconfig.json
├── tooling/
│   └── typecheck-smoke.ts
└── docs/
    ├── DECISIONS.md
    ├── DEVELOPMENT_HANDOFF.md
    ├── DEVELOPMENT_ROADMAP.md
    ├── KNOWN_ISSUES.md
    └── PROJECT_ARCHITECTURE.md
```

The root manifest declares a private workspace, pins `pnpm@12.21.0`, requires Node.js `>=26.13.1 <27`, pins TypeScript `7.0.2` as a development dependency and exposes `pnpm typecheck`. The workspace file declares `apps/*` and `packages/*`; the generated `pnpm-lock.yaml` is committed. Shared strict compiler options are in `tsconfig.base.json`; the root `tsconfig.json` is a NodeNext/ES2022 compile-only smoke check. No app source directories, per-app TypeScript configs, database files, application tests, persistent CI workflows, Docker files or environment configuration paths are present.

### Current implementation facts

- No frontend or backend framework is present.
- A private root `package.json`, `pnpm-workspace.yaml` and generated `pnpm-lock.yaml` exist. The root package pins Node.js `>=26.13.1 <27` and `pnpm@12.21.0`; TypeScript `7.0.2` is an exact dev dependency. Shared strict compiler settings and a passing root smoke typecheck are committed. There is no app package manifest or app-specific TypeScript configuration yet.
- No database schema, ORM configuration or migration history is present.
- No authentication, API routes, flag evaluation, SDK, analytics or experiment functionality is implemented.
- No application unit/integration tests or test-runner configuration are present. `tooling/typecheck-smoke.ts` is a compile-only fixture for validating strict compiler behavior.
- No Docker or CI/CD configuration is present.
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

No application/runtime dependencies are declared. The root toolchain declaration is Node.js `>=26.13.1 <27` and pnpm `12.21.0`; the committed lockfile records pnpm's package-manager configuration packages only. The exact toolchain and lockfile verification succeeded on GitHub Actions.

## D. Completed development chunk registry

| Chunk ID | Title | Objective | Files changed | Functionality / result | Tests and verification | Decisions |
|---|---|---|---|---|---|---|
| FOUND-001 | Repository inspection and architecture assessment | Establish a factual baseline and persistent project documentation before application work | `README.md`; the five files under `docs/` listed below | Documented repository state, proposed architecture, phased roadmap, decision log, known gaps and continuation state | GitHub repository metadata, branch list, recursive tree, README and existing prompt files inspected. No automated tests exist to run. No source code was changed. | Preserve the existing specification; modular monolith; defer auth provider and workspace implementation details |
| FOUND-002 | Root workspace and package-manager baseline | Establish reproducible Node.js/pnpm workspace tooling without application functionality | `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`; README and project docs; temporary runner workflow added and removed during execution | Committed private pnpm workspace baseline and exact lockfile; no app code or application dependencies added | GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) succeeded. Node `v26.13.1`, npm `11.20.0`, pnpm `12.21.0`. `pnpm install --lockfile-only` passed; `pnpm install --frozen-lockfile --ignore-scripts` passed (`Already up to date`); `pnpm -r list --depth -1` listed the private root package only; `package.json` and `pnpm-workspace.yaml` diff was clean. The temporary workflow was removed in the lockfile commit. | DEC-007 and DEC-011 confirmed; Node.js 26 + pnpm 12.21.0 baseline verified |
| FOUND-003 | Strict TypeScript baseline | Establish shared strict compiler conventions and a reproducible type-check command without scaffolding applications | `package.json`, `pnpm-lock.yaml`, `tsconfig.base.json`, `tsconfig.json`, `tooling/typecheck-smoke.ts`; README and project docs; temporary runner workflow added and removed during verification | Added exact TypeScript `7.0.2` dev dependency, strict shared compiler options and `pnpm typecheck`; no app runtime or product functionality added | GitHub Actions run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886) succeeded on Node `v26.13.1` / pnpm `12.21.0`. `tsc --version` → `7.0.2`; frozen install passed; `pnpm typecheck` passed; `tsc --showConfig` assertions verified `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns` and `noEmit`; `git diff --check` passed. Temporary workflow removed. | DEC-012 accepted; shared strict baseline verified; app-specific module settings deferred |

FOUND-001 documentation files:
- `docs/DEVELOPMENT_HANDOFF.md`
- `docs/PROJECT_ARCHITECTURE.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
- `docs/KNOWN_ISSUES.md`

The completed chunk is documented in Git history as one focused documentation commit. Verify the resulting commit from the branch history rather than relying on chat context.

## E. Current development state

### Last completed chunk
FOUND-003 — Strict TypeScript baseline.

### Current module and next chunk
- Module: 1 — Project foundation.
- Current planned chunk: FOUND-004 — environment-variable conventions and safe example files; not started and pending user approval.
- Root workspace manifests, lockfile, shared strict TypeScript config, typecheck script and smoke fixture are committed.
- Package-manager verification passed in GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168); strict TypeScript verification passed in run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886).

### Implemented
- The original product specification is preserved.
- Repository reconnaissance and initial project documentation are committed.
- Root `package.json` declares a private workspace, Node.js `>=26.13.1 <27`, and exact `pnpm@12.21.0` package-manager pin.
- `pnpm-workspace.yaml` declares `apps/*` and `packages/*` workspace globs.
- `pnpm-lock.yaml` was generated with pnpm 12.21.0 and committed.
- TypeScript `7.0.2` is pinned as an exact dev dependency; the root `typecheck` script and shared strict config are committed.
- The in-repository continuation prompt has been updated with the completed FOUND-003 state.

### Not implemented
FOUND-003 is complete. The frontend, backend, authentication, tenant model, database, APIs, flag management/evaluation, rollouts, targeting, SDK, SSE, analytics, experimentation, audit workflows, observability and deployment remain unimplemented. Per-app compiler configurations will be introduced with their respective application scaffolds.

### Known bugs
No application code exists, so no code-level bug has been established. Setup gaps and operational risks are tracked in `docs/KNOWN_ISSUES.md`.

### Unresolved decisions
- None for the initial runtime/package-manager selection; DEC-007, DEC-010 and DEC-011 are confirmed.
- Clerk versus Better Auth.
- Exact domain module boundaries after the first API skeleton exists.
- Hosting/deployment target and production topology.
- Whether/when Redis is justified by an actual workload.

## F. Next task — pending user approval

### FOUND-004 — Establish environment-variable conventions and safe example files

**Status: Not started. Await explicit user approval before beginning.**

FOUND-003 acceptance evidence is complete:
- [x] Added `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noImplicitReturns`, `forceConsistentCasingInFileNames` and `skipLibCheck`.
- [x] Added root `tsconfig.json` as a compile-only NodeNext/ES2022 smoke-check project with `noEmit`; frontend and API projects will add their own environment-specific configs when scaffolded.
- [x] Added `tooling/typecheck-smoke.ts` with expected-error assertions for strict null checks, dynamic record access and implicit-any rejection.
- [x] Pinned TypeScript `7.0.2` exactly as a root development dependency and added `pnpm typecheck`.
- [x] Updated the lockfile using pinned pnpm `12.21.0`.
- [x] Frozen install, compiler version verification, strict typecheck, effective-config assertions and `git diff --check` all passed in GitHub Actions run [#2](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44525529886).
- [x] Removed the temporary verification workflow after the successful run.

**Recorded runner output:**
- Node.js: `v26.13.1`
- pnpm: `12.21.0`
- TypeScript: `Version 7.0.2`
- Frozen install: lockfile up to date; install succeeded.
- Typecheck: `pnpm typecheck` executed `tsc --project tsconfig.json` and exited successfully.
- Effective compiler options were checked programmatically; all required strict options were enabled.
- No application source, frontend/backend scaffolds or runtime dependencies were introduced.

**Next chunk objective (only after approval):** establish environment-variable naming/validation conventions and safe example files, following the scope and exit evidence in `docs/DEVELOPMENT_ROADMAP.md`. Do not commit real secrets or real environment values.

No application tests, builds, linting, persistent CI or deployment configuration has been established. The root smoke fixture validates compiler strictness only.

Stop here and wait for user approval before starting FOUND-004.

## G. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` as the original specification. `new_GPT+_session.md` is the live continuation prompt; update it in the repository after each chunk rather than relying on a prompt pasted into chat.
- Do not mistake the empty application skeleton for an empty Git repository.
- GitHub API reads do not expose local uncommitted working-tree state or run package scripts. GitHub Actions was used for the FOUND-002 runtime/package-manager verification; the one-time workflow was removed after success.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.
