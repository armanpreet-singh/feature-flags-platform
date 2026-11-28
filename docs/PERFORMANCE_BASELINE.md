# Performance Baseline

## OBS-005 — Evaluation HTTP path

This document records a reproducible CI measurement of the evaluation API. Results are scoped to one GitHub-hosted CI runner, one NestJS/Fastify API process, loopback HTTP and a disposable PostgreSQL fixture. They are not production capacity estimates, SLOs, or measurements of Neon.

### Workload and measurement method

- Route: `POST /evaluation`, using the NestJS `AppModule` and Fastify adapter used by application startup.
- Fixture: one active organization/project/environment, one enabled 100%-rollout flag, one environment configuration, and temporary evaluation credentials.
- Request shape: one flag key and one user context containing a unique test identifier plus one scalar attribute.
- Profiles: concurrency 1, 4 and 8; 8 warm-up requests and 120 measured requests for each profile.
- Rate-limit control: 4 dedicated random credentials per profile; each receives 32 requests, below the 60 requests/minute process-local limit.
- Instrumentation: request metrics disabled; Pino request logging set to `silent`; latency collected using Node's high-resolution performance timer. The finalized harness uses a configurable 30-second CI request timeout and excludes unsuccessful responses from latency percentiles. The original reference capture used a 5-second timeout; all requests completed successfully well within that limit.
- Reported values: throughput, min/mean/p50/p95/p99/max latency and HTTP status/error counts. Node version, PostgreSQL version and CI run/commit identity accompany the machine-readable result.
- Validity gate: all warm-up and measured calls must return HTTP 200 and the expected configured-true response. No latency threshold is enforced.

### CI measurements

The workflow emits the machine-readable `OBS005_BASELINE_JSON` record and a GitHub Actions step summary on each run.

Reference capture: PR #82 CI run [#46133963825](https://github.com/armanpreet-singh/feature-flags-platform/actions/runs/46133963825), run number 359. The tested PR head was `212eba1f86186dd3f3b3b8189656ced7921ae8b6`; GitHub executed the pull-request merge ref `c7a43feac2f64bd00364e1f96f9d213f3cb6f6e0`. Environment: Node `v26.13.1`, PostgreSQL `18.7 (Debian 18.7-1.pgdg12+5)`, one local API process, loopback HTTP.

All 360 measured requests and 24 warm-up requests returned HTTP 200. There were zero failures.

| Concurrency | Requests | Min ms | Mean ms | p50 ms | p95 ms | p99 ms | Max ms | Requests/sec |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 120 | 2.879 | 3.558 | 3.367 | 4.102 | 9.714 | 11.001 | 280.40 |
| 4 | 120 | 5.617 | 9.703 | 8.702 | 18.739 | 20.242 | 20.419 | 407.37 |
| 8 | 120 | 8.184 | 17.135 | 15.895 | 28.306 | 32.952 | 67.150 | 462.11 |

The results above are the first reference capture, not a performance guarantee. Later CI runs may vary with runner contention; compare only runs with the same workload, runtime/database versions and topology.

### Interpretation

CI hardware and shared-runner contention vary between runs. Compare measurements only with the recorded Node/PostgreSQL versions and workload shape. Results characterize the CI fixture and code path; they do not establish production throughput, a latency SLO, scale-out behavior, or Neon database performance. Use representative controlled load tests and production-safe telemetry before capacity or deployment decisions.

See DEC-086 and architecture section 65.
