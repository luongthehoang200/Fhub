import { describe, it, expect } from "vitest";
import { extractFigures, checkGrounding } from "../src/agents/shared/grounding.js";

const evidence = [
  { tool: "get_quote", args: { symbol: "AAPL" }, output: JSON.stringify({ data: { price: 231.47, changePercent: -1.234 }, provenance: { source: "finnhub" } }) },
  { tool: "compute_risk", args: { symbols: ["AAPL"] }, output: JSON.stringify({ perAsset: { AAPL: { totalReturn: 0.184321, maxDrawdown: -0.152, annualizedVolatility: 0.2811 } } }) },
  { tool: "get_fundamentals", args: { symbol: "AAPL" }, output: JSON.stringify({ data: { marketCap: 3.45e12, peRatio: 35.2 } }) },
];

describe("grounding check", () => {
  it("extracts figures but not years, dates, citations or small counts", () => {
    const figs = extractFigures("In 2025 (Q3 2025, on 2026-01-02) AAPL rose 18.4% [2] to $231.47, one of 3 picks; 200-day SMA50.");
    expect(figs.map((f) => f.raw)).toEqual(["18.4%", "$231.47"]);
  });

  it("accepts rounding and fraction-to-percent conversions", () => {
    const answer = "Apple trades at $231.47 [1], down 1.2% [1]. Over the year it returned 18.4% [2] with a max drawdown of 15.2% [2] and volatility of 28.1% [2]. Market cap is about $3.45 trillion and P/E 35.2 [3].";
    const r = checkGrounding(answer, evidence);
    expect(r).toMatchObject({ ok: true, unsupported: [], badCitations: [] });
    expect(r.figuresChecked).toBe(7);
  });

  it("flags invented numbers and citations to missing evidence", () => {
    const r = checkGrounding("Apple returned 42.0% [2] and analysts expect $300 [7].", evidence);
    expect(r.ok).toBe(false);
    expect(r.unsupported).toEqual(["42.0%", "$300"]);
    expect(r.badCitations).toEqual([7]);
  });

  it("is precision-aware: 18% matches 0.1843 but 18.9% does not", () => {
    expect(checkGrounding("It rose 18% [2].", evidence).ok).toBe(true);
    expect(checkGrounding("It rose 18.9% [2].", evidence).ok).toBe(false);
  });
});
