import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const blueprint = await readFile(
  new URL("../render.production.yaml", import.meta.url),
  "utf8",
);

function serviceBlock(name) {
  const marker = `          - type: web\n            name: ${name}\n`;
  const start = blueprint.indexOf(marker);
  assert.notEqual(start, -1, `missing Render service ${name}`);
  const nextService = blueprint.indexOf("\n          - type: web\n", start + marker.length);
  return blueprint.slice(start, nextService === -1 ? undefined : nextService);
}

test("production Blueprint declares independent web and API Docker services", () => {
  for (const name of ["feature-flags-api-prod", "feature-flags-web-prod"]) {
    const service = serviceBlock(name);
    assert.match(service, /runtime: docker/);
    assert.match(service, /dockerContext: \./);
    assert.match(service, /dockerfilePath: \.\/apps\//);
    assert.match(service, /region: singapore/);
    assert.match(service, /plan: starter/);
    assert.match(service, /autoDeployTrigger: off/);
  }
});

test("production services use paid-plan health checks and do not auto-deploy", () => {
  assert.match(serviceBlock("feature-flags-api-prod"), /healthCheckPath: \/health\/ready/);
  assert.match(serviceBlock("feature-flags-web-prod"), /healthCheckPath: \/\s*$/m);
});

test("production service references share the canonical Better Auth issuer", () => {
  const api = serviceBlock("feature-flags-api-prod");
  assert.match(api, /key: AUTH_JWT_ISSUER[\s\S]*?name: feature-flags-web-prod[\s\S]*?envVarKey: BETTER_AUTH_URL/);
});

test("production data URLs are manual inputs; direct migration URLs are absent", () => {
  const api = serviceBlock("feature-flags-api-prod");
  const web = serviceBlock("feature-flags-web-prod");
  assert.match(api, /key: DATABASE_URL\n\s+sync: false/);
  assert.match(web, /key: AUTH_DATABASE_URL\n\s+sync: false/);
  assert.match(web, /key: BETTER_AUTH_URL\n\s+sync: false/);
  assert.match(web, /key: FEATURE_FLAGS_API_URL\n\s+sync: false/);
  assert.doesNotMatch(blueprint, /DIRECT_URL|AUTH_DATABASE_URL_DIRECT/);
});

test("production Blueprint is isolated from development and leaves monitoring/email disabled", () => {
  assert.match(blueprint, /name: production/);
  assert.match(blueprint, /name: feature-flags-platform-production-shared/);
  assert.match(blueprint, /ORGANIZATION_INVITATION_EMAIL_MODE[\s\S]*?value: disabled/);
  assert.match(blueprint, /API_METRICS_ENABLED[\s\S]*?value: "false"/);
  assert.doesNotMatch(blueprint, /feature-flags-platform-dev|feature-flags-web-dev|feature-flags-api-dev/);
});
