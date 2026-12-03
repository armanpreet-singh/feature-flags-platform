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

  get<T extends JsonCompatible>(key: string, now = Date.now()): T | undefined {
    this.removeExpired(now);
    const entry = this.entries.get(key);
    if (!entry) return undefined;

    // Map insertion order doubles as the least-recently-used ordering.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return structuredClone(entry.value) as T;
  }

  set<T extends JsonCompatible>(key: string, value: T, now = Date.now()): void {
    if (typeof key !== "string" || key.length === 0) {
      throw new TypeError("Cache keys must be non-empty strings.");
    }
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

  async getOrLoad<T extends JsonCompatible>(
    key: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;

    const existing = this.inFlight.get(key);
    if (existing) return structuredClone(await existing) as T;

    // Keep active loader references bounded too. When the flight map is full,
    // execute an uncached in-flight read; its successful result still enters the LRU.
    if (this.inFlight.size >= this.maxEntries) {
      // Do not cache an untracked loader: an environment invalidation could not fence it.
      return structuredClone(await load());
    }

    // Start the loader before publishing its promise so synchronous loader errors
    // are converted into a rejected promise and shared with concurrent callers.
    const request = (async (): Promise<JsonCompatible> => {
      const loaded = await load();
      this.set(key, loaded);
      return loaded;
    })();
    this.inFlight.set(key, request);

    try {
      return structuredClone(await request) as T;
    } finally {
      if (this.inFlight.get(key) === request) {
        this.inFlight.delete(key);
      }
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
