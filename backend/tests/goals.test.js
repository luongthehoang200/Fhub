import { describe, it, expect } from "vitest";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import Goal from "../Database_Schema/finance/Goal.js";

useTestDatabase();

// What the goals page's Add Goal form sends, including fields the model does not have.
const form = (over = {}) => ({
  title: "Emergency fund",
  category: "Emergency Fund",
  description: "",
  targetAmount: 1000,
  currentAmount: 100,
  startDate: "2026-12-01",
  endDate: "2027-06-01",
  motivations: ["peace"],
  createdAt: "2026-12-01T00:00:00Z",
  ...over,
});

describe("goals API", () => {
  it("creates a goal for the signed-in user from the page's form, ignoring extra fields and a spoofed owner", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);
    const res = await alice.agent.post("/goals").send(form({ userId: bob.user._id }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ title: "Emergency fund", targetAmount: 1000, currentAmount: 100, isAchieved: false });
    expect(String(res.body.userId)).toBe(String(alice.user._id));
    expect(res.body.motivations).toBeUndefined();
    const list = await alice.agent.get(`/goals/u/${alice.user._id}`);
    expect(list.body.map((g) => g.title)).toEqual(["Emergency fund"]);
    expect((await bob.agent.get(`/goals/u/${alice.user._id}`)).status).toBe(403);
  });

  it("rejects missing fields, a non-positive target and an end date before the start", async () => {
    const { agent } = await loginAs(makeApp());
    const bad = await agent.post("/goals").send({ title: "x" });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(["category", "targetAmount", "startDate", "endDate"]));
    expect((await agent.post("/goals").send(form({ targetAmount: 0 }))).status).toBe(400);
    expect((await agent.post("/goals").send(form({ endDate: "2026-01-01" }))).status).toBe(400);
  });

  it("updates only the fields sent, accepts the whole goal object back, and keeps the owner", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const goal = (await alice.agent.post("/goals").send(form())).body;
    // The Edit modal sends the goal it was given plus the form: _id, __v, userId...
    const res = await alice.agent.put(`/goals/${goal._id}`).send({ ...goal, title: "Rainy day fund", currentAmount: 1000, userId: "000000000000000000000000" });
    expect(res.status).toBe(200);
    expect(res.body.updatedGoal).toMatchObject({ title: "Rainy day fund", currentAmount: 1000, isAchieved: true, category: "Emergency Fund" });
    expect(String(res.body.updatedGoal.userId)).toBe(String(alice.user._id));
    const partial = await alice.agent.put(`/goals/${goal._id}`).send({ endDate: "2026-11-01" });
    expect(partial.status).toBe(400);
  });

  it("adds money atomically and marks the goal achieved when it reaches the target", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const goal = (await alice.agent.post("/goals").send(form())).body;
    const results = await Promise.all([100, 200, 0.1, 0.2].map((amount) => alice.agent.post(`/goals/${goal._id}/contributions`).send({ amount })));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    const after = await Goal.findById(goal._id);
    expect(after.currentAmount).toBeCloseTo(400.3, 6);
    expect(after.isAchieved).toBe(false);
    const done = await alice.agent.post(`/goals/${goal._id}/contributions`).send({ amount: 599.7 });
    expect(done.body).toMatchObject({ isAchieved: true });
    expect((await alice.agent.post(`/goals/${goal._id}/contributions`).send({ amount: -5 })).status).toBe(400);
  });

  it("only the owner can read, change, fund or delete a goal", async () => {
    const app = makeApp();
    const alice = await loginAs(app);
    const bob = await loginAs(app);
    const goal = (await alice.agent.post("/goals").send(form())).body;
    expect((await bob.agent.get(`/goals/${goal._id}`)).status).toBe(403);
    expect((await bob.agent.put(`/goals/${goal._id}`).send({ title: "mine" })).status).toBe(403);
    expect((await bob.agent.post(`/goals/${goal._id}/contributions`).send({ amount: 5 })).status).toBe(403);
    expect((await bob.agent.delete(`/goals/${goal._id}`)).status).toBe(403);
    expect((await alice.agent.get("/goals/not-an-id")).status).toBe(404);
    expect((await alice.agent.delete(`/goals/${goal._id}`)).status).toBe(204);
    expect(await Goal.countDocuments()).toBe(0);
  });
});

describe("transactions from the goals page", () => {
  it("stores expenses as negative and keeps the running balance right, whatever sign the form sends", async () => {
    const { agent, user } = await loginAs(makeApp());
    await agent.post("/transactions").send({ description: "Salary", amount: 2000, type: "Income", date: "2026-12-01" }).expect(201);
    const rent = await agent.post("/transactions").send({ description: "Rent", amount: 800, type: "Expense", date: "2026-12-02" });
    expect(rent.body).toMatchObject({ amount: -800, balance: 1200 });
    const coffee = await agent.post("/transactions").send({ description: "Coffee", amount: -4.5, type: "Expense", date: "2026-12-03" });
    expect(coffee.body).toMatchObject({ amount: -4.5, balance: 1195.5 });
    const list = await agent.get(`/transactions/u/${user._id}`);
    expect(list.body.map((t) => t.description)).toEqual(["Salary", "Rent", "Coffee"]);
  });
});
