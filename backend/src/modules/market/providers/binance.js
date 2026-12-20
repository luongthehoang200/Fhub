import { num, toISODate } from "../types.js";

// Binance public market data (no key needed). Symbols like BTC-USD map to BTCUSDT.
export function binanceProvider({ http, baseUrl = "https://api.binance.com" }) {
  const pair = (base) => `${base}USDT`;
  return {
    name: "binance",
    assetClasses: ["crypto"],
    enabled: true,
    async quote({ symbol, base }) {
      const { data } = await http.get(`${baseUrl}/api/v3/ticker/24hr`, { params: { symbol: pair(base) }, timeout: 5000 });
      return {
        symbol,
        price: num(data.lastPrice),
        change: num(data.priceChange),
        changePercent: num(data.priceChangePercent),
        timestamp: new Date(data.closeTime || Date.now()).toISOString(),
        currency: "USD",
      };
    },
    async history({ base, from, to }) {
      const start = Date.parse(`${from}T00:00:00Z`);
      const end = Date.parse(`${to}T23:59:59Z`);
      const bars = [];
      let cursor = start;
      // 1000 daily bars per request; loop for long ranges.
      for (let i = 0; i < 5 && cursor <= end; i += 1) {
        const { data } = await http.get(`${baseUrl}/api/v3/klines`, {
          params: { symbol: pair(base), interval: "1d", startTime: cursor, endTime: end, limit: 1000 },
          timeout: 8000,
        });
        if (!data?.length) break;
        for (const k of data) {
          bars.push({ date: toISODate(k[0]), open: num(k[1]), high: num(k[2]), low: num(k[3]), close: num(k[4]), volume: num(k[5]) });
        }
        cursor = data[data.length - 1][0] + 86_400_000;
        if (data.length < 1000) break;
      }
      return bars;
    },
  };
}
