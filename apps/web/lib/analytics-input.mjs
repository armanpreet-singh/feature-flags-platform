const DAY_MS = 24 * 60 * 60 * 1000;
const FLAG_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

function isUtcDay(value) {
  if (typeof value !== "string" || !DAY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function singleQueryValue(value) {
  return typeof value === "string" ? value : null;
}

function failure(message) {
  return { success: false, message };
}

export function resolveAnalyticsFilters(input, now = new Date()) {
  const hasFrom = input.from !== undefined;
  const hasTo = input.to !== undefined;

  let from;
  let to;
  if (!hasFrom && !hasTo) {
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
      return failure("The current date could not be determined.");
    }
    const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    to = new Date(end).toISOString().slice(0, 10);
    from = new Date(end - 6 * DAY_MS).toISOString().slice(0, 10);
  } else {
    if (!hasFrom || !hasTo) {
      return failure("Choose both a start date and an end date.");
    }
    from = singleQueryValue(input.from);
    to = singleQueryValue(input.to);
    if (!isUtcDay(from) || !isUtcDay(to)) {
      return failure("Enter valid UTC calendar dates for both ends of the range.");
    }
  }

  const start = new Date(`${from}T00:00:00.000Z`).getTime();
  const end = new Date(`${to}T00:00:00.000Z`).getTime();
  if (end < start) return failure("The end date must be on or after the start date.");
  if ((end - start) / DAY_MS + 1 > 31) {
    return failure("Choose a date range of no more than 31 inclusive calendar days.");
  }

  let flagKey;
  if (input.flagKey !== undefined) {
    flagKey = singleQueryValue(input.flagKey);
    if (typeof flagKey !== "string" || flagKey.length < 1 || flagKey.length > 63 || !FLAG_KEY_PATTERN.test(flagKey)) {
      return failure("Flag key must use lowercase letters, numbers and single hyphens.");
    }
  }

  return {
    success: true,
    filters: {
      from,
      to,
      ...(flagKey === undefined ? {} : { flagKey }),
    },
  };
}
