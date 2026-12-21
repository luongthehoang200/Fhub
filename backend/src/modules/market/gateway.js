import { parseSymbol, toISODate } from "./types.js";
import { createMemoryCache } from "./cache.js";
import { createCircuitBreaker } from "./circuitBreaker.js";
import { logger } from "../../lib/logger.js";

const TTL = {
  quote: 30_000,
  history: 6 * 60 * 60_000,
  fundamentals: 24 * 60 * 60_000,
  news: 15 * 60_000,
  search: 24 * 60 * 60_000,
};

export class MarketDataError extends Error {
  constructor(message, attempts = []) {
    super(message);
    this.code = "MARKET_DATA_UNAVAILABLE";
    this.attempts = attempts;
  }
}

/**
 * One interface over many market-data APIs.
 * - Tries providers in order for the symbol's asset class (fallback chain).
 * - Skips providers whose circuit breaker is open.
 * - Caches results; daily bars are also read from / written to a bar store.
 * - Every result carries provenance: { source, fetchedAt, cached }.
 *
 * @param {object} deps
 * @param {Array} deps.providers provider adapters (see ./providers)
 * @param {object} [deps.barStore] { find(symbol, from, to), upsert(symbol, bars, source) }
 */
export function createMarketGateway({ providers, cache = createMemoryCache(), breaker = createCircuitBreaker(), barStore = null, now = () => new Date() }) {
  const active = providers.filter((p) => p.enabled !== false);

  async function attempt(kind, parsed, args, cacheKey) {
    const hit = await cache.get(cacheKey);
    if (hit) return { ...hit, provenance: { ...hit.provenance, cached: true } };

    const chain = active.filter((p) => typeof p[kind] === "function" && p.assetClasses.includes(parsed.assetClass));
    const attempts = [];
    for (const provider of chain) {
      if (breaker.isOpen(provider.name)) {
        attempts.push({ provider: provider.name, error: "circuit open" });
        continue;
      }
      try {
        const data = await provider[kind]({ ...parsed, ...args });
        const empty = data == null || (Array.isArray(data) && data.length === 0 && kind === "history");
        if (empty) throw new Error("empty result");
        breaker.success(provider.name);
        const result = { data, provenance: { source: provider.name, fetchedAt: now().toISOString(), cached: false } };
        await cache.set(cacheKey, result, TTL[kind]);
        return result;
      } catch (err) {
        breaker.failure(provider.name);
        attempts.push({ provider: provider.name, error: String(err.message || err).slice(0, 200) });
        logger.debug(`market ${kind} failed`, { provider: provider.name, symbol: parsed.symbol, err: err.message });
      }
    }
    throw new MarketDataError(
      chain.length ? `No provider could serve ${kind} for ${parsed.symbol}` : `No provider configured for ${kind} of ${parsed.assetClass}`,
      attempts
    );
  }

  return {
    providers: active.map((p) => ({ name: p.name, assetClasses: p.assetClasses })),
    breakerState: () => breaker.snapshot(),

    async quote(symbol) {
      const parsed = parseSymbol(symbol);
      return attempt("quote", parsed, {}, `quote:${parsed.symbol}`);
    },

    /**
     * Daily bars between two YYYY-MM-DD dates (inclusive).
     * fresh: skip stored bars and wait for the store write (used by the sync job).
     */
    async history(symbol, { from, to, fresh = false } = {}) {
      const parsed = parseSymbol(symbol);
      const end = to || toISODate(now());
      const start = from || toISODate(new Date(Date.parse(end) - 365 * 86_400_000));
      if (start > end) throw new MarketDataError("`from` must be on or before `to`");

      if (barStore && !fresh) {
        const stored = await barStore.find(parsed.symbol, start, end);
        // Use stored bars when they cover the range (allowing weekends/holidays).
        if (stored.length && coversRange(stored, start, end)) {
          return { data: stored, provenance: { source: `db:${stored[0].source || "store"}`, fetchedAt: now().toISOString(), cached: true } };
        }
      }
      const result = await attempt("history", parsed, { from: start, to: end }, `history:${parsed.symbol}:${start}:${end}`);
      result.data = cleanBars(result.data);
      if (barStore && !result.provenance.cached) {
        const write = barStore.upsert(parsed.symbol, result.data, result.provenance.source).catch((err) => {
          logger.warn("bar store upsert failed", { err: err.message });
          return 0;
        });
        if (fresh) result.stored = await write;
      }
      return result;
    },

    async fundamentals(symbol) {
      const parsed = parseSymbol(symbol);
      return attempt("fundamentals", parsed, {}, `fundamentals:${parsed.symbol}`);
    },

    async news(symbol, { days = 7 } = {}) {
      const parsed = parseSymbol(symbol);
      return attempt("news", parsed, { days }, `news:${parsed.symbol}:${days}`);
    },

    async search(query) {
      const q = String(query || "").trim().slice(0, 50);
      if (!q) return { data: [], provenance: { source: "none", fetchedAt: now().toISOString(), cached: false } };
      return attempt("search", { symbol: q, base: q, assetClass: "stock" }, { query: q }, `search:${q.toLowerCase()}`);
    },
  };
}

/** Sort by date, drop duplicates and bars without a valid close. */
export function cleanBars(bars) {
  const byDate = new Map();
  for (const b of bars || []) {
    if (b && b.date && Number.isFinite(b.close) && b.close > 0) byDate.set(b.date, b);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Stored bars cover [start, end] if the first and last bars are within 4 days of
// the edges (weekends and holidays have no bars).
export function coversRange(bars, start, end) {
  const first = Date.parse(bars[0].date);
  const last = Date.parse(bars[bars.length - 1].date);
  const slack = 4 * 86_400_000;
  return first - Date.parse(start) <= slack && Date.parse(end) - last <= slack;
}
