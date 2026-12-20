import { num, toISODate } from "../types.js";

// Polygon.io (now "Massive"): daily aggregates, previous close, news.
export function polygonProvider({ apiKey, http }) {
  const get = async (path, params = {}) => {
    const { data } = await http.get(`https://api.polygon.io${path}`, {
      params: { ...params, apiKey },
      timeout: 8000,
    });
    if (data?.status === "ERROR" || data?.error) throw new Error(`polygon: ${data.error || data.message}`);
    return data;
  };
  return {
    name: "polygon",
    assetClasses: ["stock"],
    enabled: Boolean(apiKey),
    async quote({ symbol }) {
      const d = await get(`/v2/aggs/ticker/${encodeURIComponent(symbol)}/prev`, { adjusted: true });
      const r = d.results?.[0];
      if (!r) throw new Error("polygon: no previous close");
      return {
        symbol,
        price: num(r.c),
        change: num(r.c) - num(r.o),
        changePercent: num(r.o) ? ((num(r.c) - num(r.o)) / num(r.o)) * 100 : null,
        timestamp: new Date(r.t).toISOString(),
        currency: "USD",
      };
    },
    async history({ symbol, from, to }) {
      const d = await get(
        `/v2/aggs/ticker/${encodeURIComponent(symbol)}/range/1/day/${from}/${to}`,
        { adjusted: true, sort: "asc", limit: 50000 }
      );
      return (d.results || []).map((r) => ({
        date: toISODate(r.t),
        open: num(r.o),
        high: num(r.h),
        low: num(r.l),
        close: num(r.c),
        volume: num(r.v),
      }));
    },
    async news({ symbol }) {
      const d = await get("/v2/reference/news", { ticker: symbol, limit: 20, order: "desc" });
      return (d.results || []).map((n) => ({
        headline: n.title,
        summary: n.description || "",
        url: n.article_url,
        source: n.publisher?.name || "polygon",
        publishedAt: n.published_utc,
      }));
    },
  };
}
