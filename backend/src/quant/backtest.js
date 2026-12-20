import BigNumber from "bignumber.js";
import { summarize } from "./metrics.js";

// Backtests on daily bars. Cash and units are BigNumber, so threshold checks
// (take-profit at exactly +30%) are not thrown off by float rounding.
BigNumber.config({ DECIMAL_PLACES: 18, ROUNDING_MODE: BigNumber.ROUND_HALF_EVEN });

const bn = (x) => new BigNumber(x);
const money = (x) => Number(bn(x).toFixed(2));
const qty = (x) => Number(bn(x).toFixed(8));

/**
 * @typedef {{ date: string, close: number }} Bar
 * @typedef {{ type: "buy_and_hold" }
 *   | { type: "dca", amount: number, everyDays: number }
 *   | { type: "sma_crossover", fast: number, slow: number }} Strategy
 * @typedef {{ takeProfitPct?: number, stopLossPct?: number, sellFraction?: number, cooldownDays?: number }} Exits
 */

/**
 * @param {Bar[]} bars ascending daily closes
 * @param {{ strategy: Strategy, initialCash?: number, feeBps?: number, exits?: Exits, periodsPerYear?: number }} config
 */
export function runBacktest(bars, { strategy, initialCash = 10_000, feeBps = 0, exits = {}, periodsPerYear = 252 }) {
  if (!Array.isArray(bars) || bars.length < 2) throw new Error("Need at least two bars to backtest");
  const fee = bn(feeBps).div(10_000);
  let cash = bn(strategy.type === "dca" ? 0 : initialCash);
  let units = bn(0);
  let costBasis = bn(0); // total cash paid for the units currently held
  let invested = bn(strategy.type === "dca" ? 0 : initialCash);
  let lastExitIndex = -Infinity;
  const trades = [];
  const equity = [];

  const buy = (i, cashToSpend, reason) => {
    const spend = BigNumber.min(cashToSpend, cash);
    if (spend.lte(0)) return;
    const price = bn(bars[i].close);
    const net = spend.times(bn(1).minus(fee));
    const bought = net.div(price);
    cash = cash.minus(spend);
    units = units.plus(bought);
    costBasis = costBasis.plus(spend);
    trades.push({ date: bars[i].date, side: "buy", price: Number(price), units: qty(bought), cash: money(spend), reason });
  };

  const sell = (i, fraction, reason) => {
    if (units.lte(0)) return;
    const price = bn(bars[i].close);
    const sold = units.times(fraction);
    const proceeds = sold.times(price).times(bn(1).minus(fee));
    costBasis = costBasis.times(bn(1).minus(fraction));
    units = units.minus(sold);
    cash = cash.plus(proceeds);
    trades.push({ date: bars[i].date, side: "sell", price: Number(price), units: qty(sold), cash: money(proceeds), reason });
  };

  const sma = (i, n) => {
    if (i + 1 < n) return null;
    let s = 0;
    for (let k = i - n + 1; k <= i; k += 1) s += bars[k].close;
    return s / n;
  };

  for (let i = 0; i < bars.length; i += 1) {
    const price = bn(bars[i].close);

    if (strategy.type === "buy_and_hold" && i === 0) buy(i, cash, "initial buy");

    if (strategy.type === "dca" && i % Math.max(1, strategy.everyDays) === 0) {
      cash = cash.plus(strategy.amount);
      invested = invested.plus(strategy.amount);
      buy(i, bn(strategy.amount), "scheduled buy");
    }

    if (strategy.type === "sma_crossover" && i > 0) {
      const f0 = sma(i - 1, strategy.fast), s0 = sma(i - 1, strategy.slow);
      const f1 = sma(i, strategy.fast), s1 = sma(i, strategy.slow);
      if (f0 != null && s0 != null && f1 != null && s1 != null) {
        if (f0 <= s0 && f1 > s1 && units.isZero()) buy(i, cash, `SMA${strategy.fast} crossed above SMA${strategy.slow}`);
        else if (f0 >= s0 && f1 < s1 && units.gt(0)) sell(i, bn(1), `SMA${strategy.fast} crossed below SMA${strategy.slow}`);
      }
    }

    // Take-profit / stop-loss on the position's average cost, with a cooldown so a
    // partial sale does not re-trigger every day while the price stays high.
    if (units.gt(0) && i - lastExitIndex >= (exits.cooldownDays ?? 30)) {
      const avgCost = costBasis.div(units);
      const gain = price.div(avgCost).minus(1);
      const fraction = bn(exits.sellFraction ?? 1);
      if (exits.takeProfitPct != null && gain.gte(bn(exits.takeProfitPct).div(100))) {
        sell(i, fraction, `take-profit at +${exits.takeProfitPct}%`);
        lastExitIndex = i;
      } else if (exits.stopLossPct != null && gain.lte(bn(exits.stopLossPct).div(-100))) {
        sell(i, fraction, `stop-loss at -${exits.stopLossPct}%`);
        lastExitIndex = i;
      }
    }

    equity.push({ date: bars[i].date, value: Number(cash.plus(units.times(price)).toFixed(2)), invested: money(invested) });
  }

  const finalValue = bn(equity[equity.length - 1].value);
  // DCA adds money over time, so judge it by profit on money invested, and
  // compute risk metrics on a "growth of $1" index that ignores deposits.
  const index = timeWeightedIndex(equity);
  const stats = summarize(index, { periodsPerYear });
  return {
    strategy,
    exits,
    feeBps,
    invested: money(invested),
    finalValue: money(finalValue),
    profit: money(finalValue.minus(invested)),
    returnOnInvested: invested.gt(0) ? Number(finalValue.div(invested).minus(1).toFixed(6)) : null,
    trades,
    tradeCount: trades.length,
    stats,
    equity,
  };
}

// Strips deposits out of an equity curve: each day's return is computed on the
// value before that day's deposit.
function timeWeightedIndex(equity) {
  const out = [{ date: equity[0].date, value: 1 }];
  let level = 1;
  for (let i = 1; i < equity.length; i += 1) {
    const deposit = equity[i].invested - equity[i - 1].invested;
    const prev = equity[i - 1].value;
    if (prev > 0) level *= (equity[i].value - deposit) / prev;
    out.push({ date: equity[i].date, value: level });
  }
  return out;
}

/** Runs a strategy and buy-and-hold on the same bars, for an honest comparison. */
export function compareWithBuyAndHold(bars, config) {
  const strategyResult = runBacktest(bars, config);
  const benchmark = runBacktest(bars, {
    ...config,
    strategy: { type: "buy_and_hold" },
    exits: {},
    initialCash: config.strategy.type === "dca" ? strategyResult.invested : config.initialCash ?? 10_000,
  });
  return {
    strategy: strategyResult,
    buyAndHold: {
      finalValue: benchmark.finalValue,
      returnOnInvested: benchmark.returnOnInvested,
      stats: benchmark.stats,
    },
  };
}
