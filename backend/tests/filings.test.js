import { describe, it, expect } from "vitest";
import { chunkFiling, bm25Rank, hybridSearch, tokenize } from "../src/modules/filings/retrieval.js";
import { htmlToText, createEdgarClient } from "../src/modules/filings/edgar.js";

const filing = [
  "Item 1. Business We design smartphones and services.".padEnd(600, " filler"),
  "Item 1A. Risk Factors Tariffs and trade restrictions could increase costs. Supply chain concentration in Asia is a risk. New export controls on advanced chips may limit sales.".padEnd(1600, " more risk text"),
  "Item 7. Management's Discussion and Analysis Revenue grew because services expanded.".padEnd(1600, " mdna filler"),
].join("\n");

describe("filings retrieval", () => {
  it("chunks text and tags each chunk with its section", () => {
    const chunks = chunkFiling(filing, { size: 500, overlap: 50 });
    expect(chunks.length).toBeGreaterThan(4);
    expect(chunks.some((c) => c.section.startsWith("Item 1A. Risk Factors"))).toBe(true);
  });

  it("ranks the risk-factor passage first for a tariff question (BM25)", () => {
    const chunks = chunkFiling(filing, { size: 500, overlap: 50 });
    const [top] = bm25Rank(chunks, "tariffs export controls risk");
    expect(top.section).toMatch(/Item 1A/);
    expect(top.text).toMatch(/Tariffs/);
  });

  it("fuses keyword and embedding rankings when an embedder is available", async () => {
    const chunks = chunkFiling(filing, { size: 500, overlap: 50 });
    const embedder = {
      embedQuery: async () => [1, 0],
      embedDocuments: async (texts) => texts.map((t) => (/services/i.test(t) ? [1, 0] : [0, 1])),
    };
    const hits = await hybridSearch(chunks, "services revenue risk", { embedder, topK: 3 });
    expect(hits[0].method).toBe("hybrid");
    expect(hits.length).toBeLessThanOrEqual(3);
  });

  it("strips filing HTML to text", () => {
    expect(htmlToText("<html><style>x{}</style><p>Risk&nbsp;Factors</p><script>evil()</script><div>Item&#160;1A</div></html>")).toBe("Risk Factors\n Item 1A");
    expect(tokenize("The tariffs, and THE risks!")).toEqual(["tariffs", "risks"]);
  });

  it("requires a SEC User-Agent before calling EDGAR", async () => {
    const client = createEdgarClient({ http: { get: async () => ({}) }, userAgent: "" });
    await expect(client.listFilings("AAPL")).rejects.toMatchObject({ code: "EDGAR_DISABLED" });
  });

  it("lists filings from the submissions API", async () => {
    const http = {
      get: async (url) =>
        url.includes("company_tickers")
          ? { data: { 0: { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." } } }
          : { data: { filings: { recent: { form: ["8-K", "10-K"], accessionNumber: ["0000320193-26-000001", "0000320193-25-000106"], primaryDocument: ["a.htm", "aapl-10k.htm"], filingDate: ["2026-11-01", "2025-10-31"], reportDate: ["", "2025-09-27"] } } } },
    };
    const [f] = await createEdgarClient({ http, userAgent: "test agent test@example.com" }).listFilings("aapl", { forms: ["10-K"] });
    expect(f).toMatchObject({ form: "10-K", filingDate: "2025-10-31", url: "https://www.sec.gov/Archives/edgar/data/320193/000032019325000106/aapl-10k.htm" });
  });
});
