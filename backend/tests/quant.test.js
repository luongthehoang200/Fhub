import { describe, it, expect } from "vitest";
import { summarize, drawdownEpisodes, valueAtRisk, correlation, correlationMatrix, simpleReturns } from "../src/quant/metrics.js";
import { runBacktest, compareWithBuyAndHold } from "../src/quant/backtest.js";

const series = (values, start = "2026-01-01") =>
  values.map((v, i) => ({ date: new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10), value: v }));
const bars = (closes) => series(closes).map((p) => ({ date: p.date, close: p.value }));

describe("metrics (hand-checked)", () => {
  it("total return, drawdown and recovery", () => {
    const s = series([100, 110, 99, 88, 121, 110]);
    const stats = summarize(s);
    expect(stats.totalReturn).toBe(0.1);
    expect(stats.maxDrawdown).toBe(-0.2); // 110 -> 88
    const [dd] = drawdownEpisodes(s);
    expect(dd).toMatchObject({ peakDate: "2026-01-02", troughDate: "2026-01-04", recoveryDate: "2026-01-05", depth: -0.2 });
  });

  it("reports a drawdown still open at the end", () => {
    const [dd] = drawdownEpisodes(series([100, 120, 90]));
    expect(dd).toMatchObject({ depth: -0.25, recoveryDate: null });
  });

  it("returns, correlation and VaR", () => {
    expect(simpleReturns([100, 110, 99])).toEqual([0.10000000000000009, -0.09999999999999998]);
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBe(1);
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBe(-1);
    const rets = Array.from({ length: 100 }, (_, i) => (i - 50) / 1000); // -5% .. +4.9%
    const { var: v, cvar } = valueAtRisk(rets, 0.95);
    expect(v).toBe(0.045);
    expect(cvar).toBeGreaterThan(v);
  });

  it("correlation matrix aligns on shared dates", () => {
    const m = correlationMatrix({ A: series([1, 2, 3, 5]), B: series([2, 4, 6, 10]) });
    expect(m.symbols).toEqual(["A", "B"]);
    expect(m.matrix[0][1]).toBe(1);
  });

  it("annualized volatility of a constant series is zero and Sharpe is undefined", () => {
    const stats = summarize(series([100, 100, 100, 100]));
    expect(stats.annualizedVolatility).toBe(0);
    expect(stats.sharpe).toBeNull();
  });
});

describe("backtest engine", () => {
  it("buy and hold tracks the price exactly (no float drift)", () => {
    const r = runBacktest(bars([100, 150, 120]), { strategy: { type: "buy_and_hold" }, initialCash: 1000 });
    expect(r.finalValue).toBe(1200);
    expect(r.profit).toBe(200);
    expect(r.trades).toHaveLength(1);
  });

  it("DCA buys on schedule and judges return on money invested", () => {
    // Buys $100 on days 0, 2, 4 at 10, 20, 10 => 10 + 5 + 10 = 25 units, final price 10.
    const r = runBacktest(bars([10, 15, 20, 15, 10]), { strategy: { type: "dca", amount: 100, everyDays: 2 } });
    expect(r.invested).toBe(300);
    expect(r.finalValue).toBe(250);
    expect(r.returnOnInvested).toBe(-0.166667);
    expect(r.tradeCount).toBe(3);
  });

  it("take-profit triggers at exactly the threshold, then cools down", () => {
    // Avg cost 100. +30% exactly at 130 (BigNumber, not 129.99999...).
    const r = runBacktest(bars([100, 130, 131, 132]), {
      strategy: { type: "buy_and_hold" },
      initialCash: 1000,
      exits: { takeProfitPct: 30, sellFraction: 0.5, cooldownDays: 30 },
    });
    const sells = r.trades.filter((t) => t.side === "sell");
    expect(sells).toHaveLength(1);
    expect(sells[0]).toMatchObject({ date: "2026-01-02", units: 5, cash: 650 });
  });

  it("stop-loss sells everything", () => {
    const r = runBacktest(bars([100, 95, 89, 120]), { strategy: { type: "buy_and_hold" }, initialCash: 1000, exits: { stopLossPct: 10 } });
    expect(r.trades.at(-1)).toMatchObject({ side: "sell", reason: "stop-loss at -10%" });
    expect(r.finalValue).toBe(890);
  });

  it("SMA crossover enters on a golden cross and exits on a death cross", () => {
    const closes = [10, 10, 10, 10, 11, 12, 13, 14, 13, 11, 9, 8, 8];
    const r = runBacktest(bars(closes), { strategy: { type: "sma_crossover", fast: 2, slow: 4 }, initialCash: 1000 });
    expect(r.trades.map((t) => t.side)).toEqual(["buy", "sell"]);
  });

  it("fees reduce the result", () => {
    const noFee = runBacktest(bars([100, 110]), { strategy: { type: "buy_and_hold" }, initialCash: 1000 });
    const fee = runBacktest(bars([100, 110]), { strategy: { type: "buy_and_hold" }, initialCash: 1000, feeBps: 10 });
    expect(fee.finalValue).toBeLessThan(noFee.finalValue);
    expect(fee.finalValue).toBe(1098.9);
  });

  it("compares with buy-and-hold using the same money", () => {
    const { strategy, buyAndHold } = compareWithBuyAndHold(bars([10, 20, 10, 20]), { strategy: { type: "dca", amount: 50, everyDays: 1 } });
    expect(strategy.invested).toBe(200);
    expect(buyAndHold.finalValue).toBe(400);
  });
});
