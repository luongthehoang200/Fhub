#!/usr/bin/env node
// Fhub MCP server over stdio, for Claude Desktop, Cursor and other local clients.
//
//   claude_desktop_config.json:
//   { "mcpServers": { "fhub": { "command": "node", "args": ["/path/to/Fhub/backend/src/mcp/stdio.js"],
//       "env": { "FINNHUB_API_KEY": "...", "MONGO_URI": "...", "FHUB_MCP_TOKEN": "fhub_pat_..." } } } }
//
// Without FHUB_MCP_TOKEN (or MONGO_URI) only public market-data tools are exposed.
// stdout carries the protocol, so all logging goes to stderr.
process.env.MCP_STDIO = "1";

const { serveStdio } = await import("@modelcontextprotocol/server/stdio");
const { createFhubMcpServer } = await import("./server.js");
const { logger } = await import("../lib/logger.js");
const { env } = await import("../config/env.js");

let identity = null;
if (env.mongoUri) {
  const mongoose = (await import("mongoose")).default;
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
  if (process.env.FHUB_MCP_TOKEN) {
    const { resolveToken } = await import("./token.model.js");
    identity = await resolveToken(process.env.FHUB_MCP_TOKEN);
    if (!identity) logger.warn("FHUB_MCP_TOKEN is invalid or revoked; continuing with public tools only");
  }
}

serveStdio(() => createFhubMcpServer({ userId: identity?.userId ?? null, scopes: identity?.scopes ?? [] }), {
  onerror: (err) => logger.error("MCP stdio error", { err: err.message }),
});
logger.warn(`Fhub MCP server ready on stdio (${identity ? "signed in" : "public tools only"})`);
