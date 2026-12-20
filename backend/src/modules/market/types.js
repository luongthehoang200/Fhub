// Shared shapes for market data (JSDoc only; the code is plain JS).
/**
 * @typedef {"stock"|"crypto"} AssetClass
 * @typedef {{ symbol: string, price: number, change: number|null, changePercent: number|null, timestamp: string, currency: string }} Quote
 * @typedef {{ date: string, open: number, high: number, low: number, close: number, volume: number|null }} Bar
 * @typedef {{ source: string, fetchedAt: string, cached: boolean }} Provenance
 */

const CRYPTO = new Set(["BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "DOGE", "AVAX", "DOT", "MATIC", "LTC", "LINK", "TRX", "SHIB", "TON", "USDT", "USDC"]);

/** "btc-usd" -> { base: "BTC", assetClass: "crypto", symbol: "BTC-USD" }; "aapl" -> stock. */
export function parseSymbol(raw) {
  const symbol = String(raw || "").trim().toUpperCase();
  if (!/^[A-Z0-9.\-^=]{1,15}$/.test(symbol)) {
    const err = new Error(`Invalid symbol: ${raw}`);
    err.code = "INVALID_SYMBOL";
    throw err;
  }
  const m = symbol.match(/^([A-Z0-9]+)-(USD|USDT)$/);
  if (m) return { symbol: `${m[1]}-USD`, base: m[1], assetClass: "crypto" };
  if (CRYPTO.has(symbol)) return { symbol: `${symbol}-USD`, base: symbol, assetClass: "crypto" };
  return { symbol, base: symbol, assetClass: "stock" };
}

export const toISODate = (d) => new Date(d).toISOString().slice(0, 10);

/** Finite number or null. Providers return strings, nulls and "None". */
export const num = (v) => {
  const n = typeof v === "string" ? Number(v.replace(/,/g, "")) : Number(v);
  return Number.isFinite(n) ? n : null;
};
