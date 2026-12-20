import express from "express";
import { z } from "zod";
import { HumanMessage, SystemMessage, AIMessage } from "@langchain/core/messages";
import { getChatModel, isLlmAvailable, describeModels } from "./models.js";
import { recordUsage, remainingBudget, tokensOf } from "./budget.js";
import { isAuthenticated } from "../../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import { asyncHandler } from "../../lib/asyncHandler.js";
import AppError from "../../lib/AppError.js";

// Server-side LLM access for the Vue app. Replaces browser SDK calls that
// shipped OpenAI/Gemini/DeepSeek keys inside the JavaScript bundle.
const router = express.Router();

const chatSchema = z.object({
  system: z.string().max(20_000).optional(),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(60_000) }))
    .min(1)
    .max(40),
  tier: z.enum(["fast", "strong"]).default("fast"),
  json: z.boolean().default(false),
  maxTokens: z.number().int().min(16).max(8192).default(2048),
  temperature: z.number().min(0).max(1.5).default(0.4),
});

router.get("/status", (req, res) => {
  res.json({ available: isLlmAvailable(), ...describeModels() });
});

router.post(
  "/chat",
  isAuthenticated,
  rateLimit({ windowMs: 60_000, max: 20, name: "AI requests" }),
  validate(chatSchema),
  asyncHandler(async (req, res) => {
    const { system, messages, tier, json, maxTokens, temperature } = req.body;
    if (!isLlmAvailable()) throw new AppError(503, "LLM_UNAVAILABLE", "The AI service is not configured.");
    if (remainingBudget(req.user._id) <= 0) {
      throw new AppError(429, "BUDGET_EXCEEDED", "You have used today's AI budget. Try again tomorrow.");
    }

    const lc = [];
    const sys = [system, json ? "Respond with a single valid JSON object and nothing else." : null].filter(Boolean).join("\n\n");
    if (sys) lc.push(new SystemMessage(sys));
    for (const m of messages) lc.push(m.role === "user" ? new HumanMessage(m.content) : new AIMessage(m.content));

    const model = getChatModel({ tier, temperature, maxTokens });
    const reply = await model.invoke(lc);
    const text = typeof reply.content === "string" ? reply.content : reply.content.map((p) => p.text || "").join("");
    recordUsage(req.user._id, tokensOf(reply, messages.map((m) => m.content).join("")));

    let parsed;
    if (json) {
      try {
        parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        parsed = null;
      }
    }
    res.json({ text, ...(json && { json: parsed }), model: describeModels() });
  })
);

export default router;
