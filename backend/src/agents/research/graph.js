import { z } from "zod";
import { Annotation, StateGraph, Send, START, END } from "@langchain/langgraph";
import { SystemMessage, HumanMessage, AIMessage } from "@langchain/core/messages";
import { runToolLoop } from "../shared/toolLoop.js";
import { invokeJson, messageText, toolOutputText, truncate } from "../shared/text.js";
import { checkGrounding } from "../shared/grounding.js";
import { tokensOf } from "../../modules/llm/budget.js";
import * as P from "./prompts.js";

const today = () => new Date().toISOString().slice(0, 10);
const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const daysAgo = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

// --- State --------------------------------------------------------------------
// findings from parallel researchers are merged with a concat reducer.
export const ResearchState = Annotation.Root({
  question: Annotation(),
  route: Annotation(),
  symbols: Annotation({ reducer: (_, b) => b, default: () => [] }),
  plan: Annotation({ reducer: (_, b) => b, default: () => [] }),
  findings: Annotation({ reducer: (a, b) => a.concat(b), default: () => [] }),
  draft: Annotation(),
  verification: Annotation(),
  revisions: Annotation({ reducer: (a, b) => a + b, default: () => 0 }),
  answer: Annotation(),
  tokens: Annotation({ reducer: (a, b) => a + b, default: () => 0 }),
});

// Evidence items are numbered 1..n across all findings, in a stable order.
export const flattenEvidence = (findings) =>
  [...findings]
    .sort((a, b) => String(a.taskId).localeCompare(String(b.taskId)))
    .flatMap((f) => f.evidence.map((e) => ({ ...e, taskId: f.taskId })));

const RouterSchema = z.object({
  route: z.enum(["quick", "deep"]),
  symbols: z.array(z.string().max(15)).max(5).default([]),
  reason: z.string().optional(),
});
const PlanSchema = z.object({
  tasks: z.array(z.object({ id: z.string().max(10), question: z.string().min(5).max(400) })).min(1).max(4),
});

/**
 * Builds the research graph.
 * @param {{ tools: import("@langchain/core/tools").StructuredToolInterface[], getModel: Function, checkpointer?: any, maxRevisions?: number }} deps
 */
