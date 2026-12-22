import crypto from "node:crypto";
import express from "express";
import { z } from "zod";
import { Command } from "@langchain/langgraph";
import { isAuthenticated } from "../../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { asyncHandler } from "../lib/asyncHandler.js";
import AppError from "../lib/AppError.js";
import { logger } from "../lib/logger.js";
import { getChatModel, isLlmAvailable } from "../modules/llm/models.js";
import { recordUsage, remainingBudget } from "../modules/llm/budget.js";
import { getMarketGateway } from "../modules/market/index.js";
import { executePaperOrder } from "../modules/paper/paperTrading.js";
import AuditLog from "../modules/paper/auditLog.model.js";
import { connectFhubTools } from "./shared/mcpTools.js";
import { buildResearchGraph, flattenEvidence } from "./research/graph.js";
import { buildPortfolioGraph, DecisionSchema } from "./portfolio/graph.js";
import { getCheckpointer, openSse } from "./runtime.js";
import AgentRun from "./runs.model.js";

const router = express.Router();
router.use(isAuthenticated);
const agentLimiter = rateLimit({ windowMs: 60_000, max: 6, name: "agent runs" });

function preflight(req) {
  if (!isLlmAvailable()) throw new AppError(503, "LLM_UNAVAILABLE", "The AI service is not configured.");
  if (remainingBudget(req.user._id) <= 0) throw new AppError(429, "BUDGET_EXCEEDED", "You have used today's AI budget.");
}

async function ownedRun(req, threadId) {
  const run = await AgentRun.findOne({ threadId });
  if (!run || String(run.userId) !== String(req.user._id)) throw new AppError(404, "NOT_FOUND", "Run not found.");
  return run;
}

/**
 * Streams a graph run as SSE. Each LangGraph "custom" event (step started,
 * tool called, plan made, verification result...) becomes one SSE event, so
 * the UI can show a live timeline.
 */
async function streamGraph({ req, res, graph, input, threadId, onDone }) {
  const sse = openSse(res);
  const controller = new AbortController();
  req.on("close", () => controller.abort());
  const config = { configurable: { thread_id: threadId }, streamMode: ["custom", "updates"], recursionLimit: 40, signal: controller.signal };
  try {
    sse.send("run", { threadId });
    for await (const [mode, chunk] of await graph.stream(input, config)) {
      if (mode === "custom") sse.send("progress", chunk);
      else if (mode === "updates" && chunk.__interrupt__) {
        sse.send("interrupt", chunk.__interrupt__[0]?.value ?? null);
      }
    }
    const state = (await graph.getState({ configurable: { thread_id: threadId } })).values;
    sse.send("done", await onDone(state));
  } catch (err) {
    if (!controller.signal.aborted) {
      logger.error("agent run failed", { threadId, err: err.message });
      sse.send("error", { message: err.code === "LLM_UNAVAILABLE" ? err.message : "The agent run failed." });
      await AgentRun.updateOne({ threadId }, { $set: { status: "error", error: String(err.message).slice(0, 500) } });
    }
  } finally {
    sse.close();
  }
}

// --- Research agent --------------------------------------------------------------
const researchSchema = z.object({ question: z.string().trim().min(3).max(2000) });

router.post(
  "/research",
  agentLimiter,
  validate(researchSchema),
  asyncHandler(async (req, res) => {
    preflight(req);
    const threadId = `research:${crypto.randomUUID()}`;
    const started = Date.now();
    const checkpointer = getCheckpointer();
    await AgentRun.create({ threadId, userId: req.user._id, kind: "research", input: req.body.question });
    const toolset = await connectFhubTools({ userId: String(req.user._id), gateway: getMarketGateway() });
    const graph = buildResearchGraph({ tools: toolset.tools, getModel: getChatModel, checkpointer });
    try {
      await streamGraph({
        req,
        res,
        graph,
        threadId,
        input: { question: req.body.question },
        onDone: async (state) => {
          recordUsage(req.user._id, state.tokens);
          await AgentRun.updateOne(
            { threadId },
            { $set: { status: "done", tokens: state.tokens, durationMs: Date.now() - started, verified: state.verification?.ok ?? null } }
          );
          return {
            threadId,
            answer: state.answer,
            route: state.route,
            verification: state.verification,
            revisions: state.revisions,
            tokens: state.tokens,
            // Numbered like the [n] citations in the answer.
            evidence: flattenEvidence(state.findings).map((e, i) => ({ n: i + 1, tool: e.tool, args: e.args, source: sourceOf(e.output) })),
          };
        },
      });
    } finally {
      await toolset.close();
    }
  })
);

