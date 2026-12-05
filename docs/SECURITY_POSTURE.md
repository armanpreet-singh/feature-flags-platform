# Security posture and residual risk register

Last reviewed: 2026-12-05  
Scope: repository-level security controls through SEC-008; the newly reported cross-spawn high-severity advisory is remediated and verified.

## Assessment boundary

The SEC review covers the application code and automated tests in this repository. It is not an external penetration test, a formal threat-model certification, a cloud-account review, or evidence that the platform is production-ready. No critical/high tenant-isolation or RBAC defect was identified in the bounded SEC-001 review; that result must not be generalized beyond the routes and trust boundaries recorded in DEC-077.

Behavior-level security tests are executed by the normal GitHub Actions workflow for both pull requests and pushes to `main`. The SEC-005 coverage-contract test pins the presence of key security test modules in their package scripts and their invocation by CI; it is a guard against accidental test-workflow drift, not a replacement for those tests.

## Verified controls

| Area | Current control and evidence |
|---|---|
| Management authentication | EdDSA JWT verification pins issuer, audience, required claims and a 15-minute maximum age. Only the verified subject becomes the application principal. See DEC-078 and `apps/api/tooling/auth-token-verifier.test.mjs`. |
| Tenant authorization | Organization routes declare operation-specific permissions and ordered bearer/membership guards. Services repeat canonical membership authorization and tenant-scoped predicates. Two-tenant integration coverage and route metadata/RBAC tests run in CI. See DEC-077. |
| SDK credentials | 256-bit random evaluation credentials; SHA-256 digests are persisted; raw values are issued once with `Cache-Control: no-store`. Environment scope comes from the validated credential, not caller selectors. |
| Transport | Remote SDK API origins require HTTPS; bearer-bearing SDK requests reject redirects. Management requests are server-side and uncached. |
| Abuse controls | Endpoint-specific fixed-window quotas use hashed identities, a bounded 10,000-bucket process-local map and 429/Retry-After responses. Existing analytics batch and SSE concurrency ceilings remain. |
| Input and failure handling | Strict service-level schemas and shared contracts reject invalid inputs. Fastify JSON body parsing is capped at 256 KiB. Malformed/oversized HTTP tests assert 400/413 responses do not echo marker values or credentials. |
| Mutation integrity | Reviewed Serializable writes retry only Prisma P2034 by replaying the whole transaction at most three times. Audit writes remain in the transaction; unique/domain failures are not retried; exhausted conflicts map to a sanitized 409. |
| SDK error handling | SDK tests cover redirect rejection, credential-safe typed errors, no parsing of HTTP error bodies, bounded retries, cancellation and terminal credential revocation behavior. |

## Residual risks and required follow-up

