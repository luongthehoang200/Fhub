import { describe, it, expect } from "vitest";
import request from "supertest";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import { setPlaidClient } from "../Endpoints/external/PlaidService.js";
import User from "../Database_Schema/core/User.js";

useTestDatabase();

describe("Plaid bank linking", () => {
  it("requires login", async () => {
    expect((await request(makeApp()).get("/api/plaid/transactions")).status).toBe(401);
  });

  it("stores each user's access token encrypted and never returns it", async () => {
    const calls = [];
    setPlaidClient({
      itemPublicTokenExchange: async () => ({ data: { access_token: "access-sandbox-SECRET", item_id: "item-1" } }),
      transactionsSync: async ({ access_token }) => {
        calls.push(access_token);
        return { data: { added: [{ name: "Coffee", amount: 4.5, date: "2026-12-01" }], next_cursor: "c1", has_more: false } };
      },
    });
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);

    const ex = await alice.agent.post("/api/plaid/exchange-token").send({ public_token: "public-sandbox-1" });
    expect(ex.status).toBe(200);
    expect(JSON.stringify(ex.body)).not.toContain("SECRET");

    const raw = await User.findById(alice.user._id).lean();
    expect(raw.plaid.accessTokenEnc).toBeTruthy();
    expect(raw.plaid.accessTokenEnc).not.toContain("SECRET");
    expect(JSON.stringify((await alice.agent.get("/auth/current-user")).body)).not.toContain("accessTokenEnc");

    const tx = await alice.agent.get("/api/plaid/transactions");
    expect(tx.body.latest_transactions[0].name).toBe("Coffee");
    expect(calls).toEqual(["access-sandbox-SECRET"]);

    // Bob has not linked a bank: he must not see Alice's (the old code shared one global token).
    expect((await bob.agent.get("/api/plaid/transactions")).status).toBe(400);
    setPlaidClient(null);
  });
});
