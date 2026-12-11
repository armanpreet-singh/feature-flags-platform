import { createHash } from "node:crypto";

const RESEND_WINDOW_MS = 60 * 60 * 1_000;
const MAX_RESEND_REQUESTS_PER_USER_PER_WINDOW = 60;
const MAX_RESEND_PROVIDER_ATTEMPTS_PER_USER_PER_WINDOW = 10;
const MAX_TRACKED_USERS = 5_000;

function userKey(userId) {
  if (typeof userId !== "string" || userId.length === 0) {
    return null;
  }
  return createHash("sha256").update(userId).digest("hex");
}

function consumeWindowSlot(windows, subjectKey, now, limit) {
  if (!Number.isFinite(now)) {
    return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
  }

  const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;
  const existing = windows.get(subjectKey);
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

  windows.delete(subjectKey);
  windows.set(subjectKey, { windowStart, count: 1, lastSeenAt: now });

  if (windows.size > MAX_TRACKED_USERS) {
    // Never evict an active subject counter: fail closed for new subjects.
    windows.delete(subjectKey);
    return {
      allowed: false,
      reason: "capacity",
      retryAfterSeconds: Math.max(1, Math.ceil(RESEND_WINDOW_MS / 1_000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function pruneWindows(
  requestWindows,
  providerAttemptWindows,
  now,
  force = false,
) {
  if (!Number.isFinite(now)) return false;
  const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;
  let scanned = false;

  for (const windows of [requestWindows, providerAttemptWindows]) {
    if (!force && windows.size < Math.floor(MAX_TRACKED_USERS * 0.75)) continue;
    scanned = true;
    for (const [trackedKey, tracked] of windows) {
      if (tracked.windowStart !== windowStart) {
        windows.delete(trackedKey);
      }
    }
  }
  return scanned;
}

export function createOrganizationInvitationResendLimiters() {
  const requestWindows = new Map();
  const providerAttemptWindows = new Map();
  let lastPrunedWindowStart = null;
  let lastCapacityPruneAt = Number.NEGATIVE_INFINITY;

  function pruneAtCapacity(windows, subjectKey, now) {
    if (
      windows.has(subjectKey) ||
      windows.size < MAX_TRACKED_USERS ||
      !Number.isFinite(now)
    ) {
      return;
    }

    const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;
    const crossedWindow = lastPrunedWindowStart !== windowStart;
    if (!crossedWindow && now - lastCapacityPruneAt < 5_000) {
      return;
    }

    // A fixed-window rollover overrides the capacity-prune throttle. Otherwise
    // stale subjects can occupy all slots for up to five seconds after a UTC
    // hour boundary and reject users whose new window should be available.
    pruneWindows(requestWindows, providerAttemptWindows, now, true);
    lastCapacityPruneAt = now;
    lastPrunedWindowStart = windowStart;
  }

  return {
    prune(now = Date.now()) {
      if (!Number.isFinite(now)) return;
      const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;
      if (lastPrunedWindowStart === windowStart) return;
      if (pruneWindows(requestWindows, providerAttemptWindows, now)) {
        lastPrunedWindowStart = windowStart;
      }
    },

    consumeRequestSlot(userId, now = Date.now()) {
      const key = userKey(userId);
      if (!key) {
        return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
      }
      pruneAtCapacity(requestWindows, key, now);
      return consumeWindowSlot(
        requestWindows,
        key,
        now,
        MAX_RESEND_REQUESTS_PER_USER_PER_WINDOW,
      );
    },

    consumeProviderAttemptSlot(userId, now = Date.now()) {
      const key = userKey(userId);
      if (!key) {
        return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
      }
      pruneAtCapacity(providerAttemptWindows, key, now);
      return consumeWindowSlot(
        providerAttemptWindows,
        key,
        now,
        MAX_RESEND_PROVIDER_ATTEMPTS_PER_USER_PER_WINDOW,
      );
    },
  };
}

const defaultLimiters = createOrganizationInvitationResendLimiters();

export function consumeOrganizationInvitationResendRequestSlot(userId, now = Date.now()) {
  return defaultLimiters.consumeRequestSlot(userId, now);
}

export function consumeOrganizationInvitationResendSlot(userId, now = Date.now()) {
  return defaultLimiters.consumeProviderAttemptSlot(userId, now);
}

export function pruneOrganizationInvitationResendLimitWindows(now = Date.now()) {
  defaultLimiters.prune(now);
}
