// Retrieval over one filing: chunk by section, rank with BM25 (exact terms such
// as "tariffs" or "Item 1A" matter in filings), then optionally re-rank with
// embeddings and fuse both rankings (reciprocal rank fusion) = hybrid search.

const SECTION_RE = /\bItem\s+(\d{1,2}[A-C]?)\s*[.:\-–—]\s*([A-Z][A-Za-z ,'&()\-]{2,80})/g;
const STOP = new Set("the a an and or of to in for on by with as at from is are was were be been this that these those it its our we us their which such any all may can could would should will not no".split(" "));

export const tokenize = (text) =>
  String(text).toLowerCase().replace(/[^a-z0-9%$]+/g, " ").split(" ").filter((t) => t.length > 1 && !STOP.has(t));

/**
 * Split on "Item N. Title" headings first, then cut each section into
 * ~`size`-char chunks with overlap. Chunks never cross a section boundary, so a
 * citation's section label is always right.
 */
export function chunkFiling(text, { size = 1400, overlap = 200, minLength = 200 } = {}) {
  const headings = [];
  for (const m of text.matchAll(SECTION_RE)) headings.push({ at: m.index, label: `Item ${m[1]}. ${m[2].trim()}` });
  const sections = [];
  if (!headings.length || headings[0].at > 0) sections.push({ label: "Front matter", from: 0, to: headings[0]?.at ?? text.length });
  headings.forEach((h, i) => sections.push({ label: h.label, from: h.at, to: headings[i + 1]?.at ?? text.length }));

  const chunks = [];
  for (const sec of sections) {
    const body = text.slice(sec.from, sec.to);
    for (let start = 0; start < body.length; start += size - overlap) {
      const piece = body.slice(start, start + size).trim();
      if (piece.length >= minLength || (start === 0 && piece.length > 40)) chunks.push({ id: chunks.length, section: sec.label, text: piece });
      if (start + size >= body.length) break;
    }
  }
  return chunks;
}

export function bm25Rank(chunks, query, { k1 = 1.5, b = 0.75 } = {}) {
  const qTerms = [...new Set(tokenize(query))];
  const docs = chunks.map((c) => tokenize(`${c.section} ${c.text}`));
  const avgLen = docs.reduce((a, d) => a + d.length, 0) / Math.max(1, docs.length);
  const df = new Map();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) || 0) + 1);
  const N = docs.length;
  return chunks
    .map((c, i) => {
      const tf = new Map();
      for (const t of docs[i]) tf.set(t, (tf.get(t) || 0) + 1);
      let score = 0;
      for (const t of qTerms) {
        const f = tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (N - df.get(t) + 0.5) / (df.get(t) + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * docs[i].length) / avgLen)));
      }
      return { ...c, bm25: score };
    })
    .filter((c) => c.bm25 > 0)
    .sort((a, b) => b.bm25 - a.bm25);
}

const cosine = (a, b) => {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};

/**
 * Hybrid search: BM25 candidates, then dense re-ranking when an embedder is
 * available ({ embedQuery(text), embedDocuments(texts) }, e.g. OpenAIEmbeddings).
 * Chunks that already carry an `embedding` are not embedded again; new vectors
 * are written onto the chunk objects and listed in `newlyEmbedded` so the
 * caller can persist them.
 */
export async function hybridSearch(chunks, query, { topK = 5, candidates = 30, embedder = null, stats = {} } = {}) {
  const lexical = bm25Rank(chunks, query).slice(0, candidates);
  stats.newlyEmbedded = [];
  if (!embedder || lexical.length < 2) return lexical.slice(0, topK).map((c) => ({ ...c, method: "bm25" }));

  const byId = new Map(chunks.map((c) => [c.id, c]));
  const missing = lexical.filter((c) => !byId.get(c.id)?.embedding?.length);
  const [qv, fresh] = await Promise.all([
    embedder.embedQuery(query),
    missing.length ? embedder.embedDocuments(missing.map((c) => c.text)) : Promise.resolve([]),
  ]);
  missing.forEach((c, i) => {
    byId.get(c.id).embedding = fresh[i];
    stats.newlyEmbedded.push(c.id);
  });

  const dense = lexical.map((c) => ({ id: c.id, sim: cosine(qv, byId.get(c.id).embedding) })).sort((a, b) => b.sim - a.sim);
  const rrf = new Map();
  lexical.forEach((c, rank) => rrf.set(c.id, 1 / (60 + rank)));
  dense.forEach((d, rank) => rrf.set(d.id, (rrf.get(d.id) || 0) + 1 / (60 + rank)));
  return lexical
    .map(({ embedding, ...c }) => ({ ...c, score: rrf.get(c.id), method: "hybrid" }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
