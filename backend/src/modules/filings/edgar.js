import axios from "axios";
import { env } from "../../config/env.js";

// SEC EDGAR client (free, no key). The SEC asks every automated client to send a
// descriptive User-Agent with contact details: set SEC_USER_AGENT, e.g.
// "Fhub research tool admin@your-domain.com". Requests are limited to 10/second.
export function createEdgarClient({ http = axios, userAgent = env.secUserAgent } = {}) {
  const headers = () => {
    if (!userAgent) {
      const err = new Error("SEC_USER_AGENT is not set; filings search is disabled.");
      err.code = "EDGAR_DISABLED";
      throw err;
    }
    return { "User-Agent": userAgent, "Accept-Encoding": "gzip, deflate" };
  };
  let tickers = null;

  async function cikFor(ticker) {
    if (!tickers) {
      const { data } = await http.get("https://www.sec.gov/files/company_tickers.json", { headers: headers(), timeout: 10_000 });
      tickers = new Map(Object.values(data).map((r) => [r.ticker.toUpperCase(), { cik: r.cik_str, name: r.title }]));
    }
    const hit = tickers.get(String(ticker).toUpperCase());
    if (!hit) throw new Error(`Unknown ticker ${ticker}`);
    return hit;
  }

  /** Recent filings of the given forms, newest first. */
  async function listFilings(ticker, { forms = ["10-K", "10-Q", "8-K"], limit = 10 } = {}) {
    const { cik, name } = await cikFor(ticker);
    const padded = String(cik).padStart(10, "0");
    const { data } = await http.get(`https://data.sec.gov/submissions/CIK${padded}.json`, { headers: headers(), timeout: 10_000 });
    const r = data.filings.recent;
    const out = [];
    for (let i = 0; i < r.form.length && out.length < limit; i += 1) {
      if (!forms.includes(r.form[i])) continue;
      const accession = r.accessionNumber[i];
      out.push({
        ticker: String(ticker).toUpperCase(),
        company: name,
        form: r.form[i],
        filingDate: r.filingDate[i],
        reportDate: r.reportDate[i] || null,
        accession,
        url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replace(/-/g, "")}/${r.primaryDocument[i]}`,
      });
    }
    return out;
  }

  async function fetchDocument(url) {
    const { data } = await http.get(url, { headers: headers(), timeout: 20_000, responseType: "text", maxContentLength: 30 * 1024 * 1024 });
    return htmlToText(String(data));
  }

  return { listFilings, fetchDocument };
}

const ENTITIES = { "&nbsp;": " ", "&#160;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#8217;": "'", "&#8220;": '"', "&#8221;": '"', "&#8212;": "—", "&#8211;": "–" };

/** Plain text from filing HTML: drops scripts, styles and hidden XBRL headers. */
export function htmlToText(html) {
  return html
    .replace(/<(script|style|ix:header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|tr|li|h[1-6]|table)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[#a-z0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? " ")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}
