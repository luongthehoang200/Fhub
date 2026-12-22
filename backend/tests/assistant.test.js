import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { AIMessage } from "@langchain/core/messages";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import { ScriptedChatModel } from "./helpers/fakes.js";
import { setModelFactory } from "../src/modules/llm/models.js";
import { parseExplicitCommand, finalizeRoute, normalizeCategory } from "../src/modules/assistant/intents.js";
import { routeMessage } from "../src/modules/assistant/router.js";

const modelReplying = (reply, log = []) =>
  new ScriptedChatModel({ respond: () => new AIMessage(typeof reply === "string" ? reply : JSON.stringify(reply)), log });

describe("parseExplicitCommand", () => {
  it.each([
    ["#buy tsla 10", { intent: "buy", symbol: "tsla", quantity: 10 }],
    ["#sell AAPL 5", { intent: "sell", symbol: "AAPL", quantity: 5 }],
    ["#spend groceries 80", { intent: "expense", description: "groceries", amount: 80 }],
    ["#spend xe máy $10.50", { intent: "expense", description: "xe máy", amount: 10.5 }],
    ["#add refund 125", { intent: "income", description: "refund", amount: 125 }],
    ["#chart nvda", { intent: "chart", symbol: "nvda" }],
    ["#play trivia", { intent: "play", game: "trivia" }],
    ["#actions", { intent: "actions" }],
  ])("%s", (text, expected) => {
    expect(parseExplicitCommand(text)).toEqual(expect.objectContaining(expected));
  });

  it("ignores ordinary text and unknown commands", () => {
    expect(parseExplicitCommand("what is #1 stock")).toBeNull();
    expect(parseExplicitCommand("#hashtag fun")).toBeNull();
  });
});

describe("finalizeRoute", () => {
  it("uppercases tickers and flags missing arguments instead of guessing", () => {
    expect(finalizeRoute({ intent: "buy", symbol: "tsla" })).toEqual({ intent: "buy", symbol: "TSLA", missing: ["quantity"] });
  });

  it("drops invalid fields rather than failing the whole route", () => {
    const r = finalizeRoute({ intent: "stock_price", symbol: "not a ticker!", quantity: -3, language: "English" });
    expect(r).toMatchObject({ intent: "stock_price", language: "English", missing: ["symbol"] });
    expect(r.quantity).toBeUndefined();
  });

  it("falls back to general for an unknown intent", () => {
    expect(finalizeRoute({ intent: "transfer_all_money" })).toEqual({ intent: "general" });
  });

  it("keeps categories only from the allowed list", () => {
    expect(normalizeCategory("expense", "food & groceries")).toBe("Food & Groceries");
    expect(normalizeCategory("expense", "Transport")).toBe("Transportation");
    expect(normalizeCategory("expense", "Crypto gambling")).toBeUndefined();
    expect(finalizeRoute({ intent: "general", category: "Salary" }).category).toBeUndefined();
  });
});

describe("routeMessage", () => {
  it("routes explicit commands without calling the model", async () => {
    const log = [];
    const r = await routeMessage({ model: modelReplying({ intent: "general" }, log), text: "#buy MSFT 3" });
    expect(r).toMatchObject({ intent: "buy", symbol: "MSFT", quantity: 3, via: "command" });
    expect(log).toHaveLength(0);
  });

  it("returns language, intent, arguments and a title from one model call", async () => {
    const log = [];
    const model = modelReplying(
      "```json\n" +
        JSON.stringify({ language: "Vietnamese", languageCode: "vi", intent: "expense", amount: 10, description: "xe máy", category: "Transportation", title: "Motorbike Purchase" }) +
        "\n```",
      log
    );
    const r = await routeMessage({ model, text: "Tao mua xe máy với giá 10 dollar", wantTitle: true });
    expect(r).toMatchObject({ intent: "expense", amount: 10, description: "xe máy", category: "Transportation", languageCode: "vi", title: "Motorbike Purchase", via: "model" });
    expect(log).toHaveLength(1);
  });

  it("omits the title unless asked, and falls back to general on an unusable reply", async () => {
    const r1 = await routeMessage({ model: modelReplying({ intent: "general", title: "x" }), text: "hi" });
    expect(r1.title).toBeUndefined();
    const r2 = await routeMessage({ model: modelReplying("Sure! I think this is about stocks."), text: "hi" });
    expect(r2).toMatchObject({ intent: "general", via: "fallback" });
  });

  it("keeps an explicit command's arguments when a title is also requested", async () => {
    const r = await routeMessage({ model: modelReplying({ intent: "general", language: "English", title: "Buying Tesla" }), text: "#buy TSLA 2", wantTitle: true });
    expect(r).toMatchObject({ intent: "buy", symbol: "TSLA", quantity: 2, title: "Buying Tesla", language: "English" });
  });
});

