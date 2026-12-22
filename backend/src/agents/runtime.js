import { createRequire } from "node:module";
import mongoose from "mongoose";
import { MemorySaver } from "@langchain/langgraph";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

// The checkpoint saver ships with its own MongoDB driver (v7) and calls APIs the
// older driver inside Mongoose lacks, so it gets its own client from that driver.
const requireFromSaver = createRequire(createRequire(import.meta.url).resolve("@langchain/langgraph-checkpoint-mongodb"));

/** A MongoDB-backed checkpointer: runs survive restarts and any instance can resume them. */
export function createMongoCheckpointer(uri, dbName) {
  const { MongoClient } = requireFromSaver("mongodb");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
  const saver = new MongoDBSaver({ client, dbName });
  saver.close = () => client.close();
  return saver;
}

// MongoDB when connected outside tests, memory otherwise (development without a
// database, unit tests).
let checkpointer = null;
export function getCheckpointer() {
  if (checkpointer) return checkpointer;
  if (mongoose.connection.readyState === 1 && process.env.NODE_ENV !== "test" && env.mongoUri) {
    checkpointer = createMongoCheckpointer(env.mongoUri, mongoose.connection.name);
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
