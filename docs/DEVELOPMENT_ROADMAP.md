# Development Roadmap

## Managed database infrastructure

- **Neon development project:** `feature-flags-platform-dev` (`hidden-rice-94345029`), AWS Singapore, PostgreSQL 18.7, branch `main`, database `feature_flags`.
- **Persistence boundary:** Neon PostgreSQL is the managed development database and Prisma ORM 7.10.1 remains the product-domain ORM for tables in schema `public`. Better Auth keeps native PostgreSQL/Kysely persistence in schema `auth`. No ORM conversion is required; CI continues to exercise the checked-in Prisma implementation against disposable PostgreSQL.
- **Last recorded development migration:** On 2026-11-21, the Render API deployment applied the then-existing Better Auth schema/constraints and three then-existing Prisma product migrations to Neon development branch `main`; Prisma Client generation and the schema check succeeded. The repository now contains additional Prisma migrations added after that date. Their current application state on Neon is not established by this inspection. CI remains isolated on disposable PostgreSQL; no production database was migrated.


Last updated: 2026-12-15
Status: ORG-009 invitation administration/index hardening, ORG-010 safe resend/durable outbox, QA-023 cross-browser resend verification and QA-024 cross-browser cancellation verification are merged. QA-024 PR #166 merged as `8e8f5d63fcecf0af953525283b47c65e45c11fc3`; exact-head CI [#49574327765](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49574327765) and Security [#49574334077](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49574334077) passed; post-merge main CI [#49579633145](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49579633145) and Security [#49579633299](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49579633299) passed. GAP-006 enforcement remains pending manual repository-settings application and fresh read-back; DEPLOY-006 production release remains BLOCKED with all 12 gates open.

## Delivery rules

- Implement one approved chunk at a time.
- Keep each chunk independently reviewable and normally limited to 1–3 focused files where practical.
- Give every chunk a unique ID and explicit acceptance criteria.
- Add tests with the behavior they verify; do not mark tests complete unless they were executed.
- Update `docs/DEVELOPMENT_HANDOFF.md` after every completed chunk.
- Commit each completed chunk separately where practical.
- Stop after a chunk and wait for approval.

## Phase 1 — Project foundation (FOUND)

