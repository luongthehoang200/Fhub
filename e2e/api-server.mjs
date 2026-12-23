// API for end-to-end tests: the real Express app with an in-memory MongoDB, a
// scripted chat model and fixed market data. No network, no API keys.
import { MongoMemoryServer } from "mongodb-memory-server";

const PORT = Number(process.env.E2E_API_PORT || 8890);
const mongo = await MongoMemoryServer.create();
Object.assign(process.env, {
  NODE_ENV: "development",
  LOG_LEVEL: process.env.LOG_LEVEL || "warn",
  MONGO_URI: mongo.getUri("fhub_e2e"),
  SESSION_SECRET: "e2e-secret-e2e-secret-e2e-secret-e2e",
  TOKEN_ENCRYPTION_KEY: "1".repeat(64),
  CLIENT_ORIGINS: process.env.E2E_WEB_ORIGIN || "http://localhost:4173",
  FRONTEND_URL: process.env.E2E_WEB_ORIGIN || "http://localhost:4173",
});
for (const k of Object.keys(process.env)) if (/(_API_KEY|_KEY|^PLAID_|^GOOGLE_CLIENT)/.test(k) && k !== "TOKEN_ENCRYPTION_KEY") delete process.env[k];

const { createApp, connectToMongoDB } = await import("../backend/src/app.js");
const { setModelFactory } = await import("../backend/src/modules/llm/models.js");
const { setMarketGateway } = await import("../backend/src/modules/market/index.js");
const { ScriptedChatModel, toolCall, fakeGateway } = await import("../backend/tests/helpers/fakes.js");
const User = (await import("../backend/Database_Schema/core/User.js")).default;

const hasToolResult = (messages) => messages.some((m) => m.getType?.() === "tool");
setModelFactory(({ tier }) =>
  new ScriptedChatModel({
    tier,
    // Streamed answers arrive a word at a time, slowly enough to see.
    streamDelayMs: 40,
    respond: (messages, { system }) => {
      if (system.startsWith("You classify")) return JSON.stringify({ route: "deep", symbols: ["AAPL"] });
      if (system.startsWith("You plan")) return JSON.stringify({ tasks: [{ id: "t1", question: "Current AAPL price" }, { id: "t2", question: "AAPL valuation" }] });
      if (system.startsWith("You are a financial research specialist")) {
        if (hasToolResult(messages)) return "done";
        const q = [...messages].reverse().find((m) => m.getType?.() === "human")?.content ?? "";
        return /price/i.test(q) ? toolCall("get_quote", { symbol: "AAPL" }) : toolCall("get_fundamentals", { symbol: "AAPL" });
      }
      if (system.startsWith("You write the final answer")) {
        return "## Apple at a glance\n\nApple trades at **$200** [1] with a P/E of 28.5 [2].\n\n- Valuation is above the market average.\n- Prices come from the fixed test data.";
      }
      if (system.startsWith("You route messages for FinBud")) {
        const human = String([...messages].reverse().find((m) => m.getType?.() === "human")?.content ?? "");
        const msg = human.split("<message>")[1] || "";
        const title = /include a title/.test(human) ? { title: "E2E Chat" } : {};
        const lang = /[ăâđêôơư]/i.test(msg) ? { language: "Vietnamese", languageCode: "vi" } : { language: "English", languageCode: "en" };
        if (/spent/i.test(msg)) return JSON.stringify({ ...lang, ...title, intent: "expense", amount: 12.5, description: "coffee", category: "Food & Groceries" });
        if (/price/i.test(msg)) return JSON.stringify({ ...lang, ...title, intent: "stock_price", symbol: "aapl" });
        return JSON.stringify({ ...lang, ...title, intent: "general" });
      }
      if (system.startsWith("You are FinBud, a friendly")) {
        const human = String([...messages].reverse().find((m) => m.getType?.() === "human")?.content ?? "");
        if (/step by step/i.test(human)) {
          return "Start with what comes in each month. Then list the bills you cannot skip, like rent and power. Put a fixed amount into savings right after payday, before anything else. Whatever is left is yours to spend, guilt free. Check it again at the end of the month and adjust one thing at a time.";
        }
        return "Saving **20%** of your income is a solid start ✨";
      }
      if (!system) {
        const human = String([...messages].reverse().find((m) => m.getType?.() === "human")?.content ?? "");
        if (human.startsWith("Suggest one short follow-up")) return "How do I build an emergency fund?";
      }
      if (system.startsWith("You are a portfolio assistant")) {
        return JSON.stringify({ summary: "Put about a third of your cash into a broad ETF.", targets: { SPY: 0.3 } });
      }
      return "ok";
    },
  })
);
setMarketGateway(fakeGateway({ prices: { AAPL: 200, MSFT: 400, SPY: 100 } }));

await connectToMongoDB();
await new User({
  email: "e2e@example.com",
  accountData: { username: "e2e@example.com", password: "Passw0rd!x", priviledge: "user" },
  identityData: { displayName: "E2E User", firstName: "E2E" },
}).save();

// Test-only (this file is never deployed): a fresh user per test, so tests can
// repeat and retry without state left by earlier runs, and each login has its own rate-limit key.
const app = createApp();
let nextUser = 0;
app.post("/__e2e/users", async (req, res) => {
  nextUser += 1;
  const email = `e2e-${Date.now()}-${nextUser}@example.com`;
  await new User({
    email,
    accountData: { username: email, password: "Passw0rd!x", priviledge: "user" },
    identityData: { displayName: "E2E User", firstName: "E2E" },
  }).save();
  res.json({ email, password: "Passw0rd!x" });
});

const server = app.listen(PORT, () => console.log(`e2e api ready on :${PORT}`));
const stop = async () => {
  server.close();
  await mongo.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
