import request from "supertest";
import { createApp } from "../../src/app.js";
import User from "../../Database_Schema/core/User.js";

export function makeApp() {
  return createApp();
}

let counter = 0;
/** Registers + logs in a user; returns a supertest agent that keeps the session cookie. */
export async function loginAs(app, { admin = false, password = "Passw0rd!x" } = {}) {
  counter += 1;
  const email = `user${counter}_${Date.now()}@example.com`;
  const agent = request.agent(app);
  // Created directly (the sign-up route has its own tests and a strict rate limit).
  await new User({
    email,
    accountData: { username: email, password, priviledge: admin ? "admin" : "user" },
    identityData: { displayName: `User ${counter}` },
  }).save();
  const login = await agent.post("/auth/login").send({ username: email, password });
  if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.text}`);
  return { agent, user: login.body.user, email, password };
}
