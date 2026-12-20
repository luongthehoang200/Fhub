import { Server } from "socket.io";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

// Socket.IO for the multiplier simulator. Only the server emits progress events;
// clients can join rooms but cannot broadcast to other clients.
export function attachRealtime(httpServer, app) {
  const io = new Server(httpServer, {
    cors: { origin: env.clientOrigins, methods: ["GET", "POST"], credentials: true },
  });

  const joinable = (prefix) => (socket) => {
    socket.on(`join-${prefix}`, (id) => {
      if (typeof id === "string" && id.length <= 100) socket.join(`${prefix}:${id}`);
    });
  };

  io.on("connection", joinable("simulation"));
  const simulatorIo = io.of("/multiplier-simulator");
  simulatorIo.on("connection", joinable("simulation"));

  app.set("io", io);
  app.set("simulatorIo", simulatorIo);
  logger.info("Socket.IO attached");
  return io;
}
