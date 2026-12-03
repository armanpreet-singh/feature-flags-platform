# Production Operations Runbook

Last reviewed: 2026-12-01

## Status and operating boundary

The current go/no-go decision and remaining production proof requirements are recorded in [Production Release Readiness Assessment](RELEASE_READINESS.md). DEPLOY-005 provides the monitoring, error-investigation and database backup/recovery operating model.

DEPLOY-005 introduces the monitoring, error-investigation and database backup/recovery operating model. It adds a scheduled production synthetic monitor and a versioned Neon backup policy. **The monitor is dormant and no production backup schedule is active because the production Render services and Neon project have not been provisioned.** Do not infer production coverage from a green CI run or from development resources.

The connected Render workspace currently contains the two development services for this repository. Read-only Neon inspection found the development project only: it is on the Free plan, has a six-hour history window, no scheduled snapshot entries and no listed snapshots. These are development observations, not the production backup policy. This chunk did not change either provider resource.

## Service monitoring

### Operator dashboard

Authorized platform operators can open the read-only `/operations` page in the web app. Access requires a signed-in Better Auth session whose exact user ID appears in the server-only `PLATFORM_OPERATOR_USER_IDS` comma-separated allowlist. An empty or malformed allowlist grants no access. This allowlist is independent of organization membership and is intended for a small, explicitly controlled platform-operator group.

The page checks API liveness (`/health`) and database readiness (`/health/ready`) with bounded no-store requests. HTTP metrics are shown only when the API's protected `/metrics` endpoint is enabled and the web service has `OPS_DASHBOARD_API_METRICS_TOKEN` configured with the same value as API `API_METRICS_TOKEN`. Keep both variables in server-side secret/configuration stores; never expose the scrape credential through browser variables or page props.

The page aggregates only total requests, HTTP 5xx count/share, the active-request gauge and an estimated p95 histogram bucket. It does not render raw Prometheus labels or exposition, route names, tenant/resource identifiers, request IDs or credentials. Counts are local to the API process and cumulative since that process started; they reset on restart and are not aggregated across replicas. The p95 display is a histogram bucket upper bound, not an exact percentile. A disabled/unconfigured scrape is shown as unavailable/configuration state, never as inferred zero traffic.

This page is a point-in-time operator view, not an alert engine, paging destination, SLO report or production-readiness check. It does not show provider CPU/memory, deploy history or cross-process metrics. Continue to use Render Observability, synthetic monitoring and the explicit release gates below; a healthy page does not close any DEPLOY-006 gate.

### Synthetic monitor

`.github/workflows/production-monitor.yml` runs every 15 minutes and can also be started manually. It is activated only after both repository Actions variables are configured:

- `PRODUCTION_WEB_URL`: canonical HTTPS web origin, for example the approved Render web service origin.
- `PRODUCTION_API_URL`: canonical HTTPS API origin.

They are public origins, not credentials; store them as repository/environment variables rather than secrets. The probe validates that each value is an origin (no path, credentials, query or fragment), then checks:
1. Web homepage `GET /` returns 2xx.
2. API liveness `GET /health` returns 2xx and `{ "status": "ok" }`.
3. API readiness `GET /health/ready` returns 2xx and `{ "status": "ok" }`.

Each check has a 10-second timeout and two attempts. The readiness endpoint includes the database dependency; liveness deliberately does not. Failures make the GitHub Actions run fail. Configure GitHub Actions failure notifications for the repository owner/on-call recipient; notification delivery depends on the user's GitHub notification settings. The workflow does not send secrets, auth tokens or customer data, and its output records endpoint labels, paths, status and duration rather than public hostnames.

Until the production origins exist, both variables remain unset and the workflow emits a notice without probing the development services. This is intentional; do not point a workflow named production at development resources.

### Render metrics and event notifications

Use Render's project/environment Observability views to correlate application logs and service metrics across the web and API in Singapore. Monitor CPU, memory, HTTP request counts, HTTP status breakdown, p50/p95/p99 latency, bandwidth and instance count. Render currently documents log retention of 7 days on Hobby, 14 days on Pro, and 30 days on Scale/Enterprise; HTTP request-log entries require Pro or higher. Confirm the connected workspace tier rather than infer it from the paid service instance plan. See [Render Logs](https://render.com/docs/logging), [Streaming Render Service Logs](https://render.com/docs/log-streams) and [Email and Slack Notifications](https://render.com/docs/notifications).

