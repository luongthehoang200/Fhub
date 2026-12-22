import { describe, it, expect, inject, afterAll } from "vitest";
import crypto from "node:crypto";
import { Command } from "@langchain/langgraph";
import { createMongoCheckpointer } from "../src/agents/runtime.js";
import { buildPortfolioGraph } from "../src/agents/portfolio/graph.js";
import { ScriptedChatModel } from "./helpers/fakes.js";

// The production checkpointer against a real MongoDB: a run paused on one
// "server" is resumed by a fresh saver instance, as after a restart or on
// another instance.
const savers = [];
afterAll(async () => Promise.all(savers.map((s) => s.close())));

describe("MongoDB checkpointer", () => {
  it("resumes an interrupted portfolio run from a different saver instance", async () => {
    const dbName = `fhub_cp_${crypto.randomUUID().slice(0, 8)}`;
    const snapshot = { cash: 1000, totalValue: 1000, positions: [], prices: { SPY: 100 } };
    const tools = [
      { name: "get_portfolio", invoke: async () => JSON.stringify(snapshot) },
      { name: "get_goals", invoke: async () => "[]" },
    ];
    const executed = [];
    const make = () => {
      const saver = createMongoCheckpointer(inject("mongoUri"), dbName);
      savers.push(saver);
      return buildPortfolioGraph({
        tools,
        getModel: () => new ScriptedChatModel({ respond: () => JSON.stringify({ summary: "Buy SPY", orders: [{ symbol: "SPY", side: "buy", quantity: 2, reason: "" }] }) }),
        executeOrder: async (o) => (executed.push(o), { price: 100, priceSource: "fake" }),
        checkpointer: saver,
      });
    };
    const config = { configurable: { thread_id: "portfolio:restart-test" } };

    const first = await make().invoke({ instruction: "invest" }, config);
    expect(first.__interrupt__[0].value.orders).toHaveLength(1);
    expect(executed).toHaveLength(0);

    const resumed = await make().invoke(new Command({ resume: { action: "approve" } }), config);
    expect(resumed.status).toBe("executed");
    expect(executed).toEqual([{ symbol: "SPY", side: "buy", quantity: 2 }]);
  });
});
