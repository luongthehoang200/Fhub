// A small TTL cache with the same async interface a Redis cache would have.
export function createMemoryCache({ maxEntries = 5000, now = () => Date.now() } = {}) {
  const store = new Map();
  return {
    async get(key) {
      const hit = store.get(key);
      if (!hit) return undefined;
      if (hit.expires <= now()) {
        store.delete(key);
        return undefined;
      }
      return hit.value;
    },
    async set(key, value, ttlMs) {
      if (store.size >= maxEntries) store.delete(store.keys().next().value);
      store.set(key, { value, expires: now() + ttlMs });
    },
    async clear() {
      store.clear();
    },
  };
}
