/** Stable machine-readable failure categories for SDK evaluation calls. */
export type FeatureFlagsErrorCode =
  | "ABORTED"
  | "AUTHENTICATION"
  | "HTTP"
  | "INVALID_REQUEST"
  | "INVALID_RESPONSE"
  | "NETWORK"
  | "RATE_LIMITED"
  | "SERVER"
  | "TIMEOUT"
  | "UNSUPPORTED_RUNTIME";

export interface FeatureFlagsErrorDetails {
  readonly status?: number;
  readonly retryAfterMs?: number;
}

/**
 * An evaluation failure with a stable code and sanitized message.
 *
 * The SDK never attaches raw server bodies, credentials or transport error
 * messages to this error. HTTP status and parsed Retry-After metadata are the
 * only optional server-derived details.
 */
export class FeatureFlagsError extends Error {
  readonly code: FeatureFlagsErrorCode;
  readonly status: number | undefined;
  readonly retryAfterMs: number | undefined;

  constructor(
    code: FeatureFlagsErrorCode,
    message: string,
    details: FeatureFlagsErrorDetails = {},
  ) {
    super(message);
    this.name = "FeatureFlagsError";
    this.code = code;
    this.status = details.status;
    this.retryAfterMs = details.retryAfterMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
