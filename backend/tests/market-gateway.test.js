import { describe, it, expect } from "vitest";
import { createMarketGateway, cleanBars, coversRange } from "../src/modules/market/gateway.js";
import { createCircuitBreaker } from "../src/modules/market/circuitBreaker.js";
import { createMemoryCache } from "../src/modules/market/cache.js";
import { parseSymbol } from "../src/modules/market/types.js";
import { alphaVantageProvider } from "../src/modules/market/providers/alphaVantage.js";

const provider = (name, impl, assetClasses = ["stock"]) => ({ name, assetClasses, enabled: true, ...impl });
const quote = (price) => async ({ symbol }) => ({ symbol, price, change: 0, changePercent: 0, timestamp: "2026-12-19T00:00:00Z", currency: "USD" });

describe("market data gateway", () => {
  it("falls back to the next provider and records which one answered", async () => {
    const calls = [];
    const gw = createMarketGateway({
      providers: [
        provider("a", { quote: async () => { calls.push("a"); throw new Error("rate limited"); } }),
        provider("b", { quote: async (x) => { calls.push("b"); return quote(101)(x); } }),
      ],
    });
    const r = await gw.quote("aapl");
    expect(r.data.price).toBe(101);
    expect(r.provenance).toMatchObject({ source: "b", cached: false });
    expect(calls).toEqual(["a", "b"]);
  });

  it("caches results and marks them as cached", async () => {
    let n = 0;
    const gw = createMarketGateway({ providers: [provider("a", { quote: async (x) => { n += 1; return quote(5)(x); } })] });
    await gw.quote("MSFT");
    const second = await gw.quote("MSFT");
    expect(n).toBe(1);
    expect(second.provenance.cached).toBe(true);
  });

  it("opens the circuit after repeated failures and skips the provider", async () => {
    let now = 0;
    const breaker = createCircuitBreaker({ threshold: 2, cooldownMs: 1000, now: () => now });
    let aCalls = 0;
    const gw = createMarketGateway({
      breaker,
      cache: createMemoryCache({ now: () => now }),
      providers: [
        provider("a", { quote: async () => { aCalls += 1; throw new Error("down"); } }),
        provider("b", { quote: quote(7) }),
      ],
    });
    for (const s of ["X1", "X2", "X3", "X4"]) await gw.quote(s);
    expect(aCalls).toBe(2); // skipped after the circuit opened
    now = 2000;
    await gw.quote("X5");
    expect(aCalls).toBe(3); // retried after the cooldown
  });

  it("routes crypto to crypto providers only and explains failures", async () => {
    const gw = createMarketGateway({ providers: [provider("stocks", { quote: quote(1) })] });
    await expect(gw.quote("BTC-USD")).rejects.toMatchObject({ code: "MARKET_DATA_UNAVAILABLE" });
    const gw2 = createMarketGateway({ providers: [provider("x", { quote: async () => { throw new Error("boom"); } })] });
    await expect(gw2.quote("AAPL")).rejects.toMatchObject({ attempts: [{ provider: "x", error: "boom" }] });
  });

  it("reads history from the bar store when it covers the range, else fetches and stores", async () => {
    const stored = [];
    const barStore = {
      find: async () => stored,
      upsert: async (sym, bars, source) => { stored.push(...bars.map((b) => ({ ...b, source }))); },
    };
    let fetched = 0;
    const gw = createMarketGateway({
      barStore,
      providers: [provider("p", { history: async () => { fetched += 1; return [{ date: "2026-01-02", close: 10 }, { date: "2026-01-05", close: 11 }, { date: "2026-01-02", close: 10 }]; } })],
    });
    const first = await gw.history("AAPL", { from: "2026-01-01", to: "2026-01-06" });
    expect(first.data).toHaveLength(2); // duplicate removed
    await new Promise((r) => setTimeout(r, 5));
    const second = await gw.history("AAPL", { from: "2026-01-01", to: "2026-01-06" });
    expect(second.provenance.source).toBe("db:p");
    expect(fetched).toBe(1);
  });

  it("parses symbols and rejects junk", () => {
    expect(parseSymbol("btc")).toMatchObject({ symbol: "BTC-USD", assetClass: "crypto" });
    expect(parseSymbol("eth-usdt")).toMatchObject({ symbol: "ETH-USD", base: "ETH" });
    expect(parseSymbol(" brk.b ")).toMatchObject({ symbol: "BRK.B", assetClass: "stock" });
    expect(() => parseSymbol("AAPL; DROP")).toThrow(/Invalid symbol/);
  });

  it("cleans bars and checks range coverage", () => {
    expect(cleanBars([{ date: "2026-01-03", close: 2 }, { date: "2026-01-01", close: 1 }, { date: "2026-01-02", close: NaN }]).map((b) => b.date)).toEqual(["2026-01-01", "2026-01-03"]);
    expect(coversRange([{ date: "2026-01-05" }, { date: "2026-01-30" }], "2026-01-03", "2026-02-01")).toBe(true);
    expect(coversRange([{ date: "2026-01-20" }], "2026-01-01", "2026-01-20")).toBe(false);
  });

  it("treats Alpha Vantage rate-limit notes as errors", async () => {
    const http = { get: async () => ({ data: { Note: "Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day." } }) };
    await expect(alphaVantageProvider({ apiKey: "k", http }).quote({ symbol: "AAPL" })).rejects.toThrow(/alphavantage/);
  });
});