Configure Render workspace **Integrations → Notifications** before production traffic:
- Set the default service notification level to **Only failure notifications**.
- Configure an email destination for the service owner/on-call operator; add Slack only after the workspace has been connected and the channel/owner approved.
- Confirm notifications for failed builds/deploys, image pull failures and a running service becoming unhealthy.
- Keep both production services on the workspace default. Review any per-service override after Blueprint sync.

Render's documented failure notifications cover failed service builds/deploys, Docker image pull failures and a running service becoming unhealthy. The notification setting is not an application 5xx/latency alert engine; those remain operator-reviewed metrics until an external alerting destination is configured. These are provider-dashboard settings; they are not represented in the checked-in Blueprint and have not been configured in the connected workspace. See the [official Render notification guide](https://render.com/docs/notifications).

The connected Neon management API exposes branch-level `get_snapshot_schedule`/`set_snapshot_schedule` and snapshot list/create controls. Use these only after a separate production project/default branch exists; read the applied schedule back and verify a completed snapshot before treating the control as active. The current development branch's empty schedule is evidence only for that branch.

### Alert thresholds

The initial operational thresholds in `ops/production-operations-policy.json` are starting points. Review them against production traffic and the selected Render instance limits after the first 7 days; do not treat them as a measured SLO. Calculate memory usage percent as `memory_usage / memory_limit * 100` using the provider-reported byte values. Correlate HTTP 5xx/latency from the Render metric breakdown or request logs; do not infer a percentage from a single aggregate count.

| Signal | Warning | Critical |
|---|---:|---:|
| HTTP 5xx rate | >= 1% for 5 min | >= 5% for 5 min |
| API p95 latency | > 2 seconds for 5 min | — |
| API p99 latency | — | > 5 seconds for 5 min |
| Memory usage | >= 85% | >= 95% |
| CPU usage | >= 80% sustained | >= 95% sustained |
| Synthetic readiness | 1 failed workflow run | 2 consecutive failed runs |

Render metrics are currently operator-reviewed; the GitHub synthetic workflow provides an automated reachability/readiness failure signal. No alert rule engine or paging integration has been configured. Do not claim that the numerical thresholds above currently page anyone.

## Error investigation and correlation

