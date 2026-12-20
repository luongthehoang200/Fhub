import { OpenAIEmbeddings } from "@langchain/openai";
import { createEdgarClient } from "./edgar.js";
import { chunkFiling, hybridSearch } from "./retrieval.js";
import { env } from "../../config/env.js";

// Filing documents are large; keep a few parsed ones in memory.
const docCache = new Map();
const MAX_DOCS = 8;

let edgar = createEdgarClient();
export function setEdgarClient(client) {
  edgar = client;
  docCache.clear();
}

const embedder = () => (env.openaiKey ? new OpenAIEmbeddings({ apiKey: env.openaiKey, model: "text-embedding-3-small" }) : null);

async function chunksFor(filing) {
  if (docCache.has(filing.url)) return docCache.get(filing.url);
  const text = await edgar.fetchDocument(filing.url);
  const chunks = chunkFiling(text);
  if (docCache.size >= MAX_DOCS) docCache.delete(docCache.keys().next().value);
  docCache.set(filing.url, chunks);
  return chunks;
}

export async function listFilings(ticker, opts) {
  return edgar.listFilings(ticker, opts);
}

/**
 * Searches one filing of a company.
 * @param {{ ticker:string, query:string, form?:string, which?:number, topK?:number }} args
 *   which: 0 = latest filing of that form, 1 = the one before, ...
 */
export async function searchFilings({ ticker, query, form = "10-K", which = 0, topK = 5, useEmbeddings = true }) {
  const filings = await edgar.listFilings(ticker, { forms: [form], limit: which + 1 });
  const filing = filings[which];
  if (!filing) throw new Error(`No ${form} filing #${which} found for ${ticker}`);
  const chunks = await chunksFor(filing);
  const hits = await hybridSearch(chunks, query, { topK, embedder: useEmbeddings ? embedder() : null });
  return {
    filing: { ticker: filing.ticker, company: filing.company, form: filing.form, filingDate: filing.filingDate, reportDate: filing.reportDate, url: filing.url },
    passages: hits.map((h) => ({ section: h.section, text: h.text, method: h.method })),
  };
}
