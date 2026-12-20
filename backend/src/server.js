// Long-running server: Express + Socket.IO + SSE for agents.
// Deploy this on Render / Fly.io / Railway. Netlify Functions time out too early
// for streaming agent runs and cannot hold WebSocket connections.
import { createServer } from "node:http";
import { createApp, connectToMongoDB } from "./app.js";
import { attachRealtime } from "./realtime.js";
import { env, assertProductionConfig } from "./config/env.js";
import { logger } from "./lib/logger.js";

assertProductionConfig();

const app = createApp();
const httpServer = createServer(app);
attachRealtime(httpServer, app);

try {
  if (await connectToMongoDB()) logger.info("MongoDB connected");
  else logger.warn("MONGO_URI not set: database features are disabled");
} catch (err) {
  logger.error("MongoDB connection failed", { err: err.message });
  if (env.isProduction) process.exit(1);
}

httpServer.listen(env.port, () => logger.info(`Fhub API listening on :${env.port}`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    logger.info(`${signal} received, shutting down`);
    httpServer.close(() => process.exit(0));
  });
}
