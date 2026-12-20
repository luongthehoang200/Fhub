import { describe, it, expect } from "vitest";
import { MemorySaver } from "@langchain/langgraph";
import { AIMessage } from "@langchain/core/messages";
import { ScriptedChatModel, toolCall, fakeGateway } from "./helpers/fakes.js";
import { connectFhubTools } from "../src/agents/shared/mcpTools.js";
import { buildResearchGraph } from "../src/agents/research/graph.js";

const hasToolResults = (messages) => messages.some((m) => m.getType?.() === "tool");
const lastHuman = (messages) => [...messages].reverse().find((m) => m.getType?.() === "human")?.content ?? "";

async function run(respond, question, opts = {}) {
  const toolset = await connectFhubTools({ gateway: fakeGateway() });
  const log = [];
  const graph = buildResearchGraph({
    tools: toolset.tools,
    getModel: ({ tier }) => new ScriptedChatModel({ respond, tier, log }),
    checkpointer: new MemorySaver(),
    ...opts,
  });
  const events = [];
  const config = { configurable: { thread_id: `t-${Math.random()}` }, streamMode: ["custom", "values"] };
  let state;
  for await (const [mode, chunk] of await graph.stream({ question }, config)) {
    if (mode === "custom") events.push(chunk);
    else state = chunk;
  }
  await toolset.close();
  return { state, events, log };
}

describe("research graph (LangGraph + MCP tools)", () => {
  it("quick route: one tool call, grounded answer", async () => {
    const { state, events } = await run((messages, ctx) => {
      if (ctx.system.startsWith("You classify")) return JSON.stringify({ route: "quick", symbols: ["AAPL"] });
      if (!hasToolResults(messages)) return toolCall("get_quote", { symbol: "AAPL" });
      return "Apple last traded at $200 [1].";
    }, "What is Apple's price?");
    expect(state.route).toBe("quick");
    expect(state.answer).toBe("Apple last traded at $200 [1].");
    expect(state.verification).toMatchObject({ ok: true });
    expect(events.some((e) => e.type === "tool" && e.name === "get_quote")).toBe(true);
  });

  it("deep route: plans, researches in parallel, computes risk in code, and revises an ungrounded draft", async () => {
    let drafts = 0;
    const { state, events, log } = await run((messages, ctx) => {
      if (ctx.system.startsWith("You classify")) return JSON.stringify({ route: "deep", symbols: ["aapl"] });
      if (ctx.system.startsWith("You plan")) return "```json\n" + JSON.stringify({ tasks: [{ id: "t1", question: "Current AAPL price" }, { id: "t2", question: "AAPL valuation" }] }) + "\n```";
      if (ctx.system.startsWith("You are a financial research specialist")) {
        if (hasToolResults(messages)) return "done";
        return /price/.test(lastHuman(messages)) ? toolCall("get_quote", { symbol: "AAPL" }) : toolCall("get_fundamentals", { symbol: "AAPL" });
      }
      if (ctx.system.startsWith("You write the final answer")) {
        drafts += 1;
        // First draft invents a number; the revision only uses evidence.
        return drafts === 1 ? "AAPL trades at $200 [1] and analysts target $999 [1]." : "AAPL trades at $200 [1] with a P/E of 28.5 [2].";
      }
      throw new Error(`unexpected prompt: ${ctx.system.slice(0, 40)}`);
    }, "Compare Apple's current price with its valuation and its risk over the last year in detail please");

    expect(state.route).toBe("deep");
    expect(state.plan.map((t) => t.id)).toEqual(["t1", "t2"]);
    expect(state.findings.map((f) => f.taskId).sort()).toEqual(["t1", "t2", "z_quant"]);
    expect(state.revisions).toBe(1);
    expect(state.answer).toBe("AAPL trades at $200 [1] with a P/E of 28.5 [2].");
    expect(state.verification.ok).toBe(true);
    const verifies = events.filter((e) => e.type === "verify");
    expect(verifies.map((v) => v.ok)).toEqual([false, true]);
    expect(verifies[0].unsupported).toEqual(["$999"]);
    expect(log.filter((l) => l.tier === "strong")).toHaveLength(2); // writer uses the strong tier
    expect(state.tokens).toBeGreaterThan(0);
  });

  it("stops revising after maxRevisions and returns the last draft", async () => {
    const { state } = await run((messages, ctx) => {
      if (ctx.system.startsWith("You classify")) return JSON.stringify({ route: "deep", symbols: [] });
      if (ctx.system.startsWith("You plan")) return JSON.stringify({ tasks: [{ id: "t1", question: "AAPL price now" }] });
      if (ctx.system.startsWith("You are a financial research specialist")) return hasToolResults(messages) ? "ok" : toolCall("get_quote", { symbol: "AAPL" });
      return "It will reach $12345 [1].";
    }, "x".repeat(100), { maxRevisions: 1 });
    expect(state.revisions).toBe(1);
    expect(state.verification.ok).toBe(false);
    expect(state.answer).toMatch(/12345/);
  });

  it("falls back safely when the router returns junk", async () => {
    const { state } = await run((messages, ctx) => {
      if (ctx.system.startsWith("You classify")) return "I think this is a hard question!";
      return new AIMessage("No figures here.");
    }, "short q");
    expect(state.route).toBe("quick");
    expect(state.answer).toBe("No figures here.");
  });

  it("does not let the agent call write tools", async () => {
    const toolset = await connectFhubTools({ userId: "64b000000000000000000001", gateway: fakeGateway() });
    expect(toolset.byName.has("get_portfolio")).toBe(true);
    expect(toolset.byName.has("place_paper_order")).toBe(false);
    await toolset.close();
  });
});
