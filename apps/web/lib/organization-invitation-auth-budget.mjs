export class ResendAuthCapacityError extends Error {
  constructor() {
    super("Organization invitation authentication dependency capacity is exhausted.");
    this.name = "ResendAuthCapacityError";
  }
}

export class ResendAuthTimeoutError extends Error {
  constructor(operationName) {
    super(`Organization invitation resend ${operationName} timed out.`);
    this.name = "ResendAuthTimeoutError";
  }
}

/**
 * Bounds outstanding, non-abortable Better Auth operations. A caller deadline
 * does not cancel the underlying operation, so the slot remains occupied until
 * that operation actually settles. This prevents repeated timeouts from
 * creating unbounded background work against the shared auth pool.
 */
export function createResendAuthOperationRunner({
  maxOutstanding = 8,
  timeoutMs = 3_000,
} = {}) {
  if (!Number.isInteger(maxOutstanding) || maxOutstanding < 1) {
    throw new RangeError("maxOutstanding must be a positive integer.");
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) {
    throw new RangeError("timeoutMs must be a positive number.");
  }

  let outstanding = 0;
  let nextOperationId = 0;
  const inFlightWork = new Set();
  const activeOperations = new Map();

  return {
    async run(operation, operationName) {
      if (outstanding >= maxOutstanding) {
        throw new ResendAuthCapacityError();
      }

      outstanding += 1;
      const operationId = ++nextOperationId;
      activeOperations.set(operationId, {
        operationName,
        startedAt: Date.now(),
      });
      let timeoutId;
      const work = Promise.resolve().then(operation);
      let trackedWork;
      trackedWork = work.finally(() => {
        outstanding -= 1;
        activeOperations.delete(operationId);
        inFlightWork.delete(trackedWork);
      });
      inFlightWork.add(trackedWork);
      const deadline = new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new ResendAuthTimeoutError(operationName)),
          timeoutMs,
        );
      });

      try {
        return await Promise.race([trackedWork, deadline]);
      } finally {
        clearTimeout(timeoutId);
      }
    },

    async waitForIdle() {
      await Promise.allSettled([...inFlightWork]);
    },

    snapshot(now = Date.now()) {
      const active = [...activeOperations.values()];
      const oldest = active.reduce(
        (result, operation) =>
          result === null || operation.startedAt < result.startedAt
            ? operation
            : result,
        null,
      );
      return {
        outstanding,
        oldestOperationAgeMs: oldest === null
          ? 0
          : Math.max(0, now - oldest.startedAt),
        operationNames: [...new Set(active.map((operation) => operation.operationName))],
      };
    },

    get outstanding() {
      return outstanding;
    },
  };
}