export function buildResearchGraph({ tools, getModel, checkpointer, maxRevisions = 2 }) {
  const toolByName = new Map(tools.map((t) => [t.name, t]));
  const emit = (config, event) => config?.writer?.(event);

  async function router(state, config) {
    emit(config, { type: "step", node: "router", status: "start" });
    const model = getModel({ tier: "fast", temperature: 0 });
    const fallback = { route: state.question.length > 80 ? "deep" : "quick", symbols: [] };
    const { value, message } = await invokeJson(
      model,
      [new SystemMessage(P.ROUTER), new HumanMessage(state.question)],
      RouterSchema,
      fallback,
      { signal: config?.signal }
    );
    const symbols = [...new Set(value.symbols.map((s) => s.toUpperCase()))];
    emit(config, { type: "step", node: "router", status: "done", route: value.route, symbols });
    return { route: value.route, symbols, tokens: tokensOf(message) };
  }

  async function quick(state, config) {
    emit(config, { type: "step", node: "quick", status: "start" });
    const result = await runToolLoop({
      model: getModel({ tier: "fast" }),
      tools,
      messages: [new SystemMessage(fill(P.QUICK, { today: today() })), new HumanMessage(state.question)],
      maxSteps: 4,
      signal: config?.signal,
      onToolCall: (c) => emit(config, { type: "tool", node: "quick", ...c }),
    });
    emit(config, { type: "step", node: "quick", status: "done" });
    return { findings: [{ taskId: "t0", question: state.question, summary: result.answer, evidence: result.evidence }], draft: result.answer, tokens: result.tokens };
  }

  async function planner(state, config) {
    emit(config, { type: "step", node: "planner", status: "start" });
    const model = getModel({ tier: "fast", temperature: 0 });
    const fallback = { tasks: [{ id: "t1", question: state.question }] };
    const { value, message } = await invokeJson(
      model,
      [new SystemMessage(fill(P.PLANNER, { today: today() })), new HumanMessage(state.question)],
      PlanSchema,
      fallback,
      { signal: config?.signal }
    );
    emit(config, { type: "plan", tasks: value.tasks });
    return { plan: value.tasks, tokens: tokensOf(message) };
  }

  // Runs once per sub-task, in parallel (fan-out with Send). Receives the Send
  // payload, not the whole state.
  async function researcher(payload, config) {
    const { task } = payload;
    emit(config, { type: "step", node: "researcher", taskId: task.id, status: "start", question: task.question });
    const result = await runToolLoop({
      model: getModel({ tier: "fast" }),
      tools,
      messages: [new SystemMessage(fill(P.RESEARCHER, { today: today() })), new HumanMessage(task.question)],
      maxSteps: 5,
      signal: config?.signal,
      onToolCall: (c) => emit(config, { type: "tool", node: "researcher", taskId: task.id, ...c }),
    });
    emit(config, { type: "step", node: "researcher", taskId: task.id, status: "done", toolCalls: result.evidence.length });
    return { findings: [{ taskId: task.id, question: task.question, summary: result.answer, evidence: result.evidence }], tokens: result.tokens };
  }

  // Deterministic: risk statistics computed in code for the symbols in the
  // question, so the writer has exact comparable figures (no LLM arithmetic).
  async function quant(state, config) {
    const symbols = state.symbols.slice(0, 5);
    const tool = toolByName.get("compute_risk");
    if (!symbols.length || !tool) return {};
    emit(config, { type: "step", node: "quant", status: "start", symbols });
    const args = { symbols, from: daysAgo(365), to: today() };
    let output;
    try {
      output = toolOutputText(await tool.invoke(args, { signal: config?.signal }));
    } catch (err) {
      output = `Error: ${err.message}`;
    }
    emit(config, { type: "step", node: "quant", status: "done" });
    return { findings: [{ taskId: "z_quant", question: "1-year risk statistics", summary: "computed in code", evidence: [{ tool: "compute_risk", args, output: truncate(output, 8000) }] }] };
  }

  function evidenceBlock(evidence) {
    if (!evidence.length) return "(no evidence was gathered)";
    return evidence
      .map((e, i) => `[${i + 1}] tool=${e.tool} args=${JSON.stringify(e.args)}\n${truncate(e.output, 3500)}`)
      .join("\n\n");
  }

  async function writer(state, config) {
    emit(config, { type: "step", node: "writer", status: "start", revision: state.revisions });
    const evidence = flattenEvidence(state.findings);
    const messages = [
      new SystemMessage(`${fill(P.WRITER, { today: today() })}\n\nEVIDENCE:\n${evidenceBlock(evidence)}`),
      new HumanMessage(`Question: ${state.question}`),
    ];
    if (state.verification && !state.verification.ok && state.draft) {
      const problems = [
        state.verification.unsupported.length ? `Figures not found in evidence: ${state.verification.unsupported.join(", ")}` : "",
        state.verification.badCitations.length ? `Citations that do not exist: ${state.verification.badCitations.map((n) => `[${n}]`).join(", ")}` : "",
      ].filter(Boolean).join("\n");
      messages.push(new AIMessage(state.draft), new HumanMessage(fill(P.REVISE, { problems })));
    }
    const reply = await getModel({ tier: "strong", temperature: 0.2, maxTokens: 1800 }).invoke(messages, { signal: config?.signal });
    emit(config, { type: "step", node: "writer", status: "done" });
    return { draft: messageText(reply), tokens: tokensOf(reply), revisions: state.verification && !state.verification.ok ? 1 : 0 };
  }

  async function verifier(state, config) {
    const evidence = flattenEvidence(state.findings);
    const verification = checkGrounding(state.draft || "", evidence);
    emit(config, { type: "verify", ...verification, revision: state.revisions });
    const done = verification.ok || state.revisions >= maxRevisions;
    return done ? { verification, answer: state.draft } : { verification };
  }

  const afterVerify = (state) => (state.answer !== undefined ? END : "writer");

  return new StateGraph(ResearchState)
    .addNode("router", router)
    .addNode("quick", quick)
    .addNode("planner", planner)
    .addNode("researcher", researcher)
    .addNode("quant", quant)
    .addNode("writer", writer)
    .addNode("verifier", verifier)
    .addEdge(START, "router")
    .addConditionalEdges("router", (s) => (s.route === "quick" ? "quick" : "planner"), ["quick", "planner"])
    // Quick answers skip the writer: verify the short answer directly.
    .addEdge("quick", "verifier")
    .addConditionalEdges("planner", (s) => s.plan.map((task) => new Send("researcher", { task })), ["researcher"])
    .addEdge("researcher", "quant")
    .addEdge("quant", "writer")
    .addEdge("writer", "verifier")
    .addConditionalEdges("verifier", afterVerify, ["writer", END])
    .compile({ checkpointer });
}