describe("POST /api/assistant/route", () => {
  useTestDatabase();
  let app;
  beforeEach(() => {
    app = makeApp();
  });
  afterEach(() => setModelFactory(null));

  it("requires login", async () => {
    const { default: request } = await import("supertest");
    const res = await request(app).post("/api/assistant/route").send({ message: "hi" });
    expect(res.status).toBe(401);
  });

  it("routes a message for a signed-in user", async () => {
    setModelFactory(() => modelReplying({ language: "English", languageCode: "en", intent: "stock_price", symbol: "ko" }));
    const { agent } = await loginAs(app);
    const res = await agent.post("/api/assistant/route").send({ message: "price of coca cola?" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ intent: "stock_price", symbol: "KO", via: "model" });
  });

  it("answers explicit commands even when no model is configured", async () => {
    const { agent } = await loginAs(app);
    const res = await agent.post("/api/assistant/route").send({ message: "#spend coffee 4.5" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ intent: "expense", amount: 4.5, description: "coffee" });
  });

  it("rejects an empty message", async () => {
    const { agent } = await loginAs(app);
    const res = await agent.post("/api/assistant/route").send({ message: "  " });
    expect(res.status).toBe(400);
  });
});

describe("POST /transactions running balance", () => {
  useTestDatabase();
  it("carries the balance forward when the client does not send one", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    const post = (body) => agent.post("/transactions").send({ date: new Date().toISOString(), type: body.amount > 0 ? "Income" : "Expense", ...body });
    expect((await post({ description: "salary", amount: 1000 })).body.balance).toBe(1000);
    expect((await post({ description: "groceries", amount: -80.25 })).body.balance).toBe(919.75);
    // An explicit balance (the goals page sends one) is still respected.
    expect((await post({ description: "reset", amount: 0, balance: 50 })).body.balance).toBe(50);
  });
});

describe("GET /api/assistant/search", () => {
  useTestDatabase();
  it("returns no sources (not an error) when no search provider is configured", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    const res = await agent.get("/api/assistant/search").query({ q: "compound interest" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sources: [] });
    expect((await agent.get("/api/assistant/search")).status).toBe(400);
  });
});

describe("routing eval", () => {
  it("uses only real intents and categories, and scores a perfect router at 100%", async () => {
    const { cases, scoreRouting } = await import("../evals/routing.js");
    const { INTENTS, INCOME_CATEGORIES, EXPENSE_CATEGORIES } = await import("../src/modules/assistant/intents.js");
    for (const c of cases) {
      for (const intent of [].concat(c.intent)) expect(INTENTS).toContain(intent);
      if (c.args?.category) expect([...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]).toContain(c.args.category);
    }
    expect(cases.length).toBeGreaterThanOrEqual(30);

    // An "oracle" model that answers with the labels.
    const oracle = new ScriptedChatModel({
      respond: (messages) => {
        const human = String(messages.at(-1).content);
        const text = human.split("<message>\n")[1].split("\n</message>")[0];
        const c = cases.find((x) => x.text === text);
        return new AIMessage(JSON.stringify({ intent: [].concat(c.intent)[0], languageCode: c.lang, ...c.args }));
      },
    });
    const r = await scoreRouting(oracle);
    expect(r).toMatchObject({ n: cases.length, intentAccuracy: 1, languageAccuracy: 1, argumentAccuracy: 1 });
  });
});