The API uses Fastify/Pino JSON logs with a bounded correlation ID that is echoed as `x-request-id` in the response. When the service is behind Render, middleware prefers Render's gateway-generated `Rndr-Id` request header so the application request ID matches Render's HTTP request-log `requestID`; on other hosts it falls back to a bounded inbound `x-request-id`, then a generated UUID. The ID is diagnostic metadata, never an authentication/authorization signal. The request serializer omits query strings, headers, bodies and response headers; the error serializer omits raw messages and stacks and writes a fixed `Request failed` message with the error type. This is deliberate secret/PII minimization, not a full exception-tracking service. See [Render's request-log correlation documentation](https://render.com/docs/logging).

For an incident:
1. Capture UTC time, affected service, HTTP status, sanitized error type and the response `x-request-id` (which mirrors Render's `Rndr-Id` when present). Do not ask customers to send bearer tokens, cookies, request bodies or account data.
2. In Render Logs, filter to the service, the incident time range and `level:error` (or search for the `requestID`/correlation ID). Inspect matching request/build/deploy logs around the same time.
3. Compare the same window in Render Metrics for 5xx rate, latency, CPU, memory and instance count. Review recent deploys before changing capacity.
4. Use the API readiness/liveness checks to distinguish process health from database dependency health.
5. Record the incident timeline, request ID, affected deploy SHA, operator action and outcome without copying credentials or customer payloads into the issue.

Render can forward service logs through TLS syslog or HTTPS log streams to supported external observability providers; see [Render log streaming](https://render.com/docs/log-streams). A dedicated exception-grouping destination (for example, Sentry) and durable external log export are **not configured** in this chunk; the provider, retention policy, access controls and DSN/ingest endpoint must be selected and provisioned before production release. Keep that integration as a DEPLOY-006 release blocker rather than adding an unconfigured SDK or committing a placeholder token.

## Neon production backup policy

The production database must be a separate Neon project in Singapore, with Better Auth `auth` and Prisma `public` in the same database. The target backup contract in `ops/production-operations-policy.json` is:

| Control | Required target |
|---|---|
| Minimum plan | Neon Launch or a higher plan that supports scheduled snapshots |
| Point-in-time history | 7 days (`history_retention_seconds = 604800`) |
| Scheduled snapshot | Daily at 02:00 UTC, subject to confirming the provider UI/API timezone |
| Snapshot retention | 30 days (`retention_seconds = 2592000`) |
| Before schema release | Named manual snapshot after backup health verification and before DEPLOY-003 migration |
| Restore drill | Quarterly, into a new unfinalized branch |

The observed Neon Free project has a six-hour point-in-time history window. Neon's current plan guidance describes up to seven days on Launch and up to 30 days on Scale. The policy uses Launch-or-higher as the minimum for seven-day PITR; snapshot scheduling is a separate branch-level control. Confirm schedule availability, retention limits and estimated history/snapshot storage charges in the target account before activation. The chosen policy is 7-day PITR plus daily snapshots retained for 30 days; it is not currently configured.

### Backup verification

After the production Neon project and default branch exist:
1. Confirm the project ID, default branch ID, PostgreSQL major, region, plan and configured history window in the Neon Console/MCP read-only inspection.
2. Apply the schedule in `ops/production-operations-policy.json` to the production branch using the provider's snapshot-schedule control. Do not apply it to the shared development branch as a substitute.
3. Read the schedule back and verify the daily frequency, hour and retention. Confirm snapshots appear after the next scheduled run; record a snapshot ID and timestamp, not its connection string.
4. Before each migration/release, create a named manual snapshot (for example `pre-release-<UTC-date>-<short-sha>`) and confirm it is visible before applying schema changes.
5. Review snapshot freshness and PITR retention at least weekly. A schedule entry alone is not proof that a snapshot completed successfully.

### Restore drill and incident recovery

Run a quarterly restore drill, and any time the provider plan or restore procedure changes:
1. Choose a recent scheduled snapshot and a separate UTC point-in-time target. For an actual incident, use Time Travel Assist/read-only verification to locate the last known good timestamp before destructive writes.
2. Restore the snapshot/history point into a **new, unfinalized recovery branch**. Never auto-finalize or overwrite the production branch.
3. Verify that both `auth` and `public` are present and aligned. Run the Better Auth schema check, Prisma migration status, tenant/organization FK checks, sign-in/JWKS checks, protected API authentication, project/flag lookup and a non-mutating evaluation smoke test against the recovery branch.
4. Record restore duration, time-to-usable-connection, schema verification, data consistency, application smoke result and the exact recovery branch/snapshot identifiers.
5. Obtain explicit database-owner and incident-commander approval before any production connection cutover or branch finalization. Preserve the pre-restore branch for rollback until post-cutover verification and the retention window have passed.

Neon instant restore changes the selected branch state and briefly interrupts connections; a restore automatically preserves the pre-restore state in a backup branch. Prefer a new branch for the initial drill and for incident analysis. The restore operation itself is not executed by this repository's CI.

### Recovery objectives and remaining risk

The versioned policy defines a 7-day PITR history window and 30-day daily snapshots; the service owner must approve numeric RPO/RTO objectives after the first restore drill measures actual recovery time. Do not claim an RTO before measurement.

Neon PITR/snapshots remain in the same provider/project. For the current published plan limits, see [Neon's plan and restore-window guidance](https://neon.com/blog/new-usage-based-pricing). A second, independent copy in a separately administered object-store/account is not configured. Decide and test that cross-provider copy before production readiness if the service's disaster model requires recovery from Neon account/provider-wide loss. This is a DEPLOY-006 release blocker.

## Release gates

Production is blocked until:
- Production origins and the synthetic monitor variables are configured and at least 24 hours of successful monitor history is reviewed.
- Render failure notifications have a verified email/Slack destination and an assigned on-call owner.
- The selected Neon plan supports the required history/snapshot policy; the schedule is active and verified by observing a completed scheduled snapshot.
- A manual pre-release snapshot exists before each schema-changing release.
- A quarterly isolated restore drill has been completed and its measured RTO/RPO are approved.
- External error grouping/log export and the cross-provider backup decision have been reviewed and either configured or explicitly accepted by the owner.

This is an operational integration plan with a tested synthetic monitor. It is not a production deployment or a claim that provider settings, notifications, external error tracking, backup schedules or restores are active.
