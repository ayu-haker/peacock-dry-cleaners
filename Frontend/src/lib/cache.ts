/**
 * Centralized in-memory client-side TTL cache with request de-duplication.
 *
 * Keeps tab navigation instant (0ms render from memory) while preventing
 * redundant MongoDB queries and network round-trips.
 *
 * - In-memory only (cleared on page reload / logout, never leaks to localStorage).
 * - Fresh within `staleTime`; evicted (and deleted) once past `ttl`.
 * - Automatic request de-duplication (concurrent calls share the same Promise).
 * - Targeted invalidation after mutations (status advance, scan, edit).
 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  /** Hard-expiry: the entry is deleted once read after this time (bounds memory). */
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

export interface CacheOptions {
  /** Milliseconds before cached data is considered stale. Default: 30,000 (30s) */
  staleTime?: number;
  /** Milliseconds before a cached entry is evicted/deleted. Default: 300,000 (5 mins) */
  ttl?: number;
  /** If true, force bypass cache and fetch fresh data. */
  force?: boolean;
}

/** Return a live entry, deleting (and treating as a miss) anything past its ttl. */
function liveEntry<T>(key: string, now: number): CacheEntry<T> | undefined {
  const entry = cache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  if (now >= entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry;
}

/** Fetch with memory cache (TTL) + request de-duplication. */
export async function cachedFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: CacheOptions = {},
): Promise<T> {
  const { staleTime = 30_000, ttl = 300_000, force = false } = options;
  const now = Date.now();

  // 1. If not forcing, serve a still-fresh cached value.
  if (!force) {
    const entry = liveEntry<T>(key, now);
    if (entry && now - entry.timestamp < staleTime) {
      return entry.data;
    }
  }

  // 2. De-dupe: share an active in-flight request for the same key.
  const existingPromise = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existingPromise) {
    return existingPromise;
  }

  // 3. Execute fetcher.
  const promise = fetcher()
    .then((data) => {
      cache.set(key, { data, timestamp: Date.now(), expiresAt: Date.now() + ttl });
      inFlightRequests.delete(key);
      return data;
    })
    .catch((err) => {
      inFlightRequests.delete(key);
      throw err;
    });

  inFlightRequests.set(key, promise);
  return promise;
}

/**
 * Invalidate all cached entries matching a key prefix (or all if omitted). Also
 * drops matching in-flight requests so a fetch started just before a mutation
 * can't repopulate the cache with pre-mutation data.
 * E.g. invalidateCache('orders:') after advancing status / creating an order.
 */
export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    cache.clear();
    inFlightRequests.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
  for (const key of inFlightRequests.keys()) {
    if (key.startsWith(prefix)) inFlightRequests.delete(key);
  }
}

/** Read the current cache value synchronously if still live (for instant UI state). */
export function getCachedValue<T>(key: string): T | undefined {
  return liveEntry<T>(key, Date.now())?.data;
}
