import express from "express";
import { z } from "zod";
import { getChatModel, isLlmAvailable } from "../llm/models.js";
import { recordUsage, remainingBudget } from "../llm/budget.js";
import { isAuthenticated } from "../../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import AppError from "../../lib/AppError.js";
import { routeMessage } from "./router.js";
import { parseExplicitCommand, finalizeRoute } from "./intents.js";
import { webSearch } from "../../lib/webSearch.js";
import { logger } from "../../lib/logger.js";

const router = express.Router();

const routeSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  wantTitle: z.boolean().default(false),
});

/** POST /api/assistant/route: message -> { intent, language, args..., title? } */
router.post(
  "/route",
  isAuthenticated,
  rateLimit({ windowMs: 60_000, max: 30, name: "assistant requests" }),
  validate(routeSchema),
  asyncHandler(async (req, res) => {
    const { message, wantTitle } = req.body;
    const explicit = parseExplicitCommand(message);
    if (explicit && !wantTitle) return res.json({ ...finalizeRoute(explicit), via: "command" });

    if (!isLlmAvailable()) throw new AppError(503, "LLM_UNAVAILABLE", "The AI service is not configured.");
    if (remainingBudget(req.user._id) <= 0) {
      throw new AppError(429, "BUDGET_EXCEEDED", "You have used today's AI budget. Try again tomorrow.");
    }
    const { usage, ...route } = await routeMessage({
      model: getChatModel({ tier: "fast", temperature: 0, maxTokens: 300 }),
      text: message,
      wantTitle,
    });
    recordUsage(req.user._id, usage?.total_tokens ?? Math.ceil(message.length / 4) + 100);
    res.json(route);
  })
);

const searchSchema = z.object({ q: z.string().trim().min(1).max(300) });

/**
 * GET /api/assistant/search?q=: web results for chat answers ({ sources: [{ title, link, snippet, host }] }).
 * Empty, not an error, when no search provider is configured, so the chat still answers.
 */
router.get(
  "/search",
  isAuthenticated,
  rateLimit({ windowMs: 60_000, max: 20, name: "search requests" }),
  validate(searchSchema, "query"),
  asyncHandler(async (req, res) => {
    let results = [];
    try {
      results = await webSearch(req.validatedQuery.q, { count: 5 });
    } catch (err) {
      logger.warn("web search failed:", err.message);
    }
    const sources = results
      .filter((r) => /^https?:\/\//i.test(r.link || ""))
      .map((r) => ({ title: r.title, link: r.link, snippet: r.snippet, host: new URL(r.link).hostname.replace(/^www\./, "") }));
    res.json({ sources });
  })
);

export default router;
