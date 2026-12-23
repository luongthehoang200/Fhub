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
import { openSse } from "../../agents/runtime.js";
import { logger } from "../../lib/logger.js";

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
  // Optional images attached to the last user message (base64, ~4 MB each).
  images: z
    .array(z.object({ mimeType: z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]), data: z.string().max(5_600_000).regex(/^[A-Za-z0-9+/=]+$/) }))
    .max(2)
    .optional(),
});

router.get("/status", (req, res) => {
  res.json({ available: isLlmAvailable(), ...describeModels() });
});

/** LangChain messages for a validated chat request. */
function toLangChain({ system, messages, images, json }) {
  const lc = [];
  const sys = [system, json ? "Respond with a single valid JSON object and nothing else." : null].filter(Boolean).join("\n\n");
  if (sys) lc.push(new SystemMessage(sys));
  messages.forEach((m, i) => {
    if (m.role !== "user") return lc.push(new AIMessage(m.content));
    const isLast = i === messages.length - 1;
    if (!isLast || !images?.length) return lc.push(new HumanMessage(m.content));
    lc.push(
      new HumanMessage({
        content: [
          { type: "text", text: m.content },
          ...images.map((img) => ({ type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.data}` } })),
        ],
      })
    );
  });
  return lc;
}

const textOf = (content) => (typeof content === "string" ? content : (content || []).map((p) => p.text || "").join(""));

function preflight(req) {
  if (!isLlmAvailable()) throw new AppError(503, "LLM_UNAVAILABLE", "The AI service is not configured.");
  if (remainingBudget(req.user._id) <= 0) {
    throw new AppError(429, "BUDGET_EXCEEDED", "You have used today's AI budget. Try again tomorrow.");
  }
}

const chatLimiter = rateLimit({ windowMs: 60_000, max: 20, name: "AI requests" });

router.post(
  "/chat",
  isAuthenticated,
  chatLimiter,
  validate(chatSchema),
  asyncHandler(async (req, res) => {
    const { messages, tier, json, maxTokens, temperature } = req.body;
    preflight(req);

    const model = getChatModel({ tier, temperature, maxTokens });
    const reply = await model.invoke(toLangChain(req.body));
    const text = textOf(reply.content);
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

/**
 * The same chat, streamed as Server-Sent Events so the answer appears as it is
 * written: `delta {text}` for each piece, then `done {text}` with the whole
 * answer, or `error {message}`. Errors before the stream starts (validation,
 * login, budget) are ordinary JSON responses. Closing the connection stops
 * the model call, and the tokens used so far still count against the budget.
 */
router.post(
  "/chat/stream",
  isAuthenticated,
  chatLimiter,
  validate(chatSchema.extend({ json: z.literal(false).default(false) })),
  asyncHandler(async (req, res) => {
    const { messages, tier, maxTokens, temperature } = req.body;
    preflight(req);

    const model = getChatModel({ tier, temperature, maxTokens });
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const sse = openSse(res);
    let full = null;
    let text = "";
    try {
      const stream = await model.stream(toLangChain(req.body), { signal: controller.signal });
      for await (const chunk of stream) {
        full = full ? full.concat(chunk) : chunk;
        const piece = textOf(chunk.content);
        if (!piece) continue;
        text += piece;
        sse.send("delta", { text: piece });
      }
      sse.send("done", { text });
    } catch (err) {
      if (!controller.signal.aborted) {
        logger.error("chat stream failed", { err: err.message });
        sse.send("error", { message: "AI service temporarily unavailable. Please try again." });
      }
    } finally {
      const prompt = messages.map((m) => m.content).join("");
      recordUsage(req.user._id, full ? tokensOf(full, prompt) : Math.ceil((prompt.length + text.length) / 4));
      sse.close();
    }
  })
);

export default router;
