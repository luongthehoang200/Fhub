#!/usr/bin/env node
// Retrieval eval: how often filing search puts the right 10-K section on top.
//   npm run evals:retrieval     (BM25; adds hybrid when OPENAI_API_KEY is set)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { OpenAIEmbeddings } from "@langchain/openai";
import { chunkFiling, hybridSearch } from "../src/modules/filings/retrieval.js";
import { FIXTURE_TEXT } from "./retrieval/fixtureFiling.js";
import { env } from "../src/config/env.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const questions = JSON.parse(fs.readFileSync(path.join(here, "retrieval", "questions.json"), "utf8"));

/** recall@1, recall@3 and MRR (by section) for one retrieval configuration. */
export async function scoreRetrieval({ embedder = null, k = 3 } = {}) {
  const chunks = chunkFiling(FIXTURE_TEXT, { size: 700, overlap: 100 });
  let hit1 = 0, hitK = 0, rr = 0;
  const misses = [];
  for (const { q, section } of questions) {
    const hits = await hybridSearch(chunks, q, { topK: 10, embedder });
    const rank = hits.findIndex((h) => h.section.startsWith(`${section}.`)) + 1;
    if (rank === 1) hit1 += 1;
    if (rank >= 1 && rank <= k) hitK += 1;
    if (rank) rr += 1 / rank;
    if (rank !== 1) misses.push({ q, expected: section, got: hits[0]?.section.split(".")[0] ?? "nothing", rank: rank || null });
  }
  const n = questions.length;
  return { n, recallAt1: hit1 / n, [`recallAt${k}`]: hitK / n, mrr: rr / n, misses };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pct = (x) => `${Math.round(x * 100)}%`;
  const show = (name, r) => {
    console.log(`${name.padEnd(8)} recall@1 ${pct(r.recallAt1)}  recall@3 ${pct(r.recallAt3)}  MRR ${r.mrr.toFixed(2)}  (${r.n} questions)`);
    for (const m of r.misses) console.log(`         miss: "${m.q}" expected ${m.expected}, top was ${m.got}${m.rank ? `, found at #${m.rank}` : ", not found"}`);
  };
  show("bm25", await scoreRetrieval());
  if (env.openaiKey) show("hybrid", await scoreRetrieval({ embedder: new OpenAIEmbeddings({ apiKey: env.openaiKey, model: "text-embedding-3-small" }) }));
  else console.log("hybrid   skipped (set OPENAI_API_KEY to evaluate embeddings)");
}
