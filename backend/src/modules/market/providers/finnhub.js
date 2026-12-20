import { num, toISODate } from "../types.js";

// Finnhub: quotes, fundamentals, company news, symbol search (free tier: 60/min).
// Daily candles are a premium endpoint, so history comes from other providers.
export function finnhubProvider({ apiKey, http }) {
  const get = async (path, params) => {
    const { data } = await http.get(`https://finnhub.io/api/v1${path}`, {
      params: { ...params, token: apiKey },
      timeout: 6000,
    });
    if (data?.error) throw new Error(`finnhub: ${data.error}`);
    return data;
  };
  return {
    name: "finnhub",
    assetClasses: ["stock"],
    enabled: Boolean(apiKey),
    async quote({ symbol }) {
      const d = await get("/quote", { symbol });
      if (!num(d.c)) throw new Error("finnhub: empty quote");
      return {
        symbol,
        price: num(d.c),
        change: num(d.d),
        changePercent: num(d.dp),
        timestamp: new Date((d.t || Date.now() / 1000) * 1000).toISOString(),
        currency: "USD",
      };
    },
    async fundamentals({ symbol }) {
      const [profile, metrics] = await Promise.all([
        get("/stock/profile2", { symbol }),
        get("/stock/metric", { symbol, metric: "all" }),
      ]);
      if (!profile?.name) throw new Error("finnhub: unknown symbol");
      const m = metrics?.metric || {};
      return {
        symbol,
        name: profile.name,
        sector: profile.finnhubIndustry || null,
        marketCap: num(profile.marketCapitalization) && num(profile.marketCapitalization) * 1e6,
        peRatio: num(m.peTTM ?? m.peBasicExclExtraTTM),
        eps: num(m.epsTTM),
        dividendYield: num(m.dividendYieldIndicatedAnnual),
        beta: num(m.beta),
        week52High: num(m["52WeekHigh"]),
        week52Low: num(m["52WeekLow"]),
        currency: profile.currency || "USD",
      };
    },
    async news({ symbol, days = 7 }) {
      const to = new Date();
      const from = new Date(to.getTime() - days * 86_400_000);
      const items = await get("/company-news", { symbol, from: toISODate(from), to: toISODate(to) });
      return (items || []).slice(0, 20).map((n) => ({
        headline: n.headline,
        summary: n.summary,
        url: n.url,
        source: n.source,
        publishedAt: new Date(n.datetime * 1000).toISOString(),
      }));
    },
    async search({ query }) {
      const d = await get("/search", { q: query });
      return (d.result || []).slice(0, 10).map((r) => ({ symbol: r.symbol, name: r.description, type: r.type }));
    },
  };
}
