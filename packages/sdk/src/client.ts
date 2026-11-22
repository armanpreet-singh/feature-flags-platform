import type {
  CreateFeatureFlagsClient,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
} from "@feature-flags/contracts/sdk";
import type { EvaluationResponse } from "@feature-flags/contracts/evaluation";

const EVALUATION_CREDENTIAL_PATTERN = /^ff_eval_[A-Za-z0-9_-]{43}$/u;
const CLIENT_OPTION_KEYS = ["apiUrl", "credential"] as const;
const EVALUATION_REASONS: ReadonlySet<EvaluationResponse["reason"]> = new Set([
  "CONFIGURED",
  "DEFAULT",
  "ROLLOUT",
  "TARGETING",
]);

interface ValidatedClientOptions {
  readonly apiUrl: string;
  readonly credential: string;
}

interface ParsedApiUrl {
  readonly protocol: string;
  readonly hostname: string;
  readonly username: string;
  readonly password: string;
  readonly pathname: string;
  readonly origin: string;
}

interface EvaluationFetchResponse {
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
}

interface EvaluationFetchInit {
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

type EvaluationFetch = (
  input: string,
  init: EvaluationFetchInit,
) => Promise<EvaluationFetchResponse>;

const URLConstructor = (globalThis as unknown as {
  readonly URL: new (value: string) => ParsedApiUrl;
}).URL;

function invalidOptions(): never {
  throw new TypeError(
    "Client options must be a plain object containing only apiUrl and credential.",
  );
}

function readOption(options: object, key: (typeof CLIENT_OPTION_KEYS)[number]): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(options, key);
  if (!descriptor || !("value" in descriptor)) {
    return invalidOptions();
  }
  return descriptor.value;
}

export function normalizeApiUrl(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.trim() !== value) {
    throw new TypeError("apiUrl must be an absolute HTTP or HTTPS API base URL.");
  }

  let parsed: ParsedApiUrl;
  try {
    parsed = new URLConstructor(value);
  } catch {
    throw new TypeError("apiUrl must be an absolute HTTP or HTTPS API base URL.");
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    parsed.hostname.length === 0 ||
    parsed.username.length > 0 ||
    parsed.password.length > 0 ||
    value.includes("?") ||
    value.includes("#")
  ) {
    throw new TypeError(
      "apiUrl must use HTTP(S) and cannot contain credentials, a query or a fragment.",
    );
  }

  const path = parsed.pathname.replace(/\/+$/u, "");
  if (path === "/evaluation" || path.endsWith("/evaluation")) {
    throw new TypeError("apiUrl must be the API base URL without the /evaluation path.");
  }

  return `${parsed.origin}${path}`;
}

function validateOptions(options: unknown): ValidatedClientOptions {
  if (
    typeof options !== "object" ||
    options === null ||
    Array.isArray(options)
  ) {
    return invalidOptions();
  }

  const prototype = Object.getPrototypeOf(options);
  if (prototype !== Object.prototype && prototype !== null) {
    return invalidOptions();
  }

  const keys = Reflect.ownKeys(options);
  if (
    keys.length !== CLIENT_OPTION_KEYS.length ||
    !keys.includes("apiUrl") ||
    !keys.includes("credential")
  ) {
    return invalidOptions();
  }

  const apiUrl = normalizeApiUrl(readOption(options, "apiUrl"));
  const credential = readOption(options, "credential");
  if (
    typeof credential !== "string" ||
    !EVALUATION_CREDENTIAL_PATTERN.test(credential)
  ) {
    throw new TypeError(
      "credential must be a raw environment-scoped ff_eval_ evaluation credential.",
    );
  }

  return Object.freeze({ apiUrl, credential });
}

function parseEvaluationResponse(
  value: unknown,
  expectedFlagKey: string,
): EvaluationResponse | null {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value)
  ) {
    return null;
  }

  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    return null;
  }

  const keys = Object.keys(value);
  if (
    keys.length !== 3 ||
    !keys.includes("flagKey") ||
    !keys.includes("value") ||
    !keys.includes("reason")
  ) {
    return null;
  }

  const response = value as Record<string, unknown>;
  if (
    response.flagKey !== expectedFlagKey ||
    typeof response.value !== "boolean" ||
    typeof response.reason !== "string" ||
    !EVALUATION_REASONS.has(response.reason as EvaluationResponse["reason"])
  ) {
    return null;
  }

  return {
    flagKey: response.flagKey,
    value: response.value,
    reason: response.reason as EvaluationResponse["reason"],
  };
}

/**
 * Holds the normalized API base and raw evaluation credential in private
 * instance fields. Neither value is exposed as a public client property.
 */
class EnvironmentScopedFeatureFlagsClient implements FeatureFlagsClient {
  readonly #apiUrl: string;
  readonly #credential: string;

  constructor(options: ValidatedClientOptions) {
    this.#apiUrl = options.apiUrl;
    this.#credential = options.credential;
    Object.freeze(this);
  }

  async evaluateBoolean(
    flagKey: string,
    context: FeatureFlagsContext,
    defaultValue: boolean,
  ): Promise<boolean> {
    if (typeof defaultValue !== "boolean") {
      throw new TypeError("defaultValue must be a Boolean.");
    }

    const fetchFunction = (globalThis as unknown as {
      readonly fetch?: EvaluationFetch;
    }).fetch;
    if (typeof fetchFunction !== "function") {
      throw new Error("A Fetch API implementation is required to evaluate flags.");
    }

    const response = await fetchFunction.call(
      globalThis,
      `${this.#apiUrl}/evaluation`,
      {
        method: "POST",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${this.#credential}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ flagKey, context }),
      },
    );

    if (!response.ok) {
      throw new Error(`Evaluation request failed with HTTP ${response.status}.`);
    }

    const payload = await response.json();
    const evaluation = parseEvaluationResponse(payload, flagKey);
    if (!evaluation) {
      throw new Error("Evaluation API returned an invalid response.");
    }

    return evaluation.reason === "DEFAULT"
      ? defaultValue
      : evaluation.value;
  }
}

/**
 * Create a synchronous client bound to the environment represented by its
 * raw ff_eval_ credential. Evaluations use the environment-scoped API.
 */
export const createFeatureFlagsClient: CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
): FeatureFlagsClient => {
  return new EnvironmentScopedFeatureFlagsClient(validateOptions(options));
};
