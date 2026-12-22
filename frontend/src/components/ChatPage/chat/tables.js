import { escapeHtml } from "@/utils/escapeHtml";

// HTML tables shown in chat bubbles. Third-party values (coin names, icon URLs)
// are escaped: they come from an external API and end up in v-html.

const safeUrl = (u) => (/^https:\/\//i.test(String(u || "")) ? escapeHtml(u) : "");

const money = (n) => {
  const x = Number(n);
  if (!Number.isFinite(x)) return "–";
  return x >= 1 ? x.toLocaleString("en-US", { maximumFractionDigits: 2 }) : x.toPrecision(3);
};

export function cryptoTableHtml(coins, title) {
  const rows = (coins || [])
    .slice(0, 10)
    .map((c) => {
      const change = Number(c.change);
      const cls = Number.isFinite(change) ? (change >= 0 ? "up" : "down") : "";
      const icon = safeUrl(c.iconUrl);
      return `<tr>
  <td>${icon ? `<img class="coin-icon" src="${icon}" alt="" width="24" height="24">` : ""}${escapeHtml(c.name)}</td>
  <td>${escapeHtml(c.rank)}</td>
  <td>${escapeHtml(c.symbol)}</td>
  <td>$${money(c.price)}</td>
  <td class="${cls}">${Number.isFinite(change) ? `${change.toFixed(2)}%` : "–"}</td>
</tr>`;
    })
    .join("");
  return `<div class="table-title">${escapeHtml(title)}</div>
<div class="responsive-table-wrapper"><table class="finbud-data-table">
<thead><tr><th>Name</th><th>Rank</th><th>Symbol</th><th>Price</th><th>7d</th></tr></thead>
<tbody>${rows}</tbody></table></div>`;
}

// Illustrative listings: there is no real-estate data source, so the table says
// so instead of presenting San Jose addresses as listings in any city.
const SAMPLE_LISTINGS = [
  { type: "Single Family Home", price: 1_200_000, status: "For Sale" },
  { type: "Condo", price: 850_000, status: "Pending" },
  { type: "Townhouse", price: 975_000, status: "Sold" },
  { type: "Apartment", price: 3_200, status: "For Rent", monthly: true },
  { type: "Duplex", price: 1_050_000, status: "For Sale" },
];

export function sampleListingsHtml(title, note) {
  const rows = SAMPLE_LISTINGS.map(
    (l) => `<tr><td>${l.type}</td><td>$${l.price.toLocaleString("en-US")}${l.monthly ? "/mo" : ""}</td><td>${l.status}</td></tr>`
  ).join("");
  return `<div class="table-title">${escapeHtml(title)}</div>
<p class="table-note">${escapeHtml(note)}</p>
<div class="responsive-table-wrapper"><table class="finbud-data-table">
<thead><tr><th>Type</th><th>Price</th><th>Status</th></tr></thead>
<tbody>${rows}</tbody></table></div>`;
}

export function titleCase(s) {
  return String(s || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}
