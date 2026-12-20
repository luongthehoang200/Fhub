import { describe, it, expect } from "vitest";
import request from "supertest";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp } from "./helpers/app.js";
import { isAllowedProxyUrl } from "../Endpoints/services/proxyRoute.js";
import { buildRelayRequest, relay } from "../src/modules/market/relay.js";
import { env } from "../src/config/env.js";

useTestDatabase();

describe("open proxy is closed", () => {
  it("only allows fixed public market-data hosts over https", () => {
    expect(isAllowedProxyUrl("https://api.binance.com/api/v3/ticker/24hr")).toBe(true);
    for (const bad of [
      "http://169.254.169.254/latest/meta-data/",
      "http://localhost:27017",
      "https://api.binance.com.evil.com/x",
      "https://user:pw@api.binance.com/x",
      "http://api.binance.com/x",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(isAllowedProxyUrl(bad)).toBe(false);
    }
  });

  it("refuses internal URLs and non-GET methods at the endpoint", async () => {
    const app = makeApp();
    expect((await request(app).post("/proxy").send({ url: "http://169.254.169.254/latest/meta-data/", method: "GET" })).status).toBe(400);
    expect((await request(app).post("/proxy").send({ url: "https://api.binance.com/api/v3/time", method: "POST" })).status).toBe(405);
  });
});

describe("keyed market relay", () => {
  it("adds the server key and drops any client-supplied key", () => {
    env.alphaVantageKey = "server-secret";
    const req = buildRelayRequest("alphavantage", "query", { function: "GLOBAL_QUOTE", symbol: "AAPL", apikey: "attacker" });
    expect(req.url).toBe("https://www.alphavantage.co/query");
    expect(req.params).toEqual({ function: "GLOBAL_QUOTE", symbol: "AAPL", apikey: "server-secret" });
    env.alphaVantageKey = "";
  });

  it("rejects unknown providers and path tricks", () => {
    expect(buildRelayRequest("evil", "x", {})).toBeNull();
    for (const path of ["../../etc/passwd", "//evil.com/x", "https://evil.com", "a\\b"]) {
      expect(buildRelayRequest("finnhub", path, {})).toBeNull();
    }
  });

  it("never echoes the key back, and reports missing configuration", async () => {
    env.finnhubKey = "";
    expect((await relay("finnhub", "quote", { symbol: "AAPL" })).status).toBe(503);
    env.finnhubKey = "k-123";
    const fakeHttp = { get: async (url, opts) => ({ data: { c: 1, sawToken: opts.params.token === "k-123" } }) };
    const r = await relay("finnhub", "quote", { symbol: "AAPL" }, fakeHttp);
    expect(r).toEqual({ status: 200, body: { c: 1, sawToken: true } });
    env.finnhubKey = "";
  });
});
