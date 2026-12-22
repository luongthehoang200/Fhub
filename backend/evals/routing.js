#!/usr/bin/env node
// Routing eval: how often the chat router picks the right intent, language and
// arguments, and how many model calls it saves versus the old three-call flow.
//   npm run evals:routing      (needs an LLM key; uses the "fast" tier)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { routeMessage } from "../src/modules/assistant/router.js";
import { getChatModel, isLlmAvailable, describeModels } from "../src/modules/llm/models.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const cases = JSON.parse(fs.readFileSync(path.join(here, "routing", "cases.json"), "utf8"));

const close = (a, b) => (typeof b === "number" ? Math.abs(Number(a) - b) < 0.01 : String(a ?? "").toUpperCase() === String(b).toUpperCase());

/** Scores the router on the labelled cases. `model` is any LangChain chat model. */
export async function scoreRouting(model, { concurrency = 4 } = {}) {
  const results = [];
  let i = 0;
  async function worker() {
    while (i < cases.length) {
      const c = cases[i++];
      const t0 = Date.now();
      let route;
      try {
        route = await routeMessage({ model, text: c.text });
      } catch (err) {
        route = { intent: "error", error: err.message };
      }
      const expected = [].concat(c.intent);
      const intentOk = expected.includes(route.intent);
      const langOk = !c.lang || route.languageCode === c.lang;
      const badArgs = Object.entries(c.args || {}).filter(([k, v]) => !close(route[k], v)).map(([k, v]) => `${k}: want ${v}, got ${route[k] ?? "–"}`);
      results.push({ text: c.text, expected: expected.join("|"), got: route.intent, intentOk, langOk, argsOk: badArgs.length === 0, badArgs, ms: Date.now() - t0, tokens: route.usage?.total_tokens });
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  const n = results.length;
  const rate = (k) => results.filter((r) => r[k]).length / n;
  const withArgs = results.filter((r) => cases.find((c) => c.text === r.text)?.args);
  return {
    n,
    intentAccuracy: rate("intentOk"),
    languageAccuracy: rate("langOk"),
    argumentAccuracy: withArgs.length ? withArgs.filter((r) => r.argsOk).length / withArgs.length : 1,
    medianMs: [...results].sort((a, b) => a.ms - b.ms)[Math.floor(n / 2)]?.ms ?? 0,
    results,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!isLlmAvailable()) {
    console.log("Skipped: set an LLM key (ANTHROPIC_API_KEY, OPENAI_API_KEY, ...) to run the routing eval.");
    process.exit(0);
  }
  const pct = (x) => `${Math.round(x * 100)}%`;
  const r = await scoreRouting(getChatModel({ tier: "fast", temperature: 0, maxTokens: 300 }));
  console.log(`model     ${JSON.stringify(describeModels())}`);
  console.log(`intent    ${pct(r.intentAccuracy)}  language ${pct(r.languageAccuracy)}  arguments ${pct(r.argumentAccuracy)}  median ${r.medianMs} ms  (${r.n} cases)`);
  for (const x of r.results.filter((x) => !x.intentOk || !x.langOk || !x.argsOk)) {
    console.log(`  miss: "${x.text}" want ${x.expected}, got ${x.got}${x.langOk ? "" : " (wrong language)"}${x.badArgs.length ? ` [${x.badArgs.join("; ")}]` : ""}`);
  }
  const out = path.join(here, "results", `routing-${new Date().toISOString().slice(0, 19).replace(/:/g, "")}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(r, null, 2));
  console.log(`saved     ${path.relative(process.cwd(), out)}`);
}
