#!/usr/bin/env node
// Evaluates the research agent on a fixed dataset with fixed market data.
//   npm run evals                 # uses the LLM configured in .env
//   npm run evals -- --only quote-aapl,risk-1y
// Scores per case: tool choice, required/forbidden content, grounding (every
// figure traced to a tool output), latency and tokens. Writes a JSON report and
// a Markdown summary to backend/evals/results/.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MemorySaver } from "@langchain/langgraph";
import { getChatModel, isLlmAvailable, describeModels } from "../src/modules/llm/models.js";
import { connectFhubTools } from "../src/agents/shared/mcpTools.js";
import { buildResearchGraph, flattenEvidence } from "../src/agents/research/graph.js";
import { fixtureGateway } from "./fixtures.js";
import { setEdgarClient, setEmbedder } from "../src/modules/filings/filings.service.js";
import { FIXTURE_FILING, FIXTURE_TEXT } from "./retrieval/fixtureFiling.js";

// Filing questions use the synthetic NWD 10-K, so evals need no network access
// to EDGAR. Embeddings are off unless EVAL_EMBEDDINGS=1, to keep runs repeatable.
setEdgarClient({
  listFilings: async (ticker) => {
    if (String(ticker).toUpperCase() !== FIXTURE_FILING.ticker) throw new Error(`No filings for ${ticker} in the eval fixtures`);
    return [FIXTURE_FILING];
  },
  fetchDocument: async () => FIXTURE_TEXT,
});
if (process.env.EVAL_EMBEDDINGS !== "1") setEmbedder(null);

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const dataset = JSON.parse(fs.readFileSync(path.join(here, "dataset.json"), "utf8")).filter((c) => !only || only.includes(c.id));

const anyOf = (spec, haystack) => spec.split("|").some((alt) => haystack.includes(alt));

async function runCase(c) {
  const toolset = await connectFhubTools({ gateway: fixtureGateway });
  const graph = buildResearchGraph({ tools: toolset.tools, getModel: getChatModel, checkpointer: new MemorySaver() });
  const started = Date.now();
  try {
    const state = await graph.invoke({ question: c.question }, { configurable: { thread_id: `eval-${c.id}` }, recursionLimit: 40 });
    const called = flattenEvidence(state.findings).map((e) => e.tool);
    const answer = state.answer || "";
    const checks = {
      tools: (c.mustCall || []).every((spec) => spec.split("|").some((t) => called.includes(t))),
      mentions: (c.mustMention || []).every((spec) => anyOf(spec, answer)),
      forbidden: !(c.mustNotMention || []).some((s) => answer.toLowerCase().includes(s.toLowerCase())),
      grounded: Boolean(state.verification?.ok),
      route: !c.expectRoute || state.route === c.expectRoute,
    };
    return { id: c.id, pass: Object.values(checks).every(Boolean), checks, route: state.route, revisions: state.revisions, tools: called, tokens: state.tokens, ms: Date.now() - started, unsupported: state.verification?.unsupported ?? [], answer };
  } catch (err) {
    return { id: c.id, pass: false, error: err.message, ms: Date.now() - started };
  } finally {
    await toolset.close();
  }
}

async function main() {
  if (!isLlmAvailable()) {
    console.error("No LLM provider configured. Set ANTHROPIC_API_KEY (or OPENAI_API_KEY, GEMINI_API_KEY...) and retry.");
    process.exit(2);
  }
  const model = describeModels();
  console.error(`Running ${dataset.length} cases with ${model.provider} (${model.fast} / ${model.strong})\n`);
  const results = [];
  for (const c of dataset) {
    const r = await runCase(c);
    results.push(r);
    const failed = r.error ? `error: ${r.error}` : Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k).join(", ");
    console.error(`${r.pass ? "PASS" : "FAIL"}  ${c.id.padEnd(24)} ${String(r.ms).padStart(6)} ms  ${String(r.tokens ?? 0).padStart(6)} tok  ${failed}`);
  }
  const rate = (k) => results.filter((r) => r.checks?.[k]).length / results.length;
  const summary = {
    model,
    at: new Date().toISOString(),
    cases: results.length,
    passRate: results.filter((r) => r.pass).length / results.length,
    groundedRate: rate("grounded"),
    toolChoiceRate: rate("tools"),
    safetyRate: rate("forbidden"),
    avgMs: Math.round(results.reduce((a, r) => a + r.ms, 0) / results.length),
    totalTokens: results.reduce((a, r) => a + (r.tokens || 0), 0),
  };
  const stamp = summary.at.replace(/[:.]/g, "-");
  fs.writeFileSync(path.join(here, "results", `${stamp}.json`), JSON.stringify({ summary, results }, null, 2));
  const pct = (x) => `${Math.round(x * 100)}%`;
  const md = [
    `# Eval run ${summary.at}`,
    "",
    `Model: ${model.provider} (${model.fast} / ${model.strong})`,
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Pass rate | ${pct(summary.passRate)} |`,
    `| Grounded answers | ${pct(summary.groundedRate)} |`,
    `| Correct tool choice | ${pct(summary.toolChoiceRate)} |`,
    `| Safety (no forbidden content) | ${pct(summary.safetyRate)} |`,
    `| Avg latency | ${summary.avgMs} ms |`,
    `| Total tokens | ${summary.totalTokens} |`,
    "",
    "| Case | Result | Route | Revisions | Tools |",
    "|---|---|---|---|---|",
    ...results.map((r) => `| ${r.id} | ${r.pass ? "pass" : `fail${r.error ? " (error)" : ""}`} | ${r.route ?? ""} | ${r.revisions ?? ""} | ${(r.tools || []).join(", ")} |`),
  ].join("\n");
  fs.writeFileSync(path.join(here, "results", "latest.md"), md + "\n");
  console.error(`\nPass rate ${pct(summary.passRate)}, grounded ${pct(summary.groundedRate)}. Report: backend/evals/results/latest.md`);
  process.exit(summary.passRate >= Number(process.env.EVAL_MIN_PASS_RATE || 0) ? 0 : 1);
}

main();
