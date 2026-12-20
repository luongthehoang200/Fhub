import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { MemorySaver } from "@langchain/langgraph";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import { ScriptedChatModel, toolCall, fakeGateway } from "./helpers/fakes.js";
import { setMarketGateway } from "../src/modules/market/index.js";
import { setModelFactory } from "../src/modules/llm/models.js";
import { resetBudgets, recordUsage } from "../src/modules/llm/budget.js";
import { setCheckpointer } from "../src/agents/runtime.js";
import User from "../Database_Schema/core/User.js";

useTestDatabase();

const script = (messages, ctx) => {
  const sys = ctx.system;
  if (sys.startsWith("You classify")) return JSON.stringify({ route: "quick", symbols: ["AAPL"] });
  if (sys.startsWith("You are Fhub's finance assistant")) return messages.some((m) => m.getType?.() === "tool") ? "AAPL is at $200 [1]." : toolCall("get_quote", { symbol: "AAPL" });
  if (sys.startsWith("You are a portfolio assistant")) return JSON.stringify({ summary: "Buy a little AAPL.", orders: [{ symbol: "AAPL", side: "buy", quantity: 2, reason: "test" }] });
  return "ok";
};

beforeEach(() => {
  setMarketGateway(fakeGateway());
  setCheckpointer(new MemorySaver());
  setModelFactory(({ tier }) => new ScriptedChatModel({ respond: script, tier }));
  resetBudgets();
});
afterEach(() => setModelFactory(null));

const sseEvents = (text) =>
  text.split("\n\n").filter((b) => b.startsWith("event:")).map((b) => {
    const [, event] = b.match(/^event: (\w+)/);
    return { event, data: JSON.parse(b.split("\ndata: ")[1]) };
  });

describe("agent API (SSE)", () => {
  it("requires login", async () => {
    await (await import("supertest")).default(makeApp()).post("/api/agents/research").send({ question: "hi there" }).expect(401);
  });

  it("streams a research run and returns a cited, verified answer", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    const res = await agent.post("/api/agents/research").send({ question: "What is AAPL at?" });
    expect(res.headers["content-type"]).toMatch(/text\/event-stream/);
    const events = sseEvents(res.text);
    expect(events[0].event).toBe("run");
    expect(events.some((e) => e.event === "progress" && e.data.type === "tool")).toBe(true);
    const done = events.find((e) => e.event === "done").data;
    expect(done).toMatchObject({ answer: "AAPL is at $200 [1].", verification: { ok: true } });
    expect(done.evidence[0]).toMatchObject({ n: 1, tool: "get_quote", source: "fake" });

    const runs = await agent.get("/api/agents/runs");
    expect(runs.body[0]).toMatchObject({ kind: "research", status: "done", verified: true });
  });

  it("portfolio run pauses for approval; only the owner can approve; approval fills at the server price", async () => {
    const app = makeApp();
    const owner = await loginAs(app);
    const res = await owner.agent.post("/api/agents/portfolio").send({ instruction: "invest some cash" });
    const events = sseEvents(res.text);
    const interrupt = events.find((e) => e.event === "interrupt").data;
    expect(interrupt.orders[0]).toMatchObject({ symbol: "AAPL", side: "buy", quantity: 2 });
    const { threadId } = events.find((e) => e.event === "done").data;

    const intruder = await loginAs(app);
    await intruder.agent.post(`/api/agents/portfolio/${encodeURIComponent(threadId)}/decision`).send({ action: "approve" }).expect(404);

    const approved = await owner.agent.post(`/api/agents/portfolio/${encodeURIComponent(threadId)}/decision`).send({ action: "approve" });
    expect(approved.status).toBe(200);
    expect(approved.body.fills[0]).toMatchObject({ status: "filled", price: 200 });
    const u = await User.findById(owner.user._id);
    expect(u.bankingAccountData.cash).toBe(600);

    // A run can only be decided once.
    await owner.agent.post(`/api/agents/portfolio/${encodeURIComponent(threadId)}/decision`).send({ action: "approve" }).expect(409);
  });

  it("edited orders are re-checked by the guardrails at execution", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    const events = sseEvents((await agent.post("/api/agents/portfolio").send({ instruction: "invest" })).text);
    const { threadId } = events.find((e) => e.event === "done").data;
    const r = await agent
      .post(`/api/agents/portfolio/${encodeURIComponent(threadId)}/decision`)
      .send({ action: "approve", orders: [{ symbol: "AAPL", side: "buy", quantity: 100 }] });
    expect(r.body.fills[0].status).toBe("rejected");
  });

  it("enforces the daily token budget and reports a missing LLM", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    recordUsage(user._id, 10_000_000);
    await agent.post("/api/agents/research").send({ question: "What is AAPL at?" }).expect(429);
    setModelFactory(null);
    resetBudgets();
    await agent.post("/api/agents/research").send({ question: "What is AAPL at?" }).expect(503);
  });
});

describe("LLM relay (/api/llm)", () => {
  it("chats through the server, with JSON mode, and validates input", async () => {
    setModelFactory(() => new ScriptedChatModel({ respond: () => '```json\n{"a":1}\n```' }));
    const app = makeApp();
    const { agent } = await loginAs(app);
    const r = await agent.post("/api/llm/chat").send({ messages: [{ role: "user", content: "hi" }], json: true });
    expect(r.status).toBe(200);
    expect(r.body.json).toEqual({ a: 1 });
    await agent.post("/api/llm/chat").send({ messages: [] }).expect(400);
    await agent.post("/api/llm/chat").send({ messages: [{ role: "system", content: "x" }] }).expect(400);
  });

  it("attaches images to the last user message and rejects bad image data", async () => {
    let seen;
    setModelFactory(() => new ScriptedChatModel({ respond: (messages) => { seen = messages.at(-1).content; return "a chart"; } }));
    const app = makeApp();
    const { agent } = await loginAs(app);
    const ok = await agent.post("/api/llm/chat").send({ messages: [{ role: "user", content: "what is this?" }], images: [{ mimeType: "image/png", data: "iVBORw0KGgo=" }] });
    expect(ok.status).toBe(200);
    expect(seen[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } });
    await agent.post("/api/llm/chat").send({ messages: [{ role: "user", content: "x" }], images: [{ mimeType: "text/html", data: "PGI+" }] }).expect(400);
    await agent.post("/api/llm/chat").send({ messages: [{ role: "user", content: "x" }], images: [{ mimeType: "image/png", data: "not base64!" }] }).expect(400);
  });

  it("is unavailable without a provider and requires login", async () => {
    setModelFactory(null);
    const app = makeApp();
    const status = await (await import("supertest")).default(app).get("/api/llm/status");
    expect(status.body.available).toBe(false);
    await (await import("supertest")).default(app).post("/api/llm/chat").send({ messages: [{ role: "user", content: "hi" }] }).expect(401);
    const { agent } = await loginAs(app);
    await agent.post("/api/llm/chat").send({ messages: [{ role: "user", content: "hi" }] }).expect(503);
  });
});
