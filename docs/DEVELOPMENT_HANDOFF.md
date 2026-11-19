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
| Latest FOUND-002 implementation commit | `79aa11784d293de64bd5674581e66793d8329344` (runtime floor tightened to Node.js 26.13.1) |
| Branch protection | Disabled on the inspected `main` branch |
| Current phase | Module 1 — Project foundation |
| Last completed chunk | FOUND-001 — Repository inspection and architecture assessment |
| Current chunk | FOUND-002 — partially implemented; pnpm 12.21.0 lockfile generation and validation remain blocked |
| Overall status | Root workspace manifest and pnpm workspace globs committed; lockfile generation/verification pending; no application runtime exists |

The repository's GitHub view exposes committed state only. It does not provide access to a local developer working tree, so local uncommitted changes cannot be assessed from this inspection.

## B. Technology stack

The root Node.js/pnpm baseline is declared in `package.json`. The pinned package-manager binary and lockfile have **not** been verified in the available execution environment. The remaining entries are target technologies, not installed dependencies.

| Area | Target | Current implementation |
|---|---|---|
| Runtime | Node.js 26.13.1 LTS (`>=26.13.1 <27`) | Declared in root `package.json`; unavailable in the inspection shell (Node 22.16.0) |
| Package manager | pnpm 12.21.0 | Exact version pinned in root `package.json`; pnpm executable unavailable, Corepack download failed |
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

### Current committed tree after the FOUND-002 partial setup

```text
.
├── README.md
├── Starting_prompt.md
├── new_GPT+_session.md
├── package.json
├── pnpm-workspace.yaml
└── docs/
    ├── DECISIONS.md
    ├── DEVELOPMENT_HANDOFF.md
    ├── DEVELOPMENT_ROADMAP.md
    ├── KNOWN_ISSUES.md
    └── PROJECT_ARCHITECTURE.md
```

The root manifest declares a private workspace, pins `pnpm@12.21.0`, requires Node.js `>=26.13.1 <27`, and the workspace file declares `apps/*` and `packages/*`. No `pnpm-lock.yaml` exists yet. No app source directories, TypeScript configuration, database files, tests, CI workflows, Docker files or environment configuration paths are present.

### Current implementation facts

- No frontend or backend framework is present.
- A private root `package.json` and `pnpm-workspace.yaml` exist. The root package pins Node.js `>=26.13.1 <27` and `pnpm@12.21.0`; there is no generated lockfile, app package manifest, TypeScript configuration or application dependency yet.
- No database schema, ORM configuration or migration history is present.
- No authentication, API routes, flag evaluation, SDK, analytics or experiment functionality is implemented.
- No tests or test-runner configuration are present.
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

No application dependencies are installed. The root toolchain declaration is Node.js `>=26.13.1 <27` and pnpm `12.21.0`; pinned pnpm execution and lockfile generation remain unverified.

## D. Completed development chunk registry

| Chunk ID | Title | Objective | Files changed | Functionality / result | Tests and verification | Decisions |
|---|---|---|---|---|---|---|
| FOUND-001 | Repository inspection and architecture assessment | Establish a factual baseline and persistent project documentation before application work | `README.md`; the five files under `docs/` listed below | Documented repository state, proposed architecture, phased roadmap, decision log, known gaps and continuation state | GitHub repository metadata, branch list, recursive tree, README and existing prompt files inspected. No automated tests exist to run. No source code was changed. | Preserve the existing specification; modular monolith; defer auth provider and workspace implementation details |

