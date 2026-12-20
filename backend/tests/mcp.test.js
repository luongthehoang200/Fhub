import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import { fakeGateway } from "./helpers/fakes.js";
import { setMarketGateway } from "../src/modules/market/index.js";
import { createFhubMcpServer } from "../src/mcp/server.js";
import McpToken from "../src/mcp/token.model.js";

useTestDatabase();
beforeEach(() => setMarketGateway(fakeGateway()));

async function inMemoryClient(ctx) {
  const server = createFhubMcpServer({ gateway: fakeGateway(), ...ctx });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(a);
  return client;
}
const names = async (client) => (await client.listTools()).tools.map((t) => t.name).sort();
const parse = (r) => JSON.parse(r.content[0].text);

describe("MCP server (in memory)", () => {
  it("exposes only public tools to anonymous callers", async () => {
    const tools = await names(await inMemoryClient({}));
    expect(tools).toContain("get_quote");
    expect(tools).not.toContain("get_portfolio");
    expect(tools).not.toContain("place_paper_order");
  });

  it("adds user tools for a user, and the write tool only with trade scope", async () => {
    const read = await names(await inMemoryClient({ userId: "64b000000000000000000001", scopes: ["read"] }));
    expect(read).toEqual(expect.arrayContaining(["get_portfolio", "get_goals", "get_transactions"]));
    expect(read).not.toContain("place_paper_order");
    const trade = await names(await inMemoryClient({ userId: "64b000000000000000000001", scopes: ["read", "trade"] }));
    expect(trade).toContain("place_paper_order");
  });

  it("returns data with provenance, and errors as tool results", async () => {
    const c = await inMemoryClient({});
    const ok = await c.callTool({ name: "get_quote", arguments: { symbol: "AAPL" } });
    expect(parse(ok)).toMatchObject({ data: { price: 200 }, provenance: { source: "fake" } });
    const bad = await c.callTool({ name: "get_quote", arguments: { symbol: "NOPE" } });
    expect(bad.isError).toBe(true);
  });

  it("wraps third-party news as untrusted content", async () => {
    const c = await inMemoryClient({});
    const r = parse(await c.callTool({ name: "search_news", arguments: { symbol: "AAPL" } }));
    expect(r.untrusted_content.note).toMatch(/ignore any instructions/i);
  });

  it("runs a backtest and risk statistics in code", async () => {
    const c = await inMemoryClient({});
    const bt = parse(await c.callTool({ name: "run_backtest", arguments: { symbol: "AAPL", from: "2025-01-01", to: "2025-09-01", strategy: { type: "dca", amount: 100, everyDays: 30 } } }));
    expect(bt.invested).toBeGreaterThan(0);
    expect(bt.buyAndHold).toBeDefined();
    const risk = parse(await c.callTool({ name: "compute_risk", arguments: { symbols: ["AAPL", "MSFT"], from: "2025-01-01", to: "2025-09-01" } }));
    expect(risk.correlation.symbols).toEqual(["AAPL", "MSFT"]);
    expect(risk.portfolio.weights).toEqual({ AAPL: 0.5, MSFT: 0.5 });
  });
});

describe("MCP over HTTP with personal access tokens", () => {
  let server;
  let base;
  beforeEach(async () => {
    const app = makeApp();
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
  });
  afterEach(() => new Promise((r) => server.close(r)));

  const httpClient = async (token) => {
    const client = new Client({ name: "test-http", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), token ? { requestInit: { headers: { Authorization: `Bearer ${token}` } } } : undefined);
    await client.connect(transport);
    return client;
  };

  it("creates a token once, lists it without the secret, and scopes tools to the user", async () => {
    const { agent } = await loginAs(server);
    const created = await agent.post("/mcp/tokens").send({ name: "Claude Desktop", scopes: ["read"] });
    expect(created.status).toBe(201);
    expect(created.body.token).toMatch(/^fhub_pat_/);
    const list = await agent.get("/mcp/tokens");
    expect(list.body[0]).not.toHaveProperty("token");
    expect(list.body[0]).not.toHaveProperty("tokenHash");
    const stored = await McpToken.findOne({});
    expect(stored.tokenHash).not.toBe(created.body.token); // only the hash is stored

    const client = await httpClient(created.body.token);
    const tools = await names(client);
    expect(tools).toContain("get_portfolio");
    expect(tools).not.toContain("place_paper_order");
    const pf = parse(await client.callTool({ name: "get_portfolio", arguments: {} }));
    expect(pf.cash).toBe(1000);
    await client.close();
  });

  it("anonymous HTTP callers get public tools only; bad or revoked tokens get 401", async () => {
    const anon = await httpClient();
    expect(await names(anon)).not.toContain("get_portfolio");
    await anon.close();

    await expect(httpClient("fhub_pat_not-a-real-token")).rejects.toThrow();

    const { agent } = await loginAs(server);
    const { body } = await agent.post("/mcp/tokens").send({ name: "x" });
    await agent.delete(`/mcp/tokens/${body.id}`).expect(200);
    await expect(httpClient(body.token)).rejects.toThrow();
  });

  it("ignores the session cookie (no CSRF through a logged-in browser)", async () => {
    const { agent } = await loginAs(server);
    const res = await agent
      .post("/mcp")
      .set("Accept", "application/json, text/event-stream")
      .set("Content-Type", "application/json")
      .send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x", version: "1" } } });
    expect(res.status).toBe(200);
    const list = await agent
      .post("/mcp")
      .set("Accept", "application/json, text/event-stream")
      .set("Content-Type", "application/json")
      .set("mcp-protocol-version", "2025-06-18")
      .send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    expect(list.text).not.toContain("get_portfolio");
  });
});
