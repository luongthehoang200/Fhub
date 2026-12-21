import { OpenAIEmbeddings } from "@langchain/openai";
import { createEdgarClient } from "./edgar.js";
import { chunkFiling, hybridSearch } from "./retrieval.js";
import { env } from "../../config/env.js";
import mongoose from "mongoose";
import FilingChunk from "./filingChunk.model.js";
import { logger } from "../../lib/logger.js";

// Filing documents are large; keep a few parsed ones in memory.
const docCache = new Map();
const MAX_DOCS = 8;

let edgar = createEdgarClient();
export function setEdgarClient(client) {
  edgar = client;
  docCache.clear();
}
export function clearFilingCache() {
  docCache.clear();
}

export const EMBEDDING_MODEL = "text-embedding-3-small";
let embedderOverride;
/** Tests inject a fake embedder; null disables embeddings. */
export function setEmbedder(e) {
  embedderOverride = e;
}
const embedder = () =>
  embedderOverride !== undefined ? embedderOverride : env.openaiKey ? new OpenAIEmbeddings({ apiKey: env.openaiKey, model: EMBEDDING_MODEL }) : null;

const dbReady = () => mongoose.connection.readyState === 1;

// Memory cache -> MongoDB -> EDGAR (then saved to MongoDB).
async function chunksFor(filing) {
  if (docCache.has(filing.url)) return docCache.get(filing.url);
  let chunks = null;
  if (dbReady()) {
    const stored = await FilingChunk.find({ url: filing.url }).sort({ idx: 1 }).lean();
    if (stored.length) chunks = stored.map((c) => ({ id: c.idx, section: c.section, text: c.text, embedding: c.embedding?.length ? c.embedding : undefined }));
  }
  if (!chunks) {
    const text = await edgar.fetchDocument(filing.url);
    chunks = chunkFiling(text);
    if (dbReady()) {
      await FilingChunk.insertMany(
        chunks.map((c) => ({ url: filing.url, idx: c.id, ticker: filing.ticker, form: filing.form, filingDate: filing.filingDate, section: c.section, text: c.text })),
        { ordered: false }
      ).catch((err) => logger.warn("saving filing chunks failed", { err: err.message }));
    }
  }
  if (docCache.size >= MAX_DOCS) docCache.delete(docCache.keys().next().value);
  docCache.set(filing.url, chunks);
  return chunks;
}

async function saveEmbeddings(url, chunks, ids) {
  if (!ids.length || !dbReady()) return;
  const byId = new Map(chunks.map((c) => [c.id, c]));
  await FilingChunk.bulkWrite(
    ids.map((id) => ({ updateOne: { filter: { url, idx: id }, update: { $set: { embedding: byId.get(id).embedding, embeddingModel: EMBEDDING_MODEL } } } })),
    { ordered: false }
  ).catch((err) => logger.warn("saving embeddings failed", { err: err.message }));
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
  const stats = {};
  const hits = await hybridSearch(chunks, query, { topK, embedder: useEmbeddings ? embedder() : null, stats });
  await saveEmbeddings(filing.url, chunks, stats.newlyEmbedded);
  return {
    filing: { ticker: filing.ticker, company: filing.company, form: filing.form, filingDate: filing.filingDate, reportDate: filing.reportDate, url: filing.url },
    passages: hits.map((h) => ({ section: h.section, text: h.text, method: h.method })),
  };
}
