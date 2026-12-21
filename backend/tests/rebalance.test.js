import { describe, it, expect } from "vitest";
import { MemorySaver, Command } from "@langchain/langgraph";
import { planRebalance } from "../src/quant/rebalance.js";
import { buildPortfolioGraph } from "../src/agents/portfolio/graph.js";
import { ScriptedChatModel } from "./helpers/fakes.js";

describe("planRebalance", () => {
  it("sells over-weight positions first, then buys with the proceeds (hand-checked)", () => {
    // Total = 1000 cash + 30 AAPL x 200 = 7000. Targets: AAPL 40% (2800), SPY 50% (3500).
    const r = planRebalance({ cash: 1000, positions: { AAPL: { quantity: 30 } }, prices: { AAPL: 200, SPY: 500 }, targets: { AAPL: 0.4, SPY: 0.5 } });
    expect(r.orders).toEqual([
      { symbol: "AAPL", side: "sell", quantity: 16, estValue: 3200, reason: "reduce to 40.0% target" },
      { symbol: "SPY", side: "buy", quantity: 7, estValue: 3500, reason: "raise to 50.0% target" },
    ]);
    expect(r.cashAfter).toBe(700);
    expect(r.after).toEqual({ AAPL: 0.4, SPY: 0.5 });
    expect(r.before.AAPL).toBe(0.8571);
  });

  it("leaves unlisted holdings alone unless asked, and respects available cash", () => {
    const base = { cash: 100, positions: { TSLA: { quantity: 10 } }, prices: { TSLA: 300, SPY: 500 }, targets: { SPY: 0.5 } };
    expect(planRebalance(base).orders).toEqual([]); // $100 cash cannot buy one SPY share
    const r = planRebalance({ ...base, sellUnlisted: true });
    expect(r.orders.map((o) => `${o.side} ${o.quantity} ${o.symbol}`)).toEqual(["sell 10 TSLA", "buy 3 SPY"]);
  });

  it("skips tiny trades, supports fractional shares and validates targets", () => {
    expect(planRebalance({ cash: 1000, positions: { SPY: { quantity: 1 } }, prices: { SPY: 500 }, targets: { SPY: 0.51 } }).orders).toEqual([]);
    const f = planRebalance({ cash: 1000, positions: {}, prices: { SPY: 300 }, targets: { SPY: 0.5 }, fractional: true });
    expect(f.orders[0].quantity).toBe(1.6666);
    expect(() => planRebalance({ cash: 1, prices: {}, targets: { A: 0.7, B: 0.5 } })).toThrow(/more than 100%/);
    expect(() => planRebalance({ cash: 1, prices: {}, targets: { A: -1 } })).toThrow();
  });

  it("reports symbols without a price", () => {
    const r = planRebalance({ cash: 1000, positions: {}, prices: {}, targets: { ZZZ: 0.5 } });
    expect(r.unpriced).toEqual(["ZZZ"]);
    expect(r.orders).toEqual([]);
  });
});

describe("portfolio agent with target weights", () => {
  const snapshot = { cash: 1000, totalValue: 7000, positions: [{ symbol: "AAPL", quantity: 30, value: 6000 }], prices: { AAPL: 200 } };
  const tools = [
    { name: "get_portfolio", invoke: async () => JSON.stringify(snapshot) },
    { name: "get_goals", invoke: async () => "[]" },
    { name: "compute_risk", invoke: async () => "{}" },
    { name: "get_quote", invoke: async ({ symbol }) => JSON.stringify({ data: { price: { SPY: 500 }[symbol] } }) },
  ];

  it("turns model-chosen targets into orders computed in code, and the guard allows buys funded by sells", async () => {
    const executed = [];
    const graph = buildPortfolioGraph({
      tools,
      getModel: () => new ScriptedChatModel({ respond: () => JSON.stringify({ summary: "Diversify: 40% AAPL, 35% SPY.", targets: { aapl: 0.4, spy: 0.35 } }) }),
      executeOrder: async (o) => (executed.push(o), { price: 1, priceSource: "fake" }),
      checkpointer: new MemorySaver(),
    });
    const config = { configurable: { thread_id: "rb-1" } };
    const r = await graph.invoke({ instruction: "rebalance to 40% AAPL and 35% SPY" }, config);
    expect(r.proposal.orders.map((o) => `${o.side} ${o.quantity} ${o.symbol}`)).toEqual(["sell 16 AAPL", "buy 4 SPY"]);
    expect(r.proposal.plan.after).toEqual({ AAPL: 0.4, SPY: 0.2857 });
    // The $2,000 SPY buy needs cash from the AAPL sale ($1,000 on hand): allowed because the guard runs in order.
    expect(r.checked.allowed.map((o) => o.symbol)).toEqual(["AAPL", "SPY"]);
    expect(r.checked.blocked).toEqual([]);
    await graph.invoke(new Command({ resume: { action: "approve" } }), config);
    expect(executed.map((o) => o.side)).toEqual(["sell", "buy"]);
  });

  it("still blocks targets that break the position limit", async () => {
    const graph = buildPortfolioGraph({
      tools,
      getModel: () => new ScriptedChatModel({ respond: () => JSON.stringify({ summary: "Mostly SPY.", targets: { SPY: 0.9, AAPL: 0.05 } }) }),
      executeOrder: async () => ({}),
      checkpointer: new MemorySaver(),
    });
    const r = await graph.invoke({ instruction: "90% SPY" }, { configurable: { thread_id: "rb-2" } });
    const spy = r.checked.blocked.find((b) => b.order.symbol === "SPY");
    expect(spy.reasons.join(" ")).toMatch(/limit/);
  });
});
