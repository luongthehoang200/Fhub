import dotenv from "dotenv";

dotenv.config();

const isProduction = process.env.NODE_ENV === "production";
const isTest = process.env.NODE_ENV === "test";

// Server-side keys may still be named VUE_APP_* in older .env files. Read the new
// name first and fall back, so existing deployments keep working while you rename.
const pick = (...names) => names.map((n) => process.env[n]).find(Boolean) || "";

export const env = {
  isProduction,
  isTest,
  port: Number(process.env.PORT) || 8889,
  mongoUri: process.env.MONGO_URI || "",
  sessionSecret: process.env.SESSION_SECRET || "",
  clientOrigins: (process.env.CLIENT_ORIGINS ||
    "http://localhost:8080,http://localhost:8888,https://finbud.net,https://finbud.pro,https://finbud-ai.netlify.app")
    .split(",").map((s) => s.trim()).filter(Boolean),

  // LLM providers
  openaiKey: pick("OPENAI_API_KEY", "VUE_APP_OPENAI_API_KEY"),
  openaiBaseUrl: process.env.OPENAI_BASE_URL || "",
  geminiKey: pick("GEMINI_API_KEY", "VUE_APP_GEMINI_API_KEY"),
  deepseekKey: pick("DEEPSEEK_API_KEY", "VUE_APP_DEEPSEEK_API_KEY"),
  groqKey: pick("GROQ_API_KEY"),
  anthropicKey: pick("ANTHROPIC_API_KEY"),
  // Model tiers: a cheap "fast" model for routing/research, a stronger one for writing.
  llmProvider: process.env.LLM_PROVIDER || "",
  llmFastModel: process.env.LLM_FAST_MODEL || "",
  llmStrongModel: process.env.LLM_STRONG_MODEL || "",
  agentDailyTokenBudget: Number(process.env.AGENT_DAILY_TOKEN_BUDGET) || 200_000,

  // Market data and search providers
  finnhubKey: pick("FINNHUB_API_KEY", "VUE_APP_STOCK_API_KEY_FINNHUB", "VUE_APP_FINNHUB_KEY"),
  polygonKey: pick("POLYGON_API_KEY", "VUE_APP_STOCK_API_KEY_POLYGON"),
  alphaVantageKey: pick("ALPHA_VANTAGE_API_KEY", "VUE_APP_ALPHA_VANTAGE_KEY", "VUE_APP_ALPHA_VANTAGE_API_KEY", "VUE_APP_STOCK_KEY"),
  stockDataKey: pick("STOCKDATA_API_KEY", "VUE_APP_STOCK_API_KEY", "VUE_APP_STOCK_DATA_KEY"),
  coinrankingKey: pick("COINRANKING_API_KEY", "VUE_APP_COINRANKING_KEY"),
  // RapidAPI key (Zillow real-estate data).
  rapidApiKey: pick("RAPIDAPI_KEY", "VUE_APP_REAL_ESTATE_KEY", "VUE_APP_RAPIDAPI_KEY"),
  serperKey: pick("SERPER_API_KEY", "VUE_APP_SERPER_API_KEY"),
  braveKey: pick("BRAVE_SEARCH_API_KEY", "VUE_APP_BRAVE_SEARCH_API_KEY"),
  newsKey: pick("NEWS_API_KEY", "VUE_APP_NEWS_API_KEY"),

  // Plaid
  plaidClientId: process.env.PLAID_CLIENT_ID || "",
  plaidSecret: process.env.PLAID_SECRET || "",
  plaidEnv: process.env.PLAID_ENV || "sandbox",
  // 32-byte key (hex or base64) used to encrypt stored Plaid access tokens.
  tokenEncryptionKey: process.env.TOKEN_ENCRYPTION_KEY || "",

  // RAG
  qdrantUrl: pick("QDRANT_CLOUD_URL", "QDRANT_URL"),
  qdrantKey: pick("QDRANT_APIKEY", "QDRANT_API_KEY"),
  secUserAgent: process.env.SEC_USER_AGENT || "",
};

// Fail fast in production instead of running with an insecure default.
export function assertProductionConfig() {
  if (!isProduction) return;
  const missing = [];
  if (!env.sessionSecret || env.sessionSecret.length < 32) missing.push("SESSION_SECRET (32+ chars)");
  if (!env.mongoUri) missing.push("MONGO_URI");
  if (missing.length) {
    throw new Error(`Missing required production configuration: ${missing.join(", ")}`);
  }
}
