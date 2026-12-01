import assert from "node:assert/strict";
import test from "node:test";

import {
  checkProductionHealth,
  parsePublicOrigin,
} from "./production-healthcheck.mjs";

test("production origins must be HTTPS origins without paths, credentials, queries or fragments", () => {
  assert.equal(
    parsePublicOrigin("https://web.example.com", "WEB"),
    "https://web.example.com",
  );

  for (const invalid of [
    "http://web.example.com",
    "https://user:pass@web.example.com",
    "https://web.example.com/path",
    "https://web.example.com?debug=true",
    "https://web.example.com#fragment",
    "not-a-url",
  ]) {
    assert.throws(() => parsePublicOrigin(invalid, "WEB"), /HTTPS origin/);
  }

  assert.equal(
    parsePublicOrigin("http://127.0.0.1:4317", "WEB", {
      allowLoopbackHttp: true,
    }),
    "http://127.0.0.1:4317",
  );
});

test("synthetic monitor checks web, API liveness and database readiness", async () => {
  const calls = [];
  const result = await checkProductionHealth({
    webUrl: "https://web.example.com",
    apiUrl: "https://api.example.com",
    fetchImpl: async (url) => {
      calls.push(url.pathname);
      return url.pathname === "/"
        ? new Response("<html>ok</html>", { status: 200 })
        : Response.json({ status: "ok" }, { status: 200 });
    },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(
    calls.sort(),
    ["/", "/health", "/health/ready"].sort(),
  );
  assert.deepEqual(
    result.checks.map((check) => check.name).sort(),
    ["api-liveness", "api-readiness", "web"],
  );
  assert.ok(result.checks.every((check) => check.ok));
});

test("synthetic monitor retries a transient HTTP failure and records the successful attempt", async () => {
  let calls = 0;
  const result = await checkProductionHealth({
    webUrl: "https://web.example.com",
    apiUrl: "https://api.example.com",
    retryDelayMs: 0,
    fetchImpl: async (url) => {
      if (url.pathname === "/health/ready" && calls++ === 0) {
        return new Response("unavailable", { status: 503 });
      }
      return url.pathname === "/"
        ? new Response("ok", { status: 200 })
        : Response.json({ status: "ok" }, { status: 200 });
    },
  });

  const readiness = result.checks.find((check) => check.name === "api-readiness");
  assert.equal(result.ok, true);
  assert.equal(readiness.attempt, 2);
});

test("synthetic monitor fails closed on non-2xx responses and malformed readiness bodies", async () => {
  const result = await checkProductionHealth({
    webUrl: "https://web.example.com",
    apiUrl: "https://api.example.com",
    attempts: 1,
    retryDelayMs: 0,
    fetchImpl: async (url) => {
      if (url.pathname === "/health/ready") {
        return Response.json({ status: "error" }, { status: 503 });
      }
      return url.pathname === "/"
        ? new Response("ok", { status: 200 })
        : new Response("not-json", { status: 200 });
    },
  });

  assert.equal(result.ok, false);
  assert.equal(
    result.checks.find((check) => check.name === "api-liveness").error,
    "invalid_response",
  );
  assert.equal(
    result.checks.find((check) => check.name === "api-readiness").error,
    "http_503",
  );
});

test("synthetic monitor rejects oversized and non-JSON API health bodies", async () => {
  for (const response of [
    new Response("x".repeat(2_049), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
    new Response(JSON.stringify({ status: "ok" }), {
      status: 200,
      headers: { "content-type": "text/plain" },
    }),
  ]) {
    const result = await checkProductionHealth({
      webUrl: "https://web.example.com",
      apiUrl: "https://api.example.com",
      attempts: 1,
      retryDelayMs: 0,
      fetchImpl: async (url) =>
        url.pathname === "/"
          ? new Response("ok", { status: 200 })
          : url.pathname === "/health"
            ? response
            : Response.json({ status: "ok" }, { status: 200 }),
    });

    assert.equal(result.ok, false);
    assert.equal(
      result.checks.find((check) => check.name === "api-liveness").error,
      "invalid_response",
    );
  }
});

test("synthetic monitor never reports configured URL values in probe output", async () => {
  const webUrl = "https://private-web.example.com";
  const apiUrl = "https://private-api.example.com";
  const result = await checkProductionHealth({
    webUrl,
    apiUrl,
    fetchImpl: async (url) =>
      url.pathname === "/"
        ? new Response("ok", { status: 200 })
        : Response.json({ status: "ok" }, { status: 200 }),
  });

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes(webUrl), false);
  assert.equal(serialized.includes(apiUrl), false);
});
