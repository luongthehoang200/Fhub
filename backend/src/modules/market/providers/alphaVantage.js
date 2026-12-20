import { num } from "../types.js";

// Alpha Vantage: quotes, ~100 days of daily bars on the free tier, company overview.
// Rate-limit responses come back as HTTP 200 with a "Note"/"Information" field.
export function alphaVantageProvider({ apiKey, http }) {
  const get = async (params) => {
    const { data } = await http.get("https://www.alphavantage.co/query", {
      params: { ...params, apikey: apiKey },
      timeout: 8000,
    });
    if (data?.Note || data?.Information || data?.["Error Message"]) {
      throw new Error(`alphavantage: ${data.Note || data.Information || data["Error Message"]}`);
    }
    return data;
  };
  return {
    name: "alphavantage",
    assetClasses: ["stock"],
    enabled: Boolean(apiKey),
    async quote({ symbol }) {
      const q = (await get({ function: "GLOBAL_QUOTE", symbol }))["Global Quote"];
      if (!q || !num(q["05. price"])) throw new Error("alphavantage: empty quote");
      return {
        symbol,
        price: num(q["05. price"]),
        change: num(q["09. change"]),
        changePercent: num(String(q["10. change percent"] || "").replace("%", "")),
        timestamp: new Date(q["07. latest trading day"]).toISOString(),
        currency: "USD",
      };
    },
    async history({ symbol, from, to }) {
      const series = (await get({ function: "TIME_SERIES_DAILY", symbol, outputsize: "compact" }))["Time Series (Daily)"];
      if (!series) throw new Error("alphavantage: no series");
      return Object.entries(series)
        .filter(([date]) => date >= from && date <= to)
        .map(([date, v]) => ({
          date,
          open: num(v["1. open"]),
          high: num(v["2. high"]),
          low: num(v["3. low"]),
          close: num(v["4. close"]),
          volume: num(v["5. volume"]),
        }))
        .sort((a, b) => (a.date < b.date ? -1 : 1));
    },
    async fundamentals({ symbol }) {
      const o = await get({ function: "OVERVIEW", symbol });
      if (!o?.Symbol) throw new Error("alphavantage: unknown symbol");
      return {
        symbol,
        name: o.Name,
        sector: o.Sector || null,
        marketCap: num(o.MarketCapitalization),
        peRatio: num(o.PERatio),
        eps: num(o.EPS),
        dividendYield: num(o.DividendYield) != null ? num(o.DividendYield) * 100 : null,
        beta: num(o.Beta),
        week52High: num(o["52WeekHigh"]),
        week52Low: num(o["52WeekLow"]),
        currency: o.Currency || "USD",
      };
    },
    async search({ query }) {
      const d = await get({ function: "SYMBOL_SEARCH", keywords: query });
      return (d.bestMatches || []).slice(0, 10).map((m) => ({ symbol: m["1. symbol"], name: m["2. name"], type: m["3. type"] }));
    },
  };
}
