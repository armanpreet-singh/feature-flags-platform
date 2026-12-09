import { createHash } from "node:crypto";

const RESEND_WINDOW_MS = 60 * 60 * 1_000;
const MAX_RESEND_REQUESTS_PER_USER_PER_WINDOW = 60;
const MAX_RESEND_PROVIDER_ATTEMPTS_PER_USER_PER_WINDOW = 10;
const MAX_TRACKED_USERS = 5_000;
const RESEND_PREAUTH_WINDOW_MS = 60 * 1_000;
const MAX_PREAUTH_REQUESTS_PER_WINDOW = 300;
let preAuthWindowStart = null;
let preAuthRequestCount = 0;
const requestWindows = new Map();
const providerAttemptWindows = new Map();

function consumeWindowSlot(windows, userKey, now, limit) {
  if (!Number.isFinite(now)) {
    return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
  }

  const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;
  const existing = windows.get(userKey);
  if (existing && existing.windowStart === windowStart) {
    existing.lastSeenAt = now;
    if (existing.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((windowStart + RESEND_WINDOW_MS - now) / 1_000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  windows.delete(userKey);
  windows.set(userKey, { windowStart, count: 1, lastSeenAt: now });

  if (windows.size > MAX_TRACKED_USERS) {
    // Expired buckets are pruned by the exported pre-lock cleanup below.
    // Never scan while the invitation row lock is held; fail closed if the map
    // remains full after that cleanup.
    windows.delete(userKey);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(RESEND_WINDOW_MS / 1_000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Remove expired subject windows before any invitation database row is locked.
 * The scan runs only when a map reaches its hard bound.
 */
export function pruneOrganizationInvitationResendLimitWindows(now = Date.now()) {
  if (!Number.isFinite(now)) return;
  const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;

  for (const windows of [requestWindows, providerAttemptWindows]) {
    if (windows.size <= MAX_TRACKED_USERS) continue;
    for (const [trackedKey, tracked] of windows) {
      if (
        tracked.windowStart !== windowStart &&
        now - tracked.lastSeenAt >= RESEND_WINDOW_MS
      ) {
        windows.delete(trackedKey);
      }
    }
  }
}

function userKey(userId) {
  if (typeof userId !== "string" || userId.length === 0) {
    return null;
  }
  return createHash("sha256").update(userId).digest("hex");
}

/**
 * Cheap process-wide request cap applied before session resolution. This is a
 * secondary guard only; production still requires trusted-ingress IP limiting.
 */
export function consumeOrganizationInvitationResendPreAuthSlot(now = Date.now()) {
  if (!Number.isFinite(now)) {
    return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_PREAUTH_WINDOW_MS / 1_000) };
  }

  const windowStart = Math.floor(now / RESEND_PREAUTH_WINDOW_MS) * RESEND_PREAUTH_WINDOW_MS;
  if (preAuthWindowStart !== windowStart) {
    preAuthWindowStart = windowStart;
    preAuthRequestCount = 0;
  }

  if (preAuthRequestCount >= MAX_PREAUTH_REQUESTS_PER_WINDOW) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((windowStart + RESEND_PREAUTH_WINDOW_MS - now) / 1_000),
      ),
    };
  }

  preAuthRequestCount += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Process-local best-effort quota. Only hashed subject identifiers are held
 * in memory. Cross-replica coordination requires a shared rate-limit store.
 */
export function consumeOrganizationInvitationResendRequestSlot(userId, now = Date.now()) {
  const key = userKey(userId);
  if (!key) {
    return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
  }
  return consumeWindowSlot(requestWindows, key, now, MAX_RESEND_REQUESTS_PER_USER_PER_WINDOW);
}

/**
 * Per-process cap on outbound provider resend attempts. Failures consume an
 * attempt because they still made an outbound provider call.
 */
export function consumeOrganizationInvitationResendSlot(userId, now = Date.now()) {
  const key = userKey(userId);
  if (!key) {
    return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
  }
  return consumeWindowSlot(providerAttemptWindows, key, now, MAX_RESEND_PROVIDER_ATTEMPTS_PER_USER_PER_WINDOW);
}
