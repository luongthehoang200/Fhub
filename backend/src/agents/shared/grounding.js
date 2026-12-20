// Deterministic grounding check: every figure in an answer must appear in the
// tool outputs (allowing for rounding and fraction<->percent), and every [n]
// citation must point at real evidence. This is the core of how the agent
// avoids made-up numbers; an optional LLM judge can add a second opinion.

const NUM_RE = /(?<![\w.])([-−]?\$?\s?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[-−]?\$?\s?\d+(?:\.\d+)?)\s?(%|percent|[kKmMbBtT]\b|thousand|million|billion|trillion)?/g;
const SCALE = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 };

/** Figures in a text: [{ raw, value, decimals, isPercent }]. Skips citations, years, dates and small counts. */
export function extractFigures(text) {
  const clean = String(text)
    .replace(/\[\d+(?:\s*,\s*\d+)*\]/g, " ") // [3] or [1, 2]
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ") // ISO dates
    .replace(/\b(?:Q[1-4]|FY|H[12])\s?'?\d{2,4}\b/gi, " ") // Q3 2025, FY24
    .replace(/\bItem\s+\d+[A-C]?\b/gi, " ") // "Item 1A"
    .replace(/\b(?:SMA|EMA|MA)\s?\d+\b/gi, " ") // indicator names
    .replace(/\b\d+[-\s]?(?:day|week|month|year|quarter)s?\b/gi, " "); // "200-day", "12 months"
  const out = [];
  for (const m of clean.matchAll(NUM_RE)) {
    const raw = m[0].trim();
    const digits = m[1].replace(/[$,\s]/g, "").replace("−", "-");
    let value = Number(digits);
    if (!Number.isFinite(value)) continue;
    const unit = (m[2] || "").toLowerCase();
    const isPercent = unit === "%" || unit === "percent";
    const hasDollar = m[1].includes("$");
    const decimals = (digits.split(".")[1] || "").length;
    if (!isPercent && !hasDollar && !unit) {
      if (Number.isInteger(value) && value >= 1900 && value <= 2100) continue; // a year
      if (Number.isInteger(value) && Math.abs(value) <= 12) continue; // small counts ("3 tools")
    }
    let scale = 1;
    if (SCALE[unit]) scale = SCALE[unit];
    out.push({ raw, value: value * scale, decimals, scale, isPercent });
  }
  return out;
}

/** Every number found in evidence outputs (JSON walked recursively, plus numbers in strings). */
export function evidenceNumbers(evidence) {
  const nums = [];
  const walk = (v) => {
    if (typeof v === "number" && Number.isFinite(v)) nums.push(v);
    else if (typeof v === "string") {
      for (const f of extractFigures(v)) nums.push(f.value);
      const n = Number(v.replace(/,/g, ""));
      if (v.trim() !== "" && Number.isFinite(n)) nums.push(n);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  for (const e of evidence) {
    let parsed = e.output;
    if (typeof parsed === "string") {
      try {
        parsed = JSON.parse(parsed);
      } catch {
        // keep as text
      }
    }
    walk(parsed);
    walk(e.args);
  }
  return nums;
}

/** True when `fig` matches an evidence number within the precision it was written with. */
export function isSupported(fig, numbers) {
  // Half a unit of the last displayed digit, e.g. "12.3%" -> 0.05, "$1.2B" -> 0.05e9.
  const halfUnit = 0.5 * 10 ** -fig.decimals * fig.scale;
  const candidates = fig.isPercent ? [fig.value, fig.value / 100] : [fig.value];
  return numbers.some((n) =>
    candidates.some((c) => {
      const tol = Math.max(halfUnit * (c === fig.value ? 1 : 0.01), Math.abs(c) * 0.005, 1e-9);
      return Math.abs(Math.abs(n) - Math.abs(c)) <= tol;
    })
  );
}

/**
 * @param {string} answer
 * @param {Array<{tool:string,args:object,output:string}>} evidence numbered 1..n in this order
 */
export function checkGrounding(answer, evidence) {
  const numbers = evidenceNumbers(evidence);
  const figures = extractFigures(answer);
  const unsupported = figures.filter((f) => !isSupported(f, numbers)).map((f) => f.raw);
  const cited = [...String(answer).matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(",").map((x) => Number(x.trim())));
  const badCitations = [...new Set(cited.filter((n) => n < 1 || n > evidence.length))];
  return {
    ok: unsupported.length === 0 && badCitations.length === 0,
    figuresChecked: figures.length,
    unsupported: [...new Set(unsupported)],
    badCitations,
    citationCount: cited.length,
  };
}
