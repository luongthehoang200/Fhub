import mongoose from "mongoose";
import { MemorySaver } from "@langchain/langgraph";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { logger } from "../lib/logger.js";

// Checkpointer: MongoDB when connected (runs survive restarts and can be resumed
// by any server), memory otherwise (development and tests).
let checkpointer = null;
export function getCheckpointer() {
  if (checkpointer) return checkpointer;
  if (mongoose.connection.readyState === 1 && process.env.NODE_ENV !== "test") {
    checkpointer = new MongoDBSaver({ client: mongoose.connection.getClient(), dbName: mongoose.connection.name });
    logger.info("LangGraph checkpoints stored in MongoDB");
  } else {
    checkpointer = new MemorySaver();
  }
  return checkpointer;
}
export function setCheckpointer(cp) {
  checkpointer = cp;
}

/** Server-Sent Events helpers. */
export function openSse(res) {
  res.status(200).set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);
  return {
    send(event, data) {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    close() {
      clearInterval(heartbeat);
      res.end();
    },
  };
}
