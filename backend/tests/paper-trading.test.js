import { describe, it, expect, beforeEach } from "vitest";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import { fakeGateway } from "./helpers/fakes.js";
import { setMarketGateway } from "../src/modules/market/index.js";
import { checkOrder } from "../src/modules/paper/guardrails.js";
import User from "../Database_Schema/core/User.js";
import UserHolding from "../Database_Schema/finance/UserHolding.js";
import AuditLog from "../src/modules/paper/auditLog.model.js";

useTestDatabase();
beforeEach(() => setMarketGateway(fakeGateway({ prices: { AAPL: 100, MSFT: 50 } })));

describe("paper trading", () => {
  it("fills at the server's price, not the price the client sends", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    const res = await agent.post("/trading/execute-order").send({ symbol: "AAPL", quantity: 3, action: "buy", price: 0.01 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, price: 100, priceSource: "fake" });
    const u = await User.findById(user._id);
    expect(u.bankingAccountData.cash).toBe(700);
    const h = await UserHolding.findOne({ userId: user._id });
    expect(h.stocks[0]).toMatchObject({ stockSymbol: "AAPL", quantity: 3, purchasePrice: 300 });
    expect(await AuditLog.countDocuments({ kind: "fill" })).toBe(1);
  });

  it("rejects orders without enough cash or shares", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    const tooBig = await agent.post("/trading/execute-order").send({ symbol: "AAPL", quantity: 50, action: "buy" });
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.message).toMatch(/insufficient cash/);
    const noShares = await agent.post("/trading/execute-order").send({ symbol: "MSFT", quantity: 1, action: "sell" });
    expect(noShares.status).toBe(400);
  });

  it("sells reduce cost basis proportionally", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    await agent.post("/trading/execute-order").send({ symbol: "AAPL", quantity: 4, action: "buy" });
    await agent.post("/trading/execute-order").send({ symbol: "AAPL", quantity: 1, action: "sell" });
    const h = await UserHolding.findOne({ userId: user._id });
    expect(h.stocks[0]).toMatchObject({ quantity: 3, purchasePrice: 300 });
    const snap = await agent.get("/trading/portfolio");
    expect(snap.body.totalValue).toBe(1000);
  });

  it("serves the simulator's price lookup endpoint", async () => {
    const app = makeApp();
    const res = await (await loginAs(app)).agent.get("/market/stock-price/aapl");
    expect(res.body).toMatchObject({ symbol: "AAPL", price: 100, source: "fake" });
  });

  it("guardrails: order size, position concentration and holdings", () => {
    const account = { cash: 10_000, positions: { AAPL: { quantity: 10 } }, prices: { AAPL: 100, MSFT: 50 } };
    const limits = { maxOrderValue: 5000, maxPositionPct: 0.4, maxOrdersPerBatch: 5 };
    expect(checkOrder({ side: "buy", symbol: "MSFT", quantity: 20, price: 50 }, account, limits)).toEqual([]);
    expect(checkOrder({ side: "buy", symbol: "MSFT", quantity: 200, price: 50 }, account, limits).join()).toMatch(/exceeds/);
    expect(checkOrder({ side: "buy", symbol: "AAPL", quantity: 40, price: 100 }, account, limits).join()).toMatch(/of the portfolio/);
    expect(checkOrder({ side: "sell", symbol: "AAPL", quantity: 11, price: 100 }, account, limits).join()).toMatch(/only 10 held/);
    expect(checkOrder({ side: "buy", symbol: "AAPL", quantity: 1, price: NaN }, account, limits).join()).toMatch(/no valid market price/);
  });
});
