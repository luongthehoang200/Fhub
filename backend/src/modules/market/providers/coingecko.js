import { num, toISODate } from "../types.js";

const IDS = {
  BTC: "bitcoin", ETH: "ethereum", SOL: "solana", BNB: "binancecoin", XRP: "ripple",
  ADA: "cardano", DOGE: "dogecoin", AVAX: "avalanche-2", DOT: "polkadot", MATIC: "matic-network",
  LTC: "litecoin", LINK: "chainlink", TRX: "tron", SHIB: "shiba-inu", TON: "the-open-network",
  USDT: "tether", USDC: "usd-coin",
};

// CoinGecko: crypto quotes and daily closes. A free Demo key raises limits.
export function coingeckoProvider({ apiKey, http }) {
  const headers = apiKey ? { "x-cg-demo-api-key": apiKey } : {};
  const idFor = (base) => {
    const id = IDS[base];
    if (!id) throw new Error(`coingecko: unknown coin ${base}`);
    return id;
  };
  return {
    name: "coingecko",
    assetClasses: ["crypto"],
    enabled: true,
    async quote({ symbol, base }) {
      const id = idFor(base);
      const { data } = await http.get("https://api.coingecko.com/api/v3/simple/price", {
        params: { ids: id, vs_currencies: "usd", include_24hr_change: true, include_last_updated_at: true },
        headers,
        timeout: 6000,
      });
      const d = data?.[id];
      if (!d?.usd) throw new Error("coingecko: empty quote");
      return {
        symbol,
        price: num(d.usd),
        change: null,
        changePercent: num(d.usd_24h_change),
        timestamp: new Date((d.last_updated_at || Date.now() / 1000) * 1000).toISOString(),
        currency: "USD",
      };
    },
    async history({ base, from, to }) {
      const id = idFor(base);
      const { data } = await http.get(`https://api.coingecko.com/api/v3/coins/${id}/market_chart/range`, {
        params: { vs_currency: "usd", from: Date.parse(`${from}T00:00:00Z`) / 1000, to: Date.parse(`${to}T23:59:59Z`) / 1000 },
        headers,
        timeout: 8000,
      });
      // CoinGecko returns points, not candles: keep the last price of each UTC day
      // as the close, and use the day's min/max/first as OHLC.
      const byDay = new Map();
      for (const [ts, price] of data?.prices || []) {
        const day = toISODate(ts);
        const bar = byDay.get(day);
        if (!bar) byDay.set(day, { date: day, open: price, high: price, low: price, close: price, volume: null });
        else {
          bar.high = Math.max(bar.high, price);
          bar.low = Math.min(bar.low, price);
          bar.close = price;
        }
      }
      return [...byDay.values()];
    },
  };
}
