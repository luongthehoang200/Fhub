import express from "express";
import { z } from "zod";
import { Readable } from "node:stream";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createFhubMcpServer } from "./server.js";
import McpToken, { resolveToken, hashToken, newTokenValue } from "./token.model.js";
import { isAuthenticated } from "../../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import AppError from "../lib/AppError.js";
import { logger } from "../lib/logger.js";

const router = express.Router();

// --- Token management (from the logged-in web app) ---------------------------
const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  scopes: z.array(z.enum(["read", "trade"])).min(1).default(["read"]),
});

router.post(
  "/tokens",
  isAuthenticated,
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const count = await McpToken.countDocuments({ userId: req.user._id, revokedAt: null });
    if (count >= 10) throw new AppError(400, "TOO_MANY_TOKENS", "Revoke an old token first (max 10).");
    const plain = newTokenValue();
    const token = await McpToken.create({
      userId: req.user._id,
      name: req.body.name,
      scopes: [...new Set(req.body.scopes)],
      tokenHash: hashToken(plain),
      prefix: plain.slice(0, 13),
    });
    // The only time the plaintext token is returned.
    res.status(201).json({ id: token._id, name: token.name, scopes: token.scopes, token: plain });
  })
);

router.get(
  "/tokens",
  isAuthenticated,
  asyncHandler(async (req, res) => {
    const tokens = await McpToken.find({ userId: req.user._id, revokedAt: null }).select("name prefix scopes lastUsedAt createdAt");
    res.json(tokens);
  })
);

router.delete(
  "/tokens/:id",
  isAuthenticated,
  asyncHandler(async (req, res) => {
    const r = await McpToken.updateOne({ _id: req.params.id, userId: req.user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    if (!r.matchedCount) throw new AppError(404, "NOT_FOUND", "Token not found.");
    res.json({ revoked: true });
  })
);

// --- MCP over HTTP -----------------------------------------------------------
// Authorization: Bearer fhub_pat_... unlocks the user's tools. Without a token
// only public market-data tools are listed. Cookies are ignored on purpose, so
// a malicious web page cannot drive a logged-in user's MCP session (CSRF).
// createMcpHandler builds one server per request from the factory and serves
// both the 2025 (stateless Streamable HTTP) and newer protocol revisions.
const mcpHandler = createMcpHandler(
  (ctx) =>
    createFhubMcpServer({
      userId: ctx.authInfo?.extra?.userId ?? null,
      scopes: ctx.authInfo?.scopes ?? [],
    }),
  { onerror: (err) => logger.debug("mcp http error", { err: err.message }) }
);

const mcpLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  name: "MCP requests",
  key: (req) => `mcp:${(req.get("authorization") || "").slice(-16) || req.ip}`,
});

router.all(
  "/",
  mcpLimiter,
  asyncHandler(async (req, res) => {
    const header = req.get("authorization") || "";
    let authInfo;
    if (header) {
      const identity = await resolveToken(header.replace(/^Bearer\s+/i, ""));
      if (!identity) {
        return res.status(401).set("WWW-Authenticate", 'Bearer realm="fhub-mcp"').json({ error: "Invalid or revoked token" });
      }
      authInfo = { token: "[redacted]", clientId: "personal-access-token", scopes: identity.scopes, extra: { userId: identity.userId } };
    }

    // Express request -> web-standard Request, then stream the Response back.
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (k === "cookie") continue;
      if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
      else if (v != null) headers.set(k, String(v));
    }
    const hasBody = !["GET", "HEAD", "DELETE"].includes(req.method);
    const request = new Request(`${req.protocol}://${req.get("host")}${req.originalUrl}`, {
      method: req.method,
      headers,
      body: hasBody ? JSON.stringify(req.body ?? {}) : undefined,
    });
    const response = await mcpHandler.fetch(request, { parsedBody: hasBody ? req.body : undefined, authInfo });
    res.status(response.status);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    if (!response.body) return res.end();
    Readable.fromWeb(response.body).pipe(res);
  })
);

export default router;
