// A synthetic annual report for a fictional company, used to evaluate filing
// retrieval without network access. Section headings follow the 10-K layout.
const pad = (text, filler) => `${text} ${filler.repeat(6)}`;

export const FIXTURE_FILING = {
  ticker: "NWD",
  company: "Northwind Devices Inc. (fictional)",
  form: "10-K",
  filingDate: "2026-02-20",
  reportDate: "2025-12-31",
  url: "https://www.sec.gov/Archives/edgar/data/0000000000/fixture/nwd-10k.htm",
};

export const FIXTURE_TEXT = [
  "NORTHWIND DEVICES INC. ANNUAL REPORT ON FORM 10-K FOR THE FISCAL YEAR ENDED DECEMBER 31, 2025.",
  pad(
    "Item 1. Business Northwind designs wearable health sensors and the subscription software that analyzes their readings. Hardware accounted for 58% of revenue and subscriptions for 42%. We sell through national pharmacy chains, online marketplaces and directly to hospital systems. Our largest customer, a pharmacy chain, represented 17% of net revenue. We employed 2,140 full-time staff at year end, of whom 820 work in research and development.",
    " Our products are designed in-house and assembled by contract partners."
  ),
  pad(
    "Item 1A. Risk Factors Our components are sourced from a small number of suppliers; a single supplier in Taiwan produces all of our optical heart-rate chips, and any disruption there could halt shipments. New tariffs on electronics imported from Asia could raise our cost of goods. Our devices are regulated as medical devices in several markets, and a delay in regulatory clearance could postpone launches. We depend on a few retail partners for most hardware sales. Our subscription growth may slow if customers cancel after the first year.",
    " Investors should consider these risks carefully."
  ),
  pad(
    "Item 1B. Unresolved Staff Comments None.",
    " There are no unresolved comments from the SEC staff."
  ),
  pad(
    "Item 1C. Cybersecurity We store health data from 3.1 million users. Our security program follows the NIST framework, our chief information security officer reports quarterly to the audit committee, and we engage outside firms for penetration testing twice a year. During 2025 we detected a credential-stuffing attack that exposed no health records.",
    " Security incidents could harm our reputation and lead to fines."
  ),
  pad(
    "Item 2. Properties Our headquarters in Austin, Texas occupy a leased 210,000 square foot campus. We also lease engineering offices in Toronto and Taipei and a distribution warehouse in Memphis. We believe our facilities are adequate for current needs.",
    " Lease terms run between three and twelve years."
  ),
  pad(
    "Item 3. Legal Proceedings A competitor filed a patent infringement lawsuit in the Eastern District of Texas claiming our sleep-tracking algorithm infringes two of its patents and seeking damages of $45 million. We believe the claims are without merit and intend to defend ourselves vigorously. A separate class action alleging misleading battery-life advertising was dismissed in October 2025.",
    " Litigation outcomes are uncertain."
  ),
  pad(
    "Item 5. Market for Registrant's Common Equity Our common stock trades on the Nasdaq under the symbol NWD. In 2025 the board authorized a $300 million share repurchase program, under which we bought back 1.2 million shares. We initiated a quarterly cash dividend of $0.15 per share in the third quarter.",
    " Future dividends depend on board approval."
  ),
  pad(
    "Item 7. Management's Discussion and Analysis of Financial Condition and Results of Operations Net revenue grew 23% to $1.84 billion, driven by subscription growth of 38%. Gross margin improved to 47% from 44% as subscription revenue carries higher margins. Operating expenses rose 15%, mainly from research and development hiring. We ended the year with $620 million in cash and no debt, and generated $290 million of free cash flow. We expect capital expenditures of about $80 million next year for a new production line.",
    " Results may vary from quarter to quarter."
  ),
  pad(
    "Item 7A. Quantitative and Qualitative Disclosures About Market Risk About 35% of our revenue is earned outside the United States, mainly in euros and Canadian dollars, so a stronger dollar reduces reported revenue; we hedge part of this exposure with forward contracts. Our cash is invested in short-term Treasury bills, so a one-point change in interest rates would change annual interest income by about $6 million.",
    " We do not use derivatives for speculation."
  ),
  pad(
    "Item 8. Financial Statements and Supplementary Data The consolidated balance sheets, statements of operations, cash flows and the report of the independent registered public accounting firm appear on the pages that follow. Inventory is valued at the lower of cost and net realizable value.",
    " The notes are an integral part of these statements."
  ),
].join("\n\n");
