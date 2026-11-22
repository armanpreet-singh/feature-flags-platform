import type {
  CreateFeatureFlagsClient,
  FeatureFlagsClient,
  FeatureFlagsClientOptions,
  FeatureFlagsContext,
} from "@feature-flags/contracts/sdk";

const EVALUATION_CREDENTIAL_PATTERN = /^ff_eval_[A-Za-z0-9_-]{43}$/u;
const CLIENT_OPTION_KEYS = ["apiUrl", "credential"] as const;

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
    _flagKey: string,
    _context: FeatureFlagsContext,
    _defaultValue: boolean,
  ): Promise<boolean> {
    // Keep the environment binding private to this client. SDK-004 adds the
    // typed POST /evaluation implementation using these private fields.
    void this.#apiUrl;
    void this.#credential;
    throw new Error("Boolean evaluation is not implemented yet; see SDK-004.");
  }
}

/**
 * Create a synchronous client bound to the environment represented by its
 * raw ff_eval_ credential. Evaluation transport is added in SDK-004.
 */
export const createFeatureFlagsClient: CreateFeatureFlagsClient = (
  options: FeatureFlagsClientOptions,
): FeatureFlagsClient => {
  return new EnvironmentScopedFeatureFlagsClient(validateOptions(options));
};