| Risk / boundary | Current status | Follow-up / decision gate |
|---|---|---|
| Distributed and pre-authentication abuse | **Open operational gap.** API quotas are process-local, reset on restart and multiply across replicas. Guards run after successful authentication, so invalid bearer traffic and public Better Auth sign-in endpoints are outside these budgets. Fixed windows can burst at boundaries. | Before relying on quotas across multiple public API replicas, add a shared gateway/distributed limiter. Add pre-authentication protections at the ingress/auth edge, with an explicitly configured trusted-proxy boundary. |
| Evaluation credential lifecycle | **Open product/security gap.** Evaluation credentials have no automatic expiry or scheduled rotation. Rotation is manual: issue replacement, deploy it to consumers, then revoke the old credential. | Define expiry/rotation and operator UX before the platform requires automated lifecycle governance. Continue treating issued tokens as secrets and never log or re-display them. |
| Management session revocation | **Bounded residual.** JWT verification is stateless with respect to Better Auth session revocation; an already-issued management JWT may remain valid until its 15-minute expiry. | Revisit revocation/version checks if immediate session termination becomes a requirement. |
| Revocation propagation to cached SDK results | **Bounded residual.** Active SSE streams revalidate credentials on a 30-second cadence. Without an active stream, a cached evaluation may remain available until its 30-second TTL expires. | Revisit the freshness window if the product requires a shorter revocation-to-cache-invalidation bound. |
| Trusted internal service contracts | **Ongoing engineering boundary.** Some internal provider/service methods accept environment IDs that are expected to have been resolved by trusted application code; they are not direct HTTP authorization entrypoints. | Every new HTTP route must have route metadata coverage, authenticate before membership checks, derive environment scope from the credential guard where applicable, and call the service authorization boundary. |
| External security validation | **Not performed.** CodeQL static analysis and dependency advisory checks now run in CI, but they do not establish resistance to infrastructure, runtime, dependency-chain or novel application attacks and are not a penetration test. | Conduct independent penetration testing and a deployment threat review before making a production-security assurance claim. Consider DAST and secret scanning as separately scoped controls. |
| Audit retention and governance | **Not defined in the audit slices.** Audit retrieval is tenant-scoped, but retention, deletion, export, legal hold and operational access governance are separate policy concerns. | Define retention and access governance before adopting long-lived audit history or bulk export. |
| Bounded JSON request size | **Intentional product constraint.** JSON bodies above 256 KiB are rejected. | Any future bulk-ingestion API needs its own bounded batch/stream contract; do not raise the global limit without route-specific review. |
| Infrastructure and operations | **Outside this repository-level review.** Runtime edge/TLS configuration, secret-manager policy, database backup/restore, network isolation, alerting and incident response have not been validated by the SEC CI suite. | Verify these in the deployment-readiness and operations workstreams before production exposure. |

## Automated analysis baseline (SEC-006 / SEC-007 / SEC-008)

- CodeQL analyzes JavaScript/TypeScript with the `security-extended` query suite on pull requests, pushes to `main` and weekly. The interpreted-language workflow uses `build-mode: none`; results are uploaded to GitHub code scanning.
- `pnpm audit --audit-level high` checks the committed workspace lockfile on the same event schedule and remains a **blocking** workflow step. SEC-007 scoped the pnpm workspace overrides to `effect@3.22.1` and `minimatch@11.0.8`; SEC-008 updates the supported `foreground-child>cross-spawn` override and lockfile to `cross-spawn@7.1.2`.
- Post-merge Security [#47482185233](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47482185233) on PR #113 merge `e0d31f3fae8085a20164eecb500e17de4785d2ae` exposed GHSA-w3gc-668g-rf8f through `foreground-child>cross-spawn@7.1.0`. SEC-008 remediated the affected version range (>=7.0.0 <7.1.1) by pinning 7.1.2. PR-head Security [#47483089133](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483089133) and post-merge main Security [#47483620782](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/47483620782) passed, including the blocking audit and CodeQL. One low-severity audit finding remains below the blocking threshold.
- Pull-request Dependency Review is **not active**. Its initial CI execution failed because GitHub reports Dependency Review is unsupported while this repository's Dependency Graph is disabled. The job was removed rather than leaving a guaranteed-failing check; enable the Dependency Graph before reintroducing the action.
- Dependabot proposes weekly GitHub Actions updates. Actions in the security workflow are pinned to full commit SHAs and its configuration is covered by the ordinary CI regression suite.

These checks are supplementary controls, not proof of exploitability or safety. CodeQL can produce false positives/negatives and advisory coverage depends on published database data. `pnpm audit` evaluates the committed workspace snapshot; there is currently no PR dependency-delta review. A successful remediation audit is a point-in-time result, not a guarantee against future disclosures. This configuration does not provide DAST, secret scanning, license approval, independent penetration testing, trusted-proxy validation, infrastructure assurance or runtime threat monitoring. A clean result does not close any production release gate.

## Security release gate

Do not treat completion of the SEC roadmap as a production-readiness declaration. Before a public production launch, close or explicitly accept the operational gaps above, validate the deployed infrastructure and trusted-proxy configuration, rehearse credential rotation/revocation, and obtain independent security testing. The residual-risk table is intentionally retained after SEC-005 and should be updated when a listed control or boundary changes.
