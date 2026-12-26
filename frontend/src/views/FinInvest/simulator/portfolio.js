// Pure helpers for the stock simulator page, kept out of the component so they
// can be unit-tested. The numbers come from GET /trading/portfolio, which prices
// positions with the server's market data.

/**
 * Account summary and holdings rows from a portfolio snapshot
 * ({ cash, investedValue, totalValue, positions: [{ symbol, quantity, avgCost, price, value, unrealizedPnl, weight }] }).
 */
export function summarize(snapshot) {
  const positions = Array.isArray(snapshot?.positions) ? snapshot.positions : [];
  const holdings = positions.map((p) => {
    const cost = p.avgCost != null ? p.avgCost * p.quantity : null;
    const pnl = p.unrealizedPnl ?? (p.value != null && cost != null ? p.value - cost : null);
    return {
      symbol: p.symbol,
      quantity: p.quantity,
      avgCost: p.avgCost ?? null,
      price: p.price ?? null,
      value: p.value ?? null,
      pnl,
      pnlPct: pnl != null && cost ? (pnl / cost) * 100 : null,
      weight: p.weight ?? null,
    };
  });
  const unrealized = holdings.reduce((sum, h) => sum + (h.pnl ?? 0), 0);
  return {
    cash: Number(snapshot?.cash) || 0,
    stockValue: Number(snapshot?.investedValue) || 0,
    total: Number(snapshot?.totalValue) || 0,
    unrealized,
    holdings,
    unpriced: holdings.filter((h) => h.price == null).map((h) => h.symbol),
  };
}

/** Checks an order before asking for a price: a ticker-like symbol and a whole number of shares. */
export function checkOrder({ symbol, quantity }) {
  const sym = String(symbol || "").trim().toUpperCase();
  const qty = Number(quantity);
  if (!/^[A-Z][A-Z0-9.\-]{0,14}$/.test(sym)) return { ok: false };
  if (!Number.isInteger(qty) || qty <= 0 || qty > 1_000_000) return { ok: false };
  return { ok: true, symbol: sym, quantity: qty };
}

/** "NASDAQ:AAPL" -> "AAPL" (TradingView symbols carry an exchange prefix). */
export const plainSymbol = (s) => String(s || "").split(":").pop().trim().toUpperCase();

const usd = (n) => `$${Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * A short note from the account's real numbers (no generic "performing well").
 * Plain text: the page renders it with text interpolation, not v-html.
 */
export function assistantNote(summary, lang = "en") {
  const vi = lang === "vi";
  if (!summary) return vi ? "Đang tải tài khoản của bạn…" : "Loading your account…";
  const { cash, holdings, unrealized, total } = summary;
  if (!holdings.length) {
    return vi
      ? `Bạn có ${usd(cash)} tiền mặt và chưa có cổ phiếu nào. Hãy thử mua một lượng nhỏ để xem lệnh hoạt động thế nào.`
      : `You have ${usd(cash)} in cash and no holdings yet. Try a small buy to see how orders work.`;
  }
  const top = [...holdings].filter((h) => h.weight != null).sort((a, b) => b.weight - a.weight)[0];
  const pnl = `${unrealized >= 0 ? "+" : "-"}${usd(Math.abs(unrealized))}`;
  const parts = [
    vi
      ? `Bạn đang giữ ${holdings.length} mã, tổng tài khoản ${usd(total)}, lãi/lỗ chưa thực hiện ${pnl}.`
      : `You hold ${holdings.length} ${holdings.length === 1 ? "stock" : "stocks"} in a ${usd(total)} account, with ${pnl} unrealized.`,
  ];
  if (top && top.weight > 0.5) {
    const pct = Math.round(top.weight * 100);
    parts.push(
      vi
        ? `${top.symbol} chiếm ${pct}% tài khoản; một mã duy nhất chiếm hơn một nửa là khá tập trung.`
        : `${top.symbol} is ${pct}% of the account; more than half in one stock is concentrated.`
    );
  }
  return parts.join(" ");
}
