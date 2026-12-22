// Builds the Express app without listening, so the long-running server, the
// Netlify adapter and the tests all use the same app.
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import passportConfig from "../Passport/config.js";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { rateLimit } from "./middleware/rateLimit.js";
import { isAuthenticated } from "../middleware/auth.js";

import authRoute from "../Endpoints/auth/authRoute.js";
import threadRoute from "../Endpoints/social/threadRoute.js";
import userRoute from "../Endpoints/auth/userRoute.js";
import newsRoute from "../Endpoints/data/newsRoute.js";
import chatRoute from "../Endpoints/services/chatRoute.js";
import cryptoRoute from "../Endpoints/trading/cryptoRoute.js";
import stockRoute from "../Endpoints/finance/stockRoute.js";
import stockTransactionRoute from "../Endpoints/finance/stockTransactionRoute.js";
import goalRoute from "../Endpoints/finance/goalRoute.js";
import transactionRoute from "../Endpoints/finance/transactionRoute.js";
import proxyRoute from "../Endpoints/services/proxyRoute.js";
import chatStockRoute from "../Endpoints/services/subChat/chatStockRoute.js";
import multiplierSimulatorRoute from "../Endpoints/trading/quantSimulator/multiplierSimulatorEndpoints.js";
import superInvestorsRoute from "../Endpoints/data/superInvestorsRoute.js";
import finCoinRouter from "../Endpoints/finance/finCoinRouter.js";
import portfolioRoute from "../Endpoints/finance/portfolioRoute.js";
import plaidRoute from "../Endpoints/external/PlaidService.js";
import articleRoute from "../Endpoints/data/articleRoute.js";
import notiRoute from "../Endpoints/auth/notiRoute.js";
import vietStock from "../Endpoints/data/vietStock.js";
import finCompareRoute from "../Endpoints/finance/finCompareRoute.js";
import peAnalysisRoute from "../Endpoints/services/peAnalysisService.js";
import aiWorkflowRoute from "../Endpoints/services/aiWorkflowService.js";

import marketRoutes from "./modules/market/market.routes.js";
import tradingRoutes from "./modules/paper/trading.routes.js";
import llmRoutes from "./modules/llm/llm.routes.js";
import assistantRoutes from "./modules/assistant/assistant.routes.js";
import agentRoutes from "./agents/agent.routes.js";
import mcpRoutes from "./mcp/mcp.routes.js";

/**
 * @param {object} [options]
 * @param {import("express-session").Store} [options.sessionStore] session store override (tests)
 */
export function createApp({ sessionStore } = {}) {
  const app = express();
  app.disable("x-powered-by");

  app.use(
    cors({
      origin(origin, callback) {
        // No Origin header: same-origin requests, curl, server-to-server.
        if (!origin || env.clientOrigins.includes(origin)) return callback(null, true);
        return callback(new Error("Not allowed by CORS"));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ limit: "10mb", extended: true }));

  passportConfig(app, { store: sessionStore });

  const router = express.Router();

  router.get("/api/health", (req, res) => {
    const db = mongoose.connection.readyState === 1 ? "up" : "down";
    res.status(db === "up" ? 200 : 503).json({ status: db === "up" ? "ok" : "degraded", db });
  });

  // Existing feature routes (paths unchanged so the Vue app keeps working).
  router.use("/", authRoute);
  router.use("/", userRoute);
  router.use("/", threadRoute);
  router.use("/", newsRoute);
  router.use("/", chatRoute);
  router.use("/", cryptoRoute);
  router.use("/", stockRoute);
  router.use("/", stockTransactionRoute);
  router.use("/", goalRoute);
  router.use("/", transactionRoute);
  router.use("/", proxyRoute);
  router.use("/", chatStockRoute);
  router.use("/", portfolioRoute);
  router.use("/", finCoinRouter);
  router.use("/", notiRoute);
  router.use("/", finCompareRoute);
  router.use(
    "/multiplier-simulator",
    rateLimit({ windowMs: 60_000, max: 300, name: "simulator requests" }),
    multiplierSimulatorRoute
  );
  router.use("/api/investors", superInvestorsRoute);
  router.use("/api/articles", articleRoute);
  router.use("/api/plaid", plaidRoute);
  router.use("/api/vietstock", vietStock);
  const llmLimit = rateLimit({ windowMs: 60_000, max: 20, name: "AI requests" });
  router.use("/api/pe-analysis", isAuthenticated, llmLimit, peAnalysisRoute);
  router.use("/api/ai-workflows", isAuthenticated, llmLimit, aiWorkflowRoute);

  // New platform modules.
  router.use("/", tradingRoutes);
  router.use("/api/market", marketRoutes);
  router.use("/api/llm", llmRoutes);
  router.use("/api/assistant", assistantRoutes);
  router.use("/api/agents", agentRoutes);
  router.use("/mcp", mcpRoutes);

  app.use("/.netlify/functions/server", router);
  app.use("/", router);

  app.use("/api", notFound);
  app.use(errorHandler);
  return app;
}

export async function connectToMongoDB(uri = env.mongoUri) {
  if (!uri) return false;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return true;
}
