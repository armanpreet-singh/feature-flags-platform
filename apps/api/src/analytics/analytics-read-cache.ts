const DEFAULT_MAX_ENTRIES = 128;
const DEFAULT_TTL_MS = 5_000;

/** Cache values are JSON-compatible API read models, never arbitrary runtime objects. */
export type JsonCompatible =
  | null
  | string
  | number
  | boolean
  | JsonCompatible[]
  | { [key: string]: JsonCompatible };

interface CacheEntry {
  readonly value: JsonCompatible;
  readonly expiresAt: number;
}

function assertJsonCompatible(
  value: unknown,
  ancestors = new Set<object>(),
): asserts value is JsonCompatible {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (Number.isFinite(value)) return;
    throw new TypeError("Cache values must contain only finite JSON numbers.");
  }
  if (typeof value !== "object") {
    throw new TypeError("Cache values must be JSON-compatible.");
  }
  if (ancestors.has(value)) {
    throw new TypeError("Cache values must not contain cyclic references.");
  }
  ancestors.add(value);

  if (Array.isArray(value)) {
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new TypeError("Cache arrays must not contain symbol properties.");
    }
    for (const key of Object.keys(value)) {
      if (!/^(0|[1-9]\d*)$/u.test(key)) {
        throw new TypeError("Cache arrays must not contain custom properties.");
      }
    }
    for (const item of value) assertJsonCompatible(item, ancestors);
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError("Cache values must contain only plain JSON objects.");
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new TypeError("Cache values must not contain symbol properties.");
    }
    for (const key of Object.keys(value)) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !("value" in descriptor)) {
        throw new TypeError("Cache values must not contain accessor properties.");
      }
      assertJsonCompatible(descriptor.value, ancestors);
    }
  }

  ancestors.delete(value);
}

/**
 * Small process-local TTL/LRU cache for successful JSON-compatible read models.
 * Values are cloned on ingress and egress; in-flight misses for the same key
 * share one loader promise to avoid a same-process cache stampede.
 */
export class BoundedTtlCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<JsonCompatible>>();

  constructor(
    private readonly maxEntries = DEFAULT_MAX_ENTRIES,
    private readonly ttlMs = DEFAULT_TTL_MS,
  ) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new RangeError("Cache maxEntries must be a positive integer.");
    }
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
      throw new RangeError("Cache ttlMs must be a positive finite number.");
    }
  }

  get size(): number {
    return this.entries.size;
  }

  get<T>(key: string, now = Date.now()): T | undefined {
    this.removeExpired(now);
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    // Map insertion order doubles as the least-recently-used ordering.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return structuredClone(entry.value) as T;
  }

  set<T>(key: string, value: T, now = Date.now()): void {
    if (typeof key !== "string" || key.length === 0) {
      throw new TypeError("Cache keys must be non-empty strings.");
    }
    assertJsonCompatible(value);
    this.removeExpired(now);
    this.entries.delete(key);
    this.entries.set(key, {
      value: structuredClone(value),
      expiresAt: now + this.ttlMs,
    });

    while (this.entries.size > this.maxEntries) {
      const leastRecentlyUsed = this.entries.keys().next().value as string | undefined;
      if (leastRecentlyUsed === undefined) break;
      this.entries.delete(leastRecentlyUsed);
    }
  }

  async getOrLoad<T>(key: string, load: () => Promise<T>): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;

    const existing = this.inFlight.get(key);
    if (existing) return structuredClone(await existing) as T;

    // Keep active loader references bounded too; untracked overflow reads are not cached.
    if (this.inFlight.size >= this.maxEntries) {
      const loaded = await load();
      assertJsonCompatible(loaded);
      return structuredClone(loaded);
    }

    // Promise callbacks run after this assignment, allowing invalidation to fence the result.
    let request: Promise<JsonCompatible>;
    request = Promise.resolve()
      .then(load)
      .then((loaded) => {
        assertJsonCompatible(loaded);
        if (this.inFlight.get(key) === request) this.set(key, loaded);
        return loaded;
      });
    this.inFlight.set(key, request);

    try {
      return structuredClone(await request) as T;
    } finally {
      if (this.inFlight.get(key) === request) this.inFlight.delete(key);
    }
  }

  deleteWhere(predicate: (key: string) => boolean): void {
    for (const key of this.entries.keys()) {
      if (predicate(key)) this.entries.delete(key);
    }
    for (const key of this.inFlight.keys()) {
      if (predicate(key)) this.inFlight.delete(key);
    }
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  private removeExpired(now: number): void {
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(key);
    }
  }
}

/** Five-second, 128-entry per-process cache; no browser or shared-proxy caching. */
export const ANALYTICS_READ_CACHE_TTL_MS = DEFAULT_TTL_MS;
export const ANALYTICS_READ_CACHE_MAX_ENTRIES = DEFAULT_MAX_ENTRIES;
export const analyticsReadCache = new BoundedTtlCache(
  ANALYTICS_READ_CACHE_MAX_ENTRIES,
  ANALYTICS_READ_CACHE_TTL_MS,
);

export function invalidateExperimentReportCacheForEnvironment(environmentId: string): void {
  analyticsReadCache.deleteWhere((key) => {
    try {
      const parts: unknown = JSON.parse(key);
      return Array.isArray(parts) &&
        parts[0] === "experiment-report:v1" &&
        parts[3] === environmentId;
    } catch {
      return false;
    }
  });
}