| Chunk | Scope | Exit evidence |
|---|---|---|
| FOUND-001 | Repository inspection and architecture assessment | Complete: baseline and project docs recorded |
| FOUND-002 | Establish root workspace and package-manager baseline | Complete: pnpm 12.21.0 lockfile committed; Node.js 26.13.1, frozen install and workspace listing verified on GitHub Actions |
| FOUND-003 | Configure strict TypeScript baseline | Complete: TypeScript 7.0.2 pinned; shared strict config, smoke fixture and `pnpm typecheck` passed on GitHub Actions |
| FOUND-004 | Establish environment-variable conventions and safe example files | Complete: UPPER_SNAKE_CASE naming and fail-fast validation strategy documented; DATABASE_URL marked as planned; local .env* files ignored; safe placeholder example and rules verified on GitHub Actions run [#4](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44526417953) |
| FOUND-005 | Add local PostgreSQL development environment | Complete: pinned PostgreSQL 18.7 Compose service, loopback-only port, health check and named volume; `docker compose config`, healthy startup, authenticated `SELECT 1` and data persistence across container recreation passed on GitHub Actions run [#7](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44527774502) |
| FOUND-006 | Add baseline CI workflow | Complete: persistent workflow runs on pushes to `main` and pull requests; pinned Node/pnpm versions, frozen install, `pnpm typecheck` and Compose config validation pass in [CI run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44528500376) |
| FOUND-007 | Scaffold the minimal web and API applications | Complete: Next.js 16.4.6 / React 19.3.1 web shell and NestJS 12.5.1 + Fastify API shell; app typechecks, both production builds and HTTP smoke checks pass in persistent PR CI [#44530956619](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44530956619) |

FOUND-001 through FOUND-007, AUTH-001 through AUTH-008, ORG-001 through ORG-008 and FLAG-001 through FLAG-006 are implemented and merged. PR #30 merged at `3fc2a4bf0693c2be9f08c6d5e7b49ae4b16ea5d6`; PR #31 merged at `7860101ee79d5aa4a3d54f0ab6b3a13bee076451`; EVAL-001 PR #32 squash-merged at `5fae0e57f41a55dcbd46a3d3026d4718a9bbea22`. EVAL-001 final-head CI [#44872801162](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44872801162) passed all workflow steps. Render web/API were last confirmed live from PR #30; configure `FEATURE_FLAGS_API_URL` on Render web and redeploy to activate the merged dashboard. Neon development Better Auth and Prisma migrations are applied; CI remains disposable and production is unmigrated. EVAL-002 Boolean evaluation service is in progress.

## Phase 2 — Authentication (AUTH)

- AUTH-001: **Complete** — compared Clerk and Better Auth against the current Next.js/NestJS/Fastify/PostgreSQL architecture; see [AUTHENTICATION_ASSESSMENT.md](AUTHENTICATION_ASSESSMENT.md).
- AUTH-002: **Complete** — user selected Better Auth; added server-only configuration, PostgreSQL/Kysely adapter targeting the `auth` schema, JWT/JWKS configuration, Next.js route handler, typed environment validation and focused config tests. No auth migration or interactive sign-in flow was added.
- AUTH-003: **Complete** — add the shared `ApplicationPrincipal` contract (`subject` is the Better Auth user ID), a server-side Better Auth session-to-principal resolver and allowlist mapping tests. No user table or migration is created.
- AUTH-004: **Complete** — add the `jose` API verifier for Better Auth EdDSA JWTs; validate signature, `kid`, issuer, audience, expiry, `iat` and `sub`; map only verified `sub` to `ApplicationPrincipal.subject`; add environment and key-rotation tests. No routes are protected yet.
- AUTH-005: **Complete** — added Better Auth email/password sign-in and registration entry points at `/sign-in` and `/sign-up`; set 12–128 character passwords and disabled automatic sign-in to reduce account-enumeration signals. Mandatory email verification was deliberately deferred at the time and is now implemented by AUTH-010. The initial pages required the AUTH-006 schema migration before account operations could complete.
- AUTH-006: **Complete** — extract a migration-safe Better Auth config; pin the CLI at `auth@1.7.25` to match the runtime; add `auth:migrate` and read-only `auth:check-schema` commands targeting PostgreSQL schema `auth`; run both against disposable PostgreSQL 18.7 in CI; then verify registration, persisted user/session records, sign-in cookie, cookie session retrieval, JWT/JWKS issuance, persisted signing keys and verification through the existing API token verifier. The developer-managed Compose database is not mutated by CI; run the documented commands locally before using account flows against that database.
- AUTH-007: **Complete** — connect the existing EdDSA/JWKS verifier to a dependency-injected `BearerAuthGuard`; protect GET `/auth/me`; keep GET `/health` public; prove missing/malformed/invalid credentials return 401 and a valid signed JWT produces only `{ subject }` through real NestJS/Fastify HTTP tests.
- AUTH-008: **Complete** — add a server-rendered `/profile` page protected by the Better Auth cookie-session resolver; redirect signed-out requests to `/sign-in`; display only allowlisted profile fields; add client sign-out; verify anonymous redirect, authenticated profile rendering, sign-out and persisted session deletion through the actual Next.js app and disposable PostgreSQL CI.
- AUTH-009: **Complete — PR #149 merged** to `main` as `ea2be028ffb66fc3562bc20a49d5a069db1d03c6`. Added `/forgot-password` and `/reset-password`, account-enumeration-safe reset requests, the server-side Resend adapter, one-hour reset tokens and revocation of active sessions after successful reset. Reset URLs are same-origin, password reset enforces the existing 12–128 character policy, and the token is removed from the browser address bar after success. Exact-head CI, dependency audit and CodeQL passed; the automated review provider returned no review text after retries. CI uses the mail stub; no live email, secret, schema migration, dependency or production change.
- AUTH-010: **Complete — PR #150 merged** to `main` as `350527f545502b90686172099d51ac2cfe3607e7`. Better Auth requires verified email before issuing email/password sessions; registration sends a one-hour verification link, auto-sign-in remains disabled after verification, and `EMAIL_NOT_VERIFIED` exposes an explicit resend action. The confirmation page preserves only same-origin return paths and distinguishes invalid/expired links. The shared Resend adapter serves account verification, password recovery and invitations. Disposable-PostgreSQL integration proves unverified sign-in creates no session and sign-in succeeds only after the real verification callback; Chromium, Firefox, WebKit and approval/operations fixtures verify accounts before authenticated steps. Final-head CI [#48239434359](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48239434359) and Security [#48239434400](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48239434400) passed. Robin [#48239434716](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48239434716) returned no review text because the provider exhausted its output-token limit. CI mail is stubbed; no live email, secret, schema migration, dependency or production change.

Exit evidence: a migrated auth schema, working registration with mandatory email verification, sign-in/session lifecycle, password recovery with session revocation, cryptographically verified API identity, and server-side route protection are demonstrated; no second auth system is installed.

## Phase 3 — Organization and project management (ORG)

- ORG-001: **Complete** — Better Auth Organization plugin is the canonical organization/member model in `auth`; a PostgreSQL unique `(organizationId, userId)` constraint and user lookup index are applied separately; CI verifies foreign keys, uniqueness, multi-organization membership, public create denial (403) and disabled deletion (404 with row retained). Merged as PR #14 / `c91844788a75cb5a93854b2525cba2e479d008d0`; PR CI [#44580513369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44580513369) and main CI [#44581217975](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44581217975) passed.
- ORG-002: **Complete implementation** — Prisma 7.10.1 manages `public.project` only; `project.organization_id` references canonical `auth.organization.id` through `ON DELETE RESTRICT`. Adds per-organization slug uniqueness, name/slug checks, organization/archive index, and create/list/get/update/soft-archive service. No project HTTP controller or membership authorization is exposed in this chunk. CI verifies migrations, lifecycle and FK behavior against disposable PostgreSQL.
- ORG-003: **Complete** — Prisma adds `public.environment` as a child of `public.project`; a restrictive FK prevents hard deletion of a project with environment rows. PostgreSQL checks names/key format, enforces unique `(project_id, key)` and indexes `(project_id, archived_at)`. `EnvironmentService` implements create/list/get/update/soft-archive and scopes every operation through trusted organization plus project context. Active environments under archived projects are hidden; child records can still be archived after parent archive. No environment HTTP controller, membership authorization, RBAC or tenant middleware is added. Merged in PR #16 as `45e2e3f8b637b7eef6f0acd2a519bad11af03189`; final PR CI [#44694930839](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44694930839) and post-merge main CI [#44695220756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44695220756) passed all steps.
- ORG-004: **Complete** — maps Better Auth `owner`, `admin` and `member` roles to explicit product permissions, normalizes comma-separated role strings and ignores unknown roles; `MembershipAuthorizationService` resolves canonical `auth.member` by verified subject plus requested organization. `OrganizationPermissionGuard` and `@RequireOrganizationPermission(...)` compose after bearer authentication. PR #17 merged as `a044226d13f287bbc1284d14cb81e65858307ec4`; final PR-head CI [#44702657372](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44702657372) and post-merge main CI [#44703000521](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44703000521) passed.
- ORG-005: **Complete** — every project/environment service operation requires the verified `ApplicationPrincipal`, target organization ID and operation permission. Each call resolves membership against canonical `auth.member` and constrains all Prisma operations by the returned organization ID; environment queries also retain parent-project scope. Strict create payloads exclude organization/project ownership IDs. Cross-org role and object-ID substitution tests passed. PR #18 squash-merged as `85ff1d5039a396972f874537b06aa6d57e7df788`; final PR-head CI [#44715808948](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44715808948) and post-merge main CI [#44716202330](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44716202330) passed all workflow steps. No management controllers/routes were introduced.
- ORG-006: **Complete** — uses Better Auth 1.7.25 canonical `auth.invitation` and `auth.member`. Owners/admins can invite only `member`; invitations expire after seven days and can be canceled; acceptance is limited to the invited account and requires verified email. Resend sends invitation and verification emails when `ORGANIZATION_INVITATION_EMAIL_MODE=resend`, `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are configured; delivery defaults disabled. Failed delivery cancels the pending invitation and an awaited hook rejects undelivered invitations. Re-send is rejected until safely guarded. Same-origin auth callbacks preserve the acceptance destination. PR #19 squash-merged as `8dd780c8ea4a1291dc10900e88503fafa8d71705`; PR CI [#44725757222](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44725757222) and post-merge CI [#44727931346](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44727931346) passed all steps. No migration, dependency or live email send was introduced.
- ORG-007: **Complete** — exposes project GET/POST/list/detail/PATCH/soft-archive under `/organizations/:organizationId/projects` and nested environment GET/POST/list/detail/PATCH/soft-archive under `/organizations/:organizationId/projects/:projectId/environments`. Each route applies BearerAuthGuard followed by the operation-specific OrganizationPermissionGuard; controllers delegate to ProjectService/EnvironmentService, which independently repeat canonical `auth.member` checks and tenant/parent-scoped queries. Null tenant-scoped operations map to 404; validation/authorization/uniqueness errors remain 400/403/409. Strict service schemas reject body-supplied organization/project IDs. No schema migration or dependency. PR #20 squash-merged as `0cb020365da5425f5bc64f1e9a14acac24ab4176`; PR CI [#44731769984](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44731769984) and post-merge CI [#44732088937](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44732088937) passed every workflow step, including real NestJS/Fastify HTTP integration against disposable PostgreSQL.
- ORG-008: **Complete** — PR #22 squash-merged as `45224a97388264ebde99d682932593a51dc66a64`; post-merge main CI [#44742284625](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44742284625) passed. Trusted create derives the owner from the verified Better Auth cookie session; list is membership-scoped and switching uses Better Auth. Public create/delete remain disabled. Invitation administration/re-send, role editing, organization update and deletion remain separate work.
- ORG-009: **Complete** — pending-invitation administration is merged through PR #152 and its permission/index hardening follow-ups #162 and #163. The server-side manager uses canonical Better Auth capabilities; only `invitation:create` callers receive recipient email data, while cancel-only roles receive a redacted projection and may retain cancellation. The query is bounded and supported by the composite `auth.invitation` index on organization, status, newest-first creation time and ID. The index is applied concurrently outside the constraint transaction, serialized across apply processes, catalog-validated and recoverable after an invalid build. PR #162 exact-head CI [#48842061859](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48842061859) and Security [#48842061878](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48842061878) passed; PR #163 exact-head CI [#48951728857](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48951728857) and Security [#48951728869](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48951728869) passed. No production migration, provider configuration or deployment was performed.
- ORG-010: **Complete — implementation merged in PRs #159 and #160** — the same-origin pending-invitation resend route validates the session, active-organization permission, ingress/origin boundary and bounded request body; it preserves recipient/role and updates expiry only after provider acceptance. The durable follow-up replaces process-local receipts and quotas with PostgreSQL generation claims, leases, acceptance receipts, shared per-user quotas, bounded retries and restart reconciliation; provider I/O runs outside the invitation-row transaction. Multi-process disposable-PostgreSQL integration, health reporting and the operations runbook are included. Real Resend remains disabled/fail-closed pending verified sender credentials, trusted-ingress and deployment approvals. No live email, provider secret or production migration was performed.

Exit evidence: in addition to the existing tenant/management/invitation coverage, tests prove anonymous and cross-origin creation is denied, caller-supplied owner/tenant/role data is rejected, trusted creation creates exactly one canonical owner membership, slug conflicts are surfaced, organization listing is membership-scoped, and active-organization switching updates the Better Auth session. CI remains on disposable PostgreSQL.

## Phase 4 — Feature flag management (FLAG)

- FLAG-001: **Complete** — adds `FeatureFlag` and `FlagEnvironmentConfig` Prisma models, project-scoped key uniqueness, one config per flag/environment, disabled-by-default behavior and composite parent unique keys. PR #23 merged as `3541a8f62c9db18c304c79b149f1f2b5480c5299`; PR CI [#44744328710](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44744328710) passed. It intentionally added no physical migration.
- FLAG-002: **Complete and merged** — adds the physical `feature_flag` and `flag_environment_config` tables, environment `(id, project_id)` uniqueness, same-project composite foreign keys, key/name checks, unique constraints, restrictive deletion and supporting indexes. Its disposable-PostgreSQL suite verifies valid configs, disabled defaults, scoped uniqueness, invalid inputs, cross-project rejection and restrictive deletes. PR #24 squash-merged as `1e94179d532362b147e8df26502768410a6b894a`; final PR CI [#44747012128](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747012128) and post-merge main CI [#44747728805](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44747728805) passed. No Neon or production database was changed.
- FLAG-003: **Complete and merged** — adds authenticated project-scoped flag create/list/detail endpoints. Owner/admin can create; owner/admin/member can read. Creation atomically creates disabled configs for active environments; strict key/name validation, per-operation service authorization, tenant scoping and real HTTP integration tests are included. PR #25 squash-merged as `f5de3c3fd199495b1ef3c65894cb01fb5dee6ee3`; final PR-head CI [#44750324972](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750324972) and post-merge main CI [#44750912960](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44750912960) passed. No migration or new dependency.
- FLAG-004: **Complete and merged** — adds owner/admin-only metadata updates and environment enabled-state PATCH, with immutable keys, strict validation, service-level membership/tenant checks and on-demand config upsert for later-created environments. PR #26 merged by regular two-parent merge as `64f0479355129ea6ad07734c800b0d50d1019d2d`; final PR-head CI [#44753277264](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44753277264) and post-merge main CI [#44755965868](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44755965868) passed.
- FLAG-005: **Complete and merged** — adds owner/admin-only `flag:archive` and idempotent soft archival through DELETE. Archived flags are hidden from reads, writes/configuration return 404, keys remain reserved and config rows remain retained; child archival is supported after parent project archive. PR #27 merged by regular two-parent commit `5ddf0a3ff6d02b1986054ebd375afd6c999686c8`; three original PR commits are preserved. Final PR CI [#44758610085](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44758610085) and post-merge `main` CI [#44762090409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44762090409) passed. No migration or dependency was added.
- Neon development schema bootstrap: **Complete 2026-11-21** — Render API deploy applied Better Auth migrations and organization constraints followed by all three Prisma product migrations to development branch `main`; schema check and Prisma Client generation passed. Production was not migrated.
- FLAG-006: **Complete and merged** — adds signed-in `/dashboard` scoped to the active Better Auth organization, project list/create, per-project flag list/create and read-only state for active environments. Next.js obtains a Better Auth JWT server-side and calls the existing NestJS API; the browser never receives the bearer token, and the API remains authoritative for membership, permissions and tenant scope. PR #31 squash-merged as `7860101ee79d5aa4a3d54f0ab6b3a13bee076451`; final PR-head CI [#44871476362](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44871476362) passed. Render web still needs server-only `FEATURE_FLAGS_API_URL=https://feature-flags-api-dev-qskg.onrender.com` followed by a redeploy. Flag editing/archive controls and environment toggles are not part of this slice.
- FLAG-007: **Complete — PR #103 merged** as `abe0826f8b77138354678ad6fb3372ff304647a5`. Authenticated dashboard actions edit flag name/description and soft-archive through existing tenant-scoped owner/admin API routes. Keys stay immutable; archive requires confirmation; environment configuration remains approval-only.

**FLAG-007 acceptance criteria:** Validate server-action metadata updates, owner/admin API authorization, immutable keys, archive confirmation, revalidation and retained archive history. Unit-test update/archive success, validation and API errors plus form feedback/confirmation. Keep environment configuration read-only because its API PATCH submits an approval request. No schema, dependency, production DB, provider, secret or deployment change.

Exit evidence: scoped uniqueness, ownership, validation and CRUD behavior are tested.

## Phase 5 — Feature evaluation engine (EVAL)

- EVAL-001: **Complete and merged** — publishes the shared Boolean evaluation request/response contract and `CONFIGURED`/`DEFAULT` reason values. PR #32 squash-merged as `5fae0e57f41a55dcbd46a3d3026d4718a9bbea22`; final PR-head CI [#44872801162](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44872801162) passed all 24 workflow steps.
- EVAL-002: **Complete and merged** — registers the internal `EvaluationService` and one environment-scoped Prisma lookup. Configured values preserve true/false with `CONFIGURED`; unknown/archived flags and missing/inactive scope return the shared `false`/`DEFAULT`. PR #33 squash-merged as `fa2d41c0c036fe27593403fe9183a53b748154bc`; final PR-head CI [#44874494186](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44874494186) passed all 25 steps.
- EVAL-003: **Complete and merged** — extends the request to `{ flagKey, context: { userId, attributes? } }` and validates it before evaluation. User IDs are stable/trimmed and bounded; optional attributes are limited to 32 flat scalar values. Unknown properties and tenant/environment selectors are rejected. Context is validated but not yet used for targeting/rollouts. PR #34 squash-merged as `e8e14c6ef22a7fff7b3019166c857e7c619a9e52`; final PR-head CI [#44876482908](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44876482908) passed all 25 workflow steps.
- EVAL-004: **Complete and merged** — exposes `POST /evaluation` with a credential bound to exactly one active environment. Random 256-bit `ff_eval_` values are returned once and only their SHA-256 hashes are stored. Owners/admins issue and revoke credentials through authenticated environment-scoped management routes; the dedicated evaluation guard remains separate from Better Auth management JWT authentication. PR #35 squash-merged as `7e86c49d4491ff8f0e9e71c131dfc4a6f30e4bb7`; final PR-head CI [#44877939262](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44877939262) passed all 25 workflow steps. CI migration/integration targets disposable PostgreSQL only; no production migration or deployment was performed.
- EVAL-005: **Complete and merged** — defines repeatable current Boolean evaluation behavior, keeps storage failures distinct as generic 503 responses, and enforces a bounded process-local fixed-window limit of 60 requests per evaluation credential per 60 seconds (429 with `Retry-After`). Adds limiter unit tests, sanitized error assertions and HTTP integration coverage. PR #36 squash-merged as `234feb10c167dfa2052d21eb519c1f2fdb462358`; final PR-head CI [#44880808406](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44880808406) passed all 26 primary workflow steps. The limiter remains per process and is not a distributed quota.

Exit evidence: a documented API contract and reproducible evaluation results.

## Phase 6 — Percentage rollouts (ROLL)

- ROLL-001: **Complete and merged** — specified the versioned `feature-flags/rollout-bucket/v1` SHA-256 preimage, immutable flag UUID + exact validated user ID identity, rejection sampling to 0–9999, whole-percent thresholds and three conformance vectors. PR #37 squash-merged as `e4261a3770681980f1565c4b2c1b7e56c458b546`; final PR-head CI [#44881669198](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44881669198) passed all 26 primary workflow steps.
- ROLL-002: **Complete and merged** — implements the API-side byte-exact v1 bucket function, bounded retry-counter encoding, unbiased digest-to-bucket mapping and conformance/rejection-boundary tests. The `josé` conformance digest typo in the original specification was corrected based on an independent SHA-256 recomputation. PR #38 squash-merged as `c14f077b79670a170b805691c8c962dae958bde7`; final PR-head CI [#44902810414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44902810414) passed all 26 primary workflow steps.
- ROLL-003: **Complete and merged** — adds per-environment 0–100 allocation with a database default/check constraint, authorized partial configuration updates and stable-bucket evaluation. PR #39 squash-merged as `1426810fdb631a5e1f4fc5a348ea34e9bc24c369`; final PR-head CI [#44903997580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44903997580) passed all 30 workflow steps. CI database migration/integration tests use disposable PostgreSQL; Neon and production were not migrated.
- ROLL-004: **Complete — verification scope included in ROLL-003**. Tests cover 0%, 52%/53% around bucket 5207, 100%, disabled override, missing/invalid user identity, unknown/missing configuration and same flag/user assignment across environments. No duplicate follow-up chunk is required.

Exit evidence: assignments remain stable across repeated evaluations and satisfy allocation edge cases.

## Phase 7 — Targeting and segmentation (RULE)

- RULE-001: **Complete and merged** — publishes the 12-operator targeting vocabulary and typed operand shapes with DEC-048 semantics. PR #40 squash-merged as `2a427d3047817b8069596fc62dd7006e352c9f4c`; final PR-head CI [#44905057215](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/44905057215) passed all 30 workflow steps.
- RULE-002: **Complete and merged** — runtime parsing/validation and pure evaluation for all 12 atomic predicates. PR #41 squash-merged as `1e26a0c945c02db3b95f39e67d768f2bf21abfdd`; final PR-head CI [#45009427811](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45009427811) and post-merge main CI [#45010802791](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45010802791) passed all 30 workflow steps.
- RULE-003: **Complete and merged** — bounded compound conditions with explicit all/any semantics and deterministic first-match-wins resolution. PR #42 squash-merged as `a1e01be7d0f0cbe858c1be0ddb83b1011c36d2f4`; final PR-head CI [#45011492650](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45011492650) and post-merge main CI [#45012426935](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45012426935) passed all 30 workflow steps.
- RULE-004: **Complete and merged** — named all/any segment definitions, unique-key registry validation, positive/negative references and fail-closed membership evaluation. PR #43 squash-merged as `3d2510e1c2fe72e8568f41fc16d74d5cbd10cde1`; final PR-head CI [#45013121624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013121624) and post-merge main CI [#45013437369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013437369) passed all 30 workflow steps.
- RULE-005: **Complete and merged** — persist a validated per-environment `{ rules, segments }` document and apply first-match targeting before percentage-rollout fallback. PR #44 squash-merged as `45d3cbcb347659528485ce95aea70a766a27f6f3`; final PR-head CI [#45014357507](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014357507) and post-merge main CI [#45014770819](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014770819) passed.

Exit evidence: rule ordering, matching semantics and fallback behavior are documented and tested.

## Phase 8 — TypeScript SDK (SDK)

- SDK-001 through SDK-005: **Complete and merged** — public API, private package/build, client initialization and scoped credentials, authenticated Boolean evaluation, and cache/error/lifecycle semantics. See PRs #45–#49 and their final-head/post-merge CI evidence below.
- SDK-006: **Complete and merged** — server-side quickstart, secure environment credential issuance/revocation guidance and executable Node.js example. PR #50 squash-merged as `b260e5186ab9e9ec1f8bb5ce7f8a890700528337`; final PR-head CI [#45027705688](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027705688) and post-merge main CI [#45028167525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45028167525) passed all 31 workflow steps.
- The SDK package remains private until its emitted declarations no longer depend on the private contracts workspace.

Exit evidence: the server-side Node.js example builds and exercises the public SDK against the stable evaluation contract.

## Phase 9 — Real-time updates (LIVE)

- LIVE-001: **Complete and merged** — versioned refresh-only event contract, strict parser, environment-derived scope and best-effort/no-replay semantics. PR #51 squash-merged as `2082acd15868c3c7a214da65a3562d134d17776f`; PR-head CI [#45029206602](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45029206602) and post-merge main CI [#45160229032](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45160229032) passed 32/32.
- LIVE-002: **Complete and merged** — authenticated `GET /evaluation/events`, process-local connection caps, heartbeat comments, batched credential revalidation and disconnect/revocation cleanup. PR #52 squash-merged as `d7239cf5fa25a9c5f9f61e4c087a41aec8b4c0ba`; final PR-head CI [#45162902103](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45162902103) and post-merge main CI [#45163512906](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45163512906) passed 32/32.
- LIVE-003: **Complete and merged** — process-local refresh publication after flag creation, per-environment configuration upserts and flag archival, with post-commit delivery, environment isolation and subscriber failure containment. PR #53 squash-merged as `4a51cac0b802ba024cc11dfba91e27647c3e5b35`; final PR-head CI [#45165295658](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45165295658) and post-merge main CI [#45166085999](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45166085999) passed 32/32.
- LIVE-004: **Complete and merged** — authenticated SDK Fetch streaming subscriptions, strict refresh event handling, cache/in-flight invalidation, reconnect catch-up with bounded backoff and explicit close/AbortSignal lifecycle. PR #55 squash-merged as `e8ec29d7644f7ccdb90d4ed53def8e2d441d8188`; final PR-head CI [#45168637031](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45168637031) and post-merge main CI [#45171672525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45171672525) passed 32/32.
- LIVE-005: **Complete and merged** — end-to-end SDK/API verification of disconnected catch-up, active-stream cache invalidation and terminal credential revocation. PR #56 squash-merged as `88cd581a1e0c6134fe26b532b2df475994ced489`; final PR-head CI [#45176638800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45176638800) and post-merge main CI [#45177547771](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45177547771) passed 32/32.

Exit evidence: authenticated clients receive refresh hints and recover correctly from disconnections without exposing flag decisions or tenant data.

## Phase 10 — Analytics and event processing (ANALYTICS)

- ANALYTICS-001: **Complete and merged** — strict versioned evaluation/exposure event shapes, parser, privacy/tenant-scope boundaries and tests. PR #57 squash-merged as `3b8613cced70c859f7e33e3d6e2d3d669e31cc77`; final PR-head CI [#45179443248](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45179443248) and post-merge main CI [#45180309451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45180309451) passed 33/33.
- ANALYTICS-002: **Complete and merged** — authenticated environment-scoped `POST /analytics/events`, strict bounded batches, optional server-side environment HMAC pseudonymization, PostgreSQL persistence, exposure linkage and idempotent replay/conflict handling. PR #58 squash-merged as `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`; final PR-head CI [#45182762437](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45182762437) and post-merge main CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed all 33 steps.
- ANALYTICS-003: **Deferred by DEC-064** — current ingestion is bounded and transactionally synchronous; no analytics consumer, scheduler, external side effect or measured workload requires a queue. Reassess only when an evidenced asynchronous/retry/backpressure requirement exists. Do not add Redis/BullMQ speculatively.
- ANALYTICS-004: **Complete and merged** — add a 1–31 UTC-day PostgreSQL rebuild over canonical events, environment/flag/day rollup rows, 64-bit decision/exposure counts, transaction-scoped serialization, and an operator CLI. PR #61 squash-merged as `4ee39e888562c1a44281ae12a32e4934c914066e`; final PR-head CI [#45190289744](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45190289744) and post-merge main CI [#45192360160](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45192360160) both passed 33/33.
- ANALYTICS-005: **Complete and merged** — PR #62 squash-merged as `9ccc7ca41bc42a3d4c605d806f81aaa7add363eb`; final PR-head CI [#45194152545](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45194152545) and post-merge main CI [#45196506414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45196506414) both passed all 33 steps. Added management-JWT-only, organization-permission-protected environment stats with strict scope/date checks, exact BIGINT string counts and no event/subject disclosure.

Exit evidence: event ingestion, background processing and aggregation are measurable and tested.

## Phase 11 — A/B experimentation (EXP)

- EXP-001: **Complete and merged** — PR #64 adds project-scoped experiments and variants with same-project flag integrity, checked lifecycle values, JSON-object payloads and at most one control arm. Regular merge commit `7e81da5c769e928394ef4d48326f9e3c068eaeb5`; post-merge main CI [#45207574029](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45207574029) succeeded.
- EXP-002: **Complete and merged** — PR #65 adds per-variant allocation weights and deterministic SHA-256 bucket/weighted variant selection. Regular merge commit `243efa28f5b7f5f85a90a3af665fdca4d818f9dd`; final PR CI [#45342346314](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45342346314) and post-merge main CI [#45344101020](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45344101020) succeeded.
- EXP-003: **Complete and merged** — PR #66 extends authenticated analytics ingestion with validated experiment exposure/conversion events, deterministic assignment checks and source-exposure attribution. Merge commit `8d891c4039f8ac85aa275c5bbbf2d41cccca9285`; final PR-head CI [#45344853963](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45344853963) passed all 32 workflow steps.
- EXP-004: **Complete and merged** — PR #67 adds the read-only, management-authorized experiment report, filtered to the selected environment and exposure cohort. It returns per-variant and overall event/unique-subject metrics while preserving privacy. Merge commit `5dd7984f44c166d51b7badc0a6bfc4b8649a7527`; final PR-head CI [#45348429823](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45348429823) passed all 32 substantive steps.
- EXP-005: **Complete and merged** — PR #68 adds statistical-readiness diagnostics to the experiment report. It detects cross-variant subject exposure, marks assignment stability and subject independence unverifiable, and withholds inferential claims where historical allocation evidence is missing. Merge commit `3cfd362ca2a7f9ba23e27f2080b6a7774304103b`; final PR-head CI [#45350943431](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45350943431) passed all 32 substantive steps.

Exit evidence: readiness diagnostics show which assumptions are supported, failed, unverifiable or not evaluated; reports remain descriptive-only when assignment/allocation history is unavailable.
## Phase 12 — Audit logs and approvals (AUDIT)

- AUDIT-001: **Complete — PR #69 merged** as `b32deebc43ee65c0ece653ba5526a6eb8bdc5c27`; schema, actor model, tenant-integrity constraints and disposable-PostgreSQL verification are in place. DEC-073 records the contract.
- AUDIT-002: **Complete — PR #70 merged** as `3141602942622a7856c371ab446dcf273b943dc9`. Adds atomic safe audit writes for project, environment, feature-flag, environment-configuration and evaluation-credential lifecycle mutations. Final PR-head CI [#45359245759](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45359245759) passed all 38 steps. DEC-074 records the implementation.
- AUDIT-003: **Complete — PR #71 merged** as `12b0ccfcf93e625b24a21d615a9e338e97af6866`; final PR-head CI [#45364577482](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45364577482) passed all 39 workflow steps. The tenant-scoped retrieval API and DEC-075 are merged.
- AUDIT-004: **Complete — PR #72 merged** as `4ce996a55bc180eca50a1a410b056286448d7f6e`; final PR-head CI [#45367369371](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45367369371) passed all 40 workflow steps. Two-person approval for feature-flag environment configuration is in place; see DEC-076.

**AUDIT-003 acceptance criteria:** Read-only organization endpoint; canonical membership rechecked in the service; distinct owner/admin `audit:read` permission (members denied); every query includes the authorized organization ID; optional project/environment/actor/action/resource/request/time filters are strict; `to` is exclusive; results sort by descending event time and ID; bounded keyset pagination; cursors must match the tenant and active filter set; return event snapshots and metadata from the allowlisted AUDIT-002 write model without profile joins or credential material; disposable-PostgreSQL and signed-JWT HTTP tests in full CI; DEC-075 plus architecture/handoff/roadmap documentation.

**AUDIT-004 acceptance criteria:** Add a restrictive organization/project/flag/environment-scoped approval request table with pending/approved/rejected states, one pending request per flag/environment target, and database-enforced two-person decision invariants. The management configuration PATCH creates a pending proposal and returns 202 without mutating evaluation state. Owner/admin users can list, approve or reject requests; the requester cannot decide their own request and members remain denied. Approval verifies the current configuration fingerprint, atomically applies the complete validated proposed configuration, records configuration and approval audit events, and publishes the environment refresh only after commit. Rejection never mutates configuration. Test tenant isolation, duplicate pending requests, stale configuration, invalid payloads, one-shot decisions and rollback on audit failure against disposable PostgreSQL/Fastify in full CI; update DEC-076, architecture, handoff and roadmap.

**AUDIT-001 acceptance criteria:** Prisma `AuditEvent` model and SQL migration; `user`/`service` shared actor type; organization/project/environment composite integrity constraints; action/resource/snapshot/metadata checks; chronology/resource/actor indexes; disposable-PostgreSQL schema tests in full CI; DEC-073 and API/architecture/handoff/roadmap documentation.

Exit evidence: the database and shared contracts can represent a tenant-owned event with a stable actor and reliable scope; mutation recording and retrieval remain in later AUDIT chunks.

## Phase 13 — Security and reliability hardening (SEC)

Security controls are required from the first executable feature; this phase formalizes and tests the full system:
- SEC-001: **Complete — PR #73 merged** as `c0b6f11f5178fd9939396803f846189790ffe91e`; final PR-head CI [#45661566850](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45661566850) passed 41/41 workflow steps. Tenant isolation, role grants and organization-route authorization metadata are reviewed and regression-tested; see DEC-077.
- SEC-002: **Complete — PR #74 merged** as `55aec19a88e7ccdd9e8a44ac40c8ed2f26a7c46d`; final-head CI [#45666262118](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45666262118) passed all 41 workflow steps. Credential transport, one-time secret caching and management JWT age are hardened; see DEC-078.
- SEC-003: **Complete — PR #75 merged** as `6b299fde773bbc937b7049580c33e554ea610180`; final PR-head CI [#45671650436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45671650436) passed all 41 workflow steps. Endpoint-specific budgets, hashed identities, bounded process-local bucket tracking and pre-authentication/multi-replica residuals are recorded in DEC-079.
- SEC-004: **Complete — PR #76 merged** as `4c5e6b82fb9d920bd959335e1c3e9929bc0526fc`; final PR-head CI [#45674049764](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45674049764) passed all 42 workflow steps. Bounded Serializable transaction retries, sanitized failure mapping and a 256 KiB JSON body ceiling are in place; see DEC-080.
- SEC-005: **Complete — PR #77 merged** as `9fc4e96d4dca8de5b3ac435843d1244bcb7fe2bf`; final PR-head CI [#45676424760](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45676424760) passed 43/43 workflow steps and post-merge main CI [#45678014360](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45678014360) succeeded. See DEC-081 and `docs/SECURITY_POSTURE.md`.
- SEC-006: **Complete — PR #101 merged** as `fedff6c79d9ecb2f430b6833a1fffcafb4127b65`. CodeQL JavaScript/TypeScript `security-extended`, scheduled workspace auditing and weekly GitHub Actions Dependabot updates are active. The audit was intentionally non-blocking only until GAP-021 remediation. Pull-request Dependency Review remains deferred while the repository Dependency Graph is disabled. See DEC-098.
- SEC-007: **Complete — PR #102 merged** as `944a28cafe3d5e1ac2c254d834d6b3c0b860443d`. All five baseline workspace advisories were remediated and the high-severity audit is blocking. Final PR CI [#47071586500](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47071586500) passed 59/59; post-merge CI/security [#47072750565](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47072750565) and [#47072750491](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47072750491) passed. See GAP-021 and DEC-099.


**SEC-006 acceptance criteria:** Add a least-privilege security workflow triggered on pull requests, pushes to `main` and a weekly schedule. Run CodeQL JavaScript/TypeScript `security-extended` analysis without a custom build; run `pnpm audit --audit-level high` against the committed workspace lockfile with visible output; keep the step non-blocking only until the pre-existing critical/high findings in GAP-021 are remediated, then make it a required passing gate; and document that Dependency Review remains deferred until the repository Dependency Graph is enabled by its owner; do not retain an unsupported/failing action. Pin actions by full commit SHA. Add weekly Dependabot updates for GitHub Actions. Add a deterministic configuration-contract suite and execute it in the ordinary PR/main CI workflow. Document signal coverage and residual limitations. No application runtime change, dependency/package update, production resource/secret, database migration/write or deployment.

**SEC-007 acceptance criteria:** Resolve all known critical/high/moderate advisories in the committed pnpm workspace lockfile without lowering the audit threshold or concealing audit output. Use supported path-specific overrides in `pnpm-workspace.yaml`, regenerate with Node.js 26.13.1 and pnpm 12.21.0, and verify both `pnpm audit --audit-level high` and a full-severity audit report no known vulnerabilities. Remove `continue-on-error` from the permanent security audit job and add deterministic contract tests for the scoped overrides, patched lockfile versions and blocking behavior. Run frozen install and the full PR CI/security workflows on the final PR head. Do not change application runtime code, production resources/secrets, database schemas/migrations, or deployments.


**SEC-001 acceptance criteria:** Inventory every organization-scoped API route and assert its required operation permission plus bearer-before-membership guard order. Verify owner/admin/member grants against the explicit role matrix. Review each service read/write path for canonical auth.member reauthorization and trusted-organization predicates; verify credential-based evaluation/analytics endpoints derive scope only from active environment credentials and reject caller-selected scope. Exercise two-tenant project/environment/flag/credential/audit/approval/analytics object-ID substitution and confirm no foreign data or mutation is exposed. Record findings, residual internal trust boundaries and CI evidence in DEC-077, architecture and handoff. No critical/high tenant-isolation or RBAC finding may remain unresolved.

**SEC-002 acceptance criteria:** Verify management JWT algorithm/issuer/audience/expiry/maximum age and that only verified principal data crosses into authorization. Confirm management JWTs stay server-side and authenticated fetches cannot redirect or be cached. Verify SDK credentials have at least 256 bits of entropy, only digests persist, plaintext is returned once without caching, environment scope cannot be selected by callers, and secrets do not enter audit/error/log payloads. Exercise immediate evaluation denial and bounded SSE closure after revocation, cache invalidation on terminal auth failure, HTTPS for remote SDK endpoints and redirect rejection for every bearer-bearing request. Document manual rotation, absent automatic expiry, token/session revocation behavior and cache/stream freshness in DEC-078, architecture, SDK docs and handoff.

**SEC-003 acceptance criteria:** Keep evaluation requests at 60/min per valid credential. Apply independent 30/min analytics-ingestion and 20/min SSE-open fixed-window budgets per credential, in addition to the 100-event batch ceiling and existing 5-per-credential/1,000-total active stream caps. Apply endpoint-specific authenticated-management budgets: credential issue 10/10min, revoke 30/min, audit reads 60/min, approval reads 60/min, approval decisions 10/min, analytics statistics 30/min and experiment reports 20/min per verified principal. Verify guard ordering (credential/JWT authentication before endpoint limiting and membership checks after management limiting), separate endpoint buckets, bounded tracking, 429/Retry-After behavior and two-principal isolation. Record the process-local, per-replica and pre-authentication boundaries in DEC-079 and project documentation. No Redis, schema migration, Neon/production write or deployment is required for this slice.

**SEC-004 acceptance criteria:** Inventory API body/query parsers and verify management schemas reject unknown properties, identifiers are validated before use, analytics/evaluation parsers produce defensive copies, and validation errors do not disclose submitted values. Verify infrastructure/JSON parser errors return bounded 4xx responses without reflecting request bodies; keep JSON request bodies at or below 256 KiB. Review mutation transactions for atomic database+audit writes, idempotent no-op/replay behavior and post-commit-only side effects. Retry Prisma Serializable conflict/deadlock P2034 at most three whole-transaction attempts with bounded backoff; do not retry unique/domain errors; translate exhausted conflict to a sanitized 409. Verify no partial audit/mutation or duplicate post-commit refresh is emitted when retrying. Check SDK and HTTP failures do not expose credentials, raw database details, request payloads or stack traces. Record the policy and residuals in DEC-080, architecture and handoff. No schema migration, production DB write or deployment.

**SEC-005 acceptance criteria:** Add an automated CI coverage-contract test that verifies the authentication/JWT, organization/RBAC, management and flag authorization, transaction-resilience, evaluation credential/rate-limit/SSE/ingestion, audit schema/mutation/read, approval and SDK regression modules remain included in their package test scripts and are invoked by pull-request/main CI. Pin the explicit Fastify 256 KiB JSON body ceiling to application startup. Maintain `docs/SECURITY_POSTURE.md` with verified controls, scope limits and residual risk follow-ups, including pre-authentication/distributed abuse, credential/session revocation windows, trusted internal service contracts, audit retention, infrastructure assurance and external penetration testing. Explicitly state that SEC completion is not a production-readiness or penetration-test claim. No schema migration, dependency, Redis, Neon/production write or deployment.

Exit evidence: documented review, passing regression/HTTP integration checks and no unresolved critical/high data-protection or idempotency issue.

## Phase 14 — Observability and performance (OBS)

- OBS-001: **Complete — PR #78 merged** as `7f5b5cb4d0c289fc5a530d2fd250ba75493bc272`; final PR-head CI [#45680401273](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45680401273) passed all 44 workflow steps. Structured JSON request logging, request correlation and safe serializers are in place.
- OBS-002: **Complete — PR #79 merged** as `10dc5306c4dd59d1b55ebbd538077761ca89d6ae`; final PR-head CI [#45682820638](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45682820638) passed all 45 workflow steps, and post-merge `main` CI [#45684036436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45684036436) passed all 45 steps.
- OBS-003: **Complete — PR #80 merged** as `36fcd9dce97b0dd178680e16086b219bb73da61a`; final PR-head CI [#46005493719](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46005493719) and post-merge `main` CI [#46006356864](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46006356864) passed all 46 workflow steps. Adds opt-in, bearer-protected Prometheus request metrics with bounded labels and scrape controls; OTel tracing remains deferred under DEC-084.
- OBS-004: **Complete — PR #81 merged** as `c8a1ad107ecdd953c8682a9807bc2cd3f99cd6b7`; final PR-head CI [#46011897723](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46011897723) and post-merge `main` CI [#46013677699](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46013677699) both succeeded. The global daily rollup uses the `occurred_at` B-tree built concurrently; disposable PostgreSQL 18.7 verifies the selected plan and aggregation counter parity (DEC-085).
- OBS-005: **Complete — PR #82 merged** as `9a70c134cf066e45351c583d50df3eeb83d2afc0`; final PR-head CI [#46134911039](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46134911039) and post-merge `main` CI [#46135354840](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46135354840) both passed all 48 steps. The real `POST /evaluation` path now has a repeatable disposable-PostgreSQL baseline at concurrency 1/4/8. Final-head capture: 360/360 measured requests and 24/24 warm-up requests succeeded; p50 latency was 2.511/6.711/12.034 ms and throughput 369.08/535.97/600.46 req/s at concurrency 1/4/8. Results are CI-fixture measurements, not an SLO or production capacity claim (DEC-086, `docs/PERFORMANCE_BASELINE.md`).
- OBS-006: **Deferred** — no production collector, monitoring destination or scrape network is selected. Revisit Grafana only after the deployment/monitoring target is chosen; current `/metrics` remains disabled by default (DEC-084).

**OBS-001 acceptance criteria:** API request logs are structured JSON on stdout and use the validated log level; Nest's default console logger does not interleave unstructured output. A valid bounded `x-request-id` is preserved, while missing/repeated/malformed values become server-generated UUIDs; the effective ID is returned in the response header and is present as the Fastify request-log ID. Log serializers allowlist method, path without query and response status only, with no request headers/body or error message/stack. A real-process HTTP regression test and environment tests run in CI. Request IDs are diagnostic only, never authorization or tenant evidence. No metrics, OpenTelemetry, readiness, query-plan work, load tests, external log collector or deployment are part of this chunk.

**OBS-002 acceptance criteria:** `GET /health` remains a dependency-independent liveness probe returning `{ status: "ok" }`. `GET /health/ready` runs a minimal `SELECT 1` through the existing Prisma service with a one-second response budget. Success returns `{ status: "ok" }`; database failures and timeouts return HTTP 503 with generic `{ status: "error" }` only. Coalesce concurrent probes, cache healthy results for one second and failed results for 250 ms to avoid repeated public requests amplifying database load. Emit one generic structured warning when readiness transitions to unavailable; never include raw errors or connection details. The public route retains request-ID correlation and is not an auth/tenant surface. Unit tests cover success, caching, failure sanitization, bounded timeout and liveness independence; a real-process HTTP test runs against disposable PostgreSQL in CI. No schema/migration, new dependency, external probe configuration, metrics, OpenTelemetry, query-plan work, load tests, Neon/production write or deployment.

**OBS-003 acceptance criteria:** Metrics are off by default and `/metrics` is absent (404) unless `API_METRICS_ENABLED=true`; enabling requires a 32+ character token. Scrapes require Bearer auth, use constant-time comparison, return Prometheus text with `Cache-Control: no-store`, and are excluded from application measurements. Rate-limit scrapes to 60 per source IP per minute with `Retry-After`; emit one generic warning per minute after ten unauthorized attempts. Export request counts, duration histograms and active-request gauge with only normalized method, registered route template and status labels; cancel aborted requests without leaking the active gauge. Never include URLs, queries, request IDs, credentials or tenant/resource IDs. Cap series at 250 with overflow aggregation and escape Prometheus label values. CI tests default-off behavior, config/auth/rate limits, exposition, privacy and cardinality against disposable PostgreSQL. No schema, runtime dependency, external collector, deployment or Grafana; defer OTel traces until an export destination is selected (DEC-084).

**OBS-004 acceptance criteria:** Review the global UTC daily rollup query and index coverage. The analytics_event check constraint currently admits only `feature_flag.evaluated` and `feature_flag.exposed`, so a partial index on those event types would contain every row. Add a standard B-tree on `occurred_at` in Prisma and in the matching SQL migration; build it with PostgreSQL `CREATE INDEX CONCURRENTLY` so event ingestion is not blocked. A CI integration test seeds 120,000 time-distributed valid evaluation/exposure rows (including source-evaluation links for exposure events) in disposable PostgreSQL, runs `ANALYZE` and `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for the same date-window/group-by shape, asserts the new index is selected on the CI-pinned PostgreSQL 18 planner, invokes the actual aggregation service and proves per-day/per-flag counters match a reference query. No latency threshold or production-plan claim; no Neon/production writes, deployment or runtime dependency.

**OBS-005 acceptance criteria:** Add a disposable-PostgreSQL integration load harness that starts the real NestJS/Fastify `AppModule` behind the application Fastify adapter and measures `POST /evaluation` over loopback HTTP. Run three bounded concurrency profiles (1, 4 and 8), with 8 warm-up and 120 measured requests per profile. Use 4 dedicated evaluation credentials per profile so each credential receives 32 requests, below the 60/minute process-local limit. Capture Node/PostgreSQL versions, run/commit identity, successful/error counts, throughput and p50/p95/p99/mean/min/max latency; emit machine-readable JSON and a GitHub Step Summary. The fixture uses one enabled 100%-rollout flag and a stable one-attribute request context; tokens and subject identifiers must never appear in output. Use a configurable per-request timeout (default 30 seconds, bounded to 1–120 seconds); only successful, semantically valid responses contribute to latency percentiles, while timeout/HTTP/parse failures remain separately counted. CI enforces response semantics and bounded workload only—not a latency threshold. Document that the baseline is specific to the GitHub-hosted runner, one API process and disposable PostgreSQL fixture; it is not an SLO, production capacity estimate or Neon performance claim. No Neon/production writes, external load generators, new runtime dependency or deployment.

Exit evidence: health, latency/error signals and representative performance measurements are available.

## Phase 15 — Deployment and production readiness (DEPLOY)

- DEPLOY-001: **Complete — PR #83**, merged as `ec51ed7fa896d7a7ea20b27966ba37205383cc24`. Production web/API environment profiles, pooled/direct database access, secret storage/rotation and preflight requirements are documented. No target selection, provisioning or deployment.
- DEPLOY-002: **Complete — PR #84**, merged as `769934ea5d7712583212228385441babf243db97`. Separate root-context web/API Docker builds, non-root runtime contracts, health checks and container HTTP smoke tests are included in CI. No provider deployment or production secret injection.
- DEPLOY-003: **Complete — PR #91**, merged as `658be78870068b96f81211f3fffe4c0a9774290f`. The provider-neutral runbook defines serialized Better Auth/Prisma migrations, database-wide backup/restore, postflight checks, compatibility, and forward-fix/restore paths. Documentation only; no production migration ran.
- DEPLOY-004: **Complete — PR #92**, merged as `34b9d9f61113e0a3d454d23307294bb74d1f586d`. Render is selected for independent web/API Docker services in Singapore; Neon is selected for a separate production PostgreSQL project. The production Blueprint is separate and manual-promotion only. No production resource was provisioned.
- DEPLOY-005: **Complete — PR #93**, merged as `7892988f7447d6db6e5517c3a371062baec3ddc0`. The 15-minute production synthetic monitor, Render log/metrics and failure-notification runbook, Render request correlation, and machine-readable Neon PITR/snapshot/restore policy are implemented and CI-tested. Production resources/settings remain unprovisioned.
- DEPLOY-006: **In progress on `ops/dep-006-release-readiness-review`** — publish a test/security/operations evidence matrix, inspect linked provider state read-only, enumerate production go-live blockers and add a CI-enforced fail-closed readiness decision. Current decision: **BLOCKED**; no production provisioning, migration or release is authorized.


**DEPLOY-004 acceptance criteria:** Select and document the application host, database provider, region, service runtime/plan, domain strategy, database isolation, runtime-versus-migration credential boundaries, health/readiness checks and release controls. Add a separate production configuration that cannot modify the current development Blueprint, uses non-automatic deployment, keeps credentials as protected/manual inputs, and never places direct migration URLs in long-running services. Add CI assertions for the production configuration and update the decision record, production configuration guide, architecture, roadmap, handoff and known-issues register. Do not create/sync resources, incur costs, configure production secrets, migrate databases, or deploy as part of this chunk.

**DEPLOY-005 acceptance criteria:** Add a bounded external synthetic monitor that checks the production web origin, API liveness and API database readiness without credentials or customer data; keep it dormant until production origins are configured, and make failures visible through GitHub Actions notifications. Define Render metrics, log exploration and service-failure notifications, a request-ID-based sanitized error-investigation procedure and escalation thresholds. Define a Neon paid-plan PITR window, scheduled snapshot frequency/retention, pre-migration snapshot requirement, snapshot verification and quarterly isolated restore drill that never finalizes a production restore automatically. Add a CI-tested operations policy and update decisions, production configuration, architecture, roadmap, handoff, known issues and README. No production resource, paid plan, notification destination, secret, backup schedule, snapshot, migration or deployment is to be provisioned in this chunk. Clearly record remaining external exception grouping and cross-provider backup gaps.

**DEPLOY-006 acceptance criteria:** Review repository CI/security evidence and read-only Render/Neon provider state; separate verified code-level evidence from live production evidence; publish a human-readable and machine-readable go/no-go matrix with accountable roles and required closure artifacts. Keep the decision BLOCKED while any required production gate is open. Add CI regression tests for evidence/gate completeness and fail-closed behavior. Update the decision record, production configuration, deployment target, operations runbook, roadmap, handoff, known-issues register and README. Do not provision resources, incur cost, configure secrets/domains/notifications, create snapshots, run migrations, deploy or approve production traffic.

**DEPLOY-001 acceptance criteria:** Document the exact web/API runtime configuration already consumed by code; required/optional values, formats and sensitivity; canonical Better Auth issuer/JWKS/audience relationships; TLS and server-only variables; separate pooled runtime and direct migration URL roles; and all build/release-time configuration dependencies. Define secret-manager ownership, per-environment separation, high-entropy generation, safe logging/storage rules, and safe rotation/revocation handling for Better Auth, database, Resend, metrics, HMAC and SDK evaluation credentials. Identify the current Render blueprint as development-only, explicitly record that no production provider/domain/database/secrets are selected or provisioned, and state the gaps between current shared development DB role examples and a least-privilege production role model. Specify a serialized, separately approved auth-then-Prisma migration task and a production preflight checklist without executing it. Update the environment register, architecture, handoff, known-issues and decision records. No secret values, production resources, schema/migration, provider selection, deployment or production-ready claim.


Exit evidence: repeatable deployment, operational runbook, verified checks and an explicit residual-risk statement. Do not use a production-ready label without this evidence.

## Phase 16 — Advanced capabilities (ADV)

Only after the core platform is stable:
- ADV-001: **Complete — PR #95 merged** — decision-ineligible Beta–Binomial posterior summaries per variant. Decision-grade variant comparisons remain deferred until assignment/allocation history and analysis assumptions can be verified.
- ADV-002: **Complete — PR #96 merged** — multi-region single-writer replication study and strict internal revision-envelope/replica-fence prototype. No broker or regional infrastructure is enabled.
- ADV-003: **Complete — PR #97 merged** — owner-managed approval quorum policy, immutable per-request quorum snapshots, distinct durable approval votes and apply-on-threshold semantics. Final PR-head CI [#46850037575](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46850037575) passed; post-merge `main` CI [#46852299154](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46852299154) passed.
- ADV-004: **Complete — PR #98 merged** — bounded tenant-scoped analytics read caching with five-second freshness, same-key single-flight, successful-ingestion invalidation and per-request tenant/resource authorization. Final PR-head CI [#47039678857](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47039678857) passed all 52 substantive steps; post-merge `main` CI [#47041493810](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47041493810) passed.
- ADV-005: **Complete — PR #99 merged** — credential-safe React 18/19 provider and hooks use an application-owned authenticated server evaluator; evaluation credentials remain server-only. Merge commit `2a209558447164af16d8ace45efc8a2d8129add9`; final PR-head CI [#47057621974](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47057621974) passed 57/57 steps and post-merge `main` CI [#47061184425](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47061184425) passed.
- ADV-006: **Complete — PR #100 merged** as `a6cf0edba1fcd4066a97d9f1b3f73a5ba017f778`. The operator-only read-only `/operations` dashboard enforces a server-side exact-user allowlist, checks API liveness/readiness and optionally reads existing bearer-protected HTTP metrics without returning scrape credentials or raw metric labels. It does not add alerting, provider integration or production-readiness evidence.

## Proposed sequencing principles

1. Establish reproducible development tooling before application scaffolding.
2. Implement identity before organization membership and authorization.
3. Implement organization/project/environment boundaries before flags.
4. Stabilize the evaluation contract before the SDK.
5. Stabilize evaluation and event semantics before experimentation analytics.
6. Add asynchronous infrastructure only when a verified workload requires it.
7. Apply security and test practices continuously; the SEC phase is a system-wide audit, not permission to defer security.
8. Treat deployment readiness as evidence-based, not as a milestone reached by feature count.


## RULE-002 completion — atomic attribute predicates (2026-11-22)

- PR #41: https://github.com/armanpreet-singh/feature-flags-platform/pull/41
- Squash merge: `1e26a0c945c02db3b95f39e67d768f2bf21abfdd`.
- Final PR-head CI [#45009427811](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45009427811) and post-merge main CI [#45010802791](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45010802791) passed all 30 workflow steps.
- Implements strict condition parsing and fail-closed evaluation for all 12 DEC-048 operators, preserving missing-versus-null, own-property and type-aware comparison semantics.
- No schema migration, dependency, Neon/production write or deployment.

## RULE-003 current scope — ordered targeting rules

- Branch: `feat/rule-003-ordered-targeting-rules`, based on RULE-002 merge commit `1e26a0c945c02db3b95f39e67d768f2bf21abfdd`.
- Rule shape: strict `{ conditions, match, value }`; 1–10 dense atomic conditions per rule; explicit `match: "all" | "any"`; Boolean result.
- Rule sets are dense ordered arrays of at most 100 rules. First matching rule wins, including an explicit false result; valid no-match returns `{ matched: false }`; invalid input returns `null`.
- No nested groups, persistence, schema migration, API management, segments, EvaluationService integration, Neon/production write or deployment.
- Acceptance: parser bounds and strictness; all/any semantics; first-match precedence when multiple rules match; false-match short-circuit; empty/no-match and invalid-input handling; full PR-head CI.


## RULE-003 completion — ordered targeting rules (2026-11-22)

- PR #42: https://github.com/armanpreet-singh/feature-flags-platform/pull/42
- Squash merge: `a1e01be7d0f0cbe858c1be0ddb83b1011c36d2f4`.
- Final PR-head CI [#45011492650](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45011492650) and post-merge main CI [#45012426935](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45012426935) passed all 30 workflow steps.
- Added bounded dense rule parsing, 1–10 condition groups, explicit all/any composition, first-match-wins resolution and deterministic false-result precedence.
- Tests cover invalid shapes/bounds, all/any behavior, empty/no-match and conflicting rules.
- No schema migration, dependency, Neon/production write or deployment.

## RULE-004 current scope — reusable user segments

- Branch: `feat/rule-004-reusable-user-segments`, based on RULE-003 merge commit `a1e01be7d0f0cbe858c1be0ddb83b1011c36d2f4`.
- Named segment shape: strict `{ key, conditions, match }`; lowercase kebab-case key, 1–10 dense atomic predicates, explicit all/any composition.
- Segment registries are dense arrays of 0–100 definitions with unique keys.
- RULE-003 targeting rules may reference `{ segment: key }` or `{ notSegment: key }`. Unknown definitions and malformed attributes fail closed; segment definitions cannot nest or create cycles.
- Pure shared-contract behavior only. No persistence, management API, schema migration, EvaluationService integration, Neon/production write or deployment.
- Acceptance: strict parser and unique-key registry, positive/negative membership, all/any semantics, reusable references across rules, unknown-reference and malformed-input fail-closed behavior, full PR-head CI.


## RULE-004 completion — reusable user segments (2026-11-22)

- PR #43: https://github.com/armanpreet-singh/feature-flags-platform/pull/43
- Squash merge: `3d2510e1c2fe72e8568f41fc16d74d5cbd10cde1`.
- Final PR-head CI [#45013121624](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013121624) and post-merge main CI [#45013437369](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45013437369) passed all 30 workflow steps.
- Adds named all/any segments, unique bounded registries, positive/negative references, and fail-closed membership.
- No persistence, migration, management endpoint, Neon/production write or deployment.

## RULE-005 completion — persisted targeting and evaluation integration (2026-11-22)

- PR #44: https://github.com/armanpreet-singh/feature-flags-platform/pull/44
- Squash merge: `45d3cbcb347659528485ce95aea70a766a27f6f3`.
- Final PR-head CI [#45014357507](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014357507) and post-merge main CI [#45014770819](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45014770819) passed.
- Adds non-null per-environment JSONB `targeting`, strict validation in the existing configuration PATCH and ordered rule/segment evaluation before rollout fallback.
- Disabled remains a hard-off; the first matching true or false rule wins; no match falls through to rollout; invalid persisted targeting fails closed.
- Migration and integration tests use disposable PostgreSQL CI only. No Neon/production migration or Render deployment.

## SDK-001 completion — public TypeScript SDK API (2026-11-22)

- PR #45: https://github.com/armanpreet-singh/feature-flags-platform/pull/45
- Squash merge: `7cc97913c89653e294a02d7ebd2df45bb34177cb`.
- Final PR-head CI [#45015702210](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45015702210) and post-merge main CI [#45016166436](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45016166436) passed all 30 workflow steps.
- Defines the type-only public client API over the stable evaluation contract, including environment-scoped credential options, context, explicit Boolean default and factory signature.
- No SDK runtime implementation or additional dependency was introduced.

## SDK-002 current scope — SDK package and build configuration

- Branch: `feat/sdk-002-package-build`, based on SDK-001 merge commit `7cc97913c89653e294a02d7ebd2df45bb34177cb`.
- Add the `@feature-flags/sdk` workspace package, module entry point and package export metadata.
- Add a strict NodeNext TypeScript build that emits ESM JavaScript plus declaration/source-map output to `dist/`.
- Re-export the SDK-001 public types from the SDK package entry while leaving client runtime behavior for SDK-003/004.
- Add the workspace contracts link to the committed pnpm lockfile; integrate SDK typecheck/build in root scripts and the existing CI workflow.
- Keep the package private during this scaffold: it currently re-exports declarations from the private contracts workspace. Public publication must wait until declaration bundling or a publishable contracts strategy is implemented.
- Acceptance: frozen pnpm install, SDK package typecheck/build, root typecheck/build, full PR-head CI including existing API/web integration, smoke and Compose checks.
- No HTTP client, runtime factory, caching, new dependency, database migration, Neon/production write or deployment.


## SDK-002 completion — SDK package and TypeScript build (2026-11-22)

- PR #46: https://github.com/armanpreet-singh/feature-flags-platform/pull/46
- Squash merge: `8e03a8335b700cff7e8d7a7a68022cfd7e9bcc86`.
- Final PR-head CI [#45017036892](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45017036892) and post-merge main CI [#45017722138](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45017722138) passed.
- Adds the private SDK workspace package, strict NodeNext/ES2022 build, declaration/source maps and type-only public API entry.
- No runtime factory, network request, credential handling, migration, Neon/production write or deployment.

## SDK-003 current scope — client initialization and scoped credentials

- Branch: `feat/sdk-003-client-initialization`, based on SDK-002 merge commit `8e03a8335b700cff7e8d7a7a68022cfd7e9bcc86`.
- Export synchronous `createFeatureFlagsClient`; validate an absolute HTTP(S) API base and strict `{ apiUrl, credential }` options.
- Accept only the raw server format `ff_eval_[A-Za-z0-9_-]{43}`; bind it privately to the client and derive environment scope exclusively from that token.
- Reject tenant/environment selectors and ensure credentials are not exposed as public client fields or serialized state.
- Acceptance: strict input validation, immutable/private client state, SDK package tests and full final-head CI.
- No HTTP evaluation, result/default mapping, cache, migration, Neon/production write or deployment. SDK-004 implements network evaluation and result mapping; SDK-005 specifies cache/error/lifecycle semantics.


## SDK-003 completion — client initialization and scoped credentials (2026-11-22)

- PR #47: https://github.com/armanpreet-singh/feature-flags-platform/pull/47
- Squash merge: `320ec3ea44e040fdf13993e176827e514fa956f3`.
- Final PR-head CI [#45018319288](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45018319288) and post-merge main CI [#45024911756](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45024911756) passed all 30 workflow steps.
- Adds synchronous `createFeatureFlagsClient`, strict API URL/options validation and private retention of the raw environment-scoped credential.
- No HTTP request, caching, additional runtime dependency, migration, Neon/production write or deployment.

## SDK-004 completion — authenticated Boolean evaluation (2026-11-22)

- PR #48: https://github.com/armanpreet-singh/feature-flags-platform/pull/48
- Squash merge: `10d1227883c5eed106c78da0c7e608dd98e5559d`.
- Final PR-head CI [#45025390318](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45025390318) and post-merge main CI [#45025743035](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45025743035) passed all 31 workflow steps.
- Adds authenticated Boolean evaluation with strict response validation, request/body credential isolation and `DEFAULT` to caller-default mapping.
- No runtime dependency, database migration, Neon/production write or deployment.

## SDK-005 completion — cache, error and lifecycle semantics (2026-11-22)

- PR #49: https://github.com/armanpreet-singh/feature-flags-platform/pull/49
- Squash merge: `1c6f1bf830a0eaa7bfc7bbd7781bd29f81fc23ac`.
- Final PR-head CI [#45026849516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45026849516) and post-merge main CI [#45027241173](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027241173) passed all 31 workflow steps.
- Adds a bounded per-client response LRU, caller-safe default mapping, guarded request coalescing, bounded transient retries, Retry-After handling, timeout/abort controls and typed errors.
- Adds deterministic cache, retry, cancellation, timeout, sanitization and lifecycle tests.
- No runtime dependency, Redis, API/database schema change, migration, Neon/production write or deployment.

## SDK-006 completion — user documentation and integration example

- PR #50: https://github.com/armanpreet-singh/feature-flags-platform/pull/50
- Squash merge: `b260e5186ab9e9ec1f8bb5ce7f8a890700528337`.
- Final PR-head CI [#45027705688](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45027705688) and post-merge main CI [#45028167525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45028167525) passed all 31 workflow steps.
- Added the server-side quickstart, credential issue/revoke and secret-storage guidance, executable Node.js example, package runner and deterministic Fetch-stub tests.
- The SDK remains private pending a public contracts/declaration strategy; no new runtime dependency, schema migration, Neon/production write or deployment was included.


## LIVE-001 current scope — authorized refresh-only SSE contract

- Branch: `feat/live-001-sse-contract`, based on SDK-006 merge commit `b260e5186ab9e9ec1f8bb5ce7f8a890700528337`.
- Add the `@feature-flags/contracts/realtime` subpath with a versioned `EvaluationRefreshEvent`, canonical factory and strict parser.
- Freeze `GET /evaluation/events` authentication semantics: same active-environment `ff_eval_` Bearer credential as `POST /evaluation`; no management JWT, query credential, request body or caller-selected tenant/environment/flag/user scope.
- Freeze a privacy-minimal `evaluation.refresh` v1 notification only. Clients re-evaluate through `POST /evaluation`; no values, flag keys, user context, tenant IDs, credentials or config snapshots are sent.
- Define Fetch streaming for Authorization headers, best-effort delivery without durable replay, separate bounded connection admission, and active-stream termination on credential revocation or inactive environment/project.
- Acceptance: strict contract parser tests cover exact payload/version, extra or sensitive fields, prototype/accessor/symbol inputs; full PR-head CI passes.
- Boundaries: no event-stream controller, publisher, database schema/migration, Redis, runtime dependency, Neon/production write or deployment. LIVE-002/003/004/005 own transport, publishing, client recovery and integration verification.


## LIVE-003 completion — publish process-local configuration refresh notifications

- PR #53 squash-merged as `4a51cac0b802ba024cc11dfba91e27647c3e5b35`.
- Final PR-head CI [#45165295658](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45165295658) and post-merge main CI [#45166085999](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45166085999) passed all 32 workflow steps.
- Added post-commit, environment-scoped refresh notifications for flag creation, environment configuration upserts and first-time flag archival. Metadata-only changes do not publish. Failed subscriber writes are isolated.
- Added unit coverage and two-environment disposable-PostgreSQL/Fastify streaming integration. No migration, Redis, Neon/production write or deployment.

## LIVE-004 completion — SDK refresh subscriptions and reconnect recovery

- PR #55: https://github.com/armanpreet-singh/feature-flags-platform/pull/55
- Squash merge: `e8ec29d7644f7ccdb90d4ed53def8e2d441d8188`.
- Final PR-head CI [#45168637031](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45168637031) and post-merge main CI [#45171672525](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45171672525) passed all 32 workflow steps.
- Added authenticated Fetch-based `subscribeToRefresh`, strict DEC-057 parsing, SDK cache/in-flight invalidation, reconnect catch-up, bounded retry and explicit close/AbortSignal lifecycle.
- No database schema change, migration, Redis, event persistence, Neon/production write or deployment.

## LIVE-005 completion — SDK refresh and revocation verification

- PR #56 squash-merged as `88cd581a1e0c6134fe26b532b2df475994ced489`.
- Final PR-head CI [#45176638800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45176638800) and post-merge main CI [#45177547771](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45177547771) both passed all 32 workflow steps.
- Verified SDK catch-up after a missed refresh, active-stream cache invalidation and terminal credential revocation against the real API and disposable PostgreSQL.
- No database schema change, migration, Redis, Neon/production write or deployment.

## ANALYTICS-001 completion — PR #57 merged

- Added versioned evaluation/exposure event contracts, strict parser and privacy/tenant-scope boundaries.
- PR #57 squash-merged as `3b8613cced70c859f7e33e3d6e2d3d669e31cc77`; final PR-head CI [#45179443248](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45179443248) and post-merge main CI [#45180309451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45180309451) passed all 33 steps.

## ANALYTICS-002 completion — PR #58 merged

- Authenticated environment-scoped POST /analytics/events; bounded v1 event batches, exposure linkage, optional dedicated HMAC pseudonymization and strict privacy/scope checks.
- Prisma persistence with environment/event uniqueness, conflict-safe duplicate behavior and HTTP 409 for ID reuse with different content.
- PR #58 squash-merged as `8f59fc83e5d6f4217e66d2d5abbc2456687bd1af`; final PR-head CI [#45182762437](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45182762437) and post-merge main CI [#45183360773](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45183360773) passed all 33 steps.
- Migration was exercised only against disposable PostgreSQL in CI; no Neon/production write or deployment.

## ANALYTICS-003 assessment — deferred by DEC-064

- No asynchronous analytics consumer, scheduler, external side effect or long-running transformation currently exists. Ingestion is a bounded 1–100 event transaction with PostgreSQL as the source of truth.
- Redis/BullMQ is therefore not introduced. Reassess when ANALYTICS-004 reveals a measured aggregation/backfill bottleneck or downstream retry/backpressure requirement.
- When justified, use a transactional PostgreSQL outbox before enqueueing, deterministic job identity and idempotent workers; test with disposable Redis in CI.
- Next active implementation: ANALYTICS-004, database-native bounded aggregation.

- No analytics worker, queue consumer, scheduled process or external side effect exists yet. Ingestion is a bounded 1–100 event transaction with PostgreSQL as the source of truth.
- Redis/BullMQ is therefore not introduced. Reassess when ANALYTICS-004 reveals a measured aggregation/backfill bottleneck or a downstream retry/backpressure requirement.
- When justified, use a transactional PostgreSQL outbox before enqueueing, deterministic job identity and idempotent workers; test with disposable Redis in CI.
- Next active implementation: ANALYTICS-004, database-native bounded aggregation.


## ANALYTICS-004 completion — PR #61 merged

- Added `public.analytics_daily_rollup`, keyed by environment, flag key and UTC date, with 64-bit evaluation/enabled/disabled/exposure counts.
- Added an operator-invoked `analytics:aggregate` command for a bounded 1–31 day, start-inclusive/end-exclusive UTC range.
- Rebuilds replace the requested buckets from canonical event-time rows inside one PostgreSQL transaction and serialize rebuild commands with a transaction-scoped advisory lock. Reprocessing a range is idempotent and includes late-arriving events.
- Disposable-PostgreSQL integration coverage verifies UTC day boundaries, end exclusivity, environment separation, deterministic reruns, concurrent rebuilds, late arrival and range validation.
- PR #61 squash-merged as `4ee39e888562c1a44281ae12a32e4934c914066e`; final PR-head CI [#45190289744](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45190289744) and post-merge main CI [#45192360160](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45192360160) passed all 33 steps.


## ANALYTICS-005 completion — PR #62 merged

- Add `GET /organizations/:organizationId/projects/:projectId/environments/:environmentId/analytics/stats` for daily environment/flag counts from `analytics_daily_rollup`.
- Use the existing verified management JWT and canonical Better Auth membership checks; add explicit `analytics:read` permission to owner/admin/member. Evaluation SDK credentials cannot access reporting.
- Require inclusive UTC `from`/`to` dates, cap requests at 31 calendar days, allow an optional strict `flagKey` filter, and reject unknown query properties.
- Serialize 64-bit database counts as decimal strings; omit missing day/flag buckets and never return raw event payloads or subject pseudonyms.
- Extend disposable-PostgreSQL HTTP coverage for auth, RBAC, tenant/environment scope, filters, no-data responses, date validation and privacy boundaries.
- PR #62 was squash-merged to `main` as `9ccc7ca41bc42a3d4c605d806f81aaa7add363eb`. Final PR-head CI [#45194152545](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45194152545) and post-merge main CI [#45196506414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45196506414) passed all 33 steps.

## ANALYTICS-006 implementation — read-only web dashboard (review pending)

- Add a server-rendered `/dashboard/analytics` page linked from the selected project's management dashboard.
- Use the authenticated server-side Better Auth session and the existing environment-list and ANALYTICS-005 stats endpoints. Do not expose the management JWT to browser code.
- Allow selection of an active project and one of its active environments. Never trust a caller-supplied organization ID; existing server API helpers derive it from the verified session.
- Default to the most recent seven UTC calendar days; allow an inclusive UTC date range up to 31 days and an optional strict `flagKey` filter. API authorization and validation remain authoritative.
- Display exact decimal-string totals and daily environment/flag rows for evaluations, enabled/disabled evaluations and exposures. Do not convert BIGINT counts to JavaScript floating-point numbers or render raw events/subject identifiers.
- Handle empty rollups explicitly: the page reads precomputed `analytics_daily_rollup` data and never triggers aggregation. Operators continue to use the ANALYTICS-004 bounded command.
- Add deterministic filter parsing tests and a permanent CI test step; preserve existing disposable-PostgreSQL API integration coverage.
- No API/schema/migration/queue/scheduler change, Neon/production write, or deployment.

## EXP-001 implementation — experiment and variant persistence model (PR #64 open)

- Define a project-owned `Experiment` row linked to one `FeatureFlag`; a composite foreign key ensures the referenced flag belongs to the same project.
- Scope experiment keys to a project and constrain keys/names to the existing lowercase kebab-case and non-empty naming conventions.
- Persist explicit lifecycle states (`draft`, `running`, `paused`, `completed`, `archived`) with `draft` as the database default. This chunk defines accepted values, not state transitions.
- Define child `ExperimentVariant` rows with experiment-scoped stable keys, a JSON-object `payload`, and an `isControl` designation.
- Use a partial unique index to permit at most one control variant per experiment. Draft experiments may have no variants or no control while being configured.
- Apply restrictive foreign keys so projects, flags and experiments cannot be physically deleted while their experiment/variant records refer to them.
- Verify migration constraints and defaults against disposable PostgreSQL in CI and generate the Prisma client from the updated schema.
- Verification: PR #64 final head `408e2e6139540e718f984776d2955b170f78cdbe` passed [CI #45205075994](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/45205075994), 35/35. CodeRabbit completed a high-level Free-tier walkthrough; Robin returned provider HTTP 404 before review output.

## OBS-001 implementation — structured API logs and request correlation (in progress)

- Base: PR #77 merge commit `9fc4e96d4dca8de5b3ac435843d1244bcb7fe2bf`.
- Use Fastify/Pino's structured JSON request logger with a typed `API_LOG_LEVEL` configuration (default `info`); disable Nest's default console logger to keep API stdout machine-readable.
- Accept only one `x-request-id` matching the bounded ASCII allowlist; generate a UUID for missing, repeated or malformed values. Echo the effective identifier in the response and use it as Fastify's request-log correlation key.
- Request logs contain method and path without query parameters; response logs contain status only; serialized errors contain type only. Do not log request headers, bodies, credentials, cookies, query strings, raw error messages or stacks.
- Add a real-process HTTP regression test for accepted/generated IDs, JSON request logs, response status and omission of query/bearer/cookie sentinels. Wire it into PR/main CI and cover log-level validation.
- No metrics, OpenTelemetry, readiness expansion, DB instrumentation, load tests, log collector, migration, Neon/production write or deployment.


## OBS-002 implementation — API liveness and database readiness (in progress)

- Base: PR #78 merge commit `7f5b5cb4d0c289fc5a530d2fd250ba75493bc272`.
- Preserve public `GET /health` as process liveness. It must not call PostgreSQL or any external dependency, so an unhealthy database does not cause the orchestrator to restart a live API process.
- Add public `GET /health/ready` to execute a minimal `SELECT 1` through the existing `PrismaService`. Bound each response to one second, coalesce concurrent database probes, cache healthy outcomes for one second and failed outcomes for 250 ms. Failures/timeouts return HTTP 503 with only `{ status: "error" }`.
- Emit one generic structured warning on transition to unavailable, without the Prisma exception or connection details. Keep the readiness result cache short so a recovered database becomes ready promptly.
- Exercise successful HTTP liveness/readiness against disposable PostgreSQL. Unit tests cover timeout, single-flight/cache behavior, safe warning/error output and liveness independence. The real-process test has bounded HTTP polls, a 30-second startup budget and race-safe child cleanup.
- Keep probes independent of auth/tenant authorization. No new dependency, schema/migration, production/Neon write, deployment, metrics, tracing or load-testing work.


## DEPLOY-003 completion — migration, backup and recovery runbook (PR #91 merged)

- The production configuration guide now defines a provider-neutral, one-shot migration release procedure for the current two-schema PostgreSQL design. It keeps Better Auth's `auth` schema and Prisma's `public` schema in the same database backup/recovery boundary.
- The required sequence is pinned Better Auth schema migration, the transactional organization membership constraints, read-only Better Auth schema verification, Prisma Client generation, then Prisma `migrate deploy` plus the concurrent analytics rollup index check.
- Preflight covers target identity, exact migration/code review, direct/unpooled migration credentials, existing-membership uniqueness, database-wide backup/restore readiness and operator approval. Postflight checks cover migration state, index validity, readiness, authentication/JWKS and a controlled evaluation smoke test.
- The runbook defines expand-and-contract compatibility, application rollback versus schema rollback, forward-fix preference, whole-database restore as a last resort, and recovery handling when Prisma succeeds but the concurrent index step fails.
- No production provider, database, backup policy, roles, secrets or migration job is provisioned. No development/Neon/production database is modified.

## DEPLOY-004 current implementation — Render and Neon production target

- Select Render for the production Next.js/Better Auth web service and NestJS/Fastify API service, both as separate Docker web services in Singapore. Keep the development `render.yaml` unchanged.
- Select a separate Neon PostgreSQL production project in Singapore for the shared database containing Better Auth `auth` and Prisma `public` schemas. Do not reuse the development Neon database, branch, credentials or role.
- Add `render.production.yaml` with paid Starter service candidates, API database-readiness and web HTTP health checks, explicit manual promotion (`autoDeployTrigger: off`), generated Better Auth secret, and protected/manual database/origin inputs. The API issuer binds to the web `BETTER_AUTH_URL`; the API derives its JWKS URL from that validated issuer when the optional explicit URL is omitted.
- Keep pooled database URIs in application runtime only; `DIRECT_URL` and `AUTH_DATABASE_URL_DIRECT` remain exclusive to a future serialized DEPLOY-003 migration task.
- Add a Node test for the production Blueprint safety contract and invoke it from CI.
- Provider selection/configuration only: no Render Blueprint is created or synced, no Neon production project/database/branch is created, no secret/domain is entered, and no migrations or deployment are run.


## DEPLOY-006 evidence-based release-readiness review — completion (PR #94 merged)

- Merged to `main` at `e6d0d74020c28b1d5ca2073dfa3538654e664fc3` through PR #94.
- The assessment is documented in [Production Release Readiness Assessment](RELEASE_READINESS.md) and machine-readable `ops/release-readiness.json`.
- The decision is **BLOCKED**: the connected Render inventory has only this application's two development services (Free, Singapore) and no Render Postgres. The matching Neon project is development-only (Free, six-hour history); its default branch is unprotected, with no snapshot schedule or listed snapshots.
- Twelve blocking gates cover hosting, database/network, least-privilege identities/secrets, domains/TLS, migration/promotion, monitoring/alerts, external logs/exception grouping, backup/restore, independent security assurance, SLO/capacity, production smoke/tenant validation and operational ownership/approval.
- `tooling/release-readiness.test.mjs` enforces evidence/gate completeness and fail-closed go/no-go behavior in standard CI.
- Final PR-head CI [#46624753796](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46624753796) passed all 55 workflow steps; post-merge main CI [#46627031368](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46627031368) passed.
- Repository documentation/tests only. No production resource, secret, domain, notification, backup schedule, snapshot, migration, deployment or traffic change was made.

## ADV-001 exploratory Bayesian experiment analysis — implementation in progress

- Baseline: `main` at DEPLOY-006 merge commit `e6d0d74020c28b1d5ca2073dfa3538654e664fc3`.
- Add independent Beta(1,1)-prior / Beta–Binomial posterior summaries per experiment variant using distinct exposed subjects and distinct converted subjects for the selected conversion key.
- Preserve counts and posterior shapes as decimal strings; calculate the posterior mean with integer arithmetic and a model-conditional equal-tailed 95% credible interval within a bounded 1,000,000-subject numeric range.
- Keep the object `exploratory_only` and `decisionEligible: false`; do not calculate cross-arm superiority or winner probabilities. EXP-005 remains `descriptive_only` because historical assignment/allocation and subject-independence evidence are unavailable.
- Add mathematical unit tests and real API report assertions; no schema migration, dependency, provider write, production database write or deployment.


## ADV-001 completion — Bayesian experiment summaries (PR #95 merged)

- Merge commit: `a25e4d2bf9f93897570e0149a34bcc15f174a3c7`.
- Final PR-head CI [#46822467172](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46822467172) passed all 55 workflow steps. Post-merge `main` CI [#46823317118](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46823317118) passed.
- Per-variant Beta(1,1)-prior summaries remain explicitly exploratory and decision-ineligible. EXP-005 continues to withhold decision-grade comparisons because assignment/allocation history and subject independence remain unverified.

## ADV-002 multi-region flag replication study/prototype — implementation in progress

- Baseline: `main` at ADV-001 merge commit `a25e4d2bf9f93897570e0149a34bcc15f174a3c7`.
- Study: [Multi-region flag replication](MULTI_REGION_REPLICATION.md). The target is one fenced writer, transactional per-environment revision plus outbox, durable at-least-once fanout, regional replica revision fencing, and full resynchronization on revision gaps or writer-epoch changes.
- Prototype: an internal decimal-string PostgreSQL-BIGINT envelope and pure classifier in `packages/contracts/src/realtime/index.ts`; it is separate from and does not alter the SDK-facing `evaluation.refresh` v1 event.
- Tests cover exact counters, malformed/sensitive envelope rejection, duplicates, reordering, replica lag, revision gaps and writer-epoch failover fencing.
- No broker, Redis, regional service/replica, schema migration, paid resource, secret, provider/database write or deployment is part of this chunk.


## ADV-004 — bounded analytics read caching (implementation in progress)

- Baseline: `main` at ADV-003 merge commit `ee4cec6bda3b4f56a7383ee4b6e7d6755cd5daca`.
- Cache repeated daily-statistics rollup reads and experiment-report aggregate queries in one dependency-free, per-process TTL/LRU cache (128 entries, five seconds).
- Re-run canonical organization membership and active project/environment/experiment checks on every request before cache lookup. Namespace keys by endpoint and include trusted tenant/resource scope, complete date/filter inputs and the current experiment/variant definition.
- Cache only successful JSON-compatible aggregate response objects, clone on ingress/egress and coalesce same-key in-flight misses. Successful event ingestion must invalidate same-environment report entries after commit, including in-flight entries. Never cache authorization outcomes, errors, raw events, subject identifiers, credentials or targeting payloads.
- Keep HTTP/browser/CDN caching disabled for these authenticated endpoints. Document that independent API processes may have different entries for at most five seconds; no distributed cache or invalidation service is introduced.
- Acceptance: deterministic tests cover expiry, LRU bound, clone isolation, failed loaders, tenant/filter/definition key separation, per-request authorization/resource checks and actual service cache hits. Permanent CI runs the suite.

## ADV-005 — credential-safe React SDK integration (implementation in progress)

- Baseline: main at ADV-004 PR #98 merge 59d5e366605cc92112cd11fbbadcbf2167d11471; post-merge CI [#47041493810](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47041493810) passed.
- Add private workspace package @feature-flags/react for React 18/19 with FeatureFlagsProvider, useFeatureFlag and manual refresh.
- The React layer must not receive a credential-bearing SDK client or raw ff_eval_ token. It delegates Boolean evaluation to an application-owned authenticated server action/proxy that verifies the session and derives user identity server-side.
- Render caller defaults during SSR; evaluate after hydration; expose loading/error/default state; ignore obsolete/unmounted request results; close optional application-owned refresh subscriptions on cleanup.
- Acceptance: package build/typecheck and SSR tests are permanent CI steps. No runtime dependency, server route/auth implementation, migration, production write or deployment is in scope.

## ADV-006 implementation — operator-only operations dashboard

- Baseline: `main` at ADV-005 PR #99 merge `2a209558447164af16d8ace45efc8a2d8129add9`; post-merge CI [#47061184425](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47061184425) passed.
- Add a dynamic, read-only `/operations` page available only to signed-in Better Auth user IDs explicitly listed in server-side `PLATFORM_OPERATOR_USER_IDS`; missing or malformed allowlists fail closed.
- Probe existing API `/health` and `/health/ready` endpoints with bounded no-store requests. Read `/metrics` only through the existing bearer-protected API endpoint with a dedicated server-only web secret identical to `API_METRICS_TOKEN`.
- Aggregate request totals, 5xx count/share, active requests and a bounded histogram p95 bucket; never render raw exposition, route/tenant labels, request IDs or secrets. Missing metrics are not represented as zero.
- Explain that counters are per-process since boot, the p95 is a bucket estimate, provider metrics/alerts remain external, and the dashboard is not a production-readiness signal.
- Acceptance: deterministic tests cover fail-closed allowlist parsing and aggregate metric parsing/limits; CI runs them and full web typecheck/build. No API behavior, schema, migration, dependency, production resource, provider setting, secret, production DB write or deployment is changed.

## APPROVAL-UI-001 — dashboard approval inbox and configuration proposal controls

- **Status:** Complete — PR #104 merged as `32651cf0763729c034047c6fc7051c4fd4d78f5b`.
- Add authenticated, server-rendered `/dashboard/approvals` with pending/all/approved/rejected filters, bounded keyset pagination and the current organization quorum policy.
- Display only safe proposal summaries (enabled state, rollout and targeting counts); do not render targeting predicates, attribute values, profile data or raw actor identifiers.
- Add approve/reject server actions for pending requests. Keep the API authoritative for tenant scope, owner/admin permission, requester self-vote prohibition, duplicate votes, stale configuration checks and transactional audit/application.
- Add project flag/environment request enable/disable controls that submit a proposal through the existing HTTP 202 PATCH route. The active configuration must remain unchanged until the configured independent approval quorum is reached.
- Add deterministic tests for query parsing, safe summaries, requester identity masking, proposal payloads, error mapping and revalidation isolation; the test is part of permanent PR/main CI.
- No API route/service, schema/migration, dependency, production database, provider resource, secret or deployment change.

## APPROVAL-UI-002 — owner-managed approval quorum settings

- **Status:** Complete — PR #105 merged as `14728f84e46f69165d12ca5a4be3e5064d40557f`.
- Add a settings form to `/dashboard/approvals` that lets an organization owner set the required independent approval quorum from one through five.
- Call the existing `PATCH /organizations/:organizationId/approval-requests/policy` endpoint through the server-only active-organization API client. Do not accept organization IDs, role claims or API tokens from browser input.
- Keep the API authoritative: `approval:policy` is owner-only, stored input is bounded to an integer from one through five, and the transaction rejects a quorum that exceeds the number of other eligible owner/admin accounts.
- Explain that the requester cannot vote on their own change and that pending requests retain the quorum snapshot captured at submission time.
- Show distinct messages for owner-only authorization failures, insufficient eligible approvers, invalid quorum values and unexpected API errors. Revalidate the approval inbox after a successful save.
- Add deterministic tests for form parsing, successful update payload/revalidation, permission/eligibility errors, unexpected failure redaction and cache-refresh isolation. The existing `test:approvals` command remains the permanent CI entry point.
- No API/service behavior, schema/migration, dependency, production database, provider resource, secret or deployment change.


## APPROVAL-API-001 — requester cancellation of pending approval requests

- **Status:** Complete — PR #106 merged as `4cbfcfcc780294d23d2ab8f40d5bc22211e62168`.
- Add `POST /organizations/:organizationId/approval-requests/:approvalRequestId/cancel` for the authenticated requester who originally submitted the pending request.
- Require the existing tenant-scoped `flag:update` permission and independently compare the verified principal subject with `requested_by`; other owners/admins cannot cancel another person's request. A non-pending request cannot be cancelled.
- Represent cancellation as a distinct terminal `cancelled` state with `cancelled_by` and `cancelled_at`; keep `decided_by` and `decided_at` exclusively for approved/rejected outcomes. Preserve the captured quorum and any earlier approval votes.
- Change only the request lifecycle. Never apply or rewrite active flag configuration during cancellation. The existing pending-target uniqueness slot is released when the status changes.
- Record `approval.cancelled` and the state transition in the same serializable transaction as cancellation. An audit failure must roll back the status update.
- Extend permanent API `test:approvals` integration coverage for requester ownership, unauthorized actors, retained votes, no configuration mutation, terminal-state enforcement, list filtering, replacement submission and audit rollback.
- Add the forward-only Prisma migration and update the typed web API response contract. No dashboard cancellation control, expiry scheduler, delegation, escalation or conditional routing is included.
- CI uses disposable PostgreSQL only. Do not apply migrations to Neon or production; no provider resource, secret or deployment changes.


## APPROVAL-UI-003 — requester cancellation controls in the approval dashboard

- **Status:** Complete — PR #107 merged as `3d7312aa97ec982eb902d760096c8b66fe7c802a`; post-merge CI [#47341717566](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47341717566) and Security [#47341717541](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47341717541) passed.
- Add a two-step confirmation control only to the original requester's own `pending` approval cards. The dashboard must not present cancellation to another owner/admin or to any terminal request.
- Submit cancellation through the server-only active-organization API client to the existing `POST /organizations/:organizationId/approval-requests/:approvalRequestId/cancel` endpoint. Do not accept tenant IDs, roles or tokens from browser input; the API remains authoritative.
- Add a `Cancelled` inbox filter using the existing API `status=cancelled` query. Keep `All` inclusive of cancelled history. Show cancellation timestamp when available without exposing actor IDs or targeting predicates.
- Provide safe feedback for requester/permission denial, missing requests, stale/terminal requests and API unavailability. Revalidate the feature dashboard and approval inbox only after successful cancellation; a cache-revalidation failure must not reverse or misreport the committed API mutation.
- Acceptance: deterministic tests cover cancelled filter parsing, requester/pending visibility, UUID validation, API invocation, status-specific safe errors, success revalidation and cache-refresh isolation. Permanent `test:approvals`, strict TypeScript, full CI and Security must pass on the exact final PR head.
- No API route/service, schema/migration, dependencies, expiry scheduler, delegation, escalation, provider resource, secret, production DB write or deployment.

## APPROVAL-API-002 — expiry of pending approval requests

- **Status:** Complete — PR #108 merged as `5c98fe4e4c7fa67f3d4a9754a9d4541063bc3fef`; post-merge CI [#47348263206](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47348263206) and Security [#47348263047](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47348263047) passed.
- Give each request a fixed seven-day lifetime. Backfill existing rows from `created_at`; set the database default for new requests; expose `expiresAt` and `expiredAt` in the typed approval response.
- Add `expired` as a terminal state distinct from `rejected` and `cancelled`. Preserve the captured quorum and all prior votes. Expired requests cannot be approved, rejected or cancelled and must never apply or mutate feature-flag configuration.
- Register a lifecycle-managed API scheduler that sweeps at most 100 due pending requests every 60 seconds. Use PostgreSQL row locks with `SKIP LOCKED`, database-clock comparisons and conditional transitions so multiple API instances cannot process the same request.
- Record one `approval.expired` audit event with a stable service actor in the same serializable transaction as the state transition. Audit failure rolls back the entire batch; retries are safe. The transition releases the pending-target uniqueness slot.
- Acceptance: permanent API `test:approvals` verifies the exact seven-day creation-time deadline, cutoff enforcement on decisions/cancellation, concurrent/idempotent sweeps, retained votes, unchanged configuration, expired listing, replacement submission and rollback on audit failure. Full CI, strict typecheck/build and Security must pass on the exact final PR head.
- Boundaries: no user-configurable expiry policy, scheduling UI, delegation, escalation, staged groups or conditional routing. Migrations remain CI-only on disposable PostgreSQL; no Neon/production DB write, provider resource, secret or deployment.


## APPROVAL-UI-004 — expired approval inbox filter and expiry details

- **Status:** Complete — PR #109 merged as `a43ffbfc9bbad7a787558f98acb597b70439d9cc`; post-merge CI [#47351346913](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47351346913) and Security [#47351346643](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47351346643) passed.
- Add an explicit `Expired` status filter to the authenticated approval inbox using the existing API `status=expired` list capability. Preserve `All` as an unfiltered history view that includes every terminal status.
- Show each approval request's persisted expiry deadline, and show the actual expiry timestamp for expired requests. Keep timestamps display-only and do not expose actor IDs, votes' actor identities or targeting predicates.
- Explain on expired cards that the proposed configuration was not applied and that votes/quorum history is retained. Do not expose approve, reject or cancel controls for expired requests.
- Acceptance: the permanent web `test:approvals` suite verifies expired filter parsing with and without a cursor, rejects unsupported states, confirms expiry presentation labels and explanatory content, and retains default Pending / inclusive All semantics. Exact-head CI, strict TypeScript, build and Security must pass.
- Boundaries: web-only. No API route/service, migration, scheduler, state-machine behavior, dependency, production DB write, provider resource, secret or deployment change.


## APPROVAL-API-003 — organization-configurable approval request expiry

- **Status:** Complete — PR #110 merged as `3bc524e41a546fd6de59b9586940b3f8916320cd`; exact PR-head CI [#47358914953](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47358914953) passed all 60 steps and Security [#47358914932](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47358914932) passed CodeQL and workspace dependency audit.
- Extend the existing owner-managed organization approval policy with `requestExpiryDays`, an integer from 1 through 30. The default remains seven days for organizations with no policy row and for newly created policy rows.
- Reuse `PATCH /organizations/:organizationId/approval-requests/policy` and its existing `approval:policy` owner-only authorization. Keep quorum updates backward-compatible: callers may update only `requiredApprovals`, only `requestExpiryDays`, or both.
- Enforce the 1–30 day bound in both API validation and a PostgreSQL check constraint. The request-insert trigger reads the policy for the request's organization and derives `expires_at` from the row's persisted `created_at` timestamp.
- Policy changes affect newly created requests only. Existing pending requests keep their already-persisted expiry deadlines, votes, quorum snapshots and all lifecycle semantics.
- Record both quorum and expiry-day values in the existing `approval.policy.updated` before/after audit event in the same serializable transaction. No-op updates create no duplicate policy audit event.
- Acceptance: permanent API `test:approvals` covers default seven-day policy, owner-only and tenant scope, lower/upper/decimal validation, PostgreSQL constraint enforcement, audit snapshots, configured expiry on new requests and preservation of an existing pending deadline after policy changes. Full CI, typecheck/build and Security must pass on the exact final PR head.
- Boundaries: API/database policy capability and typed response only. No dashboard expiry-policy control, retroactive deadline edits, configurable sweeper cadence, delegation, escalation, staged groups or conditional routing. Migrations run only in disposable PostgreSQL CI; no Neon/production DB write, provider resource, secret or deployment.


## APPROVAL-UI-005 — dashboard control for configurable approval expiry

- **Status:** Complete — PR #111 merged as `1c72fc0751db1f16528cc100d17244846c7975a2`; post-merge main CI [#47366064351](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47366064351) and Security [#47366064338](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47366064338) passed on the exact main merge SHA.
- Extended the existing Approval policy form with the organization's `requestExpiryDays` value, retaining the required-approvals control and submitting both settings through the existing policy server action/API method.
- The dashboard shows current quorum and expiry window. It explains that only new requests use updated settings; existing requests retain their persisted quorum and expiry deadline.
- Server-action validation enforces required approvals 1–5 and expiry days 1–30 before calling the API. API-side owner authorization remains authoritative.
- Success feedback states the effective settings and forward-only semantics. Revalidation is limited to the approval dashboard and a cache-refresh failure does not misreport a successful mutation.
- Permanent web `test:approvals` covers both bounds, invalid-input rejection, combined payload, owner/validation error mapping, successful revalidation and revalidation-failure isolation.
- **Boundaries:** Web dashboard form/page/server action/helper/style/tests/docs only. No new API endpoint, authorization rule, schema/migration, production DB write, provider resource, secret or deployment.

## APPROVAL-ARCH-001 — organization-scoped approval delegation design

- **Status:** Complete — PR #112 merged as `1bed792be1f896c1601f81d5c7545ae724c9dbce`; post-merge main CI [#47369099214](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47369099214) and Security [#47369099027](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47369099027) passed on the exact merge SHA.
- Accepted the organization-scoped, explicit, time-bounded, single-hop delegation model. The delegate votes as their own verified identity; global `approval:decide` is not granted to members.
- Accepted choices: grants last 1–30 days (default 30), the grantor or an organization owner may revoke, one pending/active incoming and outgoing slot per subject, revocation blocks uncast votes immediately, owner-managed opt-in defaults off, and no free-form grant reason is stored.
- Defined immutable per-request voter snapshots, distinct-subject quorum counting, requester self-approval denial, decision-time membership/grant/delegator revalidation, audit/retention, conceptual persistence, route boundaries and the integration-test matrix.
- **Boundaries:** Design only. API/data implementation is APPROVAL-API-004. Dashboard grant management, notifications, escalation, staged groups and conditional routing remain separate chunks.

## APPROVAL-API-004 — API and persistence for scoped approval delegation

- **Status:** Complete — PR #113 merged as `e0d31f3fae8085a20164eecb500e17de4785d2ae` on 2026-12-05.
- **Final PR head:** `21830197f470756548c1cafa3d1f8c6d1b19f25d`; PR-head CI [#47386222945](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47386222945) and Security [#47386222932](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47386222932) passed.
- Adds owner-managed `approvalDelegationEnabled` (default false), organization-scoped grant persistence, immutable per-request voter snapshots and delegation context on actual approval decisions.
- Adds tenant-scoped create/list/accept/decline/revoke API routes. Grant creation is owner/admin only and requires an active same-organization delegate member; acceptance/decline require the intended delegate; revocation requires the grantor or an organization owner.
- Grants last 1–30 days (default 30); one pending/active incoming and outgoing slot is enforced using PostgreSQL partial unique indexes and subject advisory locks. Expiry is based on database time; history is retained and expiry is audited lazily.
- The member role does not gain global `approval:decide` or `approval:read`. Request decision/list routes use the existing `flag:read` membership gate; `ApprovalService` restricts members to immutable per-request voter snapshots and rechecks current membership, live grant state/expiry and delegator owner/admin status.
- New requests snapshot direct eligible owners/admins and accepted active delegates, exclude the requester, and de-duplicate human subjects. Later grants or opt-out toggles do not rewrite existing snapshots. The delegate's own verified subject is stored as `ApprovalDecision.actorId`.
- **Boundaries:** API/data implementation and minimal web policy/inbox contract compatibility only. Dashboard grant management is APPROVAL-UI-006; notifications, escalation, staged groups and conditional routing remain separate. No production/Neon DB write or migration, provider/secret change or deployment.

## SEC-008 — remediate newly reported cross-spawn advisory

- **Status:** In progress on `sec/sec-008-cross-spawn-advisory`, based directly on PR #113 merge `e0d31f3fae8085a20164eecb500e17de4785d2ae`.
- **Finding:** Post-merge Security [#47482185233](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47482185233) failed the blocking `pnpm audit --audit-level high` because GHSA-w3gc-668g-rf8f affects the existing `foreground-child>cross-spawn@7.1.0` resolution. CodeQL succeeded.
- **Change:** update only the supported workspace override and lockfile resolution to `cross-spawn@7.1.2`; retain the other SEC-007 pins and blocking audit threshold.
- **Acceptance:** Regression test verifies override, lockfile package version and integrity and rejects 7.1.0; frozen install, the full PR CI and Security audit/CodeQL must pass on the exact final PR head.
- **Boundary:** No application runtime, schema/migration, production DB write, provider, secret or deployment change.

## APPROVAL-UI-006 — authenticated approval delegation dashboard management

- **Status:** Complete — PR [#115](https://github.com/armanpreet-singh/feature-flags-platform/pull/115) merged to `main` as `05bd877717a44518ffea252f32b6bcfb24164cf4` on 2026-12-05.
- **Final PR head:** `58e3f7058d4046bd6cc3493c4b362579f5ade05d`.
- **Validation:** Exact-head CI [#47485090548](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47485090548) passed all 60 steps; Security [#47485090523](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47485090523) passed audit and CodeQL. Post-merge CI [#47486900862](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47486900862) and Security [#47486900754](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47486900754) passed.
- Extends the existing owner-only approval policy form with `approvalDelegationEnabled`, submitting it with the existing quorum and expiry fields.
- Reuses the existing approval delegation API clients. Owners/admins create a grant by entering the email of an existing active organization member; the server resolves the email against the Better Auth active member list and passes only the resolved subject to the API. It does not create invitations or memberships.
- Adds tenant-scoped incoming/outgoing history; only the intended delegate sees accept/decline actions, and only the grantor or organization owner sees revoke. Revocation requires confirmation. API remains the final authorization boundary.
- A minimal server-side presentation helper removes raw grantor/delegate subjects, member emails and organization IDs from the rendered history. No member receives global `approval:decide` or `approval:read`.
- Permanent web `test:approvals` covers policy opt-in and validation, member email/duration bounds, server-side resolution, self-delegation rejection, error mapping, transitions, privacy and cache-revalidation failure isolation.
- **Review automation:** Robin's AI Review did not perform a review because the filtered diff (107,642 characters) exceeded the configured 50,000-character single-shot limit. The cap was not raised; no review threads/findings were posted. This is advisory, separate from passing CI/Security.
- **Boundaries:** Dashboard/web only. No new API route, role/permission, schema/migration, invitation, notification, escalation, staged groups, conditional routing, production DB, provider, secret or deployment change.


## QA-001 — authenticated approval dashboard browser regression

- **Status:** Complete — PR [#116](https://github.com/armanpreet-singh/feature-flags-platform/pull/116) merged to `main` as `13dbec2cac4e378b8a08192cdd3f45638104e85c` on 2026-12-05. Implementation head `69d21cb2f4ab9702d12d98dd465970deb85ef14b` passed CI [#47490731249](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47490731249) and Security [#47490731314](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47490731314); post-merge main CI [#47491173360](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47491173360) and Security [#47491173349](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47491173349) passed.
- Add a dependency-free Chromium browser journey driven through Node.js' built-in WebSocket client and the Chrome DevTools Protocol. Use the Chrome binary already present on the GitHub-hosted Ubuntu runner; do not add Playwright, Selenium, browser packages or runtime dependencies.
- Exercise a fresh browser's signed-out redirect from `/dashboard/approvals`, owner and secondary-admin registration, explicit owner sign-in, protected profile, organization creation/activation, owner policy rendering and delegation opt-in. Register the second account through the UI and seed its admin membership only in disposable CI PostgreSQL so policy quorum prerequisites are satisfied.
- Run against the workflow's disposable PostgreSQL database, the real Next.js app and the real local API. Browser-test mode uses the Next.js development server only so the server-side web client can reach the HTTP API over loopback; production build and Docker-container smoke remain separately verified in the same workflow.
- Keep email delivery in stub mode; the admin membership seed is confined to disposable CI PostgreSQL. The browser journey creates no invitations or delegation grants and sends no email. No production database, Neon, provider, secret or deployment changes.
- **Acceptance:** Full CI including this browser journey and the existing auth-flow integration, plus Security, must pass on the exact final PR head. This focused Chromium journey is not multi-browser certification or full workflow coverage.


## QA-002 — authenticated approval policy owner/admin role-denial browser regression

- **Status:** Complete — PR [#117](https://github.com/armanpreet-singh/feature-flags-platform/pull/117) merged to `main` as `c639ff7aad025985c78d1abb0520bc0f0a5dd3cf` on 2026-12-05.
- **Final PR head:** `96bf466af505a3dd285390cc42351424b25c4367`. Exact-head CI [#47493667516](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47493667516) and Security [#47493667506](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47493667506) passed. Post-merge Security [#47494226193](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494226193) passed; post-merge main CI [#47494226222](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494226222) passed all 59 steps.
- Extends QA-001's dependency-free Chromium journey with a second, UI-registered account seeded as an organization admin only in disposable CI PostgreSQL. The admin signs in, activates the same organization and opens the approval dashboard.
- Verifies the admin can reach the approval inbox and permitted delegation controls while the owner-only policy panel, form and opt-in checkbox are absent. The dashboard now fetches and renders owner policy management only for a verified owner role; API authorization remains authoritative.
- No product role/permission or endpoint/schema changes, invitation, real email, production DB write/migration, provider/secret change or deployment.

## QA-003 — approval request lifecycle browser regression

- **Status:** Complete — PR [#118](https://github.com/armanpreet-singh/feature-flags-platform/pull/118) merged to `main` as `34e620918b6bcf4a9ed0f6664058d9ae4e27f614` on 2026-12-05.
- **Final PR head:** `7f3fc5ce30a8633e1ca692b1c578c0c5a50f093a`. Exact-head CI [#47494945352](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494945352) passed all 60 steps and Security [#47494945298](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47494945298) passed dependency audit/CodeQL. Post-merge main CI [#47495985887](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47495985887) and Security [#47495985860](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47495985860) passed.
- The owner submits an enable proposal through the real dashboard, cancels it as the requester and verifies Cancelled history while the persisted configuration stays disabled.
- Cancellation releases the pending-target slot; the owner submits a replacement proposal and a separate organization admin approves it through the real inbox. The persisted configuration changes only after approval commits.
- Retains the QA-002 owner/admin policy-boundary assertions. Project/flag/environment fixtures and account/membership seeds remain isolated to disposable CI PostgreSQL; email remains stubbed. No new dependencies, product permissions, endpoints, schema, provider, secret or deployment changes.

## QA-004 — project and feature-flag browser lifecycle regression

- **Status:** Complete — PR [#119](https://github.com/armanpreet-singh/feature-flags-platform/pull/119) merged to `main` as `02095d601b3dc5ba41bd0b046ef6f31ab3e0587e` on 2026-12-05.
- **Final PR head:** `2536523509707cd651395646cf241233802fbe92`. Exact-head CI [#47497553409](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47497553409) passed all 60 steps, Security [#47497553344](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47497553344) passed audit/CodeQL, and Robin [#47497553668](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47497553668) reported no issues. post-merge main CI [#47498235331](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47498235331) passed all 60 steps and Security [#47498235429](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47498235429) passed audit/CodeQL.
- The dependency-free Chromium journey creates a project and flag through the actual dashboard, edits flag name/description, archives via explicit confirmation, and verifies active-list removal with retained row/key/archive timestamp.
- A subsequent create attempt with the archived key is rejected by the existing project-scoped uniqueness constraint. Project/flag rows tested in this flow are created only through the UI and are read back from disposable CI PostgreSQL.
- No product logic, API, permission, schema/migration, new browser framework, provider, secret, production database or deployment change.

## QA-005 — repository JavaScript/TypeScript lint baseline

- **Status:** Complete — PR [#120](https://github.com/armanpreet-singh/feature-flags-platform/pull/120) merged to `main` as `7476d47cdd8d41be7f0221c898709944ed79b3b4` on 2026-12-05. Final-head CI [#47500665131](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47500665131) passed all 62 steps; Security [#47500665124](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47500665124) passed dependency audit/CodeQL; post-merge main CI [#47501630451](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47501630451) passed all 62 steps and Security [#47501630418](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47501630418) passed.
- Add a single repository-wide Biome linter baseline, pinned to CLI version `2.6.10`, and expose it through root `pnpm lint`. Lint JavaScript/TypeScript source files across the workspace and repository tooling.
- Keep this chunk lint-only: disable Biome formatting so it does not rewrite existing source or establish a new formatting standard. Respect `.gitignore` for generated output and dependency trees.
- Use the recommended Biome preset with two documented exceptions: control-character regexes are intentionally used to reject invalid input and therefore disable `suspicious/noControlCharactersInRegex`; local React hook components in tests are annotated to suppress `noComponentHookFactories` because they close over per-test state. The effect's dependency check documents use of canonical context fingerprints rather than object-reference identity.
- Correct the concrete blocking diagnostics found in the baseline: explicit JOSE header type, React effect identity dependencies, semantic named dashboard wrappers, and safe load-test error/fixture cleanup. Existing style diagnostics remain warning-level; no automatic fixes or mass-formatting are run.
- Run lint as a blocking step in the primary GitHub Actions CI workflow for pull requests and pushes to `main`; add a Node built-in contract test to prevent the script, configuration or CI gate from silently drifting.
- **Tooling choice:** Use `pnpm dlx @biomejs/biome@2.6.10` with an exact version in the root script. This avoids a workspace runtime dependency and avoids modifying the committed pnpm lockfile for this CLI-only increment.
- **Boundaries:** No application/product logic changes, formatter rollout, mass-formatting, runtime dependency changes, production database operations, providers/secrets or deployment changes. Multi-browser certification remains a separate quality increment.
- **Acceptance:** Passed on PR #120 final head and again after merge on `main`. Lint has zero blocking errors; 112 existing warning-level diagnostics remain advisory.

## QA-006 — cross-browser authenticated-entry smoke

- **Status:** Complete — PR [#121](https://github.com/armanpreet-singh/feature-flags-platform/pull/121) merged to `main` as `6d2a7ea2ee282755edcbf6142109d588242a3add` on 2026-12-05.
- **Final PR head:** `be4ae919430245fbdf2858027a0bbb9a00990551`. Final-head CI [#47504819579](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47504819579) and Security [#47504819552](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47504819552) passed. Post-merge Security [#47505528551](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47505528551) passed. Post-merge CI [#47505528514](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47505528514) passed on its second attempt; the first attempt exposed a teardown-order failure in the existing environment lifecycle integration test, and the targeted retry passed the full job.
- Playwright CLI/library `1.65.2` is installed only in CI and exercises Chromium, Firefox and WebKit in fresh contexts. Each engine checks the signed-out approval-route redirect/callback, registration, explicit sign-in and authenticated profile rendering.
- The existing dependency-free Chromium CDP approval/project/flag lifecycle journey remains unchanged. No workspace dependency or pnpm lockfile update was introduced.
- **Boundaries:** No product/API/permission/schema changes, production/Neon database writes or migrations, live email, provider/secret changes or deployments.

## QA-007 — cross-browser approval-policy owner/admin authorization smoke

- **Status:** Complete — PR [#122](https://github.com/armanpreet-singh/feature-flags-platform/pull/122) merged to `main` on 2026-12-05 as `7f22f2bc8bf1bfa868256ab42a2c960024c85db7`.
- **Final PR head:** `da6a39998f06dd1ff82e4d5a88d9a002f7bb9b20`. Exact-head CI [#47511742186](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47511742186) passed all 64 workflow steps; Security [#47511742154](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47511742154) passed dependency audit and CodeQL. Post-merge CI [#47512452379](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47512452379) and Security [#47512452332](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47512452332) passed.
- Extend the pinned Playwright CI lane to cover the approval-policy role boundary in fresh Chromium, Firefox and WebKit contexts. Register one owner/admin pair and create a single organization through the real UI; seed only the admin membership in disposable CI PostgreSQL. Retain that tenant for the full smoke run, then use fresh contexts in each engine to sign in as owner and admin and activate the same organization independently.
- Verify the owner sees and can save the owner-only approval policy controls. After switching to the admin session, verify approval requests/inbox/delegation management remain available while the policy panel, form and delegation opt-in are absent.
- Derive the admin's Better Auth JWT from the authenticated local session in the test harness. The admin must be allowed to read the policy API, receive HTTP 403 for a direct policy PATCH, and leave the persisted quorum/expiry/delegation values unchanged.
- **Boundaries:** Test harness, CI wiring and QA documentation only. No new product permissions/routes, application behavior, schema/migration, production/Neon database operation, live email, provider/secret change or deployment. The long Chromium lifecycle regression remains intact.
- **Acceptance:** All three engine journeys and the wiring contract pass; full CI and Security audit/CodeQL pass on the exact final PR head. Leave the PR open for review.


## QA-008 — cross-browser approval request lifecycle smoke

- **Status:** Complete — PR [#123](https://github.com/armanpreet-singh/feature-flags-platform/pull/123) merged to `main` on 2026-12-05 as `98589a7aedf7115352203f6aa72584f709ab2552`.
- **Final PR head:** `61f51f109658ad8db2d4000c64532c149d2f67e5`. Exact-head CI [#47517407057](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47517407057) passed all 65 steps; Security [#47517407066](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47517407066) passed dependency audit and CodeQL. Post-merge Security [#47518374435](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47518374435) passed; post-merge CI [#47518374378](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47518374378) was in progress at the next-chunk handoff.
- Across Chromium, Firefox and WebKit, the owner submits an enable proposal; pending leaves the configuration disabled; requester cancellation records no decision and leaves configuration disabled; a replacement proposal is approved by a distinct admin and applies only after one persisted admin decision.
- Preserves the QA-001–QA-007 Chromium and cross-browser journeys. The smoke uses pinned Playwright 1.65.2, loopback app/API origins, disposable CI PostgreSQL and stub email.
- **Boundaries:** No product permission/route/schema/migration or workspace runtime dependency changes. No Neon/production DB operation, live email, provider/secret change or deployment.

## QA-009 — cross-browser project and feature-flag lifecycle smoke

- **Status:** Complete — PR [#124](https://github.com/armanpreet-singh/feature-flags-platform/pull/124) merged to `main` on 2026-12-05 as `7817ee04d7a0ae5f144dd9be7d11fef8a4e43266`.
- **Final PR head:** `d8d866f6afda59363fc8883657cef9c1d76b31ca`. Exact-head CI [#47519669282](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47519669282) passed all 65 steps; Security [#47519669280](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47519669280) passed dependency audit and CodeQL.
- Chromium, Firefox and WebKit each created a project and feature flag through the authenticated dashboard; updated flag metadata; archived the flag; verified the retained archive timestamp; and confirmed archived-key reuse was rejected without creating a duplicate row.
- The deeper QA-004 Chromium journey and QA-006–QA-008 browser suites remain intact. No product routes/permissions/application behavior/schema/migrations/runtime dependencies changed. Test data stayed in disposable CI PostgreSQL; browser/API origins stayed on loopback and email remained stubbed.

## Completed chunk — QA-010 cross-browser approval delegation lifecycle smoke

- **PR:** [#125](https://github.com/armanpreet-singh/feature-flags-platform/pull/125), merged to `main` on 2026-12-05 as `7c702d4dcf0758746ee8b83a36ceb71d056db779`.
- **Base:** `main` at QA-009 merge `7817ee04d7a0ae5f144dd9be7d11fef8a4e43266`.
- **Final PR head:** `3b10a632630c684c0e76b9c6bacc9abbf76dbe36`.
- **Validation:** Exact-head CI [#641](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47525635958) passed all 65 steps; Security [#214](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47525635988) passed dependency audit and CodeQL.
- **Coverage:** Chromium, Firefox and WebKit each exercised owner-created pending delegation, intended-admin acceptance, owner revocation, persisted lifecycle state and audit actor. Earlier authenticated-entry, policy-boundary, approval-request and project/flag journeys remain in the same CI lane.
- **Review follow-up:** Extracted the shared delegation-row query; closed browser and pool resources independently; attempted all engines and aggregated failures; added a trailing roadmap newline. Ported PR #127's real browser mouse-input checkbox interaction and contract into #125. All three review threads were resolved.
- **Boundaries:** Test harness, CI and documentation only. No product behavior/permission/schema/migration/runtime dependency, Neon/production DB action, live email, provider/secret change or deployment.

## QA-011 — cross-browser approval delegation decline and expiry lifecycle smoke

- **Status:** Complete — PR [#128](https://github.com/armanpreet-singh/feature-flags-platform/pull/128) merged to `main` on 2026-12-05 as `e9b3aa9c8f693b1396f19208d040ba7013bb2a3c`.
- **Final PR head:** `ddcc8a09edb6030be73c93b78821d16065d2c1ff`.
- **Validation:** Exact-head CI [#47542258376](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47542258376) passed all 65 steps; Security [#47542258367](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47542258367) passed dependency audit and CodeQL. Post-merge main CI [#47543515091](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47543515091) passed all 65 steps; Security [#47543515103](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47543515103) passed both audit and CodeQL.
- Across Chromium, Firefox and WebKit, verify pending → accepted → revoked, pending → declined and expired → replacement → revoked. Assert persisted states/timestamps, UI action availability, grant-slot reuse and user/service audit attribution.
- **Reliability corrections:** Isolate per-engine owner/admin principals to avoid shared approval-read rate-limit coupling. Seed each disposable organization and its two roles in one PostgreSQL transaction using a single checked-out client, avoiding unrelated organization-create UI flakiness. Browser sign-in, active-organization selection, policy changes and every delegation transition remain real UI/API journeys.
- **Boundaries:** Test harness, source contract and QA documentation only. No product runtime/permission/route/schema/migration/dependency changes. Disposable CI PostgreSQL, loopback app/API and stub email only; no Neon/production DB operation, live email, provider/secret change or deployment.

## QA-012 — cross-browser approval request rejection lifecycle smoke

- **Status:** Complete — PR [#129](https://github.com/armanpreet-singh/feature-flags-platform/pull/129) merged to main on 2026-12-06 as `5333705c703306653250c6f63ea51003f399992d`.
- **Final PR head:** `4bb9d783b7706094582ceeef6a5cc380a25927ba`.
- **Validation:** Exact-head CI [#673](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47611817656) passed all 61 steps; Security [#246](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47611817616) passed dependency audit and CodeQL. Post-merge main CI [#674](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47612942976) and Security [#247](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47612943007) both passed.
- Across Chromium, Firefox and WebKit, preserve submit → requester cancellation → replacement submission → distinct-admin approval, then submit a second disable proposal and reject it through the dashboard. Verify the pending and rejected states, decision timestamp and admin actor, one rejected decision, one `approval.rejected` audit event, terminal controls absent, rejected-filter link and unchanged enabled configuration.
- **Boundaries:** Browser test runner, source/wiring contract and QA docs only. No product runtime/permission/route/schema/migration/dependency changes. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployment.

## QA-013 — cross-browser two-admin approval quorum lifecycle smoke

- **Status:** Complete — PR [#130](https://github.com/armanpreet-singh/feature-flags-platform/pull/130) merged to main on 2026-12-06 as `9125818eca78d742b03a49bb313af380eff59c91`.
- **Final PR head:** `e36b4bbfc3ad8aff25a68aeed29d9e19b482dd67`.
- **Validation:** Exact-head CI [#676](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47613668113) passed; Security [#249](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47613668176) passed dependency audit and CodeQL; Robin [#176](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47613668327) passed. No inline review threads remained unresolved. Post-merge main CI [run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47615722656) was still at browser smoke step 50 at QA-014 kickoff; post-merge Security [run](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47615722652) passed.
- In Chromium, Firefox and WebKit, the owner submitted an enabled-to-disabled proposal with quorum two; the first distinct admin vote left it pending at 1 of 2. Reducing future policy did not change the existing quorum/voter snapshot/first vote; the second distinct admin approved, and only then did the active configuration change.
- **Boundaries:** Browser runner, smoke wiring, source/wiring contract and QA docs only. No product runtime/permission/route/schema/migration/runtime dependency changes. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.

## QA-014 — cross-browser approval-request expiry lifecycle smoke

- **Status:** Complete — PR [#132](https://github.com/armanpreet-singh/feature-flags-platform/pull/132) merged to `main` on 2026-12-06 as `c6a3e6fae2270054fb574e32812892b90b5a2dff`.
- **Base:** QA-013 main merge `9125818eca78d742b03a49bb313af380eff59c91`; final PR head `7bbd82e842ebc30e40b01cbb87e97b1bd453833d`.
- **Validation:** Exact-head CI [#694](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47628045225), Security [#267](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47628045255) and Robin [#193](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47628045786) passed; all 11 inline review threads were resolved. Post-merge main CI [#695](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47629157779) and Security [#268](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47629157719) passed on merge commit.
- Chromium, Firefox and WebKit submit a two-admin request, persist the first vote, age only the disposable CI request deadline while preserving the database creation-time constraint, and wait for the real API scheduler to persist `expired`. The dashboard Expired filter verifies the retained quorum/voter snapshot and vote, service-attributed expiry audit, hidden terminal actions and unchanged configuration.
- **Boundaries:** Browser runner, source/wiring contract and QA docs only. No API runtime/permissions/routes/schema/migrations/dependencies. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.


## Completed chunk — QA-015 cross-browser delegated approval vote and actor-attribution smoke

- **PR:** [#134](https://github.com/armanpreet-singh/feature-flags-platform/pull/134), merged to `main` on 2026-12-06 as `791afb51b29863c95801d7334ba92a7cab0f4018`.
- **Base:** QA-014 merge `c6a3e6fae2270054fb574e32812892b90b5a2dff`; final PR head `df471442e1560b62e75bf9ab666c80f2ac685288`.
- **Validation:** Exact-head CI [#703](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47633189998) and Security [#275](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47633190030) passed. Post-merge CI [#705](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47634189032) passed all 65 steps; Security [#278](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47634189110) passed dependency audit and CodeQL. All 20 inline review threads were resolved. Robin [#202](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47633190250) did not complete because the review provider hit its 8,192-token output ceiling; it posted no new findings.
- **Coverage:** Chromium, Firefox and WebKit verify a pending grant cannot affect an existing request, acceptance applies only to future requests, the accepted delegate casts a real dashboard vote, the request stays pending at 1 of 2, the actual delegate subject and delegation context are persisted/audited, and a distinct grantor vote completes quorum before the proposed configuration applies.
- **Boundaries:** Browser runner, existing source/wiring contract, CI lint input and QA docs only. No product runtime/permissions/routes/schema/migration/runtime dependency changes. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.

## Completed chunk — QA-016 cross-browser live revocation of an uncast delegated vote

- **PR:** [#135](https://github.com/armanpreet-singh/feature-flags-platform/pull/135), merged to `main` on 2026-12-06 as `b03e8cc931897f7e47f1713d321b0fda010482aa`.
- **Base:** QA-015 merge `791afb51b29863c95801d7334ba92a7cab0f4018`; final PR head `219801c6eab9f1ff489f10a74ea6282492422f11`.
- **Validation:** Exact-head CI [#717](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47642211817) passed all 65 steps. Security [#290](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47642211824) passed dependency audit and CodeQL. Post-merge Security [#291](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47643601130) passed; post-merge main CI [#718](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47643601160) was still running at QA-017 kickoff. All 7 inline review threads were resolved. Robin [#216](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47642212040) could not complete because its provider exhausted the 8,192-token output budget and returned no review findings.
- **Coverage:** Chromium, Firefox and WebKit verify an accepted grant revoked before a delegated vote immediately blocks that uncast vote, preserves the original request-time voter snapshot, and allows the two remaining eligible direct approvers to complete quorum before configuration changes.
- **Boundaries:** Browser runner, source/wiring contract and QA documentation only. No product runtime, API, permissions, routes, schema/migrations or runtime dependencies. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.

## Completed chunk — QA-017 cross-browser preservation of committed delegated votes after revocation

- **PR:** [#136](https://github.com/armanpreet-singh/feature-flags-platform/pull/136), merged to `main` on 2026-12-06 as `7592d68027f9b7353958b8857d1db3e923c6e042`.
- **Base:** QA-016 merge `b03e8cc931897f7e47f1713d321b0fda010482aa`; final PR head `ed80ef0dbaf02a93fc86517d6e95d83f20b44194`.
- **Validation:** Exact-head CI [#722](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47644111127) passed; Security [#295](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47644111147) passed dependency audit and CodeQL; Robin [#221](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47644111234) reported no issues. All 5 inline review threads were resolved. Post-merge Security [#296](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47645483749) passed; post-merge main CI [#723](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47645483728) was still running at QA-018 kickoff.
- **Coverage:** Chromium, Firefox and WebKit verify that revoking a grant does not delete or rewrite a previously committed delegated decision, its original request-time voter snapshot, actor/delegator audit attribution or already-applied configuration. The QA-016 uncast-vote denial remains intact.
- **Boundaries:** Existing browser runner, source/wiring contract and QA documentation only. No product runtime, API, permissions, routes, schema/migrations or dependencies. Loopback app/API, disposable CI PostgreSQL and stub email only; no Neon/production DB writes or migrations, live email, provider/secret changes or deployments.


## QA-018 completion — cross-browser denial of delegated votes after grant expiry (PR #137 merged)

- **Status:** Complete — PR [#137](https://github.com/armanpreet-singh/feature-flags-platform/pull/137) merged to `main` on 2026-12-06 as `b5aea6c39dddecb88a4b7905e251843170940798`; final PR head `9b0f99edc586bc8f5bc7a34e48ec44cf7157defd`.
- **Validation:** Exact-head CI [#47682578642](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47682578642), Security [#47682578701](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47682578701) and Robin [#47682579206](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47682579206) passed. All 18 inline review threads were resolved.
- **Coverage:** Chromium, Firefox and WebKit create and accept a delegation, snapshot the delegate into a pending two-approval request, and prove that database-clock expiry blocks an already-rendered but uncast delegate vote before lazy expiry updates the grant status. The request and voter snapshot remain unchanged, no vote/decision is recorded, configuration is not applied, one service-attributed expiry audit is written, and the owner plus a second admin can still complete the original quorum.
- **Boundaries:** Cross-browser runner, source/wiring contract and QA documentation only. Expiry acceleration is limited to disposable CI PostgreSQL. No product runtime, permissions, routes, schema/migrations, dependencies, Neon/production DB writes, live email, provider/secret changes or deployments.

## Approval dashboard read-rate-limit isolation — PR #139 merged

- **Status:** Complete — PR [#139](https://github.com/armanpreet-singh/feature-flags-platform/pull/139) merged on 2026-12-07 as `7ac494c2946a46270bdeb086fdc2bea57f78da50`; final PR head `e394f12e66f86ef3b83cbf8a2331b06abfd2e6fa`.
- **Change:** Give the approval inbox, approval-policy read and delegation-list read separate management-principal rate-limit scopes. Each endpoint retains its 60-request/60-second budget; exhausting one does not consume either of the other two budgets. Authorization guards and vote/delegation semantics are unchanged.
- **Validation:** Exact-head CI [#47814426796](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47814426796), Security [#47814426844](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47814426844) and Robin [#47814427257](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47814427257) passed. All 26 inline review threads were resolved. Post-merge Security [#47816930629](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47816930629) passed; post-merge main CI [#47816930458](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47816930458) was still running at this update.
- **Boundaries:** API rate-limit policy wiring and regression tests only. No schema/migration, authorization change, dependency, production resource, secret, domain, deployment or live email change.

## DOCS-001 completion — merged QA-018 and approval read-rate-limit closeout (PR #140)

- **Status:** Complete — PR [#140](https://github.com/armanpreet-singh/feature-flags-platform/pull/140) merged to `main` as `20cab0abe810c2409a56eea549beb9786b9b0856`.
- **Change:** Reconciled the roadmap, handoff and known-issues register with merged PRs #137 and #139. The 12 production readiness gates remain open and production remains BLOCKED.
- **Validation:** Exact-head CI [#47818787855](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47818787855), Security [#47818787879](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47818787879) and Robin [#47818788221](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47818788221) succeeded.

## GAP-013 completion — configure the development dashboard API origin

- **Status:** Complete for development only — `FEATURE_FLAGS_API_URL` is present on Render's `feature-flags-web-dev-qskg` service and points to the API's HTTPS origin.
- **Deployment:** Render deploy `dep-dcbaioou01pc73fou4j0` reached `live` on 2026-12-07. The build completed successfully and the replacement Next.js process logged `Ready`.
- **Boundary:** This is development-only service configuration. No production service, credential, domain, database, migration, or production-readiness gate was changed. An independent public HTTP/browser smoke check was not completed.

## QA-019 completion — cross-browser operator-only operations dashboard access denial (PR #142 merged)

- **Status:** Complete — PR [#142](https://github.com/armanpreet-singh/feature-flags-platform/pull/142) merged to `main` as `841a06c00cd7e8fcfe7854f1ff401ec8d7ce10ad`.
- **Branch / final PR head:** `test/qa-019-operations-dashboard-access`, `0369f54cb6a0240c2a9abb3cefd4c05f39a6e476`.
- **Validation:** Exact-head CI [#47829707468](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47829707468), Security [#47829707476](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47829707476) and Robin [#47829708008](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47829708008) succeeded; no inline review threads remained. Post-merge main CI [#47832536648](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47832536648) and Security [#47832536800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47832536800) also succeeded.
- **Coverage:** Chromium, Firefox and WebKit verify anonymous `/operations` visits preserve the sign-in callback and authenticated non-operators receive HTTP 404 without operations content. CI supplies a malformed operator allowlist; the source contract verifies authorization precedes health and metrics probes.
- **Boundaries:** Disposable CI identity/database and malformed non-production allowlist only. No production/operator credential, runtime authorization change, provider configuration, migration or deployment.

## QA-020 completion — operations snapshot upstream boundary tests (PR #143 merged)

- **Branch / PR:** `test/qa-020-operations-snapshot-boundaries`, PR [#143](https://github.com/armanpreet-singh/feature-flags-platform/pull/143), merged to `main` on 2026-12-07 as `0b5cdc29c84e36cdd56efc00974ac1d0b4ec4717`; final PR head `74e7ee243fb05277288d1ae56292a581dc0088d2`.
- **Validation:** Exact-head CI [#47850613722](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47850613722) and Security [#47850613713](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47850613713) passed. Five inline review threads were resolved. Robin [#47850614112](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47850614112) did not complete because the provider exhausted its output budget; no review text was returned. Post-merge main CI [#47854422814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47854422814) and Security [#47854422580](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47854422580) passed.
- **Coverage:** Extracted the operations snapshot loader behind an injectable data module while retaining the `server-only` facade. Deterministic tests cover invalid API origins, scrape-token isolation, metrics status mapping, response byte/line limits and independent health/metrics transport failures. Oversized metrics bodies are cancelled while streaming at the 512 KiB ceiling. The same PR added an explicit auth-form hydration marker and made both browser smoke harnesses wait for React hydration before form submission, addressing the WebKit CI race.
- **Boundaries:** Fake fetch responses, fixed test inputs and disposable CI browser identities only. No production/development provider calls, credentials, schema/migration, permission changes or deployments.


## QA-021 completion — allowlisted operator operations dashboard positive-path smoke (PR #144 merged)

- Branch / PR: test/qa-021-operations-dashboard-operator-access, [PR #144](https://github.com/armanpreet-singh/feature-flags-platform/pull/144), merged to main on 2026-12-08 as 9a004800609e0901e0737e3a5cb94e3888b20102; final PR head 556c661931536d6377ee5c0edc5abb60d6873640.
- Validation: Exact-head CI [#48061174607](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48061174607) and Security [#48061174576](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48061174576) passed. All six inline review threads were resolved. Robin [#48061175938](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48061175938) failed after the review provider returned no review text. Post-merge CI [#48064061329](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48064061329) and Security [#48064061414](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48064061414) both passed.
- Coverage: A disposable loopback Better Auth operator identity is allowlisted by its exact server-side user ID. Chromium, Firefox and WebKit each complete sign-in and verify /operations returns HTTP 200 with healthy liveness/readiness, the explicit not-configured metrics state and safe empty-metrics copy. CI also preserves QA-019's anonymous/non-operator denial checks.
- Boundaries: Loopback-only disposable CI identity, API, web server and PostgreSQL. No real operator identity, external provider request, production/development secret, runtime permission, schema/migration, deployment or email delivery. The WebKit exception remains limited to two exact Next.js development diagnostics; all other uncaught page errors remain fatal.

## Completed chunk — QA-022 configured metrics rendering and scrape-credential isolation

- **PR:** [#145](https://github.com/armanpreet-singh/feature-flags-platform/pull/145), merged to `main` on 2026-12-08 as `25269b1f65e24080e2418f5b9dcdbef8d0b509ad`.
- **Final PR head:** `4c17c81036df66f720dcd49bbf49ffe17177e0c2`.
- **Validation:** Exact-head CI [#48074987800](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48074987800) passed. Security [#48074987765](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48074987765) passed dependency audit and CodeQL. All 10 inline review threads were resolved. Robin [#48074988335](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48074988335) did not complete: the provider returned empty content after five attempts. Post-merge Security [#48078842059](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48078842059) passed; post-merge main CI [#48078842030](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48078842030) was still running when this closeout was prepared.
- **Coverage:** Chromium, Firefox and WebKit verify the configured-metrics dashboard state, all five aggregate fields and a non-zero request total. Browser-visible HTML/text contain no scrape token, bearer material or raw Prometheus exposition, and the browser makes no `/metrics` request. The prior unconfigured-metrics journey remains in place.
- **Credential boundary:** The API receives the CI-only bearer token for the protected metrics endpoint. The configured Next.js process receives only the separate server-side scrape token; the unconfigured process receives neither token. No production or development credential was used.
- **Boundaries:** Browser smoke, CI wiring, structural contract and QA documentation only. No product runtime/permission/route/schema/migration/dependency change, external scraper, provider/secret change, Neon/production DB operation or deployment.

## Completed chunk — DOCS-002 QA-022 merged-work closeout (PR #146 merged)

- **PR:** [#146](https://github.com/armanpreet-singh/feature-flags-platform/pull/146), merged to `main` on 2026-12-08 as `358cd4559edd2bb29e4e0f117940562351faf34a`.
- **Final PR head:** `951ff921ea4e92bfe84a23d7045eea57bba36840`.
- **Validation:** Exact-head CI [#48079617046](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48079617046), Security [#48079619552](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48079619552) and Robin [#48079617761](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48079617761) passed. No unresolved inline review threads. Post-merge Security [#48084691641](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48084691641) passed; post-merge main CI [#48084691277](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48084691277) is still in progress at this update.
- **Change:** Reconciled roadmap, development handoff and known-issues status with QA-022 / PR #145, including exact-head and post-merge evidence and the external Robin provider-output limitation.
- **Boundary:** Documentation only. Production remains BLOCKED with all 12 production gates open.

## Completed chunk — GAP-006 Protect main ruleset read-back and approval-policy smoke stabilization (PR #147 merged)

- **Branch / PR:** `docs/gap-006-main-ruleset-readback`, [PR #147](https://github.com/armanpreet-singh/feature-flags-platform/pull/147), merged to `main` on 2026-12-08 as `68a63e3d836e12a02202dcc220a58fd2ed484a20`.
- **Baseline / final head:** Baseline `358cd4559edd2bb29e4e0f117940562351faf34a`; final PR head `41a296ad469adda5904aa4c0c9e960c49436f09d`.
- **Validation:** Exact-head CI [#48100196888](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48100196888) and Security [#48100196814](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48100196814) passed. The single inline review thread was resolved. Robin AI Review [#48100197197](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48100197197) failed because its LLM provider returned empty content after five attempts; it emitted no review text. Post-merge Security [#48103692457](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48103692457) passed; post-merge main CI [#48103692476](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48103692476) was still in progress at this close-out.
- **Verified ruleset:** Repository ruleset `Protect main` (ID `27913437`) is active for the default branch. It blocks branch deletion and non-fast-forward updates, requires pull requests and review-thread resolution, dismisses stale reviews, allows only merge commits, and strictly requires CI context `Verify workspace and local infrastructure config`. The PR rule enables extra approval for unattributed changes. No bypass actors are configured and the authenticated user cannot bypass the ruleset.
- **Policy gaps retained:** The ruleset requires zero approving reviews, does not require Code Owner review or approval of the last push, and does not require Security scanning as a status check. The branch-protection REST endpoint returned 403 to this integration; the ruleset endpoint provided the verified read-back.
- **Change / boundary:** Documented the ruleset without changing repository protection. The same PR corrected the WebKit approval-policy smoke's bounded sign-in flow and strengthened its structural regression contract. No product runtime, authorization, schema/migration, dependency, provider-secret or deployment change was made.
- **Next owner decision:** Decide whether to require at least one independent approval, Code Owner review/approval of the last push, and Security scanning as a required check. No enforcement change is authorized by this read-back; keep existing protections until an owner decision is recorded. Production remains BLOCKED with all 12 release gates open.



## Completed chunk — ORG-009 pending invitation administration and hardening (PRs #152, #162 and #163 merged)

- **Permission model:** The server-side organization page uses Better Auth's canonical organization permissions. The email-bearing invitation projection is available only after `invitation:create`; cancel-only users receive a redacted projection, and roles with neither capability receive no invitation rows. Permission and query failures fail closed.
- **Bounded access path:** Pending-invitation reads are bounded and use `auth.invitation_org_status_created_id_idx` on `("organizationId", status, "createdAt" DESC, id DESC)`. The apply tool executes `CREATE INDEX CONCURRENTLY` outside the transactional constraints, serializes concurrent invocations with a session advisory lock, verifies catalog invariants, and repairs failed concurrent builds. The disposable-PostgreSQL integration exercises idempotency, simultaneous apply processes, invalid-index repair, wrong-definition rejection and the actual query plan.
- **Validation:** PR #162 merged as `9126e3310bcd1463e7d6b34754aa0799d4863a5c`; its exact-head CI [#48842061859](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48842061859) and Security [#48842061878](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48842061878) passed. PR #163 merged as `86693723ee66900a0f6599ba5bbcfd92ff3d2f80`; exact-head CI [#48951728857](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48951728857) and Security [#48951728869](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48951728869) passed. All 27 PR #163 review threads are resolved.
- **Boundaries:** No production or Neon migration, live email, provider credential, production deployment or runtime topology change.

## Completed chunk — ORG-010 safe resend and durable invitation outbox (PRs #159 and #160 merged)

- **Safe resend:** PR #159 adds the same-origin resend endpoint, canonical active-organization authorization, trusted-ingress token validation, strict bounded JSON parsing, pending/unexpired invitation checks, idempotency and fail-closed delivery behavior. Recipient and role remain unchanged.
- **Durability:** PR #160 replaces process-local generation receipts and quotas with PostgreSQL-backed claims/leases, provider-acceptance receipts, hashed quota windows, bounded retry/backoff and reconciliation after process restart. Provider I/O runs outside the invitation-row transaction; cancellation/acceptance races cannot resurrect an invitation. Independent Node processes exercise the shared database behavior.
- **Operations:** An aggregate outbox health report, bounded quota cleanup tooling and `docs/INVITATION_RESEND_OPERATIONS.md` are included. There is no autonomous delivery consumer; a later resend request drives lease reclamation/retry/reconciliation.
- **Validation:** PR #160 exact-head CI [#48752535608](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48752535608) and Security [#48752535728](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48752535728) passed.
- **Boundaries:** Resend remains disabled/fail-closed until a verified sender, protected credentials, trusted ingress and deployment topology are reviewed. No live email, provider secret, Neon/production migration or deployment occurred.

## Completed chunk — QA-023 cross-browser invitation resend verification (PR #161 merged)

- **Coverage:** The real loopback resend API and disposable PostgreSQL are exercised in Chromium, Firefox and WebKit with the deterministic CI-only mail stub. The browser sends only the invitation ID, duplicate clicks are suppressed, expired invitations have no resend action and are denied by the API, and the persisted expiry matches the response and survives a full refresh.
- **Safety/cleanup:** The journey requires an explicit disposable-database acknowledgement and loopback database URL, bounds fetch completion, continues across browser-engine failures and cleans up temporary invitations, organization, membership and owner identity.
- **Validation:** PR #161 merged as `6d151bd1ee9514a8ee93ec3ad17b16fc47c27ea9`. Exact-head CI [#48782803425](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48782803425) and Security [#48782803216](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/48782803216) passed. The Robin workflow did not complete successfully; all 15 inline review threads are resolved.
- **Boundaries:** Test-only change. No runtime behavior, migration, live email, provider secret, production database operation or deployment.

## GAP-006 owner-approved ruleset policy — enforcement pending

- **Policy decision:** The repository administrator approved the stronger `Protect main` policy on 2026-12-15.
- **Required changes:** Set required approving reviews to **1**; require approval of the most recent reviewable push; retain `Verify workspace and local infrastructure config` and add `Audit workspace dependencies` plus `CodeQL JavaScript and TypeScript` as required status checks.
- **Code-owner review:** Keep disabled until valid `CODEOWNERS` ownership is established.
- **Preserve existing protections:** stale-review dismissal, review-thread resolution, extra approval for unattributed changes, strict status-check enforcement, pull-request-only updates, deletion/non-fast-forward blocks, merge-only method and no bypass actors.
- **Current verified enforcement:** A fresh ruleset read-back on 2026-12-15 still shows **0** required approvals, last-push approval disabled, and only `Verify workspace and local infrastructure config` required. The approved policy is therefore **not yet enforced**.
- **Application boundary:** The connected GitHub integration supports ruleset reads but exposes no ruleset-write action. No live repository setting was changed. Apply the policy in [Protect main repository settings](https://github.com/armanpreet-singh/feature-flags-platform/rules/27913437), then perform a fresh ruleset read-back and record the resulting values before treating GAP-006 as complete.
- **Release boundary:** DEPLOY-006 remains **BLOCKED** with all 12 production gates open; this policy decision does not authorize production provisioning, migration or release.


## Completed chunk — QA-024 cross-browser pending-invitation cancellation lifecycle (PR #166 merged)

- **Branch / PR:** `test/qa-024-cross-browser-invitation-cancellation`, [PR #166](https://github.com/armanpreet-singh/feature-flags-platform/pull/166), merged to `main` as `8e8f5d63fcecf0af953525283b47c65e45c11fc3`. Final PR head: `d564ff4457a986e6754e29dc33eef316679d8bfa`.
- **Coverage:** Chromium, Firefox and WebKit exercise the loopback invitation manager's two-step cancellation flow. `Keep invitation` leaves the persisted invitation pending; `Confirm cancellation` persists status `canceled`; the canceled row remains absent after a full refresh; an unrelated pending invitation remains visible and actionable.
- **Safety:** A separate `QA_024_DISPOSABLE_DATABASE_ACK=true` gate complements QA-023's guard. The harness retains loopback PostgreSQL/web origins, deterministic stub email, exact-pinned Playwright and fixture cleanup. No runtime invitation behavior, permission, schema/migration, dependency, live email, provider secret, Neon/production database operation or deployment changed.
- **Validation:** Exact-head CI [#49574327765](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49574327765) and Security [#49574334077](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49574334077) passed. Post-merge `main` CI [#49579633145](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49579633145) and Security [#49579633299](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/49579633299) also passed. All 10 inline review threads were resolved. The Robin AI Review workflow ended in failure because its provider returned incomplete output; CI and Security were green independently.
