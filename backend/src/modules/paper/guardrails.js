// Trade limits enforced in code, outside the LLM. The agent may *propose*
// anything; these rules decide what can actually execute.
export const DEFAULT_LIMITS = {
  maxOrderValue: 5_000, // USD per order
  maxPositionPct: 0.4, // max share of portfolio value in one symbol after the trade
  maxOrdersPerBatch: 5,
};

/**
 * @param {{ side:"buy"|"sell", symbol:string, quantity:number, price:number }} order
 * @param {{ cash:number, positions: Record<string,{quantity:number}>, prices: Record<string,number> }} account
 * @returns {string[]} reasons the order is blocked (empty = allowed)
 */
export function checkOrder(order, account, limits = DEFAULT_LIMITS) {
  const reasons = [];
  if (!["buy", "sell"].includes(order.side)) reasons.push("side must be buy or sell");
  if (!Number.isFinite(order.quantity) || order.quantity <= 0) reasons.push("quantity must be positive");
  if (!Number.isFinite(order.price) || order.price <= 0) reasons.push("no valid market price");
  if (reasons.length) return reasons;

  const value = order.quantity * order.price;
  if (value > limits.maxOrderValue) reasons.push(`order value $${value.toFixed(2)} exceeds the $${limits.maxOrderValue} limit`);

  const held = account.positions[order.symbol]?.quantity || 0;
  if (order.side === "sell" && order.quantity > held + 1e-9) reasons.push(`cannot sell ${order.quantity} ${order.symbol}; only ${held} held`);
  if (order.side === "buy" && value > account.cash + 1e-9) reasons.push(`insufficient cash ($${account.cash.toFixed(2)} available)`);

  if (order.side === "buy") {
    const positionsValue = Object.entries(account.positions).reduce(
      (sum, [sym, p]) => sum + p.quantity * (account.prices[sym] ?? 0),
      0
    );
    const total = account.cash + positionsValue; // portfolio value is unchanged by a buy
    const after = (held + order.quantity) * order.price;
    if (total > 0 && after / total > limits.maxPositionPct) {
      reasons.push(`${order.symbol} would be ${(100 * after / total).toFixed(1)}% of the portfolio (limit ${limits.maxPositionPct * 100}%)`);
    }
  }
  return reasons;
}

export function checkBatch(orders, limits = DEFAULT_LIMITS) {
  return orders.length > limits.maxOrdersPerBatch ? [`at most ${limits.maxOrdersPerBatch} orders per batch`] : [];
}
