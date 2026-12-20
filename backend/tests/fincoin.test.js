import { describe, it, expect } from "vitest";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import User from "../Database_Schema/core/User.js";

useTestDatabase();

describe("FinCoin", () => {
  it("ignores a client-chosen amount: rewards are defined on the server", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    const res = await agent.post("/earn").send({ amount: 1_000_000, source: "daily_login" });
    expect(res.status).toBe(200);
    expect(res.body.new_balance).toBe(5);
    expect((await User.findById(user._id)).fincoin_balance).toBe(5);
  });

  it("pays the daily reward once per day", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    await agent.post("/earn").send({ source: "daily_login" });
    const again = await agent.post("/earn").send({ source: "daily_login" });
    expect(again.status).toBe(409);
    expect(again.body.new_balance).toBe(5);
  });

  it("refuses rewards the client cannot claim", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    expect((await agent.post("/earn").send({ amount: 50, source: "quiz_correct" })).status).toBe(400);
  });

  it("rejects negative or fractional spends (spending -1000 used to add coins)", async () => {
    const app = makeApp();
    const { agent } = await loginAs(app);
    for (const amount of [-1000, 0, 2.5, "abc"]) {
      expect((await agent.post("/spend").send({ amount, source: "trade_execution" })).status).toBe(400);
    }
  });

  it("spends atomically: parallel spends cannot overdraw", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    await User.updateOne({ _id: user._id }, { $set: { fincoin_balance: 10 } });
    const results = await Promise.all(Array.from({ length: 5 }, () => agent.post("/spend").send({ amount: 4, source: "trade_execution" })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect((await User.findById(user._id)).fincoin_balance).toBe(2);
  });
});
