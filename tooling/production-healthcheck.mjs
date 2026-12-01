import { pathToFileURL } from "node:url";

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_ATTEMPTS = 2;
const DEFAULT_RETRY_DELAY_MS = 500;
const MAX_HEALTH_BODY_BYTES = 2_048;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

export function parsePublicOrigin(value, name, { allowLoopbackHttp = false } = {}) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${name} is required.`);
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be an absolute HTTPS origin.`);
  }

  const isLoopbackHttp =
    allowLoopbackHttp &&
    url.protocol === "http:" &&
    LOOPBACK_HOSTS.has(url.hostname);

  if (
    (url.protocol !== "https:" && !isLoopbackHttp) ||
    url.username !== "" ||
    url.password !== "" ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw new Error(
      `${name} must be an HTTPS origin without credentials, path, query, or fragment.`,
    );
  }

  return url.origin;
}

function probeErrorCode(error) {
  if (typeof error?.code === "string") return error.code;
  if (error?.name === "TimeoutError" || error?.name === "AbortError") {
    return "timeout";
  }
  return "network_error";
}

async function verifyApiBody(response) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!/^application\\/(?:[a-z0-9.+-]+\\+)?json(?:\\s*;|$)/i.test(contentType)) {
    throw Object.assign(new Error("Health response did not use a JSON content type."), {
      code: "invalid_response",
    });
  }

  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader !== null) {
    if (!/^\\d+$/.test(contentLengthHeader)) {
      throw Object.assign(new Error("Health response had an invalid content length."), {
        code: "invalid_response",
      });
    }
    if (Number(contentLengthHeader) > MAX_HEALTH_BODY_BYTES) {
      throw Object.assign(new Error("Health response exceeded the size limit."), {
        code: "invalid_response",
      });
    }
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw Object.assign(new Error("Health response body was empty."), {
      code: "invalid_response",
    });
  }

  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_HEALTH_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw Object.assign(new Error("Health response exceeded the size limit."), {
          code: "invalid_response",
        });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let parsed;
  try {
    const body = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    parsed = JSON.parse(body);
  } catch {
    throw Object.assign(new Error("Health response was not valid JSON."), {
      code: "invalid_response",
    });
  }

  if (!parsed || parsed.status !== "ok") {
    throw Object.assign(new Error("Health response did not report readiness."), {
      code: "not_ready",
    });
  }
}

async function probeEndpoint({
  name,
  origin,
  path,
  expectsJson,
  fetchImpl,
  timeoutMs,
  attempts,
  retryDelayMs,
}) {
  let lastCode = "network_error";

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const startedAt = performance.now();

    try {
      const response = await fetchImpl(new URL(path, origin), {
        method: "GET",
        redirect: "error",
        headers: { accept: expectsJson ? "application/json" : "text/html" },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        throw Object.assign(new Error("Health endpoint returned a non-success status."), {
          code: `http_${response.status}`,
          status: response.status,
        });
      }

      if (expectsJson) await verifyApiBody(response);

      return {
        name,
        path,
        status: response.status,
        attempt,
        durationMs: Math.round(performance.now() - startedAt),
      };
    } catch (error) {
      lastCode = probeErrorCode(error);
      if (attempt < attempts && retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  }

  throw Object.assign(
    new Error(`${name} health check failed after ${attempts} attempts (${lastCode}).`),
    { code: lastCode, endpoint: name, path },
  );
}

export async function checkProductionHealth({
  webUrl,
  apiUrl,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  attempts = DEFAULT_ATTEMPTS,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  allowLoopbackHttp = false,
}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60_000) {
    throw new Error("timeoutMs must be an integer between 100 and 60000.");
  }
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 5) {
    throw new Error("attempts must be an integer between 1 and 5.");
  }

  const webOrigin = parsePublicOrigin(webUrl, "PRODUCTION_WEB_URL", {
    allowLoopbackHttp,
  });
  const apiOrigin = parsePublicOrigin(apiUrl, "PRODUCTION_API_URL", {
    allowLoopbackHttp,
  });

  const probes = [
    {
      name: "web",
      origin: webOrigin,
      path: "/",
      expectsJson: false,
    },
    {
      name: "api-liveness",
      origin: apiOrigin,
      path: "/health",
      expectsJson: true,
    },
    {
      name: "api-readiness",
      origin: apiOrigin,
      path: "/health/ready",
      expectsJson: true,
    },
  ];

  const results = await Promise.allSettled(
    probes.map((probe) =>
      probeEndpoint({
        ...probe,
        fetchImpl,
        timeoutMs,
        attempts,
        retryDelayMs,
      }),
    ),
  );

  const checks = results.map((result, index) => {
    if (result.status === "fulfilled") {
      return { ok: true, ...result.value };
    }

    return {
      ok: false,
      name: probes[index].name,
      path: probes[index].path,
      error: result.reason?.code ?? "network_error",
    };
  });

  return {
    ok: checks.every((check) => check.ok),
    checks,
  };
}

async function main() {
  let result;
  try {
    result = await checkProductionHealth({
      webUrl: process.env.PRODUCTION_WEB_URL,
      apiUrl: process.env.PRODUCTION_API_URL,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        ok: false,
        error: error.message,
      }),
    );
    process.exitCode = 1;
    return;
  }

  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