function sourceOf(output) {
  try {
    const o = JSON.parse(output);
    return o.provenance?.source || (o.filing ? `SEC EDGAR ${o.filing.form} ${o.filing.filingDate}` : null) || (o.provenance && Object.values(o.provenance)[0]?.source) || null;
  } catch {
    return null;
  }
}

// --- Portfolio agent (human-in-the-loop) ----------------------------------------
const proposeSchema = z.object({ instruction: z.string().trim().min(3).max(1000) });

async function portfolioGraphFor(req, threadId) {
  const userId = String(req.user._id);
  const gateway = getMarketGateway();
  const checkpointer = getCheckpointer();
  const toolset = await connectFhubTools({ userId, gateway });
  const graph = buildPortfolioGraph({
    tools: toolset.tools,
    getModel: getChatModel,
    checkpointer,
    executeOrder: (o) => executePaperOrder({ userId, gateway, runId: threadId, ...o }),
    audit: (kind, detail) => AuditLog.create({ userId, kind, runId: threadId, detail }).then(() => {}).catch(() => {}),
  });
  return { graph, toolset };
}

const portfolioResult = (threadId) => (state) => ({
  threadId,
  status: state.status,
  proposal: state.proposal,
  checked: state.checked,
  fills: state.fills,
  tokens: state.tokens,
});

router.post(
  "/portfolio",
  agentLimiter,
  validate(proposeSchema),
  asyncHandler(async (req, res) => {
    preflight(req);
    const threadId = `portfolio:${crypto.randomUUID()}`;
    await AgentRun.create({ threadId, userId: req.user._id, kind: "portfolio", input: req.body.instruction });
    const { graph, toolset } = await portfolioGraphFor(req, threadId);
    try {
      await streamGraph({
        req,
        res,
        graph,
        threadId,
        input: { instruction: req.body.instruction },
        onDone: async (state) => {
          recordUsage(req.user._id, state.tokens);
          await AgentRun.updateOne({ threadId }, { $set: { status: state.status, tokens: state.tokens } });
          return portfolioResult(threadId)(state);
        },
      });
    } finally {
      await toolset.close();
    }
  })
);

// Resume a paused portfolio run with the human decision.
router.post(
  "/portfolio/:threadId/decision",
  validate(DecisionSchema),
  asyncHandler(async (req, res) => {
    const threadId = req.params.threadId;
    const run = await ownedRun(req, threadId);
    if (run.status !== "awaiting_approval") throw new AppError(409, "NOT_AWAITING", "This run is not waiting for approval.");
    const { graph, toolset } = await portfolioGraphFor(req, threadId);
    try {
      await graph.invoke(new Command({ resume: req.body }), { configurable: { thread_id: threadId }, recursionLimit: 20 });
      const state = (await graph.getState({ configurable: { thread_id: threadId } })).values;
      await AgentRun.updateOne({ threadId }, { $set: { status: state.status } });
      res.json(portfolioResult(threadId)(state));
    } finally {
      await toolset.close();
    }
  })
);

// --- Audit log (proposals, decisions, fills) ---------------------------------
const auditQuery = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  runId: z.string().max(120).optional(),
});
router.get(
  "/audit",
  validate(auditQuery, "query"),
  asyncHandler(async (req, res) => {
    const { limit, runId } = req.validatedQuery;
    const filter = { userId: req.user._id, ...(runId && { runId }) };
    res.json(await AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).select("-__v -userId").lean());
  })
);

// --- History -----------------------------------------------------------------
router.get(
  "/runs",
  asyncHandler(async (req, res) => {
    res.json(await AgentRun.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50).select("-__v"));
  })
);

router.get(
  "/runs/:threadId",
  asyncHandler(async (req, res) => {
    const run = await ownedRun(req, req.params.threadId);
    const cp = getCheckpointer();
    const tuple = await cp.getTuple({ configurable: { thread_id: run.threadId } });
    const values = tuple?.checkpoint?.channel_values ?? {};
    res.json({ run, state: { answer: values.answer, verification: values.verification, proposal: values.proposal, checked: values.checked, fills: values.fills, status: values.status } });
  })
);

export default router;
