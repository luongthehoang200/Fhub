// Fixed-window in-memory limiter, keyed by user id when logged in, else IP.
// Good for a single server; swap the Map for Redis when running several.
export function rateLimit({ windowMs, max, key, name = "requests" }) {
  const hits = new Map();
  const keyOf = key || ((req) => (req.user?._id ? `u:${req.user._id}` : `ip:${req.ip}`));
  return (req, res, next) => {
    const now = Date.now();
    const k = keyOf(req);
    const entry = hits.get(k);
    if (!entry || now - entry.start > windowMs) {
      hits.set(k, { start: now, count: 1 });
    } else if (++entry.count > max) {
      const seconds = Math.ceil((entry.start + windowMs - now) / 1000);
      res.set("Retry-After", String(seconds));
      // Respond directly: a route-level error handler must not be able to turn
      // this into a different status (the login route used to report it as 401).
      return res.status(429).json({ error: { code: "TOO_MANY_REQUESTS", message: `Too many ${name}. Try again in ${seconds} seconds.` } });
    }
    if (hits.size > 50_000) hits.clear();
    next();
  };
}