FOUND-001 documentation files:
- `docs/DEVELOPMENT_HANDOFF.md`
- `docs/PROJECT_ARCHITECTURE.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
- `docs/KNOWN_ISSUES.md`

The completed chunk is documented in Git history as one focused documentation commit. Verify the resulting commit from the branch history rather than relying on chat context.

## E. Current development state

### Last completed chunk
FOUND-001 — Repository inspection and architecture assessment.

### Current module and chunk
- Module: 1 — Project foundation.
- Current chunk: FOUND-002 — in progress, not complete.
- Partial work: root `package.json` and `pnpm-workspace.yaml` are present.
- Blocker: pnpm 12.21.0 could not be downloaded/activated in the available shell; therefore the lockfile has not been generated and frozen-install/workspace verification has not run.

### Implemented
- The original product specification is preserved.
- Repository reconnaissance and initial project documentation are committed.
- Root `package.json` declares a private workspace, Node.js `>=26.13.1 <27`, and exact `pnpm@12.21.0` package-manager pin.
- `pnpm-workspace.yaml` declares `apps/*` and `packages/*` workspace globs.
- The in-repository continuation prompt has been updated to resume the blocked portion of FOUND-002.

### Not implemented
The FOUND-002 baseline is incomplete until a lockfile is generated and validated with the pinned manager. The frontend, backend, authentication, tenant model, database, APIs, flag management/evaluation, rollouts, targeting, SDK, SSE, analytics, experimentation, audit workflows, observability and deployment remain unimplemented.

### Known bugs
No application code exists, so no code-level bug has been established. Setup gaps and operational risks are tracked in `docs/KNOWN_ISSUES.md`.

### Unresolved decisions
- None for the initial runtime/package-manager selection; see DEC-007 and DEC-010. The lockfile remains pending tool availability.
- Clerk versus Better Auth.
- Exact domain module boundaries after the first API skeleton exists.
- Hosting/deployment target and production topology.
- Whether/when Redis is justified by an actual workload.

## F. Next task — resume current blocked chunk

### FOUND-002 — Complete the root workspace and package-manager baseline

**Status: In progress; NOT complete.** Do not start FOUND-003 until the remaining acceptance criteria are satisfied.

**Objective:** establish and verify the smallest viable root workspace for the planned web application, API and future SDK without adding application functionality.

**Completed partial work:**
- Added a private root `package.json` with `packageManager: "pnpm@12.21.0"`.
- Declared Node.js `>=26.13.1 <27` and pnpm `>=12.21.0 <13` engine requirements.
- Added `pnpm-workspace.yaml` with `apps/*` and `packages/*` globs.
- Updated repository documentation and this in-repository continuation prompt.

**Verification blocker (rechecked 2026-11-19):**
- Available shell versions: Node.js `v22.16.0`, npm `10.9.2`, Corepack `0.32.0`; `pnpm` is not installed.
- `npm view pnpm@12.21.0 version` failed with DNS error `EAI_AGAIN` for `registry.npmjs.org`.
- `curl` to `nodejs.org` failed with DNS resolution error. No Node.js 26 runtime or pnpm binary can be downloaded in the current execution environment.
- The earlier `corepack prepare pnpm@12.21.0 --activate` attempt also failed because registry access was unavailable.
- No `pnpm-lock.yaml` was created. No install, frozen-lockfile validation or workspace listing was run.
- The available Node.js runtime is below the project's declared Node.js 26 requirement.

**Next action to finish this same chunk:**
1. Re-read the latest handoff and inspect the root manifest/workspace file on the current branch.
2. In an environment with Node.js 26.13.1 (or a later 26.x release) and network access, activate pnpm 12.21.0 using Corepack or install that exact release.
3. Confirm `node --version` and `pnpm --version`.
4. Run `pnpm install --lockfile-only` to generate `pnpm-lock.yaml`.
5. Run `pnpm install --frozen-lockfile --ignore-scripts` and `pnpm -r list --depth -1`.
6. Inspect the lockfile and manifest diff; confirm no application dependencies or product features were introduced.
7. Update this handoff, roadmap and known-issues register with actual output, then commit the lockfile and completion documentation in one focused commit.

**Acceptance criteria still outstanding:**
- [ ] Lockfile is generated by the pinned pnpm 12.21.0.
- [ ] Frozen-lockfile installation succeeds using Node.js 26.x and pnpm 12.21.0.
- [ ] Workspace listing confirms the intended workspace definition (empty app/package globs are acceptable at this stage).
- [ ] Manifest/lockfile diff contains no unnecessary dependencies.
- [ ] Verification evidence is recorded in the handoff.
- [ ] FOUND-002 is committed and explicitly marked complete.

**Tests / verification required:** record the Node and pnpm versions, lockfile generation command, frozen install result and workspace-list output. No application tests exist yet.

Do not proceed to FOUND-003 until FOUND-002 is complete and the user approves the next chunk.

## G. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` as the original specification. `new_GPT+_session.md` is the live continuation prompt; update it in the repository after each chunk rather than relying on a prompt pasted into chat.
- Do not mistake the empty application skeleton for an empty Git repository.
- GitHub API inspection does not expose local uncommitted working-tree state or run package scripts.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.
