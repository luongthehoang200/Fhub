import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import Thread from "../Database_Schema/social/Thread.js";
import Chat from "../Database_Schema/core/Chat.js";
import Goal from "../Database_Schema/finance/Goal.js";
import Noti from "../Database_Schema/core/Noti.js";

useTestDatabase();

const goalBody = (userId) => ({
  userId, title: "Trip", targetAmount: 1000, currentAmount: 0,
  startDate: "2026-01-01", endDate: "2026-12-31", category: "Travel",
});

describe("users can only touch their own data", () => {
  it("transactions: require login and ownership", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);

    // The original API had no auth on these routes at all.
    const anon = await (await import("supertest")).default(app).get("/transactions");
    expect(anon.status).toBe(403);

    const created = await alice.agent.post("/transactions").send({ description: "Salary", amount: 3000, date: "2026-12-01", type: "Income", category: "Work" });
    expect(created.status).toBe(201);
    const id = created.body._id;
    // Bob passes his own userId in the body: ignored, the owner is Alice.
    const spoof = await bob.agent.post("/transactions").send({ description: "x", amount: 1, date: "2026-12-01", type: "Income", userId: alice.user._id });
    expect(String(spoof.body.userId)).toBe(String(bob.user._id));

    expect((await bob.agent.get(`/transactions/${id}`)).status).toBe(403);
    expect((await bob.agent.put(`/transactions/${id}`).send({ description: "hacked", amount: -5 })).status).toBe(403);
    expect((await bob.agent.delete(`/transactions/${id}`)).status).toBe(403);
    expect((await bob.agent.get(`/transactions/u/${alice.user._id}`)).status).toBe(403);
    expect((await alice.agent.get(`/transactions/${id}`)).status).toBe(200);
  });

  it("goals: cannot take over another user's goal by sending your own userId", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);
    const goal = await Goal.create(goalBody(alice.user._id));
    const res = await bob.agent.put(`/goals/${goal._id}`).send(goalBody(bob.user._id));
    expect(res.status).toBe(403);
    expect(String((await Goal.findById(goal._id)).userId)).toBe(String(alice.user._id));
  });

  it("chats: access is checked through the thread owner", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);
    const thread = await Thread.create({ userId: alice.user._id, title: "Alice's research" });
    const chat = await Chat.create({ prompt: "q", response: ["a"], htmlContent: ["<p>a</p>"], threadId: thread._id });

    expect((await bob.agent.get(`/chats/t/${thread._id}`)).status).toBe(403);
    expect((await bob.agent.delete(`/chats/${chat._id}`)).status).toBe(403);
    expect((await bob.agent.put(`/chats/${chat._id}`).send({ prompt: "x" })).status).toBe(403);
    expect((await bob.agent.post("/chats").send({ prompt: "q", response: ["a"], threadId: thread._id })).status).toBe(403);
    expect(await Chat.countDocuments()).toBe(1);
    expect((await alice.agent.get(`/chats/t/${thread._id}`)).status).toBe(200);
  });

  it("chats: a new thread lists no chats (200, not 404), oldest first once it has some", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const thread = await Thread.create({ userId: alice.user._id, title: "New" });
    const empty = await alice.agent.get(`/chats/t/${thread._id}`);
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual([]);
    await Chat.create({ prompt: "second", response: ["b"], threadId: thread._id, creationDate: new Date("2026-01-02") });
    await Chat.create({ prompt: "first", response: ["a"], threadId: thread._id, creationDate: new Date("2026-01-01") });
    const list = await alice.agent.get(`/chats/t/${thread._id}`);
    expect(list.body.map((c) => c.prompt)).toEqual(["first", "second"]);
  });

  it("threads: only the title can be edited", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const thread = await Thread.create({ userId: alice.user._id, title: "Old" });
    const res = await alice.agent.put(`/threads/${thread._id}`).send({ title: "New" });
    expect(res.status).toBe(200);
    expect((await Thread.findById(thread._id)).title).toBe("New");
  });

  it("notifications, portfolios and holdings are private", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);
    const noti = await Noti.create({ userId: alice.user._id, title: "t", content: "c" });
    expect((await bob.agent.get(`/api/notis/${alice.user._id}`)).status).toBe(403);
    expect((await bob.agent.delete(`/api/notis/${bob.user._id}/${noti._id}`)).status).toBe(404); // not Bob's
    expect(await Noti.countDocuments()).toBe(1);
    expect((await bob.agent.get(`/portfolios/${alice.user._id}`)).status).toBe(403);
    expect((await bob.agent.get(`/holdings/${alice.user._id}`)).status).toBe(403);
    expect((await alice.agent.get(`/holdings/${alice.user._id}`)).status).toBe(200);
  });

  it("admins can access other users' records; data-writing endpoints are admin-only", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const admin = await loginAs(app, { admin: true });
    expect((await admin.agent.get(`/transactions/u/${alice.user._id}`)).status).toBe(200);
    expect((await alice.agent.post("/updateStockDB").send({ symbol: "AAPL", data: [] })).status).toBe(403);
    expect((await alice.agent.post("/api/articles").send({ title: "spam" })).status).toBe(403);
    expect((await alice.agent.delete(`/api/vietstock/${new mongoose.Types.ObjectId()}`)).status).toBe(403);
  });

  it("does not leak database errors to clients", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const res = await alice.agent.get("/transactions/not-an-object-id");
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/Cast to ObjectId|stack|mongo/i);
  });
});
