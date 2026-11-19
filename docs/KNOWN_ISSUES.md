# Known Issues, Gaps and Risks

Last updated: 2026-11-19

This file records observed gaps and unresolved risks. A missing feature in this initial repository is not necessarily a code defect. No executable application code was present during FOUND-001.

## Current blockers and setup gaps

| ID | Severity | Status | Finding | Resolution path |
|---|---|---|---|---|
| GAP-001 | Blocking for application work | Open | No frontend, backend or application source-code scaffold exists; only the root workspace declaration is present. | Establish minimal app skeletons in approved FOUND chunks. |
| GAP-002 | Blocking for dependency-aware work | Resolved 2026-11-19 | Root `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, shared strict TypeScript config and the root `typecheck` script are committed; TypeScript 7.0.2 and compiler checks passed in FOUND-003. | Add environment-specific configs when the web/API app packages are scaffolded. |
| GAP-003 | Blocking for persistence work | Open | No PostgreSQL configuration, Prisma schema or migrations exist. | Introduce the database setup and schema in focused foundation/domain chunks. |
| GAP-004 | Blocking for auth work | Open | No authentication provider is selected or configured. | Assess Clerk vs Better Auth and record one choice before implementation. |
| GAP-005 | Quality gate incomplete | Open | No application unit/integration tests, lint scripts or persistent CI workflow exists. A compile-only root `pnpm typecheck` command is available and verified; no application code exists to test yet. | Add application tests, linting and persistent CI as source code is introduced in later approved chunks. |
| GAP-006 | Operational risk | Open | The inspected `main` branch is not protected. | Consider branch protection and required checks after CI is established. |
| GAP-007 | Verification limitation | Known limitation | GitHub repository APIs expose committed state, not a local developer's uncommitted working tree. | Recheck the repository before each write; use a local Git status when a runtime/repository checkout is available. |
| GAP-008 | Verification limitation | Known limitation | The original inspection shell used Node.js 22.16.0 and could not resolve external package hosts. This did not prevent verification after using a GitHub Actions runner with Node.js 26.13.1. | Use an authorized Node.js 26.x environment; the GitHub Actions verification run is recorded in the handoff. |
| GAP-009 | FOUND-002 verification blocker | Resolved 2026-11-19 | The original inspection shell could not resolve `registry.npmjs.org` or `nodejs.org`; the lockfile had not been generated there. | Resolved by using a GitHub Actions runner with Node.js 26.13.1 and pnpm 12.21.0; lockfile generation, frozen install and workspace listing passed. See Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168). |
| GAP-010 | Deferred application setup | Open | Environment-variable conventions and a safe example are documented, but no application exists to parse or validate runtime configuration. | Implement one typed, fail-fast environment configuration boundary per service when the web/API applications are scaffolded; test missing, malformed and valid values there. |

## Repository observations

- The recursive `main` tree at the start of FOUND-002 contained the README, original specification, continuation prompt and five project documentation files; FOUND-002 then added the root `package.json` and `pnpm-workspace.yaml`.
- No executable application code or app-level package/dependency manifests were found. A root manifest, workspace declaration and pinned pnpm lockfile now exist; no application dependencies were introduced.
- No test files or test framework configuration were found.
- No persistent `.github/workflows/` CI workflow remains. One-time verification workflows for FOUND-002, FOUND-003 and FOUND-004 were removed after their recorded runs.
- The initial local shell could not fetch pinned pnpm 12.21.0 from the npm registry. The lockfile was subsequently generated and verified on a GitHub Actions runner; it was not fabricated.
- The only branch reported was `main`; branch protection was disabled.
- GitHub Actions run [#1](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44524403168) completed successfully for the one-time workspace bootstrap. FOUND-004 run [#4](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526417953) verified environment-file ignore rules, the placeholder-only example, frozen installation and the existing TypeScript check. This does not establish persistent CI or application build/test coverage.
- FOUND-004 added .gitignore, .env.example and docs/ENVIRONMENT_VARIABLES.md. No populated local environment file or real credential was committed. DATABASE_URL is documented as a future API variable and is not consumed yet.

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
