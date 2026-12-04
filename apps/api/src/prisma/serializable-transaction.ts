import { ConflictException } from "@nestjs/common";

export const SERIALIZABLE_TRANSACTION_MAX_ATTEMPTS = 3;
const RETRY_BACKOFF_STEP_MS = 10;

function isSerializationConflict(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2034"
  );
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/**
 * Retry the entire database transaction only for Prisma's serializable
 * transaction-conflict/deadlock code, using bounded exponential backoff. The
 * callback must contain database work only: callers publish streams, send notifications or return one-time
 * secrets only after this promise resolves.
 *
 * Retrying the callback (rather than a failed statement inside a transaction)
 * guarantees a fresh transaction and keeps mutation + audit writes atomic.
 */
export async function retrySerializableTransaction<T>(
  operation: () => Promise<T>,
): Promise<T> {
  for (
    let attempt = 1;
    attempt <= SERIALIZABLE_TRANSACTION_MAX_ATTEMPTS;
    attempt += 1
  ) {
    try {
      return await operation();
    } catch (error) {
      if (!isSerializationConflict(error)) throw error;
      if (attempt === SERIALIZABLE_TRANSACTION_MAX_ATTEMPTS) {
        // Do not expose Prisma error details or database/constraint metadata.
        throw new ConflictException(
          "The operation conflicted with a concurrent update. Please retry.",
        );
      }
      await wait(RETRY_BACKOFF_STEP_MS * 2 ** (attempt - 1));
    }
  }

  throw new ConflictException(
    "The operation conflicted with a concurrent update. Please retry.",
  );
}
