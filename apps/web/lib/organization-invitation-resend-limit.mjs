import { createHash } from "node:crypto";

const RESEND_WINDOW_MS = 60 * 60 * 1_000;
const MAX_RESENDS_PER_USER_PER_WINDOW = 10;
const MAX_TRACKED_USERS = 5_000;
const resendWindows = new Map();

/**
 * Process-local best-effort hourly cap. Identity values are never retained in
 * the map; only a SHA-256 key is stored. Cross-replica quotas require a
 * separately approved shared rate-limit store.
 */
export function consumeOrganizationInvitationResendSlot(userId, now = Date.now()) {
  if (typeof userId !== "string" || userId.length === 0 || !Number.isFinite(now)) {
    return { allowed: false, retryAfterSeconds: Math.ceil(RESEND_WINDOW_MS / 1_000) };
  }

  const windowStart = Math.floor(now / RESEND_WINDOW_MS) * RESEND_WINDOW_MS;
  const key = createHash("sha256").update(userId).digest("hex");
  const entry = resendWindows.get(key);

  if (entry && entry.windowStart === windowStart) {
    entry.lastSeenAt = now;
    if (entry.count >= MAX_RESENDS_PER_USER_PER_WINDOW) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((windowStart + RESEND_WINDOW_MS - now) / 1_000)),
      };
    }
    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  resendWindows.delete(key);
  resendWindows.set(key, { windowStart, count: 1, lastSeenAt: now });

  for (const [trackedKey, tracked] of resendWindows) {
    if (
      tracked.windowStart !== windowStart &&
      now - tracked.lastSeenAt >= RESEND_WINDOW_MS
    ) {
      resendWindows.delete(trackedKey);
    }
  }
  while (resendWindows.size > MAX_TRACKED_USERS) {
    const oldestKey = resendWindows.keys().next().value;
    if (oldestKey === undefined) break;
    resendWindows.delete(oldestKey);
  }

  return { allowed: true, retryAfterSeconds: 0 };
}
