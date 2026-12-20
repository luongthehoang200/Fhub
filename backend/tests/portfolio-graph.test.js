import { describe, it, expect } from "vitest";
import { MemorySaver, Command } from "@langchain/langgraph";
import { ScriptedChatModel } from "./helpers/fakes.js";
import { buildPortfolioGraph } from "../src/agents/portfolio/graph.js";

const snapshot = {
  cash: 1000,
  totalValue: 7000,
  positions: [{ symbol: "AAPL", quantity: 30, value: 6000 }],
  prices: { AAPL: 200, MSFT: 400 },
};
const fakeTools = [
  { name: "get_portfolio", invoke: async () => JSON.stringify(snapshot) },
  { name: "get_goals", invoke: async () => JSON.stringify([]) },
  { name: "compute_risk", invoke: async () => JSON.stringify({ perAsset: { AAPL: { maxDrawdown: -0.3 } } }) },
  { name: "get_quote", invoke: async ({ symbol }) => JSON.stringify({ data: { symbol, price: symbol === "SPY" ? 500 : null } }) },
];

function setup(orders) {
  const executed = [];
  const audits = [];
  const graph = buildPortfolioGraph({
    tools: fakeTools,
    getModel: () => new ScriptedChatModel({ respond: () => JSON.stringify({ summary: "AAPL is 86% of the account; trim it.", orders }) }),
    executeOrder: async (o) => {
      executed.push(o);
      return { price: 200, priceSource: "fake" };
    },
    audit: async (kind, detail) => audits.push({ kind, detail }),
    checkpointer: new MemorySaver(),
  });
  return { graph, executed, audits, config: { configurable: { thread_id: `p-${Math.random()}` } } };
}

describe("portfolio graph (human in the loop)", () => {
  it("pauses for approval, with code-enforced limits, then executes only after approval", async () => {
    const { graph, executed, audits, config } = setup([
      { symbol: "AAPL", side: "sell", quantity: 5, reason: "reduce concentration" },
      { symbol: "MSFT", side: "buy", quantity: 100, reason: "diversify" }, // $40,000: over the limit
    ]);
    const first = await graph.invoke({ instruction: "reduce my risk" }, config);
    expect(first.__interrupt__[0].value).toMatchObject({ type: "approval_required", orders: [{ symbol: "AAPL", quantity: 5, estPrice: 200 }] });
    expect(first.__interrupt__[0].value.blocked[0].order.symbol).toBe("MSFT");
    expect(executed).toHaveLength(0); // nothing runs before a human decides
    expect((await graph.getState(config)).next).toEqual(["approve"]);

    const done = await graph.invoke(new Command({ resume: { action: "approve" } }), config);
    expect(done.status).toBe("executed");
    expect(executed).toEqual([{ symbol: "AAPL", side: "sell", quantity: 5 }]);
    expect(done.fills[0]).toMatchObject({ status: "filled", price: 200 });
    expect(audits.map((a) => a.kind)).toEqual(["proposal", "approval"]);
  });

  it("prices symbols the user does not hold yet before checking limits", async () => {
    const { graph, config } = setup([{ symbol: "SPY", side: "buy", quantity: 1, reason: "diversify" }, { symbol: "ZZZ", side: "buy", quantity: 1, reason: "" }]);
    const r = await graph.invoke({ instruction: "diversify" }, config);
    expect(r.checked.allowed).toEqual([expect.objectContaining({ symbol: "SPY", estPrice: 500 })]);
    expect(r.checked.blocked[0].order.symbol).toBe("ZZZ");
  });

  it("does nothing when the human rejects", async () => {
    const { graph, executed, config } = setup([{ symbol: "AAPL", side: "sell", quantity: 1, reason: "" }]);
    await graph.invoke({ instruction: "trim" }, config);
    const done = await graph.invoke(new Command({ resume: { action: "reject", note: "not now" } }), config);
    expect(done.status).toBe("rejected");
    expect(executed).toHaveLength(0);
  });

  it("ends without asking when every proposed order is blocked", async () => {
    const { graph, config } = setup([{ symbol: "AAPL", side: "sell", quantity: 500, reason: "more than held" }]);
    const r = await graph.invoke({ instruction: "sell" }, config);
    expect(r.__interrupt__).toBeUndefined();
    expect(r.status).toBe("nothing_to_do");
    expect(r.checked.blocked[0].reasons.join(" ")).toMatch(/only 30 held/);
  });

  it("rejects a malformed decision", async () => {
    const { graph, executed, config } = setup([{ symbol: "AAPL", side: "sell", quantity: 1, reason: "" }]);
    await graph.invoke({ instruction: "trim" }, config);
    await expect(graph.invoke(new Command({ resume: { action: "yolo" } }), config)).rejects.toThrow();
    expect(executed).toHaveLength(0);
  });
});
