import { describe, it, expect } from "vitest";
import request from "supertest";
import { useTestDatabase } from "./helpers/db.js";
import { makeApp, loginAs } from "./helpers/app.js";
import User from "../Database_Schema/core/User.js";
import { safeRedirectPath } from "../Endpoints/auth/authRoute.js";

useTestDatabase();

describe("accounts and sessions", () => {
  it("registers, logs in, and never returns the password hash", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    expect(user.accountData.password).toBeUndefined();
    const me = await agent.get("/auth/current-user");
    expect(me.status).toBe(200);
    expect(JSON.stringify(me.body)).not.toMatch(/\$2[aby]\$/); // no bcrypt hash anywhere
    const raw = await User.findById(user._id).lean();
    expect(raw.accountData.password).toMatch(/^\$2[aby]\$/); // stored hashed
  });

  it("uses the same error for unknown email and wrong password", async () => {
    const app = makeApp();
    const { email } = await loginAs(app);
    const wrong = await request(app).post("/auth/login").send({ username: email, password: "nope-nope-1" });
    const unknown = await request(app).post("/auth/login").send({ username: "ghost@example.com", password: "nope-nope-1" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.text).toBe(unknown.text);
  });

  it("logs in case-insensitively", async () => {
    const app = makeApp();
    const { email, password } = await loginAs(app);
    const res = await request(app).post("/auth/login").send({ username: email.toUpperCase(), password });
    expect(res.status).toBe(200);
  });

  it("rejects weak passwords and ignores a client-chosen privilege at sign-up", async () => {
    const app = makeApp();
    const weak = await request(app).post("/users").send({ accountData: { username: "a@b.co", password: "short" } });
    expect(weak.status).toBe(400);
    const sneaky = await request(app)
      .post("/users")
      .send({ accountData: { username: "sneaky@example.com", password: "LongEnough1!", priviledge: "admin" } });
    expect(sneaky.status).toBe(200);
    expect((await User.findOne({ email: "sneaky@example.com" })).accountData.priviledge).toBe("user");
  });

  it("blocks privilege escalation through the profile update", async () => {
    const app = makeApp();
    const { agent, user } = await loginAs(app);
    const res = await agent
      .put(`/users/${user._id}`)
      .send({ accountData: { priviledge: "admin" }, fincoin_balance: 1e9, identityData: { displayName: "New Name" } });
    expect(res.status).toBe(200);
    const after = await User.findById(user._id);
    expect(after.accountData.priviledge).toBe("user");
    expect(after.fincoin_balance).toBe(0);
    expect(after.identityData.displayName).toBe("New Name");
    expect((await agent.get("/users")).status).toBe(403);
  });

  it("requires the current password to change it, and stores the new one hashed", async () => {
    const app = makeApp();
    const { agent, user, email, password } = await loginAs(app);
    const bad = await agent.put(`/users/${user._id}`).send({ passwordChange: { currentPassword: "wrong-one-1", newPassword: "BrandNew123!" } });
    expect(bad.status).toBe(400);
    const ok = await agent.put(`/users/${user._id}`).send({ passwordChange: { currentPassword: password, newPassword: "BrandNew123!" } });
    expect(ok.status).toBe(200);
    const raw = await User.findById(user._id).lean();
    expect(raw.accountData.password).toMatch(/^\$2[aby]\$/);
    expect((await request(app).post("/auth/login").send({ username: email, password: "BrandNew123!" })).status).toBe(200);
  });

  it("hashes passwords written through query updates too", async () => {
    const app = makeApp();
    const { user } = await loginAs(app);
    await User.updateOne({ _id: user._id }, { $set: { "accountData.password": "plain-text-pass" } });
    const raw = await User.findById(user._id).lean();
    expect(raw.accountData.password).not.toBe("plain-text-pass");
  });

  it("only allows in-app redirect paths after OAuth", () => {
    expect(safeRedirectPath("/portfolio?tab=2")).toBe("/portfolio?tab=2");
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "/ok\r\nSet-Cookie: x", 42]) {
      expect(safeRedirectPath(bad)).toBeNull();
    }
  });

  it("rate-limits repeated login attempts", async () => {
    const app = makeApp();
    let last;
    for (let i = 0; i < 12; i += 1) {
      last = await request(app).post("/auth/login").send({ username: "brute@example.com", password: `guess-${i}-xx` });
    }
    expect(last.status).toBe(429);
  });
});
