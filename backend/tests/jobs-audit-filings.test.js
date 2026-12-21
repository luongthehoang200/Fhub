import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { MemorySaver } from "@langchain/langgraph";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import { fakeGateway, ScriptedChatModel } from "./helpers/fakes.js";
import { setMarketGateway } from "../src/modules/market/index.js";
import { createMarketGateway } from "../src/modules/market/gateway.js";
import { mongoBarStore } from "../src/modules/market/barStore.js";
import PriceBar from "../src/modules/market/priceBar.model.js";
import { syncBars, watchedSymbols, DEFAULT_SYMBOLS } from "../src/jobs/syncBars.js";
import UserHolding from "../Database_Schema/finance/UserHolding.js";
import { setModelFactory } from "../src/modules/llm/models.js";
import { setCheckpointer } from "../src/agents/runtime.js";
import { createFhubMcpServer } from "../src/mcp/server.js";
import { searchFilings, setEdgarClient, setEmbedder, clearFilingCache } from "../src/modules/filings/filings.service.js";
import FilingChunk from "../src/modules/filings/filingChunk.model.js";
import { FIXTURE_FILING, FIXTURE_TEXT } from "../evals/retrieval/fixtureFiling.js";
import { scoreRetrieval } from "../evals/retrieval.js";

useTestDatabase();

describe("bar sync job", () => {
  it("fetches fresh bars, stores them, and reports failures per symbol", async () => {
    let calls = 0;
    const gateway = createMarketGateway({
      barStore: mongoBarStore,
      providers: [{
        name: "p", assetClasses: ["stock"], enabled: true,
        history: async ({ symbol }) => {
          calls += 1;
          if (symbol === "BAD") throw new Error("no data");
          return [{ date: "2026-12-01", close: 10 }, { date: "2026-12-02", close: 11 }];
        },
      }],
    });
    const r = await syncBars({ gateway, symbols: ["AAPL", "BAD", "MSFT"], now: new Date("2026-12-03T00:00:00Z") });
    expect(r.ok.map((x) => [x.symbol, x.stored])).toEqual([["AAPL", 2], ["MSFT", 2]]);
    expect(r.failed).toEqual([{ symbol: "BAD", error: expect.stringMatching(/BAD/) }]);
    expect(await PriceBar.countDocuments()).toBe(4);
    // Running again refreshes from the provider instead of reading the store.
    await syncBars({ gateway: createMarketGateway({ barStore: mongoBarStore, providers: [{ name: "p", assetClasses: ["stock"], enabled: true, history: async () => (calls++, [{ date: "2026-12-02", close: 12 }]) }] }), symbols: ["AAPL"], now: new Date("2026-12-03T00:00:00Z") });
    expect((await PriceBar.findOne({ symbol: "AAPL", date: "2026-12-02" })).close).toBe(12);
  });

  it("watches default symbols plus everything held in paper portfolios", async () => {
    await UserHolding.create({ userId: "64b000000000000000000001", stocks: [{ stockSymbol: "pltr", quantity: 1, purchasePrice: 20 }] });
    const symbols = await watchedSymbols({ extra: ["coin"] });
    expect(symbols).toEqual(expect.arrayContaining([...DEFAULT_SYMBOLS, "PLTR", "COIN"]));
  });
});

describe("audit log API and plan_rebalance tool", () => {
  beforeEach(() => {
    setMarketGateway(fakeGateway({ prices: { AAPL: 200, SPY: 100 } }));
    setCheckpointer(new MemorySaver());
    setModelFactory(() => new ScriptedChatModel({ respond: () => JSON.stringify({ summary: "Put 40% in SPY.", targets: { SPY: 0.4 } }) }));
  });
  afterEach(() => setModelFactory(null));

  it("records the proposal and decision and returns only the caller's entries", async () => {
    const app = makeApp();
    const a = await loginAs(app);
    const res = await a.agent.post("/api/agents/portfolio").send({ instruction: "allocate 40% to SPY" });
    const threadId = /"threadId":"([^"]+)"/.exec(res.text)[1];
    await a.agent.post(`/api/agents/portfolio/${encodeURIComponent(threadId)}/decision`).send({ action: "reject" }).expect(200);
    const log = (await a.agent.get("/api/agents/audit")).body;
    expect(log.map((e) => e.kind)).toEqual(["rejection", "proposal"]);
    expect(log[1].detail.orders).toEqual([expect.objectContaining({ symbol: "SPY", side: "buy" })]);
    expect(log[0]).not.toHaveProperty("userId");
    const b = await loginAs(app);
    expect((await b.agent.get("/api/agents/audit")).body).toEqual([]);
    await b.agent.get("/api/agents/audit?limit=999").expect(400);
  });

  it("plan_rebalance is a user tool that prices new symbols and places nothing", async () => {
    const { user } = await loginAs(makeApp());
    const server = createFhubMcpServer({ userId: user._id, scopes: ["read"], gateway: fakeGateway({ prices: { SPY: 500 } }) });
    const [x, y] = InMemoryTransport.createLinkedPair();
    await server.connect(y);
    const client = new Client({ name: "t", version: "1" });
    await client.connect(x);
    const r = JSON.parse((await client.callTool({ name: "plan_rebalance", arguments: { targets: { SPY: 0.5 } } })).content[0].text);
    expect(r.orders).toEqual([expect.objectContaining({ symbol: "SPY", side: "buy", quantity: 1 })]);
    const anon = createFhubMcpServer({ gateway: fakeGateway() });
    const [p, q] = InMemoryTransport.createLinkedPair();
    await anon.connect(q);
    const c2 = new Client({ name: "t", version: "1" });
    await c2.connect(p);
    expect((await c2.listTools()).tools.map((t) => t.name)).not.toContain("plan_rebalance");
  });
});

describe("filing chunks and embeddings are stored once", () => {
  afterEach(() => {
    setEmbedder(undefined);
    clearFilingCache();
  });

  it("fetches a filing once, saves chunks, and embeds each chunk at most once", async () => {
    let fetches = 0;
    let embedded = 0;
    setEdgarClient({
      listFilings: async () => [FIXTURE_FILING],
      fetchDocument: async () => (fetches++, FIXTURE_TEXT),
    });
    setEmbedder({
      embedQuery: async () => [1, 0],
      embedDocuments: async (texts) => ((embedded += texts.length), texts.map((t) => (/tariff/i.test(t) ? [1, 0] : [0, 1]))),
    });
    const first = await searchFilings({ ticker: "NWD", query: "tariffs risk supplier" });
    expect(first.filing.company).toMatch(/Northwind/);
    expect(first.passages[0].section).toMatch(/^Item 1A/);
    expect(first.passages[0].method).toBe("hybrid");
    const stored = await FilingChunk.countDocuments({ url: FIXTURE_FILING.url });
    expect(stored).toBeGreaterThan(5);
    const embeddedFirst = embedded;
    expect(await FilingChunk.countDocuments({ embedding: { $exists: true } })).toBe(embeddedFirst);

    clearFilingCache(); // simulate another server instance: read from MongoDB
    await searchFilings({ ticker: "NWD", query: "tariffs risk supplier" });
    expect(fetches).toBe(1);
    expect(embedded).toBe(embeddedFirst); // same candidates: no new embedding calls
  });
});

describe("retrieval quality baseline", () => {
  it("BM25 finds the right 10-K section in the top 3 for most labelled questions", async () => {
    const r = await scoreRetrieval();
    expect(r.recallAt3).toBeGreaterThanOrEqual(0.9);
    expect(r.recallAt1).toBeGreaterThanOrEqual(0.6);
  });
});
