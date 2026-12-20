// Skips a provider for `cooldownMs` after `threshold` consecutive failures, so a
// down or rate-limited API does not slow every request.
export function createCircuitBreaker({ threshold = 3, cooldownMs = 60_000, now = () => Date.now() } = {}) {
  const state = new Map(); // name -> { failures, openUntil }
  return {
    isOpen(name) {
      const s = state.get(name);
      return Boolean(s && s.openUntil > now());
    },
    success(name) {
      state.delete(name);
    },
    failure(name) {
      const s = state.get(name) || { failures: 0, openUntil: 0 };
      s.failures += 1;
      if (s.failures >= threshold) {
        s.openUntil = now() + cooldownMs;
        s.failures = 0;
      }
      state.set(name, s);
    },
    snapshot() {
      return Object.fromEntries([...state].map(([k, v]) => [k, { ...v, open: v.openUntil > now() }]));
    },
  };
}
