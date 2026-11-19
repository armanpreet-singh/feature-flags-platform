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
| Branch head at start of FOUND-001 | `a2abba36a3c72382ba138ba3db9f0894c1427d66` |
| Branch protection | Disabled on the inspected `main` branch |
| Current phase | Module 1 — Project foundation |
| Last completed chunk | FOUND-001 — Repository inspection and architecture assessment |
| Current chunk | None in progress; FOUND-002 is awaiting explicit approval |
| Overall status | Planning/documentation baseline established; no application runtime exists |

The repository's GitHub view exposes committed state only. It does not provide access to a local developer working tree, so local uncommitted changes cannot be assessed from this inspection.

## B. Technology stack

The following is the target stack stated in the project specification. It is **not installed or verified in the repository yet**.

| Area | Target | Current implementation |
|---|---|---|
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

### Actual committed tree observed during FOUND-001

```text
.
├── README.md
├── Starting_prompt.md
└── new_GPT+_session.md
```

The recursive Git tree contained exactly these three files. No `apps/`, `packages/`, `src/`, `docs/`, `test/`, `prisma/`, `.github/workflows/`, Docker, or environment configuration paths were present before this chunk.

### Current implementation facts

- No frontend or backend framework is present.
- No package manifest, lockfile, TypeScript configuration or dependency versions are present.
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

None are installed. No dependency versions can be reported from the current repository.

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
- Current chunk: none in progress.
- Next proposed chunk: FOUND-002 (awaiting user approval).

### Implemented
- The original product specification and generic continuation prompt already existed.
- Repository reconnaissance is recorded.
- Initial architecture, roadmap, decisions, known issues and handoff documentation have been added.

### Not implemented
All executable application functionality remains incomplete: workspace/toolchain, frontend, backend, authentication, tenant model, database, APIs, flag management/evaluation, rollouts, targeting, SDK, SSE, analytics, experimentation, audit workflows, observability and deployment.

### Known bugs
No application code exists, so no code-level bug has been established. Setup gaps and operational risks are tracked in `docs/KNOWN_ISSUES.md`.

### Unresolved decisions
- Package manager and exact workspace/toolchain versions.
- Clerk versus Better Auth.
- Exact domain module boundaries after the first API skeleton exists.
- Hosting/deployment target and production topology.
- Whether/when Redis is justified by an actual workload.

## F. Next task — awaiting approval

### FOUND-002 — Establish the root workspace and package-manager baseline

**Objective:** introduce the smallest viable repository-level workspace foundation for the planned web application, API and future SDK without implementing any application feature.

**Likely files:**
- `package.json`
- `pnpm-workspace.yaml`
- `pnpm-lock.yaml` (generated by the package manager)

**Expected implementation:**
1. Confirm the repository remains on the expected branch and that FOUND-001 documentation is present.
2. Check currently supported Node.js and pnpm versions against the framework/tooling compatibility requirements before pinning versions.
3. Adopt pnpm workspaces unless a concrete compatibility issue is found.
4. Add a private root package manifest and workspace globs for `apps/*` and `packages/*`.
5. Generate the lockfile without adding frontend/backend product dependencies.
6. Record the chosen version and workspace conventions in `docs/DECISIONS.md` and update this handoff.

**Acceptance criteria:**
- Root `package.json` exists, is private, and pins the selected package-manager version.
- `pnpm-workspace.yaml` declares the intended workspace globs.
- A lockfile is generated by the selected package manager.
- No app feature, authentication provider, database schema or unnecessary dependency is introduced.
- Workspace installation/lockfile validation completes successfully in an environment capable of running the package manager.
- The documentation records exact versions, commands and verification results.
- A focused commit is created and confirmed; the handoff is updated before stopping.

**Tests / verification required:**
- Verify the selected Node.js and pnpm versions.
- Run `pnpm install --lockfile-only` or the equivalent safe initialization command.
- Run `pnpm -r list --depth -1` (or an appropriate workspace inspection command) and record the output.
- Check the resulting manifest and lockfile diff.
- No application test suite is expected yet.

Do not start FOUND-002 until the user explicitly approves it.

## G. Important continuation context

- Repository: `armanpreet-singh/feature-flags-platform`.
- Expected branch: `main`; inspect the latest head before every write.
- Preserve `Starting_prompt.md` and `new_GPT+_session.md`; they contain original project instructions.
- Do not mistake the empty application skeleton for an empty Git repository.
- GitHub API inspection does not expose local uncommitted working-tree state or run package scripts.
- Do not claim tests, builds, linting, security scans or deployments ran unless an execution environment actually ran them.
- One completed chunk should map to one focused commit where possible.
- Stop after one approved chunk and wait for approval.
