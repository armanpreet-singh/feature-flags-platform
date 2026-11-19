# Known Issues, Gaps and Risks

Last updated: 2026-11-19

This file records observed gaps and unresolved risks. A missing feature in this initial repository is not necessarily a code defect. No executable application code was present during FOUND-001.

## Current blockers and setup gaps

| ID | Severity | Status | Finding | Resolution path |
|---|---|---|---|---|
| GAP-001 | Blocking for application work | Open | No frontend, backend or application source-code scaffold exists; only the root workspace declaration is present. | Establish minimal app skeletons in approved FOUND chunks. |
| GAP-002 | Blocking for dependency-aware work | In progress | Root `package.json` and `pnpm-workspace.yaml` exist; no `pnpm-lock.yaml` has been generated and no TypeScript configuration exists. | Finish FOUND-002 using pinned pnpm 12.21.0, then configure TypeScript in FOUND-003. |
| GAP-003 | Blocking for persistence work | Open | No PostgreSQL configuration, Prisma schema or migrations exist. | Introduce the database setup and schema in focused foundation/domain chunks. |
| GAP-004 | Blocking for auth work | Open | No authentication provider is selected or configured. | Assess Clerk vs Better Auth and record one choice before implementation. |
| GAP-005 | Quality gate missing | Open | No tests, lint scripts, typecheck scripts or CI workflow exists. | Add baseline tooling and CI as source code becomes available. |
| GAP-006 | Operational risk | Open | The inspected `main` branch is not protected. | Consider branch protection and required checks after CI is established. |
| GAP-007 | Verification limitation | Known limitation | GitHub repository APIs expose committed state, not a local developer's uncommitted working tree. | Recheck the repository before each write; use a local Git status when a runtime/repository checkout is available. |
| GAP-008 | Verification limitation | Open | The available shell is Node.js 22.16.0, below the declared Node.js `>=26.13.1 <27` range; no pnpm executable is installed and DNS lookups for the Node.js/npm download hosts fail. | Use Node.js 26.x and pnpm 12.21.0 in an authorized development environment and record actual command output. |
| GAP-009 | Blocking for FOUND-002 completion | Open | `corepack prepare pnpm@12.21.0 --activate` and `npm view pnpm@12.21.0 version` failed because `registry.npmjs.org` could not be resolved (`EAI_AGAIN`); `nodejs.org` also failed DNS resolution. No lockfile was generated. | Restore registry access or use an environment where the exact pnpm 12.21.0 release is available; generate and validate the lockfile. |

## Repository observations

- The recursive `main` tree at the start of FOUND-002 contained the README, original specification, continuation prompt and five project documentation files; FOUND-002 then added the root `package.json` and `pnpm-workspace.yaml`.
- No executable application code or app-level package/dependency manifests were found. A root manifest and workspace declaration now exist; the lockfile remains pending.
- No test files or test framework configuration were found.
- No `.github/workflows/` directory or CI workflow was found.
- The local shell could not fetch pinned pnpm 12.21.0 from the npm registry, so lockfile generation was intentionally not faked.
- The only branch reported was `main`; branch protection was disabled.
- The latest commit status endpoint returned `pending` with zero status contexts. This is not evidence of a failing build; no CI result was reported.

## Known bugs

**None confirmed.** There was no application code to execute or inspect for code-level defects. Do not interpret this as evidence that future functionality is bug-free.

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

Close an issue only when the relevant implementation exists and the acceptance evidence is recorded. Update this file and the development handoff in the same completed chunk where practical.
