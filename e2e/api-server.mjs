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

const server = createApp().listen(PORT, () => console.log(`e2e api ready on :${PORT}`));
const stop = async () => {
  server.close();
  await mongo.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
