# Performance Baseline

## OBS-005 — Evaluation HTTP path

This document records a reproducible CI measurement of the evaluation API. Results are scoped to one GitHub-hosted CI runner, one NestJS/Fastify API process, loopback HTTP and a disposable PostgreSQL fixture. They are not production capacity estimates, SLOs, or measurements of Neon.

### Workload and measurement method

- Route: `POST /evaluation`, using the NestJS `AppModule` and Fastify adapter used by application startup.
- Fixture: one active organization/project/environment, one enabled 100%-rollout flag, one environment configuration, and temporary evaluation credentials.
- Request shape: one flag key and one user context containing a unique test identifier plus one scalar attribute.
- Profiles: concurrency 1, 4 and 8; 8 warm-up requests and 120 measured requests for each profile.
- Rate-limit control: 4 dedicated random credentials per profile; each receives 32 requests, below the 60 requests/minute process-local limit.
- Instrumentation: request metrics disabled; Pino request logging set to `silent`; latency collected using Node's high-resolution performance timer.
- Reported values: throughput, min/mean/p50/p95/p99/max latency and HTTP status/error counts. Node version, PostgreSQL version and CI run/commit identity accompany the machine-readable result.
- Validity gate: all warm-up and measured calls must return HTTP 200 and the expected configured-true response. No latency threshold is enforced.

### CI measurements

The workflow emits the machine-readable `OBS005_BASELINE_JSON` record and a GitHub Actions step summary on each run.

| Concurrency | Requests | p50 ms | p95 ms | p99 ms | Requests/sec |
|---:|---:|---:|---:|---:|---:|
| 1 | 120 | Captured in CI | Captured in CI | Captured in CI | Captured in CI |
| 4 | 120 | Captured in CI | Captured in CI | Captured in CI | Captured in CI |
| 8 | 120 | Captured in CI | Captured in CI | Captured in CI | Captured in CI |

### Interpretation

CI hardware and shared-runner contention vary between runs. Compare measurements only with the recorded Node/PostgreSQL versions and workload shape. Results characterize the CI fixture and code path; they do not establish production throughput, a latency SLO, scale-out behavior, or Neon database performance. Use representative controlled load tests and production-safe telemetry before capacity or deployment decisions.

See DEC-086 and architecture section 65.
