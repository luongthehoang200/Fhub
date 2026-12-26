import { describe, it, expect } from "vitest";
import { summarize, checkOrder, assistantNote, plainSymbol } from "../src/views/FinInvest/simulator/portfolio.js";
import { QUIZ, quizQuestion } from "../src/views/FinInvest/simulator/quizBank.js";

const snapshot = {
  cash: 9200,
  investedValue: 1000,
  totalValue: 10200,
  positions: [
    { symbol: "AAPL", quantity: 4, avgCost: 200, price: 250, value: 1000, unrealizedPnl: 200, weight: 1000 / 10200 },
    { symbol: "ZZZZ", quantity: 1, avgCost: 10, price: null, value: null, unrealizedPnl: null, weight: null },
  ],
};

describe("simulator portfolio helpers", () => {
  it("summarizes the server's snapshot into the account and holdings rows", () => {
    const s = summarize(snapshot);
    expect(s).toMatchObject({ cash: 9200, stockValue: 1000, total: 10200, unrealized: 200, unpriced: ["ZZZZ"] });
    expect(s.holdings[0]).toMatchObject({ symbol: "AAPL", price: 250, value: 1000, pnl: 200, pnlPct: 25 });
    expect(s.holdings[1]).toMatchObject({ symbol: "ZZZZ", price: null, pnl: null, pnlPct: null });
    expect(summarize(null)).toMatchObject({ cash: 0, total: 0, holdings: [] });
  });

  it("accepts ticker-like symbols and whole positive share counts only", () => {
    expect(checkOrder({ symbol: " aapl ", quantity: "3" })).toEqual({ ok: true, symbol: "AAPL", quantity: 3 });
    expect(checkOrder({ symbol: "BRK.B", quantity: 1 }).ok).toBe(true);
    for (const bad of [{ symbol: "", quantity: 1 }, { symbol: "AAPL", quantity: 0 }, { symbol: "AAPL", quantity: 1.5 }, { symbol: "<script>", quantity: 1 }, { symbol: "AAPL", quantity: -2 }]) {
      expect(checkOrder(bad).ok).toBe(false);
    }
    expect(plainSymbol("NASDAQ:aapl")).toBe("AAPL");
  });

  it("writes the assistant note from real numbers, in English or Vietnamese", () => {
    expect(assistantNote(summarize({ cash: 10000, positions: [] }))).toBe("You have $10,000.00 in cash and no holdings yet. Try a small buy to see how orders work.");
    expect(assistantNote(summarize(snapshot))).toBe("You hold 2 stocks in a $10,200.00 account, with +$200.00 unrealized.");
    const concentrated = summarize({ cash: 100, investedValue: 900, totalValue: 1000, positions: [{ symbol: "TSLA", quantity: 3, avgCost: 400, price: 300, value: 900, unrealizedPnl: -300, weight: 0.9 }] });
    expect(assistantNote(concentrated)).toBe("You hold 1 stock in a $1,000.00 account, with -$300.00 unrealized. TSLA is 90% of the account; more than half in one stock is concentrated.");
    expect(assistantNote(concentrated, "vi")).toMatch(/^Bạn đang giữ 1 mã/);
  });
});

describe("simulator quiz bank", () => {
  it("has a valid answer and the same options count in both languages for every question", () => {
    for (const item of QUIZ) {
      expect(item.en.options).toHaveLength(item.vi.options.length);
      expect(item.answer).toBeGreaterThanOrEqual(0);
      expect(item.answer).toBeLessThan(item.en.options.length);
    }
  });

  it("wraps around and falls back to English", () => {
    expect(quizQuestion(QUIZ.length).text).toBe(quizQuestion(0).text);
    expect(quizQuestion(0, "fr").text).toBe(QUIZ[0].en.q);
    expect(quizQuestion(0, "vi").text).toBe(QUIZ[0].vi.q);
  });
});
