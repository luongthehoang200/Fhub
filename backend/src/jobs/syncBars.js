// Refreshes stored daily bars for the symbols people actually use, so agent runs
// and backtests read MongoDB instead of spending vendor quota.
//
//   npm run jobs:sync-bars                 # once (Render cron job, GitHub Action, crontab)
//   SYNC_SYMBOLS=AAPL,MSFT npm run jobs:sync-bars
import { fileURLToPath } from "node:url";
import UserHolding from "../../Database_Schema/finance/UserHolding.js";
import { logger } from "../lib/logger.js";

export const DEFAULT_SYMBOLS = ["SPY", "QQQ", "VTI", "BND", "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "BTC-USD", "ETH-USD"];

const isoDaysAgo = (n, now) => new Date(now.getTime() - n * 86_400_000).toISOString().slice(0, 10);

/** Default symbols plus every symbol held in a paper portfolio. */
export async function watchedSymbols({ extra = [] } = {}) {
  const held = await UserHolding.distinct("stocks.stockSymbol");
  return [...new Set([...DEFAULT_SYMBOLS, ...extra, ...held].map((s) => String(s).trim().toUpperCase()).filter(Boolean))];
}

/**
 * @param {{ gateway: object, symbols: string[], days?: number, now?: Date, pauseMs?: number }} opts
 * @returns {Promise<{ ok: Array<{symbol, bars, stored, source}>, failed: Array<{symbol, error}> }>}
 */
export async function syncBars({ gateway, symbols, days = 30, now = new Date(), pauseMs = 0 }) {
  const from = isoDaysAgo(days, now);
  const to = now.toISOString().slice(0, 10);
  const ok = [];
  const failed = [];
  for (const symbol of symbols) {
    try {
      const r = await gateway.history(symbol, { from, to, fresh: true });
      ok.push({ symbol, bars: r.data.length, stored: r.stored ?? 0, source: r.provenance.source });
    } catch (err) {
      failed.push({ symbol, error: err.message });
    }
    // Free vendor tiers allow a few calls per minute.
    if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
  }
  return { ok, failed };
}

// CLI entry point.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mongoose = (await import("mongoose")).default;
  const { env } = await import("../config/env.js");
  const { getMarketGateway } = await import("../modules/market/index.js");
  if (!env.mongoUri) {
    logger.error("MONGO_URI is required for the bar sync job");
    process.exit(2);
  }
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 10_000 });
  try {
    const extra = (process.env.SYNC_SYMBOLS || "").split(",").filter(Boolean);
    const symbols = await watchedSymbols({ extra });
    const result = await syncBars({ gateway: getMarketGateway(), symbols, days: Number(process.env.SYNC_DAYS) || 30, pauseMs: Number(process.env.SYNC_PAUSE_MS) || 1500 });
    logger.info("bar sync finished", { symbols: symbols.length, ok: result.ok.length, failed: result.failed });
    process.exitCode = result.ok.length || !symbols.length ? 0 : 1;
  } finally {
    await mongoose.disconnect();
  }
}
